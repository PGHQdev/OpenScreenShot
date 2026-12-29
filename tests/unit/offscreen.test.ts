import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeOffscreenSafe, ensureOffscreen, withOffscreen } from '../../src/shared/offscreen';

let open: boolean;
let log: string[];

beforeEach(() => {
  open = false;
  log = [];
  vi.stubGlobal('chrome', {
    runtime: { getContexts: async () => (open ? [{}] : []) },
    offscreen: {
      createDocument: async () => {
        if (open) throw new Error('Only a single offscreen document may be created.');
        open = true;
        log.push('open');
      },
      closeDocument: async () => {
        open = false;
        log.push('close');
      },
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

it('closes the document that a save opened, also after a failed save', async () => {
  await withOffscreen(async () => log.push('save'));
  await expect(withOffscreen(() => Promise.reject(new Error('no')))).rejects.toThrow('no');
  expect(log).toEqual(['open', 'save', 'close', 'open', 'close']);
});

it('keeps the document of a live recording open', async () => {
  await ensureOffscreen();
  await withOffscreen(async () => log.push('save'));
  expect(log).toEqual(['open', 'save']);
  await closeOffscreenSafe();
  expect(open).toBe(false);
});

it('gives a recording that starts during a save its own document', async () => {
  let finish = () => {};
  const save = withOffscreen(() => new Promise<void>((resolve) => (finish = resolve)));
  const recording = ensureOffscreen();
  await vi.waitFor(() => expect(log).toEqual(['open']));
  await new Promise((resolve) => setTimeout(resolve));
  finish();
  await Promise.all([save, recording]);
  expect(log).toEqual(['open', 'close', 'open']);
  expect(open).toBe(true);
});
