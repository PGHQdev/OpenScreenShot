import { mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { writePrivateFile, readApiKey } from '../src/cli';
import {
  assertCaptureRequest,
  assertCaptureUrl,
  assertVerificationUrl,
  browserOpenCommand,
  chromeSandboxOff,
  CLI_POLICY,
  explainChromeLaunchError,
  mcpPolicy,
  resolveApi,
  type CapturePolicy,
} from '../src/policy';

const mcp: CapturePolicy = { mode: 'mcp', allowPrivate: false };
const mcpPrivate: CapturePolicy = { mode: 'mcp', allowPrivate: true };

test('http and https are the only capture schemes', async () => {
  await expect(assertCaptureUrl('file:///etc/passwd', CLI_POLICY)).rejects.toThrow(
    /http and https/,
  );
  await expect(assertCaptureUrl('javascript:alert(1)', CLI_POLICY)).rejects.toThrow(
    /http and https/,
  );
  await expect(assertCaptureUrl('data:text/html,hi', CLI_POLICY)).rejects.toThrow(/http and https/);
  await expect(
    assertCaptureUrl('https://user:pass@example.com', CLI_POLICY, async () => ['93.184.216.34']),
  ).rejects.toThrow(/credentials/);
});

test('CLI keeps loopback and private networks and still blocks metadata', async () => {
  await expect(assertCaptureUrl('http://127.0.0.1:8080/', CLI_POLICY)).resolves.toBeInstanceOf(URL);
  await expect(
    assertCaptureUrl('http://localhost/', CLI_POLICY, async () => ['127.0.0.1']),
  ).resolves.toBeInstanceOf(URL);
  await expect(assertCaptureUrl('http://10.1.2.3/', CLI_POLICY)).resolves.toBeInstanceOf(URL);
  await expect(assertCaptureUrl('http://192.168.1.1/', CLI_POLICY)).resolves.toBeInstanceOf(URL);
  await expect(
    assertCaptureUrl('http://169.254.169.254/latest/meta-data/', CLI_POLICY),
  ).rejects.toThrow(/metadata/);
  await expect(assertCaptureUrl('http://[fd00:ec2::254]/', CLI_POLICY)).rejects.toThrow(/metadata/);
  await expect(assertCaptureUrl('http://2130706433/', CLI_POLICY)).resolves.toMatchObject({
    hostname: '127.0.0.1',
  });
});

test('MCP blocks private destinations unless opted in, and metadata always', async () => {
  await expect(assertCaptureUrl('http://127.0.0.1/', mcp)).rejects.toThrow(/MCP mode/);
  await expect(
    assertCaptureUrl('http://localhost/admin', mcp, async () => ['::1']),
  ).rejects.toThrow(/MCP/);
  await expect(assertCaptureUrl('http://10.0.0.5/', mcp)).rejects.toThrow(/MCP mode/);
  await expect(assertCaptureUrl('http://[fe80::1]/', mcp)).rejects.toThrow(/MCP mode/);
  await expect(
    assertCaptureUrl('https://public.example/', mcp, async () => ['10.0.0.5']),
  ).rejects.toThrow(/MCP mode/);
  await expect(
    assertCaptureUrl('https://public.example/', mcp, async () => ['93.184.216.34']),
  ).resolves.toBeInstanceOf(URL);
  await expect(assertCaptureUrl('http://127.0.0.1/', mcpPrivate)).resolves.toBeInstanceOf(URL);
  await expect(assertCaptureUrl('http://169.254.169.254/', mcpPrivate)).rejects.toThrow(/metadata/);
  await expect(
    assertCaptureUrl('https://metadata.google.internal/', mcpPrivate, async () => ['8.8.8.8']),
  ).rejects.toThrow(/metadata/);
});

test('redirects and subresources cannot leave http(s) or the address policy', async () => {
  await expect(assertCaptureRequest('file:///etc/passwd', CLI_POLICY, true)).rejects.toThrow(
    /http/,
  );
  await expect(
    assertCaptureRequest('data:text/html,hi', CLI_POLICY, false),
  ).resolves.toBeUndefined();
  await expect(assertCaptureRequest('data:text/html,hi', CLI_POLICY, true)).rejects.toThrow(
    /data or blob/,
  );
  await expect(assertCaptureRequest('http://169.254.169.254/a', mcpPrivate, true)).rejects.toThrow(
    /metadata/,
  );
});

test('sandbox stays on unless opted in, root, or CLI in CI', () => {
  expect(chromeSandboxOff({})).toBeUndefined();
  expect(chromeSandboxOff({ OPENSCREENSHOT_NO_SANDBOX: '1' })).toMatch(/requested/);
  expect(chromeSandboxOff({}, true)).toMatch(/requested/);
  expect(chromeSandboxOff({ CI: 'true' }, false, 'cli')).toMatch(/CI/);
  expect(chromeSandboxOff({ CI: 'true' }, false, 'mcp')).toBeUndefined();
  expect(chromeSandboxOff({ CI: 'false' })).toBeUndefined();
  expect(mcpPolicy({ OPENSCREENSHOT_ALLOW_PRIVATE: 'yes' }).allowPrivate).toBe(true);
  expect(mcpPolicy({}).allowPrivate).toBe(false);
});

test('a sandbox launch failure names the explicit opt-out', () => {
  const wrapped = explainChromeLaunchError(new Error('No usable sandbox'), false);
  expect(wrapped.message).toMatch(/OPENSCREENSHOT_NO_SANDBOX=1/);
  expect(explainChromeLaunchError(new Error('No usable sandbox'), true).message).toBe(
    'No usable sandbox',
  );
});

test('sign-in links must stay on the sign-in origin', () => {
  const base = 'https://api.example';
  expect(assertVerificationUrl('https://api.example/device?user_code=ABCD', base)).toBe(
    'https://api.example/device?user_code=ABCD',
  );
  expect(() => assertVerificationUrl('https://evil.example/device', base)).toThrow(/not on/);
  expect(() => assertVerificationUrl('file:///tmp/x', base)).toThrow(/not on|not a valid|not http/);
  expect(() => assertVerificationUrl('https://api.example/\n', base)).toThrow(/control/);
});

test('windows opens a validated url without cmd.exe', () => {
  expect(browserOpenCommand('https://api.example/device', 'win32')).toEqual({
    command: 'explorer.exe',
    args: ['https://api.example/device'],
  });
  expect(browserOpenCommand('https://api.example/device', 'linux').command).toBe('xdg-open');
});

test('every openscreenshot.app host means the sign-in host and the API host', () => {
  const hosts = { app: 'https://openscreenshot.app', api: 'https://api.openscreenshot.app' };
  expect(resolveApi()).toEqual(hosts);
  expect(resolveApi('https://cloud.openscreenshot.app/old')).toEqual(hosts);
  expect(resolveApi('https://openscreenshot.app/api')).toEqual(hosts);
});

test('another API base is https, with http only on loopback', () => {
  const warnings: string[] = [];
  const local = 'http://127.0.0.1:8787';
  expect(resolveApi(`${local}/x`, () => {})).toEqual({ app: local, api: local });
  expect(resolveApi('https://api.test', (line) => warnings.push(line)).api).toBe(
    'https://api.test',
  );
  expect(warnings[0]).toMatch(/not an openscreenshot.app host/);
  expect(resolveApi('https://evilopenscreenshot.app', () => {}).api).toBe(
    'https://evilopenscreenshot.app',
  );
  expect(() => resolveApi('http://api.test', () => {})).toThrow(/https/);
  expect(() => resolveApi('file:///tmp', () => {})).toThrow(/https/);
});

test('stored keys are rewritten to mode 0600 and a symlink is replaced', () => {
  const dir = mkdtempSync(join(tmpdir(), 'oss-key-'));
  const target = join(dir, 'target');
  writeFileSync(target, 'original');
  const link = join(dir, 'link');
  symlinkSync(target, link);
  writePrivateFile(link, 'replacement');
  expect(readFileSync(target, 'utf8')).toBe('original');
  expect(statSync(link).isSymbolicLink()).toBe(false);
  expect(readFileSync(link, 'utf8')).toBe('replacement');
  expect(statSync(link).mode & 0o777).toBe(0o600);

  const loose = join(dir, 'loose');
  writeFileSync(loose, 'old', { mode: 0o644 });
  writePrivateFile(loose, 'updated');
  expect(statSync(loose).mode & 0o777).toBe(0o600);
  expect(readFileSync(loose, 'utf8')).toBe('updated');
});

test('command-line keys are warned and a key file is preferred', () => {
  const warnings: string[] = [];
  expect(readApiKey(['--key', 'osc_live_x'], (line) => warnings.push(line))).toBe('osc_live_x');
  expect(warnings[0]).toMatch(/process list/);
  const file = join(mkdtempSync(join(tmpdir(), 'oss-keyfile-')), 'key');
  writeFileSync(file, ' osc_from_file \n');
  expect(readApiKey(['--key-file', file], () => {})).toBe('osc_from_file');
  expect(() => readApiKey(['--key', 'a', '--key-file', file], () => {})).toThrow(/not both/);
});
