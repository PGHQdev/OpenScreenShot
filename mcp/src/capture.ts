import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { z } from 'zod';
import { prepareFullPage, screenshotFullPage, waitForContent } from './full-page.js';
import { chromeProxyArgs, startPinnedProxy, upstreamProxyFor } from './pinned-proxy.js';
import {
  assertCaptureRequest,
  assertCaptureUrl,
  chromeSandboxOff,
  CLI_POLICY,
  createAddressPin,
  explainChromeLaunchError,
  HttpCaptureUrl,
  type CapturePolicy,
} from './policy.js';
import { captureRedacted, hasRedaction, Redact } from './redact.js';

export const CaptureOptions = z.object({
  url: HttpCaptureUrl,
  output: z.string().optional(),
  fullPage: z.boolean().optional().default(false),
  width: z.number().int().min(200).max(3840).optional().default(1280),
  height: z.number().int().min(200).max(2160).optional().default(800),
  redact: Redact.optional(),
});
export type CaptureOptions = z.infer<typeof CaptureOptions>;

export interface CaptureLaunch {
  policy?: CapturePolicy;
  /** CLI `--no-sandbox`. The MCP tool cannot set this. */
  noSandbox?: boolean;
  env?: NodeJS.ProcessEnv;
}

// Common Chrome/Chromium/Edge locations per OS. puppeteer-core ships no browser,
// so we point it at whatever the user already has.
const PROBE: Record<string, string[]> = {
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ],
  linux: [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ],
  win32: [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ],
};

export function resolveChrome(env: NodeJS.ProcessEnv = process.env): string {
  if (env.CHROME_PATH) return env.CHROME_PATH;
  // OSS_TEST_NO_CHROME lets the unit test force the not-found path deterministically.
  const candidates = env.OSS_TEST_NO_CHROME ? [] : (PROBE[process.platform] ?? []);
  for (const p of candidates) if (existsSync(p)) return p;
  throw new Error('Chrome not found. Install Google Chrome, or set CHROME_PATH to its executable.');
}

export async function capture(opts: CaptureOptions, launch: CaptureLaunch = {}): Promise<Buffer> {
  const policy = launch.policy ?? CLI_POLICY;
  const env = launch.env ?? process.env;
  const pins = createAddressPin(policy);
  await assertCaptureUrl(opts.url, policy, pins.lookup);
  const sandboxReason = chromeSandboxOff(env, launch.noSandbox === true, policy.mode);
  if (sandboxReason) {
    process.stderr.write(
      `openscreenshot: Chrome's renderer sandbox is off (${sandboxReason}). Only capture pages you trust.\n`,
    );
  }
  const pageUrl = new URL(opts.url);
  // A socks or unparseable proxy must fail here, not silently connect directly.
  upstreamProxyFor(env, pageUrl.protocol === 'http:' ? 'http:' : 'https:', pageUrl.hostname);
  const proxy = await startPinnedProxy((host) => pins.addresses(host), { env });
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
  try {
    try {
      browser = await puppeteer.launch({
        executablePath: resolveChrome(env),
        headless: true,
        args: [...chromeProxyArgs(proxy.port), ...(sandboxReason ? ['--no-sandbox'] : [])],
      });
    } catch (err) {
      throw explainChromeLaunchError(err, !!sandboxReason);
    }
    const page = await browser.newPage();
    await page.setViewport({ width: opts.width, height: opts.height });
    let blocked: string | undefined;
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      void (async () => {
        const frame = request.frame();
        const navigation = request.isNavigationRequest() && !!frame && frame.parentFrame() === null;
        try {
          await assertCaptureRequest(request.url(), policy, navigation, pins.lookup);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (navigation) blocked = message;
          await request.abort('blockedbyclient').catch(() => {});
          return;
        }
        await request.continue().catch(() => {});
      })();
    });
    try {
      await page.goto(opts.url, { waitUntil: 'networkidle2', timeout: 30000 });
    } catch (err) {
      if (blocked) throw new Error(blocked, { cause: err });
      throw err;
    }
    await waitForContent(page);
    if (opts.fullPage) await prepareFullPage(page);
    if (hasRedaction(opts.redact))
      return await captureRedacted(page, opts.redact, opts.fullPage, opts.width);
    if (opts.fullPage) return await screenshotFullPage(page);
    return Buffer.from(await page.screenshot({ type: 'png' }));
  } finally {
    await browser?.close();
    await proxy.close();
  }
}
