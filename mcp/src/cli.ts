import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  fchmodSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { capture, CaptureOptions } from './capture.js';
import {
  assertCaptureUrl,
  assertVerificationUrl,
  browserOpenCommand,
  CLI_POLICY,
  resolveApi,
  type CapturePolicy,
} from './policy.js';
import { hasRedaction } from './redact.js';
import { VERSION } from './version.js';

const USAGE =
  'usage: openscreenshot shot <url> [--out file|-] [--full] [--width n] [--height n]\n' +
  '         [--redact selector]... [--redact-pattern email|phone|secret]... [--redact-rect x,y,w,h]...\n' +
  '         [--api [base-url]] [--key osc_live_…] [--key-file path] [--format png|jpeg|webp|pdf|html|markdown]\n' +
  '         [--no-sandbox]\n' +
  '         --api renders on OpenScreenShot API instead of local Chrome. --cloud is its old name.\n' +
  '         Auth order: --key or --key-file, OPENSCREENSHOT_API_KEY, key stored by `auth login`.\n' +
  '         --key is discouraged: it is visible to other local users. Prefer the env var,\n' +
  '         --key-file, or --key - to read the key from stdin.\n' +
  '         Base URL: --api <url> or OPENSCREENSHOT_API_URL\n' +
  '         (default https://api.openscreenshot.app). https is required except for localhost.\n' +
  '       openscreenshot auth login [--api <url>]\n' +
  '         Shows a code and opens the browser to approve it, then stores an API key\n' +
  '         at ~/.openscreenshot.json.\n' +
  '       openscreenshot auth logout   removes the stored key.\n' +
  '       openscreenshot serve   MCP server over stdio; also the default with no arguments on a pipe\n';

const CONFIG = join(homedir(), '.openscreenshot.json');

function storedKey(): string | undefined {
  try {
    return (JSON.parse(readFileSync(CONFIG, 'utf8')) as { key?: string }).key;
  } catch {
    return undefined;
  }
}

const CLIENT_ID = 'openscreenshot-cli';
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

export interface LoginDeps {
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  openUrl?: (url: string) => void;
  say?: (line: string) => void;
  save?: (key: string) => void;
}

/**
 * Replace `path` with `contents` without following a symlink and without leaving
 * a window where the file is world-readable. `mode` on writeFile only applies
 * when the file is created, so a pre-existing loose file would otherwise keep
 * its mode.
 */
export function writePrivateFile(path: string, contents: string): void {
  const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.${Date.now()}.tmp`);
  const fd = openSync(tmp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
  try {
    writeSync(fd, contents);
    if (process.platform !== 'win32') fchmodSync(fd, 0o600);
  } catch (err) {
    closeSync(fd);
    try {
      unlinkSync(tmp);
    } catch {
      /* already gone */
    }
    throw err;
  }
  closeSync(fd);
  try {
    renameSync(tmp, path);
  } catch (err) {
    try {
      unlinkSync(tmp);
    } catch {
      /* already gone */
    }
    throw err;
  }
  if (process.platform !== 'win32') {
    chmodSync(path, 0o600);
    return;
  }
  const user = process.env.USERNAME;
  if (!user) return;
  spawnSync('icacls', [path, '/inheritance:r', '/grant:r', `${user}:(R,W)`], { stdio: 'ignore' });
}

function saveKey(key: string): void {
  writePrivateFile(CONFIG, JSON.stringify({ key, created_at: Date.now() }, null, 2) + '\n');
}

/** Print only a short alphanumeric code. Server text is not echoed raw. */
function displayUserCode(raw: string): string {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9-]{4,16}$/.test(raw)) {
    throw new Error('sign-in code from the server was not usable');
  }
  const compact = raw.replace(/-/g, '');
  return compact.length === 8 ? compact.replace(/^(.{4})(.{4})$/, '$1-$2') : compact;
}

function openInBrowser(url: string): void {
  const { command, args } = browserOpenCommand(url);
  try {
    spawn(command, args, { detached: true, stdio: 'ignore' })
      .on('error', () => {})
      .unref();
  } catch {
    // The printed link still works.
  }
}

/**
 * `auth login`: the device authorization grant (RFC 8628). The user approves the shown
 * code in the browser, where they sign in; the CLI never asks for an email or a password.
 * Returns the minted API key.
 */
export async function deviceLogin(base: string, deps: LoginDeps = {}): Promise<string> {
  const fetcher = deps.fetcher ?? fetch;
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const say = deps.say ?? ((line) => process.stdout.write(line + '\n'));
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetcher(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const start = await post('/api/auth/device/code', { client_id: CLIENT_ID });
  if (!start.ok) throw new Error(`could not start sign-in (${start.status})`);
  const grant = (await start.json()) as {
    device_code: string;
    user_code: string;
    verification_uri: string;
    verification_uri_complete?: string;
    expires_in: number;
    interval?: number;
  };
  const code = displayUserCode(grant.user_code);
  const link = grant.verification_uri_complete ?? grant.verification_uri;
  let safeLink: string;
  try {
    safeLink = assertVerificationUrl(link, base);
  } catch (err) {
    say('Refusing to open the sign-in link from the server.');
    throw err;
  }
  say(`Your code: ${code}`);
  say(`Approve it at ${safeLink}`);
  (deps.openUrl ?? openInBrowser)(safeLink);

  let interval = (grant.interval ?? 5) * 1000;
  const deadline = Date.now() + grant.expires_in * 1000;
  let token: string | undefined;
  while (!token) {
    if (Date.now() > deadline)
      throw new Error('the code expired; run `openscreenshot auth login` again');
    await sleep(interval);
    const res = await post('/api/auth/device/token', {
      grant_type: DEVICE_GRANT,
      device_code: grant.device_code,
      client_id: CLIENT_ID,
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
    if (res.ok && body.access_token) token = body.access_token;
    else if (body.error === 'slow_down') interval += 5000;
    else if (body.error === 'access_denied')
      throw new Error('the request was denied in the browser');
    else if (body.error === 'expired_token')
      throw new Error('the code expired; run `openscreenshot auth login` again');
    else if (body.error !== 'authorization_pending')
      throw new Error(`sign-in failed (${body.error ?? res.status})`);
  }

  const mint = await post(
    '/api/cli-key',
    { name: 'openscreenshot cli' },
    { authorization: `Bearer ${token}` },
  );
  if (!mint.ok) throw new Error(`could not mint key (${mint.status})`);
  const { key } = (await mint.json()) as { key: string };
  (deps.save ?? saveKey)(key);
  return key;
}

const FORMATS = new Set(['png', 'jpeg', 'webp', 'pdf', 'html', 'markdown']);
const EXT: Record<string, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  pdf: 'pdf',
  html: 'html',
  markdown: 'md',
};

/** Render on OpenScreenShot API. Returns the artifact bytes. */
export async function captureApi(
  args: CaptureOptions & { format?: string; apiKey?: string; apiUrl?: string },
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch,
  stored: () => string | undefined = storedKey,
  policy: CapturePolicy = CLI_POLICY,
): Promise<Buffer> {
  const key = args.apiKey ?? env.OPENSCREENSHOT_API_KEY ?? stored();
  if (!key)
    throw new Error(
      '--api needs an API key: --key, OPENSCREENSHOT_API_KEY, or `openscreenshot auth login`.',
    );
  await assertCaptureUrl(args.url, policy);
  const { api } = resolveApi(args.apiUrl ?? envUrl(env));
  const format = FORMATS.has(args.format ?? '') ? args.format! : 'png';
  const res = await fetcher(`${api}/v1/screenshot`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      'user-agent': `openscreenshot-cli/${VERSION}`,
    },
    body: JSON.stringify({
      url: args.url,
      format,
      viewport_width: args.width,
      viewport_height: args.height,
      full_page: args.fullPage,
      // The server draws the same black boxes and fails the same way when a target is missed.
      ...(hasRedaction(args.redact) ? { redact: args.redact } : {}),
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    let detail = `${res.status}`;
    try {
      const p = (await res.json()) as { error?: { code?: string; message?: string } };
      detail = p.error?.message ?? p.error?.code ?? detail;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(`API capture failed: ${detail}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

function defaultOut(format: string | undefined): string {
  return `screenshot.${EXT[format ?? 'png'] ?? 'png'}`;
}

// MCP clients start the server over piped stdio with no arguments. A terminal with
// no arguments gets the usage instead of a process that waits for JSON-RPC.
export function isServerInvocation(argv: string[], stdinIsTTY: boolean | undefined): boolean {
  return argv[0] === 'serve' || (argv.length === 0 && !stdinIsTTY);
}

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

/** The base URL after `--api`, which can also stand alone. `--cloud` is its name before 3.1.0. */
function apiFlag(argv: string[]): string | undefined {
  const value = flag(argv, 'api') ?? flag(argv, 'cloud');
  return value?.startsWith('--') ? undefined : value;
}

/** OPENSCREENSHOT_CLOUD_URL is the name before 3.1.0. */
function envUrl(env: NodeJS.ProcessEnv): string | undefined {
  return env.OPENSCREENSHOT_API_URL ?? env.OPENSCREENSHOT_CLOUD_URL;
}

function flags(argv: string[], name: string): string[] {
  return argv.flatMap((a, i) => (a === `--${name}` && i + 1 < argv.length ? [argv[i + 1]] : []));
}

/** `--key` is kept for existing scripts. The env var and `--key-file` do not show up in `ps`. */
export function readApiKey(
  argv: string[],
  warn: (line: string) => void = (line) => process.stderr.write(line + '\n'),
): string | undefined {
  const file = flag(argv, 'key-file');
  const key = flag(argv, 'key');
  if (file && key) throw new Error('pass --key or --key-file, not both');
  if (file) return readFileSync(file, 'utf8').trim();
  if (key === '-') return readFileSync(0, 'utf8').trim();
  if (key && !key.startsWith('--')) {
    warn(
      'warning: --key puts the API key in the process list and shell history. Prefer OPENSCREENSHOT_API_KEY or --key-file.',
    );
    return key;
  }
  return undefined;
}

export async function runCli(argv: string[]): Promise<number> {
  const [cmd, url] = argv;
  if (cmd === 'auth') {
    const sub = argv[1];
    let base: string;
    try {
      base = resolveApi(apiFlag(argv) ?? envUrl(process.env)).app;
    } catch (err) {
      process.stderr.write('auth failed: ' + String(err) + '\n');
      return 1;
    }
    try {
      if (sub === 'login') {
        await deviceLogin(base);
        process.stdout.write('Signed in — API key stored at ~/.openscreenshot.json\n');
        return 0;
      }
      if (sub === 'logout') {
        if (existsSync(CONFIG)) unlinkSync(CONFIG);
        process.stdout.write('Signed out — stored key removed.\n');
        return 0;
      }
      process.stderr.write(USAGE);
      return 2;
    } catch (err) {
      process.stderr.write('auth failed: ' + String(err) + '\n');
      return 1;
    }
  }
  if (cmd !== 'shot' || !url) {
    process.stderr.write(USAGE);
    return 2;
  }
  const api = argv.includes('--api') || argv.includes('--cloud');
  const parsed = CaptureOptions.safeParse({
    url,
    fullPage: argv.includes('--full'),
    width: flag(argv, 'width') ? Number(flag(argv, 'width')) : undefined,
    height: flag(argv, 'height') ? Number(flag(argv, 'height')) : undefined,
    redact: {
      selectors: flags(argv, 'redact'),
      patterns: flags(argv, 'redact-pattern').flatMap((p) => p.split(',')),
      rects: flags(argv, 'redact-rect').map((r) => {
        const [x, y, width, height] = r.split(',').map(Number);
        return { x, y, width, height };
      }),
    },
  });
  if (!parsed.success) {
    process.stderr.write(
      'invalid arguments: ' + parsed.error.issues.map((i) => i.message).join('; ') + '\n',
    );
    return 2;
  }
  let apiKey: string | undefined;
  try {
    apiKey = readApiKey(argv);
  } catch (err) {
    process.stderr.write(String(err instanceof Error ? err.message : err) + '\n');
    return 2;
  }
  try {
    const bytes = api
      ? await captureApi({
          ...parsed.data,
          format: flag(argv, 'format'),
          apiKey,
          apiUrl: apiFlag(argv),
        })
      : await capture(parsed.data, { noSandbox: argv.includes('--no-sandbox') });
    const out = flag(argv, 'out') ?? defaultOut(api ? flag(argv, 'format') : 'png');
    if (out === '-') process.stdout.write(bytes);
    else writeFileSync(out, bytes);
    return 0;
  } catch (err) {
    process.stderr.write('capture failed: ' + String(err) + '\n');
    return 1;
  }
}
