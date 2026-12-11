import { connect, createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { CaptureUrlError } from './policy.js';

const HEADER_LIMIT = 65_536;
const CHUNK_LINE_LIMIT = 4_096;
const BODY_LIMIT = 32_000_000;
const CONNECT_TIMEOUT_MS = 10_000;
const IDLE_TIMEOUT_MS = 60_000;

export interface PinnedProxyOptions {
  /** Used for HTTP(S)_PROXY, ALL_PROXY, and NO_PROXY. Defaults to process.env. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Local forward proxy. Chrome is pointed at it with --proxy-server and does
 * not resolve names itself. Each request is connected to an address that
 * already passed the capture policy. A later DNS answer cannot move it.
 */
export async function startPinnedProxy(
  addresses: (hostname: string) => Promise<string[]>,
  options: PinnedProxyOptions = {},
): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const env = options.env ?? process.env;
  const sockets = new Set<Socket>();
  const track = (socket: Socket) => {
    sockets.add(socket);
    socket.setTimeout(IDLE_TIMEOUT_MS);
    socket.on('timeout', () => socket.destroy());
    socket.on('close', () => sockets.delete(socket));
  };
  const server = createServer((client) => {
    track(client);
    // A reset while we wait for DNS must not be an unhandled 'error' event.
    let remote: Socket | undefined;
    client.on('error', () => {
      client.destroy();
      remote?.destroy();
    });
    let buffer = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const end = buffer.indexOf('\r\n\r\n');
      if (end === -1) {
        if (buffer.length > HEADER_LIMIT) client.destroy();
        return;
      }
      client.pause();
      client.off('data', onData);
      const head = buffer.subarray(0, end).toString('latin1');
      const rest = buffer.subarray(end + 4);
      const [requestLine, ...headerLines] = head.split('\r\n');
      const [method, target, version = 'HTTP/1.1'] = requestLine.split(' ');
      if (!method || !target) {
        refuse(client, 400, 'Bad Request');
        return;
      }
      const run =
        method === 'CONNECT'
          ? tunnel(client, target, rest, addresses, env, (socket) => {
              remote = socket;
              track(socket);
            })
          : forwardHttp(
              client,
              method,
              target,
              version,
              headerLines,
              rest,
              addresses,
              env,
              (socket) => {
                remote = socket;
                track(socket);
              },
            );
      // connect() throws synchronously on a bad port. That must not escape a void call.
      void run.catch(() => {
        if (!client.destroyed) client.destroy();
      });
    };
    client.on('data', onData);
  });
  server.on('error', () => {});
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

/** Chrome args that send every host, including loopback, to the local proxy. */
export function chromeProxyArgs(port: number): string[] {
  return [`--proxy-server=http://127.0.0.1:${port}`, '--proxy-bypass-list=<-loopback>'];
}

export class UpstreamProxyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UpstreamProxyError';
  }
}

/**
 * The proxy Chrome should use for this destination, if the environment asks
 * for one. NO_PROXY skips it. `host:port` with no scheme is http. Any other
 * set value that is not http or https throws, so the capture does not connect
 * directly by mistake.
 */
export function upstreamProxyFor(
  env: NodeJS.ProcessEnv,
  protocol: 'http:' | 'https:',
  hostname: string,
): URL | undefined {
  if (bypassesProxy(env, hostname)) return undefined;
  const configured = configuredProxy(env, protocol);
  if (!configured) return undefined;
  return parseProxyUrl(configured.raw, configured.name);
}

function configuredProxy(
  env: NodeJS.ProcessEnv,
  protocol: 'http:' | 'https:',
): { raw: string; name: string } | undefined {
  const names =
    protocol === 'https:'
      ? (['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'] as const)
      : (['HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'] as const);
  for (const name of names) {
    const raw = env[name];
    if (raw?.trim()) return { raw, name };
  }
  return undefined;
}

function parseProxyUrl(raw: string, name: string): URL {
  const text = raw.trim();
  const scheme = text.includes('://') ? text.slice(0, text.indexOf('://')).toLowerCase() : '';
  if (scheme && scheme !== 'http' && scheme !== 'https') {
    throw new UpstreamProxyError(
      `${name} uses the ${scheme} scheme, which is not supported. Use http://host:port or https://host:port.`,
    );
  }
  let url: URL;
  try {
    url = new URL(scheme ? text : `http://${text}`);
  } catch {
    throw new UpstreamProxyError(
      `${name} is not a valid proxy URL. Use http://host:port or https://host:port.`,
    );
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !url.hostname ||
    !validPort(proxyPort(url))
  ) {
    throw new UpstreamProxyError(
      `${name} is not a valid proxy URL. Use http://host:port or https://host:port.`,
    );
  }
  return url;
}

function bypassesProxy(env: NodeJS.ProcessEnv, hostname: string): boolean {
  const raw = env.NO_PROXY ?? env.no_proxy;
  if (!raw) return false;
  const host = hostname.toLowerCase().replace(/\.$/, '');
  for (const part of raw.split(/[,\s]+/)) {
    if (!part) continue;
    if (part === '*') return true;
    const entry = part.toLowerCase().replace(/^\./, '').replace(/:\d+$/, '');
    if (host === entry || host.endsWith(`.${entry}`)) return true;
  }
  return false;
}

function proxyPort(url: URL): number {
  if (url.port) return Number(url.port);
  return url.protocol === 'https:' ? 443 : 80;
}

function proxyAuthorization(url: URL): string | undefined {
  if (!url.username && !url.password) return undefined;
  const token = Buffer.from(
    `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`,
  ).toString('base64');
  return `Basic ${token}`;
}

function validPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function splitHostPort(
  value: string,
  fallback: number,
): { host: string; port: number } | undefined {
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    if (end < 0) return undefined;
    const host = value.slice(1, end);
    const portText = value.slice(end + 1);
    return { host, port: portText.startsWith(':') ? Number(portText.slice(1)) : fallback };
  }
  const colon = value.lastIndexOf(':');
  if (colon < 0) return { host: value, port: fallback };
  return { host: value.slice(0, colon), port: Number(value.slice(colon + 1)) };
}

function refuse(client: Socket, status: number, reason: string): void {
  if (client.destroyed) return;
  client.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function readSome(socket: Socket): Promise<Buffer> {
  if (socket.destroyed) return Promise.reject(new Error('socket closed'));
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      cleanup();
      resolve(chunk);
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error('socket closed'));
    };
    const cleanup = () => {
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('close', onClose);
    };
    socket.on('data', onData);
    socket.on('error', onError);
    socket.on('close', onClose);
    socket.resume();
  });
}

async function readAtLeast(socket: Socket, buf: Buffer, n: number): Promise<Buffer> {
  while (buf.length < n) {
    if (buf.length > BODY_LIMIT) throw new Error('body too large');
    buf = Buffer.concat([buf, await readSome(socket)]);
  }
  return buf;
}

async function readChunked(socket: Socket, buf: Buffer): Promise<Buffer> {
  const parts: Buffer[] = [];
  let total = 0;
  for (;;) {
    let lineEnd = buf.indexOf('\r\n');
    while (lineEnd < 0) {
      if (buf.length > CHUNK_LINE_LIMIT) throw new Error('chunk header too long');
      buf = Buffer.concat([buf, await readSome(socket)]);
      lineEnd = buf.indexOf('\r\n');
    }
    if (lineEnd > CHUNK_LINE_LIMIT) throw new Error('chunk header too long');
    const size = Number.parseInt(buf.subarray(0, lineEnd).toString('latin1').split(';')[0], 16);
    if (!Number.isInteger(size) || size < 0) throw new Error('bad chunk');
    let rest = buf.subarray(lineEnd + 2);
    rest = await readAtLeast(socket, rest, size + 2);
    if (size === 0) return Buffer.concat(parts);
    total += size;
    if (total > BODY_LIMIT) throw new Error('body too large');
    parts.push(rest.subarray(0, size));
    buf = rest.subarray(size + 2);
  }
}

function headerValue(lines: string[], name: string): string | undefined {
  const prefix = `${name.toLowerCase()}:`;
  for (const line of lines) {
    if (line.toLowerCase().startsWith(prefix)) return line.slice(prefix.length).trim();
  }
  return undefined;
}

async function readBody(client: Socket, headerLines: string[], rest: Buffer): Promise<Buffer> {
  const encoding = headerValue(headerLines, 'transfer-encoding');
  if (encoding && /chunked/i.test(encoding)) return readChunked(client, rest);
  const length = headerValue(headerLines, 'content-length');
  if (length == null) return Buffer.alloc(0);
  const n = Number(length);
  if (!Number.isInteger(n) || n < 0 || n > BODY_LIMIT) throw new Error('bad length');
  if (n === 0) return Buffer.alloc(0);
  const all = await readAtLeast(client, rest, n);
  return all.subarray(0, n);
}

function connectOnce(
  host: string,
  port: number,
  tls = false,
  servername?: string,
): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = tls
      ? tlsConnect({ host, port, servername: servername ?? host })
      : connect({ host, port });
    const timer = setTimeout(() => {
      cleanup();
      socket.destroy();
      reject(new Error('connect timeout'));
    }, CONNECT_TIMEOUT_MS);
    const onError = (err: Error) => {
      cleanup();
      socket.destroy();
      reject(err);
    };
    const onReady = () => {
      cleanup();
      socket.on('error', () => socket.destroy());
      resolve(socket);
    };
    const cleanup = () => {
      clearTimeout(timer);
      socket.off('error', onError);
      socket.off('connect', onReady);
      socket.off('secureConnect', onReady);
    };
    socket.on('error', onError);
    socket.on(tls ? 'secureConnect' : 'connect', onReady);
  });
}

async function openUpstream(proxy: URL): Promise<Socket> {
  const tls = proxy.protocol === 'https:';
  return connectOnce(proxy.hostname, proxyPort(proxy), tls, proxy.hostname);
}

async function connectToAddress(
  ips: string[],
  port: number,
  upstream: URL | undefined,
  kind: 'http' | 'https',
  adopt: (socket: Socket) => void,
): Promise<{ socket: Socket; ip: string; early: Buffer }> {
  let last: unknown;
  for (const ip of ips) {
    let socket: Socket | undefined;
    try {
      socket = upstream ? await openUpstream(upstream) : await connectOnce(ip, port);
      adopt(socket);
      if (upstream && kind === 'https') {
        const early = await establishConnect(socket, upstream, ip, port);
        return { socket, ip, early };
      }
      return { socket, ip, early: Buffer.alloc(0) };
    } catch (err) {
      socket?.destroy();
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error('connect failed');
}

async function establishConnect(
  socket: Socket,
  proxy: URL,
  ip: string,
  port: number,
): Promise<Buffer> {
  const auth = proxyAuthorization(proxy);
  const host = ip.includes(':') ? `[${ip}]` : ip;
  socket.write(
    `CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth ? `Proxy-Authorization: ${auth}\r\n` : ''}Connection: close\r\n\r\n`,
  );
  const { status, rest } = await readHeaders(socket);
  if (status < 200 || status >= 300) {
    socket.destroy();
    throw new Error(`upstream proxy refused CONNECT (${status})`);
  }
  return rest;
}

async function readHeaders(socket: Socket): Promise<{ status: number; rest: Buffer }> {
  let buf = Buffer.alloc(0);
  while (buf.indexOf('\r\n\r\n') < 0) {
    if (buf.length > HEADER_LIMIT) throw new Error('headers too long');
    buf = Buffer.concat([buf, await readSome(socket)]);
  }
  const end = buf.indexOf('\r\n\r\n');
  const head = buf.subarray(0, end).toString('latin1');
  const status = Number(head.split(' ')[1]);
  if (!Number.isInteger(status)) throw new Error('bad upstream status');
  return { status, rest: buf.subarray(end + 4) };
}

async function tunnel(
  client: Socket,
  target: string,
  rest: Buffer,
  addresses: (hostname: string) => Promise<string[]>,
  env: NodeJS.ProcessEnv,
  adopt: (socket: Socket) => void,
): Promise<void> {
  const parsed = splitHostPort(target, 443);
  if (!parsed || !parsed.host || !validPort(parsed.port)) {
    refuse(client, 400, 'Bad Request');
    return;
  }
  let ips: string[];
  try {
    ips = await addresses(parsed.host);
  } catch (err) {
    refuseLookup(client, err);
    return;
  }
  if (client.destroyed) return;
  let upstream: URL | undefined;
  try {
    upstream = upstreamProxyFor(env, 'https:', parsed.host);
  } catch {
    refuse(client, 502, 'Bad Gateway');
    return;
  }
  let connected: { socket: Socket; early: Uint8Array };
  try {
    connected = await connectToAddress(ips, parsed.port, upstream, 'https', adopt);
  } catch {
    refuse(client, 502, 'Bad Gateway');
    return;
  }
  const remote = connected.socket;
  if (client.destroyed) {
    remote.destroy();
    return;
  }
  client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if (connected.early.length) client.write(connected.early);
  if (rest.length) remote.write(rest);
  client.pipe(remote);
  remote.pipe(client);
  linkClose(client, remote);
  client.resume();
}

async function forwardHttp(
  client: Socket,
  method: string,
  target: string,
  version: string,
  headerLines: string[],
  rest: Buffer,
  addresses: (hostname: string) => Promise<string[]>,
  env: NodeJS.ProcessEnv,
  adopt: (socket: Socket) => void,
): Promise<void> {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    refuse(client, 400, 'Bad Request');
    return;
  }
  if (url.protocol !== 'http:' || !validPort(url.port ? Number(url.port) : 80)) {
    refuse(client, 400, 'Bad Request');
    return;
  }
  const port = url.port ? Number(url.port) : 80;
  let body: Buffer;
  try {
    body = await readBody(client, headerLines, rest);
  } catch {
    refuse(client, 400, 'Bad Request');
    return;
  }
  let ips: string[];
  try {
    ips = await addresses(url.hostname);
  } catch (err) {
    refuseLookup(client, err);
    return;
  }
  if (client.destroyed) return;
  let upstream: URL | undefined;
  try {
    upstream = upstreamProxyFor(env, 'http:', url.hostname);
  } catch {
    refuse(client, 502, 'Bad Gateway');
    return;
  }
  let connected: { socket: Socket; ip: string };
  try {
    connected = await connectToAddress(ips, port, upstream, 'http', adopt);
  } catch {
    refuse(client, 502, 'Bad Gateway');
    return;
  }
  const remote = connected.socket;
  const ip = connected.ip;
  if (client.destroyed) {
    remote.destroy();
    return;
  }
  const path = upstream ? absoluteTarget(ip, port, url) : `${url.pathname}${url.search}` || '/';
  remote.write(
    `${method} ${path} ${version}\r\n${forwardHeaders(headerLines, url.host, body.length, upstream)}\r\n\r\n`,
  );
  if (body.length) remote.write(body);
  // One request per connection. Piping the client would send a later
  // keep-alive request, possibly for another host, to this server.
  remote.pipe(client);
  remote.on('end', () => client.end());
  linkClose(client, remote);
  client.resume();
}

function refuseLookup(client: Socket, err: unknown): void {
  if (err instanceof CaptureUrlError && err.status === 403) {
    refuse(client, 403, 'Forbidden');
    return;
  }
  refuse(client, 502, 'Bad Gateway');
}

/** An error or close on either side of a tunnel ends the other side. */
function linkClose(left: Socket, right: Socket): void {
  left.on('error', () => right.destroy());
  left.on('close', () => right.destroy());
  right.on('error', () => left.destroy());
  right.on('close', () => left.destroy());
}

function absoluteTarget(ip: string, port: number, url: URL): string {
  const host = ip.includes(':') ? `[${ip}]` : ip;
  const suffix = port === 80 ? '' : `:${port}`;
  return `http://${host}${suffix}${url.pathname}${url.search}`;
}

function forwardHeaders(
  lines: string[],
  host: string,
  bodyLength: number,
  upstream: URL | undefined,
): string {
  const kept = lines.filter((line) => {
    const name = line.split(':')[0]?.trim().toLowerCase();
    return (
      name &&
      name !== 'proxy-connection' &&
      name !== 'proxy-authorization' &&
      name !== 'connection' &&
      name !== 'keep-alive' &&
      name !== 'transfer-encoding' &&
      name !== 'te' &&
      name !== 'trailer' &&
      name !== 'upgrade' &&
      name !== 'host' &&
      name !== 'content-length'
    );
  });
  const auth = upstream ? proxyAuthorization(upstream) : undefined;
  return [
    `Host: ${host}`,
    `Content-Length: ${bodyLength}`,
    'Connection: close',
    ...(auth ? [`Proxy-Authorization: ${auth}`] : []),
    ...kept,
  ].join('\r\n');
}
