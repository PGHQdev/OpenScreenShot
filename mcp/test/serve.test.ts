import { expect, test, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../src/serve';

// API mode resolves the page name before the request. Pin a public address
// so this file does not depend on the machine's DNS.
vi.mock('node:dns/promises', () => ({
  lookup: async () => [{ address: '93.184.216.34', family: 4 }],
}));

test('server exposes capture_screenshot', async () => {
  const server = buildServer();
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toContain('capture_screenshot');
  await client.close();
});

// The second pair is what clients set up before 3.1.0 send.
test.each([
  ['api', 'OPENSCREENSHOT_API_URL'],
  ['cloud', 'OPENSCREENSHOT_CLOUD_URL'],
])('capture_screenshot with %s renders on OpenScreenShot API', async (input, variable) => {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubEnv('OPENSCREENSHOT_API_KEY', 'osc_test_k');
  vi.stubEnv(variable, 'https://api.test');
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 });
  });
  const server = buildServer();
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  const result = await client.callTool({
    name: 'capture_screenshot',
    arguments: { url: 'https://example.com', [input]: true, redact: { patterns: ['email'] } },
  });
  expect(result.isError).toBeFalsy();
  expect((result.content as { type: string; mimeType: string }[])[0]).toMatchObject({
    type: 'image',
    mimeType: 'image/png',
  });
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toBe('https://api.test/v1/screenshot');
  expect(requests[0].body).toMatchObject({
    url: 'https://example.com',
    format: 'png',
    redact: { patterns: ['email'] },
  });
  await client.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('capture_screenshot rejects file and loopback urls', async () => {
  vi.stubEnv('OPENSCREENSHOT_ALLOW_PRIVATE', '');
  const server = buildServer();
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  const fileUrl = await client.callTool({
    name: 'capture_screenshot',
    arguments: { url: 'file:///etc/passwd' },
  });
  const loopback = await client.callTool({
    name: 'capture_screenshot',
    arguments: { url: 'http://127.0.0.1/' },
  });
  expect(fileUrl.isError).toBe(true);
  expect(loopback.isError).toBe(true);
  await client.close();
  vi.unstubAllEnvs();
});
