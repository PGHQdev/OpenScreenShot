import { afterEach, expect, it, vi } from 'vitest';
import { canvasToBlob } from '../../src/editor/export';
import { BLOB_URL_REVOKE_FALLBACK_MS, downloadBlob } from '../../src/shared/download';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function fakeCanvas(blob: Blob | null, calls: unknown[][] = []) {
  return {
    width: 5068,
    height: 6008,
    toBlob(cb: (b: Blob | null) => void, type?: string, quality?: number) {
      calls.push([type, quality]);
      cb(blob);
    },
  } as unknown as HTMLCanvasElement;
}

function stubDomCanvas(
  fill: { style?: string; rects?: number[][]; drawn?: number[] },
  calls: unknown[][],
) {
  vi.stubGlobal('document', {
    createElement(tag: string) {
      expect(tag).toBe('canvas');
      return {
        width: 0,
        height: 0,
        getContext(kind: string) {
          expect(kind).toBe('2d');
          return {
            set fillStyle(v: string) {
              fill.style = v;
            },
            fillRect(...args: number[]) {
              (fill.rects ??= []).push(args);
            },
            drawImage(...args: number[]) {
              fill.drawn = args;
            },
          };
        },
        toBlob(cb: (b: Blob | null) => void, type?: string, quality?: number) {
          calls.push([type, quality]);
          cb(new Blob(['jpeg'], { type: 'image/jpeg' }));
        },
      };
    },
  });
}

it('encodes PNG through toBlob without a data URL', async () => {
  const blob = new Blob(['png'], { type: 'image/png' });
  const calls: unknown[][] = [];
  const result = await canvasToBlob(fakeCanvas(blob, calls), 'png', 0.92);
  expect(result).toBe(blob);
  expect(calls).toEqual([['image/png', undefined]]);
});

it('flattens JPEG onto the canvas paper background before encoding', async () => {
  const fill: { style?: string; rects?: number[][]; drawn?: number[] } = {};
  const calls: unknown[][] = [];
  stubDomCanvas(fill, calls);
  const source = fakeCanvas(null, []);
  const result = await canvasToBlob(source, 'jpeg', 0.8);
  expect(result.type).toBe('image/jpeg');
  expect(fill.style).toBeTruthy();
  expect(fill.rects).toEqual([[0, 0, 5068, 6008]]);
  expect(fill.drawn?.length).toBe(3);
  expect(calls).toEqual([['image/jpeg', 0.8]]);
});

it('passes quality for WebP', async () => {
  const blob = new Blob(['webp'], { type: 'image/webp' });
  const calls: unknown[][] = [];
  const result = await canvasToBlob(fakeCanvas(blob, calls), 'webp', 0.7);
  expect(result).toBe(blob);
  expect(calls).toEqual([['image/webp', 0.7]]);
});

it('rejects when toBlob yields nothing instead of downloading an empty file', async () => {
  await expect(canvasToBlob(fakeCanvas(null), 'png', 1)).rejects.toThrow(
    'Could not encode png image',
  );
  await expect(canvasToBlob(fakeCanvas(new Blob([])), 'webp', 1)).rejects.toThrow(
    'Could not encode webp image',
  );
});

function stubDownloads(handlers: {
  download: (opts: { url: string; filename: string }) => Promise<number>;
  onChanged?: chrome.downloads.ChangedEvent;
}) {
  const created: string[] = [];
  const revoked: string[] = [];
  vi.stubGlobal('URL', {
    createObjectURL(blob: Blob) {
      const url = `blob:extension/${blob.type}/${created.length}`;
      created.push(url);
      return url;
    },
    revokeObjectURL(url: string) {
      revoked.push(url);
    },
  });
  vi.stubGlobal('chrome', {
    downloads: {
      download: handlers.download,
      onChanged: handlers.onChanged,
    },
  });
  return { created, revoked };
}

it('downloads a generated Blob via a blob: URL and revokes on completion', async () => {
  vi.useFakeTimers();
  const listeners: ((delta: chrome.downloads.DownloadDelta) => void)[] = [];
  const { created, revoked } = stubDownloads({
    async download() {
      return 42;
    },
    onChanged: {
      addListener(fn: (delta: chrome.downloads.DownloadDelta) => void) {
        listeners.push(fn);
      },
      removeListener(fn: (delta: chrome.downloads.DownloadDelta) => void) {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      },
    } as unknown as chrome.downloads.ChangedEvent,
  });
  const blob = new Blob(['large png'], { type: 'image/png' });
  await downloadBlob(blob, 'capture.png');
  expect(created).toHaveLength(1);
  expect(created[0]).toMatch(/^blob:/);
  expect(revoked).toEqual([]);
  expect(listeners).toHaveLength(1);

  listeners[0]({ id: 7, state: { current: 'in_progress' } });
  expect(revoked).toEqual([]);
  listeners[0]({ id: 42, state: { current: 'complete' } });
  expect(revoked).toEqual(created);
  expect(listeners).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(BLOB_URL_REVOKE_FALLBACK_MS + 1);
  expect(revoked).toEqual(created);
});

it('revokes on interrupted downloads and after the fallback timeout without onChanged', async () => {
  vi.useFakeTimers();
  const listeners: ((delta: chrome.downloads.DownloadDelta) => void)[] = [];
  const completed = stubDownloads({
    async download() {
      return 3;
    },
    onChanged: {
      addListener(fn: (delta: chrome.downloads.DownloadDelta) => void) {
        listeners.push(fn);
      },
      removeListener(fn: (delta: chrome.downloads.DownloadDelta) => void) {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      },
    } as unknown as chrome.downloads.ChangedEvent,
  });
  await downloadBlob(new Blob(['png']), 'capture.png');
  listeners[0]({ id: 3, state: { current: 'interrupted' } });
  expect(completed.revoked).toHaveLength(1);

  const fallback = stubDownloads({
    async download() {
      return 4;
    },
  });
  await downloadBlob(new Blob(['png']), 'capture.png');
  expect(fallback.revoked).toEqual([]);
  await vi.advanceTimersByTimeAsync(BLOB_URL_REVOKE_FALLBACK_MS);
  expect(fallback.revoked).toEqual(fallback.created);
});

it('propagates download rejection and immediately releases the URL', async () => {
  const { created, revoked } = stubDownloads({
    async download() {
      throw new Error('download refused');
    },
  });
  await expect(downloadBlob(new Blob(['png']), 'capture.png')).rejects.toThrow('download refused');
  expect(revoked).toEqual(created);
});
