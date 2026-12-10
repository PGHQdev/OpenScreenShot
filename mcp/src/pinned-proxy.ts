import { connect, createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

/**
 * Local forward proxy. Chrome is pointed at it and does not resolve names
 * itself. Each hostname is connected to the first address that already passed
 * the capture policy, so a DNS rebind cannot change the destination.
 */
export async function startPinnedProxy(address: (hostname: string) => Promise<string>): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    sockets.add(client);
    client.on('close', () => sockets.delete(client));
    let buffer = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const end = buffer.indexOf('\r\n\r\n');
      if (end === -1) {
        if (buffer.length > 65_536) client.destroy();
        return;
      }
      client.off('data', onData);
      const head = buffer.subarray(0, end).toString('latin1');
      const rest = buffer.subarray(end + 4);
      const [requestLine, ...headerLines] = head.split('\r\n');
      const [method, target, version = 'HTTP/1.1'] = requestLine.split(' ');
      if (!method || !target) {
        client.end('HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n');
        return;
      }
      if (method === 'CONNECT') {
        const parsed = splitHostPort(target, 443);
        if (!parsed) {
          client.end('HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n');
          return;
        }
        void tunnel(client, parsed.host, parsed.port, rest, address);
        return;
      }
      void forwardHttp(client, method, target, version, headerLines, rest, address);
    };
    client.on('data', onData);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    close: () =>
      new Promise((resolve, reject) => {
        for (const socket of sockets) socket.destroy();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export function proxyPacUrl(port: number): string {
  return `data:application/x-ns-proxy-autoconfig,function FindProxyForURL(){return "PROXY 127.0.0.1:${port}";}`;
}

function splitHostPort(
  value: string,
  fallback: number,
): { host: string; port: number } | undefined {
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    if (end < 0) return undefined;
    const host = value.slice(1, end);
    const port = value.slice(end + 1);
    return { host, port: port.startsWith(':') ? Number(port.slice(1)) : fallback };
  }
  const colon = value.lastIndexOf(':');
  if (colon < 0) return { host: value, port: fallback };
  return { host: value.slice(0, colon), port: Number(value.slice(colon + 1)) };
}

function refuse(client: Socket, status: number, reason: string): void {
  client.end(`HTTP/1.1 ${status} ${reason}\r\nContent-Length: 0\r\n\r\n`);
}

async function tunnel(
  client: Socket,
  host: string,
  port: number,
  rest: Buffer,
  address: (hostname: string) => Promise<string>,
): Promise<void> {
  let ip: string;
  try {
    ip = await address(host);
  } catch {
    refuse(client, 403, 'Forbidden');
    return;
  }
  const remote = connect({ host: ip, port });
  remote.on('connect', () => {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (rest.length) remote.write(rest);
    client.pipe(remote);
    remote.pipe(client);
  });
  remote.on('error', () => client.destroy());
  client.on('error', () => remote.destroy());
}

async function forwardHttp(
  client: Socket,
  method: string,
  target: string,
  version: string,
  headerLines: string[],
  rest: Buffer,
  address: (hostname: string) => Promise<string>,
): Promise<void> {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    refuse(client, 400, 'Bad Request');
    return;
  }
  if (url.protocol !== 'http:') {
    refuse(client, 400, 'Bad Request');
    return;
  }
  let ip: string;
  try {
    ip = await address(url.hostname);
  } catch {
    refuse(client, 403, 'Forbidden');
    return;
  }
  const port = url.port ? Number(url.port) : 80;
  const remote = connect({ host: ip, port });
  const path = `${url.pathname}${url.search}` || '/';
  const headers = headerLines.filter(
    (line) => !/^(proxy-connection|proxy-authorization):/i.test(line),
  );
  remote.on('connect', () => {
    remote.write(`${method} ${path} ${version}\r\n${headers.join('\r\n')}\r\n\r\n`);
    if (rest.length) remote.write(rest);
    client.pipe(remote);
    remote.pipe(client);
  });
  remote.on('error', () => client.destroy());
  client.on('error', () => remote.destroy());
}
