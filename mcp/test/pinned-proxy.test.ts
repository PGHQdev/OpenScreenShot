import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { connect } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { chromeProxyArgs, startPinnedProxy, upstreamProxyFor } from '../src/pinned-proxy';
import {
  CLI_POLICY,
  createAddressPin,
  type AddressLookup,
  type CapturePolicy,
} from '../src/policy';

const mcp: CapturePolicy = { mode: 'mcp', allowPrivate: false };

let server: Server | undefined;
const extras: Server[] = [];
let proxy: { port: number; close: () => Promise<void> } | undefined;

afterEach(async () => {
  await proxy?.close();
  proxy = undefined;
  const open = [server, ...extras].filter((item): item is Server => !!item);
  server = undefined;
  extras.length = 0;
  await Promise.all(
    open.map((item) => new Promise<void>((resolve) => item.close(() => resolve()))),
  );
});

function listenTo(
  handler: (
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
  ) => void,
): Promise<number> {
  const extra = createServer(handler);
  extras.push(extra);
  return new Promise((resolve) => {
    extra.listen(0, '127.0.0.1', () => resolve((extra.address() as AddressInfo).port));
  });
}

function connectStatus(port: number, payload: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(payload));
    socket.on('data', (chunk) => {
      resolve(Number(String(chunk).split(' ')[1]));
      socket.end();
    });
    socket.on('error', reject);
  });
}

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
  proxy = await startPinnedProxy((host) => allowed.addresses(host));
  const body = await proxyGet(proxy.port, `http://pinned.test:${origin}/`);
  expect(body).toBe('from-origin');
  const again = await proxyGet(proxy.port, `http://pinned.test:${origin}/again`);
  expect(again).toBe('from-origin');
  expect(lookups).toBe(2);
});

test('the proxy refuses a metadata address', async () => {
  const pin = createAddressPin(CLI_POLICY, async () => ['169.254.169.254']);
  proxy = await startPinnedProxy((host) => pin.addresses(host));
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

test('chrome is given a fixed proxy server that includes loopback', () => {
  expect(chromeProxyArgs(9)).toEqual([
    '--proxy-server=http://127.0.0.1:9',
    '--proxy-bypass-list=<-loopback>',
  ]);
});

test('a keep-alive connection cannot send a second host to the first server', async () => {
  const hits = { a: 0, b: 0 };
  const originA = await listenTo((req, res) => {
    hits.a += 1;
    expect(req.headers.host).toMatch(/^a\.test:/);
    res.end('from-a');
  });
  const originB = await listenTo((_req, res) => {
    hits.b += 1;
    res.end('from-b');
  });
  const seen: string[] = [];
  proxy = await startPinnedProxy(async (host) => {
    seen.push(host);
    return ['127.0.0.1'];
  });
  const body = await new Promise<string>((resolve, reject) => {
    const socket = connect(proxy!.port, '127.0.0.1', () => {
      socket.write(
        `GET http://a.test:${originA}/ HTTP/1.1\r\nHost: a.test:${originA}\r\n\r\n` +
          `GET http://b.test:${originB}/ HTTP/1.1\r\nHost: b.test:${originB}\r\n\r\n`,
      );
    });
    const chunks: Buffer[] = [];
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', () => resolve(Buffer.concat(chunks).toString()));
    socket.on('error', reject);
  });
  expect(body).toContain('from-a');
  expect(body).not.toContain('from-b');
  expect(hits).toEqual({ a: 1, b: 0 });
  expect(seen).toEqual(['a.test']);
});

test('a POST body that arrives after the headers is forwarded', async () => {
  let posted = '';
  const origin = await listenTo((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      posted = Buffer.concat(chunks).toString();
      res.end('stored');
    });
  });
  proxy = await startPinnedProxy(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    return ['127.0.0.1'];
  });
  const body = await new Promise<string>((resolve, reject) => {
    const socket = connect(proxy!.port, '127.0.0.1', () => {
      socket.write(
        `POST http://pinned.test:${origin}/submit HTTP/1.1\r\nHost: pinned.test:${origin}\r\nContent-Length: 5\r\n\r\n`,
      );
      setTimeout(() => socket.write('hello'), 15);
    });
    const chunks: Buffer[] = [];
    socket.on('data', (chunk) => chunks.push(chunk));
    socket.on('end', () => resolve(Buffer.concat(chunks).toString()));
    socket.on('error', reject);
  });
  expect(posted).toBe('hello');
  expect(body).toContain('stored');
});

test('a client reset during lookup does not crash the proxy', async () => {
  const failures: unknown[] = [];
  const onRejection = (err: unknown) => failures.push(err);
  process.on('unhandledRejection', onRejection);
  proxy = await startPinnedProxy(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    return ['127.0.0.1'];
  });
  await new Promise<void>((resolve) => {
    const socket = connect(proxy!.port, '127.0.0.1', () => {
      socket.write('CONNECT slow.test:443 HTTP/1.1\r\nHost: slow.test:443\r\n\r\n');
      socket.destroy();
    });
    socket.on('error', () => {});
    setTimeout(resolve, 100);
  });
  const origin = await listen();
  const ok = await proxyGet(proxy.port, `http://pinned.test:${origin}/`);
  expect(ok).toBe('from-origin');
  process.off('unhandledRejection', onRejection);
  expect(failures).toEqual([]);
});

test('MCP mode refuses a CONNECT to loopback', async () => {
  const pin = createAddressPin(mcp, async () => ['127.0.0.1']);
  proxy = await startPinnedProxy((host) => pin.addresses(host));
  const status = await connectStatus(
    proxy.port,
    'CONNECT localhost:443 HTTP/1.1\r\nHost: localhost:443\r\n\r\n',
  );
  expect(status).toBe(403);
});

test('an invalid port is rejected instead of throwing', async () => {
  proxy = await startPinnedProxy(async () => ['127.0.0.1']);
  const status = await connectStatus(
    proxy.port,
    'CONNECT example.com:99999 HTTP/1.1\r\nHost: example.com:99999\r\n\r\n',
  );
  expect(status).toBe(400);
});

test('the next allowed address is used when the first one fails', async () => {
  const origin = await listen();
  proxy = await startPinnedProxy(async () => ['::1', '127.0.0.1']);
  const body = await proxyGet(proxy.port, `http://pinned.test:${origin}/`);
  expect(body).toBe('from-origin');
});

test('an upstream proxy receives the pinned address, and NO_PROXY skips it', async () => {
  const seen: string[] = [];
  const upstream = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.end('via-upstream');
  });
  const upstreamPort = await new Promise<number>((resolve) => {
    upstream.listen(0, '127.0.0.1', () => resolve((upstream.address() as AddressInfo).port));
  });
  try {
    const origin = await listen();
    proxy = await startPinnedProxy(async () => ['127.0.0.1'], {
      env: { HTTP_PROXY: `http://127.0.0.1:${upstreamPort}`, NO_PROXY: 'direct.test' },
    });
    const proxied = await proxyGet(proxy.port, `http://pinned.test:${origin}/item`);
    expect(proxied).toBe('via-upstream');
    expect(seen).toEqual([`GET http://127.0.0.1:${origin}/item`]);
    seen.length = 0;
    const direct = await proxyGet(proxy.port, `http://direct.test:${origin}/`);
    expect(direct).toBe('from-origin');
    expect(seen).toEqual([]);
  } finally {
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  }
});

test('HTTPS_PROXY is used for CONNECT and still checks the address', async () => {
  const origin = await listen();
  const seen: string[] = [];
  const upstream = createServer();
  upstream.on('connect', (req, socket) => {
    seen.push(req.url ?? '');
    const remote = connect(origin, '127.0.0.1', () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      remote.pipe(socket);
      socket.pipe(remote);
    });
  });
  const upstreamPort = await new Promise<number>((resolve) => {
    upstream.listen(0, '127.0.0.1', () => resolve((upstream.address() as AddressInfo).port));
  });
  try {
    const pin = createAddressPin(CLI_POLICY, async () => ['127.0.0.1']);
    proxy = await startPinnedProxy((host) => pin.addresses(host), {
      env: { HTTPS_PROXY: `http://user:secret@127.0.0.1:${upstreamPort}` },
    });
    const tunneled = await new Promise<string>((resolve, reject) => {
      const socket = connect(proxy!.port, '127.0.0.1', () => {
        socket.write(
          `CONNECT public.test:${origin} HTTP/1.1\r\nHost: public.test:${origin}\r\n\r\n`,
        );
      });
      let buf = '';
      let sent = false;
      socket.on('data', (chunk) => {
        buf += String(chunk);
        if (!sent && buf.includes('Connection Established')) {
          sent = true;
          socket.write(
            `GET / HTTP/1.1\r\nHost: public.test:${origin}\r\nConnection: close\r\n\r\n`,
          );
        }
        if (buf.includes('from-origin')) {
          socket.end();
          resolve(buf);
        }
      });
      socket.on('error', reject);
    });
    expect(tunneled).toContain('from-origin');
    expect(seen).toEqual([`127.0.0.1:${origin}`]);
  } finally {
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  }
});

test('upstream proxy selection honours NO_PROXY and ignores other schemes', () => {
  expect(
    upstreamProxyFor({ HTTP_PROXY: 'http://proxy.test:8080' }, 'http:', 'example.com')?.host,
  ).toBe('proxy.test:8080');
  expect(
    upstreamProxyFor(
      { HTTP_PROXY: 'http://proxy.test:8080', NO_PROXY: '.test' },
      'http:',
      'a.test',
    ),
  ).toBe(undefined);
  expect(
    upstreamProxyFor({ HTTPS_PROXY: 'socks5://proxy.test:1080' }, 'https:', 'example.com'),
  ).toBe(undefined);
});
