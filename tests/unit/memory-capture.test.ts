import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Listener = (
  message: unknown,
  sender: { id: string },
  respond: (reply: unknown) => void,
) => boolean;
type Page = typeof import('../../src/shared/memory-capture');

let listeners: { page: number; fn: Listener }[];
let current: number;
let sender: string;

/** Each import is a new extension page: a message reaches every page but its own. */
async function openPage(page: number): Promise<Page> {
  vi.resetModules();
  const send = async (message: unknown) => {
    const others = listeners.filter((l) => l.page !== page);
    if (others.length === 0) throw new Error('Receiving end does not exist.');
    let reply: unknown;
    for (const { fn } of others) fn(message, { id: sender }, (r) => (reply ??= r));
    return reply;
  };
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'ours',
      sendMessage: send,
      onMessage: { addListener: (fn: Listener) => listeners.push({ page: current, fn }) },
    },
  });
  const api = await import('../../src/shared/memory-capture');
  const chromeOfPage = chrome;
  return Object.fromEntries(
    Object.entries(api).map(([name, fn]) => [
      name,
      (...args: never[]) => {
        current = page;
        vi.stubGlobal('chrome', chromeOfPage);
        return (fn as (...a: never[]) => unknown)(...args);
      },
    ]),
  ) as unknown as Page;
}

const capture = (size: number) => ({
  id: 'a',
  dataUrl: 'abcdefg'.repeat(Math.ceil(size / 7)),
  width: 10,
  height: 20,
  mode: 'full-page' as const,
  title: 'Page',
  capturedAt: 1,
  ephemeral: true,
});

beforeEach(() => {
  listeners = [];
  sender = 'ours';
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('hands a capture larger than one message from page to page', async () => {
  const big = capture(40 * 1024 * 1024);
  const worker = await openPage(1);
  const dialog = await openPage(2);
  const editor = await openPage(3);
  worker.holdCapture(big);
  expect((await dialog.fetchHeldCapture('a'))?.dataUrl === big.dataUrl).toBe(true);

  // The browser stops the worker; the dialog still has its copy.
  listeners = listeners.filter((l) => l.page !== 1);
  let closed = false;
  const taken = dialog.whenTaken('a').then(() => (closed = true));
  await Promise.resolve();
  expect(closed).toBe(false);
  const received = await editor.fetchHeldCapture('a');
  expect(received?.dataUrl === big.dataUrl).toBe(true);
  expect(received).toMatchObject({ width: 10, height: 20, title: 'Page', ephemeral: true });
  await taken;
  expect(closed).toBe(true);
});

it('returns null when no page holds the capture, or none is open', async () => {
  const page = await openPage(1);
  expect(await page.fetchHeldCapture('a')).toBeNull();
  const other = await openPage(2);
  other.holdCapture({ ...capture(10), id: 'b' });
  expect(await page.fetchHeldCapture('a')).toBeNull();
});

it('answers only this extension', async () => {
  const worker = await openPage(1);
  const page = await openPage(2);
  worker.holdCapture(capture(10));
  sender = 'someone-else';
  expect(await page.fetchHeldCapture('a')).toBeNull();
});

it('lets a page close at once, or after a limit, when nobody takes the capture', async () => {
  const page = await openPage(1);
  await page.whenTaken('a');
  vi.useFakeTimers();
  page.holdCapture(capture(10));
  const taken = page.whenTaken('a');
  await vi.advanceTimersByTimeAsync(10000);
  await taken;
});

it('forgets the capture everywhere when the history is cleared', async () => {
  const worker = await openPage(1);
  const settings = await openPage(2);
  worker.holdCapture(capture(10));
  settings.forgetHeldCaptures();
  expect(await settings.fetchHeldCapture('a')).toBeNull();
});
