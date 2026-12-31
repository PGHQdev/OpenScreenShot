import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { z } from 'zod';

/**
 * Capture destinations.
 *
 * CLI mode still captures localhost and private networks, which the README
 * advertises. MCP mode does not, unless OPENSCREENSHOT_ALLOW_PRIVATE is set,
 * because an agent can be talked into fetching them. Cloud metadata ranges
 * are refused in both modes.
 */
export interface CapturePolicy {
  mode: 'cli' | 'mcp';
  allowPrivate: boolean;
}

export const CLI_POLICY: CapturePolicy = { mode: 'cli', allowPrivate: true };

export function mcpPolicy(env: NodeJS.ProcessEnv = process.env): CapturePolicy {
  return {
    mode: 'mcp',
    allowPrivate: /^(1|true|yes)$/i.test(env.OPENSCREENSHOT_ALLOW_PRIVATE ?? ''),
  };
}

export const HttpCaptureUrl = z
  .string()
  .url()
  .refine((value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === 'http:' || protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Only http and https URLs can be captured');

const METADATA_V4 = new BlockList();
METADATA_V4.addSubnet('169.254.0.0', 16, 'ipv4');
const METADATA_V6 = new BlockList();
METADATA_V6.addAddress('fd00:ec2::254', 'ipv6');

const NON_PUBLIC = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  NON_PUBLIC.addSubnet(address, prefix, 'ipv4');
}
NON_PUBLIC.addAddress('::', 'ipv6');
NON_PUBLIC.addAddress('::1', 'ipv6');
NON_PUBLIC.addSubnet('fc00::', 7, 'ipv6');
NON_PUBLIC.addSubnet('fe80::', 10, 'ipv6');
NON_PUBLIC.addSubnet('ff00::', 8, 'ipv6');

const METADATA_NAMES = new Set(['metadata.google.internal', 'metadata.goog']);

export class CaptureUrlError extends Error {
  /** 403 is a policy refusal. 502 is a lookup failure, not a decision to block the name. */
  readonly status: 403 | 502;
  constructor(message: string, status: 403 | 502 = 403) {
    super(message);
    this.name = 'CaptureUrlError';
    this.status = status;
  }
}

export type AddressLookup = (hostname: string) => Promise<string[]>;

export async function defaultLookup(hostname: string): Promise<string[]> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}

function bareHost(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function ipKind(address: string): 'ipv4' | 'ipv6' | 0 {
  const kind = isIP(address);
  return kind === 4 ? 'ipv4' : kind === 6 ? 'ipv6' : 0;
}

export function isMetadataAddress(address: string): boolean {
  const kind = ipKind(address);
  if (kind === 'ipv4') return METADATA_V4.check(address, 'ipv4');
  if (kind === 'ipv6')
    return METADATA_V4.check(address, 'ipv6') || METADATA_V6.check(address, 'ipv6');
  return false;
}

export function isNonPublicAddress(address: string): boolean {
  const kind = ipKind(address);
  if (!kind) return false;
  return NON_PUBLIC.check(address, kind);
}

function isLocalName(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local');
}

function isLoopbackHost(host: string): boolean {
  if (isLocalName(host) && !host.endsWith('.local')) return true;
  const kind = ipKind(host);
  if (kind === 'ipv4') return host.startsWith('127.');
  if (kind === 'ipv6')
    return NON_PUBLIC.check(host, 'ipv6') && (host === '::1' || host.startsWith('::ffff:7f'));
  return false;
}

function refusalForHost(host: string, policy: CapturePolicy): string | undefined {
  if (METADATA_NAMES.has(host)) return 'cloud metadata hosts are blocked';
  if (ipKind(host)) {
    if (isMetadataAddress(host)) return 'cloud metadata addresses are blocked';
    if (policy.mode === 'mcp' && !policy.allowPrivate && isNonPublicAddress(host)) {
      return 'private, loopback, and link-local addresses are blocked in MCP mode';
    }
    return undefined;
  }
  if (
    policy.mode === 'mcp' &&
    !policy.allowPrivate &&
    (isLocalName(host) || METADATA_NAMES.has(host))
  ) {
    return 'private and local hostnames are blocked in MCP mode';
  }
  return undefined;
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Accept a capture URL for this policy. Names are resolved and every address
 * is checked, so a public name that points at a metadata or (in MCP mode)
 * private address is refused too.
 */
export async function assertCaptureUrl(
  raw: string,
  policy: CapturePolicy,
  resolve: AddressLookup = defaultLookup,
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new CaptureUrlError('URL is not valid');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new CaptureUrlError(`Only http and https URLs can be captured (got ${url.protocol})`);
  }
  if (url.username || url.password) {
    throw new CaptureUrlError('URLs with embedded credentials are not allowed');
  }
  const host = bareHost(url.hostname);
  const refused = refusalForHost(host, policy);
  if (refused) throw new CaptureUrlError(refused);
  if (!ipKind(host)) {
    let addresses: string[];
    try {
      addresses = await withTimeout(resolve(host), 5_000);
    } catch {
      throw new CaptureUrlError(`could not resolve ${host}`, 502);
    }
    if (addresses.length === 0) throw new CaptureUrlError(`could not resolve ${host}`, 502);
    for (const address of addresses) {
      const addressRefused = refusalForHost(bareHost(address), policy);
      if (addressRefused) throw new CaptureUrlError(addressRefused);
    }
  }
  return url;
}

/** A request Chrome is about to make. Inline data and blob URLs are not fetches. */
export async function assertCaptureRequest(
  raw: string,
  policy: CapturePolicy,
  navigation: boolean,
  resolve?: AddressLookup,
): Promise<void> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new CaptureUrlError('URL is not valid');
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:') {
    if (navigation) throw new CaptureUrlError('navigation to a data or blob URL is blocked');
    return;
  }
  if (!navigation && url.protocol === 'about:' && url.href === 'about:blank') return;
  await assertCaptureUrl(raw, policy, resolve);
}

/**
 * Why the sandbox is off, or undefined when it stays on.
 * CI auto-disables only for the CLI. MCP mode keeps the sandbox in CI, because
 * the caller can be an agent following an untrusted page. Root still disables
 * it in both modes: Chrome refuses to sandbox as root.
 */
export function chromeSandboxOff(
  env: NodeJS.ProcessEnv,
  explicit = false,
  mode: 'cli' | 'mcp' = 'cli',
): string | undefined {
  if (explicit || /^(1|true|yes)$/i.test(env.OPENSCREENSHOT_NO_SANDBOX ?? '')) {
    return 'requested with --no-sandbox or OPENSCREENSHOT_NO_SANDBOX';
  }
  if (typeof process.getuid === 'function' && process.getuid() === 0) return 'running as root';
  if (mode === 'cli' && env.CI && env.CI !== '0' && env.CI !== 'false') return 'CI environment';
  return undefined;
}

/** Remember the first DNS answer for each host so a later lookup cannot rebind it. */
export function createAddressPin(policy: CapturePolicy, base: AddressLookup = defaultLookup) {
  const cache = new Map<string, Promise<string[]>>();
  const lookup: AddressLookup = (hostname) => {
    const host = bareHost(hostname);
    let pending = cache.get(host);
    if (!pending) {
      pending = ipKind(host) ? Promise.resolve([host]) : base(host);
      cache.set(host, pending);
      pending.catch(() => {
        if (cache.get(host) === pending) cache.delete(host);
      });
    }
    return pending;
  };
  async function addresses(hostname: string): Promise<string[]> {
    const host = bareHost(hostname);
    const probe = host.includes(':') ? `http://[${host}]/` : `http://${host}/`;
    await assertCaptureUrl(probe, policy, lookup);
    const list = await lookup(host);
    if (!list[0]) throw new CaptureUrlError(`could not resolve ${host}`, 502);
    return list;
  }
  async function address(hostname: string): Promise<string> {
    const list = await addresses(hostname);
    return list[0];
  }
  return { lookup, address, addresses };
}

export function explainChromeLaunchError(err: unknown, sandboxDisabled: boolean): Error {
  const message = err instanceof Error ? err.message : String(err);
  if (!sandboxDisabled && /sandbox/i.test(message)) {
    return new Error(
      `${message}\nThe renderer sandbox is on. If this machine cannot use it, pass --no-sandbox or set OPENSCREENSHOT_NO_SANDBOX=1.`,
      err instanceof Error ? { cause: err } : undefined,
    );
  }
  return err instanceof Error ? err : new Error(message);
}

export function browserOpenCommand(
  url: string,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[] } {
  if (platform === 'darwin') return { command: 'open', args: [url] };
  if (platform === 'win32') return { command: 'explorer.exe', args: [url] };
  return { command: 'xdg-open', args: [url] };
}

/** The device-flow link has to be https on the same origin as the sign-in host. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

export function assertVerificationUrl(link: string, base: string): string {
  if (hasControlCharacter(link)) {
    throw new Error('refusing to open a sign-in link that contains control characters');
  }
  let target: URL;
  let origin: URL;
  try {
    target = new URL(link);
    origin = new URL(base);
  } catch {
    throw new Error('refusing to open a sign-in link that is not a valid URL');
  }
  if (target.origin !== origin.origin) {
    throw new Error(`refusing to open a sign-in link that is not on ${origin.origin}`);
  }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    throw new Error('refusing to open a sign-in link that is not http or https');
  }
  return target.href;
}

const APP_ORIGIN = 'https://openscreenshot.app';
const API_ORIGIN = 'https://api.openscreenshot.app';

/**
 * Where to sign in and where to capture. OpenScreenShot has one host for each, and any of its
 * hosts, the old cloud. one included, means both. Another base URL serves both itself, such as
 * a local server. https is required, and http is only accepted for loopback.
 */
export function resolveApi(
  raw: string = API_ORIGIN,
  warn: (line: string) => void = (line) => process.stderr.write(line + '\n'),
): { app: string; api: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('API URL is not valid');
  }
  if (url.username || url.password) throw new Error('API URL must not include credentials');
  const host = bareHost(url.hostname);
  const loopback = isLoopbackHost(host);
  if (url.protocol === 'http:') {
    if (!loopback) throw new Error('API URL must use https (http is only allowed for localhost)');
  } else if (url.protocol !== 'https:') {
    throw new Error('API URL must use https');
  }
  if (host === 'openscreenshot.app' || host.endsWith('.openscreenshot.app')) {
    return { app: APP_ORIGIN, api: API_ORIGIN };
  }
  if (!loopback) warn(`warning: API host ${host} is not an openscreenshot.app host`);
  return { app: url.origin, api: url.origin };
}
