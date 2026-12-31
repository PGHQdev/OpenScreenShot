import { expect, test, vi } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureApi, deviceLogin, isServerInvocation, runCli } from '../src/cli';

test('shot writes a png file', async () => {
  const out = 'test-out.png';
  rmSync(out, { force: true });
  const code = await runCli([
    'shot',
    'https://example.com',
    '--out',
    out,
    '--width',
    '600',
    '--height',
    '400',
  ]);
  expect(code).toBe(0);
  expect(existsSync(out)).toBe(true);
  rmSync(out, { force: true });
});

test('missing url returns non-zero', async () => {
  expect(await runCli(['shot'])).not.toBe(0);
});

test('file and metadata urls are rejected before a browser starts', async () => {
  expect(await runCli(['shot', 'file:///etc/passwd'])).toBe(2);
  expect(await runCli(['shot', 'http://169.254.169.254/latest/meta-data/'])).toBe(1);
});

test('a plain http API host is rejected before the key is sent', async () => {
  await expect(
    captureApi(
      { url: 'https://1.1.1.1/', apiKey: 'osc_test_x', apiUrl: 'http://api.test' },
      {} as NodeJS.ProcessEnv,
      (() => {
        throw new Error('must not fetch');
      }) as never,
    ),
  ).rejects.toThrow(/https/);
});

test('no arguments on a pipe, or serve, means the MCP server', () => {
  expect(isServerInvocation([], undefined)).toBe(true);
  expect(isServerInvocation([], false)).toBe(true);
  expect(isServerInvocation(['serve'], true)).toBe(true);
});

test('no arguments in a terminal, or any command, means the CLI', () => {
  expect(isServerInvocation([], true)).toBe(false);
  expect(isServerInvocation(['shot', 'https://example.com'], false)).toBe(false);
});

test('API shot posts to /v1/screenshot with the bearer key and writes bytes', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = async (url: unknown, init: unknown) => {
    calls.push({ url: String(url), init: init as RequestInit });
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-type': 'image/png' },
    });
  };
  const bytes = await captureApi(
    {
      url: 'https://example.com',
      format: 'pdf',
      width: 600,
      height: 400,
      fullPage: true,
      apiKey: 'osc_test_x',
      apiUrl: 'https://api.test',
    },
    {} as NodeJS.ProcessEnv,
    fetcher as never,
  );
  expect(bytes.length).toBe(3);
  expect(calls[0].url).toBe('https://api.test/v1/screenshot');
  const headers = calls[0].init.headers as Record<string, string>;
  expect(headers.authorization).toBe('Bearer osc_test_x');
  // The server reads the version from this form, so it can count old CLIs.
  expect(headers['user-agent']).toMatch(/^openscreenshot-cli\/\d+\.\d+\.\d+$/);
  const body = JSON.parse(String(calls[0].init.body));
  expect(body).toMatchObject({
    url: 'https://example.com',
    format: 'pdf',
    viewport_width: 600,
    viewport_height: 400,
    full_page: true,
  });
  expect(body).not.toHaveProperty('redact');
});

test('API shot sends redaction targets to the server', async () => {
  let body: Record<string, unknown> = {};
  const fetcher = async (_: unknown, init: unknown) => {
    body = JSON.parse(String((init as RequestInit).body));
    return new Response(new Uint8Array([1]), { status: 200 });
  };
  const redact = { selectors: ['.email'], patterns: ['phone' as const], rects: [] };
  await captureApi(
    { url: 'https://example.com', apiKey: 'k', redact },
    {} as NodeJS.ProcessEnv,
    fetcher as never,
  );
  expect(body.redact).toEqual(redact);
});

test('API shot without a key fails before fetching', async () => {
  await expect(
    captureApi({ url: 'https://example.com' }, {} as NodeJS.ProcessEnv, fetch, () => undefined),
  ).rejects.toThrow('OPENSCREENSHOT_API_KEY');
});

test('API shot surfaces the problem code on failure', async () => {
  const fetcher = async () =>
    new Response(JSON.stringify({ error: { code: 'quota_exceeded', message: 'over quota' } }), {
      status: 402,
    });
  await expect(
    captureApi(
      { url: 'https://example.com', apiKey: 'k' },
      {} as NodeJS.ProcessEnv,
      fetcher as never,
    ),
  ).rejects.toThrow('over quota');
});

function deviceServer(
  polls: { status: number; body: Record<string, unknown> }[],
  verification = 'https://api.test/device?user_code=ABCDWXYZ',
) {
  const calls: { url: string; body: Record<string, unknown>; auth?: string }[] = [];
  const fetcher = async (url: unknown, init: unknown) => {
    const i = init as RequestInit;
    const path = new URL(String(url)).pathname;
    calls.push({
      url: path,
      body: JSON.parse(String(i.body)),
      auth: (i.headers as Record<string, string>).authorization,
    });
    if (path === '/api/auth/device/code')
      return Response.json({
        device_code: 'dev-123',
        user_code: 'ABCDWXYZ',
        verification_uri: 'https://api.test/device',
        verification_uri_complete: verification,
        expires_in: 600,
        interval: 5,
      });
    if (path === '/api/auth/device/token') {
      const next = polls.shift()!;
      return Response.json(next.body, { status: next.status });
    }
    return Response.json({ key: 'osc_live_minted', id: 'k1' });
  };
  return { calls, fetcher: fetcher as unknown as typeof fetch };
}

test('auth login refuses to open a sign-in link on another origin', async () => {
  const opened: string[] = [];
  const lines: string[] = [];
  const { fetcher } = deviceServer(
    [{ status: 200, body: { access_token: 'session-token' } }],
    'https://evil.example/phish',
  );
  await expect(
    deviceLogin('https://api.test', {
      fetcher,
      sleep: async () => {},
      say: (line) => void lines.push(line),
      openUrl: (url) => void opened.push(url),
      save: () => {
        throw new Error('must not save');
      },
    }),
  ).rejects.toThrow(/not on https:\/\/api.test/);
  expect(opened).toEqual([]);
  expect(lines).toEqual(['Refusing to open the sign-in link from the server.']);
  expect(lines.join('\n')).not.toContain('evil.example');
});

test('auth login does not print a sign-in link that contains a terminal escape', async () => {
  const lines: string[] = [];
  const { fetcher } = deviceServer(
    [{ status: 200, body: { access_token: 'session-token' } }],
    'https://api.test/device?\u001b[2J',
  );
  await expect(
    deviceLogin('https://api.test', {
      fetcher,
      sleep: async () => {},
      say: (line) => void lines.push(line),
      openUrl: () => {
        throw new Error('must not open');
      },
      save: () => {
        throw new Error('must not save');
      },
    }),
  ).rejects.toThrow(/control/);
  expect(lines.join('\n')).not.toContain('\u001b');
});

test('auth login approves a device code in the browser and stores the minted key', async () => {
  const { calls, fetcher } = deviceServer([
    { status: 400, body: { error: 'authorization_pending' } },
    { status: 400, body: { error: 'slow_down' } },
    { status: 200, body: { access_token: 'session-token', token_type: 'Bearer' } },
  ]);
  const waits: number[] = [];
  const lines: string[] = [];
  const opened: string[] = [];
  let saved = '';
  const key = await deviceLogin('https://api.test', {
    fetcher,
    sleep: async (ms) => void waits.push(ms),
    say: (l) => void lines.push(l),
    openUrl: (u) => void opened.push(u),
    save: (k) => void (saved = k),
  });
  expect(key).toBe('osc_live_minted');
  expect(saved).toBe('osc_live_minted');
  expect(lines[0]).toBe('Your code: ABCD-WXYZ');
  expect(opened).toEqual(['https://api.test/device?user_code=ABCDWXYZ']);
  expect(waits).toEqual([5000, 5000, 10000]);
  expect(calls[0]).toMatchObject({
    url: '/api/auth/device/code',
    body: { client_id: 'openscreenshot-cli' },
  });
  expect(calls[1].body).toEqual({
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    device_code: 'dev-123',
    client_id: 'openscreenshot-cli',
  });
  expect(calls.at(-1)).toMatchObject({ url: '/api/cli-key', auth: 'Bearer session-token' });
});

test.each([
  ['access_denied', /denied in the browser/],
  ['expired_token', /code expired/],
])('auth login stops when the token endpoint answers %s', async (error, message) => {
  const { calls, fetcher } = deviceServer([{ status: 400, body: { error } }]);
  await expect(
    deviceLogin('https://api.test', {
      fetcher,
      sleep: async () => {},
      say: () => {},
      openUrl: () => {},
      save: () => {
        throw new Error('must not save');
      },
    }),
  ).rejects.toThrow(message);
  expect(calls.map((c) => c.url)).not.toContain('/api/cli-key');
});

test('--api and its old name --cloud take an optional base URL', async () => {
  const urls: string[] = [];
  vi.stubEnv('OPENSCREENSHOT_API_KEY', 'k');
  vi.stubGlobal('fetch', async (url: unknown) => {
    urls.push(String(url));
    return new Response(new Uint8Array([1]), { status: 200 });
  });
  const out = join(mkdtempSync(join(tmpdir(), 'oss-api-')), 'x.png');
  const shot = ['shot', 'https://1.1.1.1/'];
  expect(await runCli([...shot, '--api', '--out', out])).toBe(0);
  expect(await runCli([...shot, '--out', out, '--cloud'])).toBe(0);
  expect(await runCli([...shot, '--out', out, '--api', 'http://127.0.0.1:9/'])).toBe(0);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  expect(urls).toEqual([
    'https://api.openscreenshot.app/v1/screenshot',
    'https://api.openscreenshot.app/v1/screenshot',
    'http://127.0.0.1:9/v1/screenshot',
  ]);
});
