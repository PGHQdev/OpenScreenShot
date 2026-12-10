import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { connect } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { startPinnedProxy } from '../src/pinned-proxy';
import {
  CLI_POLICY,
  createAddressPin,
  type AddressLookup,
  type CapturePolicy,
} from '../src/policy';

const mcp: CapturePolicy = { mode: 'mcp', allowPrivate: false };

let server: Server | undefined;
let proxy: { port: number; close: () => Promise<void> } | undefined;

afterEach(async () => {
  await proxy?.close();
  proxy = undefined;
  if (server) {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;
  }
});

function listen(): Promise<number> {
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('from-origin');
  });
  return new Promise((resolve) => {
    server!.listen(0, '127.0.0.1', () => resolve((server!.address() as AddressInfo).port));
  });
}

function proxyGet(port: number, url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: 'GET',
        path: url,
        headers: { host: new URL(url).host },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks).toString()));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

test('the proxy connects to the first allowed address and does not resolve again', async () => {
  const origin = await listen();
  let lookups = 0;
  const resolve: AddressLookup = async () => {
    lookups += 1;
    return ['127.0.0.1', '10.9.9.9'];
  };
  const pin = createAddressPin(mcp, resolve);
  // A public answer mixed with a private one is refused, before any connection.
  await expect(pin.address('rebind.test')).rejects.toThrow(/MCP mode/);
  expect(lookups).toBe(1);

  const clean: AddressLookup = async () => {
    lookups += 1;
    return ['127.0.0.1'];
  };
  const allowed = createAddressPin(CLI_POLICY, clean);
  proxy = await startPinnedProxy((host) => allowed.address(host));
  const body = await proxyGet(proxy.port, `http://pinned.test:${origin}/`);
  expect(body).toBe('from-origin');
  const again = await proxyGet(proxy.port, `http://pinned.test:${origin}/again`);
  expect(again).toBe('from-origin');
  expect(lookups).toBe(2);
});

test('the proxy refuses a metadata address', async () => {
  const pin = createAddressPin(CLI_POLICY, async () => ['169.254.169.254']);
  proxy = await startPinnedProxy((host) => pin.address(host));
  const status = await new Promise<number>((resolve, reject) => {
    const socket = connect(proxy!.port, '127.0.0.1', () => {
      socket.write('CONNECT 169.254.169.254:80 HTTP/1.1\r\nHost: 169.254.169.254:80\r\n\r\n');
    });
    socket.on('data', (chunk) => {
      resolve(Number(String(chunk).split(' ')[1]));
      socket.end();
    });
    socket.on('error', reject);
  });
  expect(status).toBe(403);
});
