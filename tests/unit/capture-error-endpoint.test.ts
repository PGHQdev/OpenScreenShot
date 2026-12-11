import { beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- plain JS Worker entry
import worker from '../../site-worker.js';

let bound: unknown[][];
let env: { FEEDBACK_DB: unknown; ASSETS: { fetch: ReturnType<typeof vi.fn> } };
let counter = 0;

beforeEach(() => {
  bound = [];
  env = {
    FEEDBACK_DB: {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => {
          bound.push([sql, ...args]);
          return { run: vi.fn(async () => ({ success: true })) };
        },
      }),
    },
    ASSETS: { fetch: vi.fn(() => Promise.resolve(new Response('asset'))) },
  };
});

const CHROME_ORIGIN = 'chrome-extension://hdabbojjccojlapnfjpdppcpfcnhgmdp';
const MOZ_ORIGIN = 'moz-extension://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function post(body: unknown, headers: Record<string, string> = {}) {
  counter++;
  return new Request('https://openscreenshot.app/api/capture-errors', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Origin: CHROME_ORIGIN,
      'CF-Connecting-IP': `198.51.100.${counter}`,
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/capture-errors', () => {
  it('inserts the bounded report fields and returns 201', async () => {
    const response = await worker.fetch(
      post({
        code: 'unknown',
        message: 'Capture failed unexpectedly.',
        detail: 'Cannot access contents of the page',
        version: '2.1.4',
        locale: 'en',
        url: 'https://example.com/page',
        title: 'Example',
        screenshot: 'must be ignored',
      }),
      env,
    );
    expect(response.status).toBe(201);
    expect(bound).toEqual([
      [
        'INSERT INTO capture_error_reports (code, message, detail, version, locale, url, title) VALUES (?, ?, ?, ?, ?, ?, ?)',
        'unknown',
        'Capture failed unexpectedly.',
        'Cannot access contents of the page',
        '2.1.4',
        'en',
        'https://example.com/page',
        'Example',
      ],
    ]);
  });

  it('rejects malformed or empty reports without writing', async () => {
    expect((await worker.fetch(post({ message: '' }), env)).status).toBe(400);
    expect((await worker.fetch(post('not-json'), env)).status).toBe(400);
    expect(bound).toEqual([]);
  });

  it('caps fields, strips the query, and rejects an untrusted origin', async () => {
    await worker.fetch(
      post({
        message: 'x'.repeat(5000),
        detail: 'y'.repeat(5000),
        url: `https://example.com/${'z'.repeat(3000)}?token=secret#frag`,
        title: 'q'.repeat(900),
      }),
      env,
    );
    expect((bound[0]?.[2] as string).length).toBe(4000);
    expect((bound[0]?.[3] as string).length).toBe(4000);
    expect((bound[0]?.[6] as string).length).toBe(2000);
    expect(bound[0]?.[6] as string).not.toContain('token');
    expect(bound[0]?.[6] as string).not.toContain('#');
    expect((bound[0]?.[7] as string).length).toBe(500);
    const rejected = await worker.fetch(
      post({ message: 'nope' }, { Origin: 'https://evil.test' }),
      env,
    );
    expect(rejected.status).toBe(403);
    const otherChrome = await worker.fetch(
      post({ message: 'nope' }, { Origin: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
      env,
    );
    expect(otherChrome.status).toBe(403);
  });

  it('accepts the published extension origins, rate limits, and rejects a missing origin', async () => {
    expect((await worker.fetch(post({ message: 'ok' }, { Origin: MOZ_ORIGIN }), env)).status).toBe(
      201,
    );
    expect(
      (await worker.fetch(post({ message: 'ok' }, { Origin: 'moz-extension://extension-id' }), env))
        .status,
    ).toBe(403);
    const ip = '198.51.100.200';
    for (let i = 0; i < 5; i++) {
      expect(
        (await worker.fetch(post({ message: 'ok' }, { 'CF-Connecting-IP': ip }), env)).status,
      ).toBe(201);
    }
    expect(
      (await worker.fetch(post({ message: 'ok' }, { 'CF-Connecting-IP': ip }), env)).status,
    ).toBe(429);
    expect(
      (await worker.fetch(new Request('https://openscreenshot.app/api/capture-errors'), env))
        .status,
    ).toBe(403);
    expect(
      (
        await worker.fetch(
          new Request('https://openscreenshot.app/api/capture-errors', {
            method: 'GET',
            headers: { Origin: CHROME_ORIGIN },
          }),
          env,
        )
      ).status,
    ).toBe(405);
  });
});
