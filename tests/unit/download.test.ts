import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadFile } from '../../src/shared/download';

const png = 'data:image/png;base64,iVBORw0KGgo=';
type Listener = (item: { url: string }) => void;
let listeners: Set<Listener>;
let clicked: { href: string; download: string }[];
let savedAs: string;
let clickStarts: boolean;
const apiDownload = vi.fn(async () => 7);

beforeEach(() => {
  listeners = new Set();
  clicked = [];
  clickStarts = true;
  apiDownload.mockClear();
  vi.stubGlobal('chrome', {
    downloads: {
      download: apiDownload,
      search: async () => [{ state: 'complete', filename: savedAs }],
      onCreated: {
        addListener: (l: Listener) => listeners.add(l),
        removeListener: (l: Listener) => listeners.delete(l),
      },
    },
  });
  vi.stubGlobal('document', {
    createElement: () => ({
      href: '',
      download: '',
      click() {
        clicked.push({ href: this.href, download: this.download });
        if (clickStarts) for (const l of listeners) l({ url: this.href });
      },
    }),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('downloadFile in Chrome', () => {
  it('names a file through a link, which other extensions cannot erase', async () => {
    await expect(downloadFile(png, 'Screenshot_1.png')).resolves.toBe(true);
    expect(clicked).toEqual([
      { href: expect.stringMatching(/^blob:/), download: 'Screenshot_1.png' },
    ]);
    expect(apiDownload).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it('fails when the browser does not start the download', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    clickStarts = false;
    const result = expect(downloadFile(new Blob(['x']), 'a.png')).rejects.toThrow('did not start');
    await vi.advanceTimersByTimeAsync(5000);
    await result;
    expect(listeners.size).toBe(0);
  });

  it.each([
    ['/d/Shots/Page_1.png', true],
    ['/d/Shots/Page_1 (2).png', true],
    ['C:\\d\\Shots\\Page_1.png', true],
    ['/d/download.png', false],
    ['/d/Preuzmi.png', false],
  ])('uses the API for a folder and checks the saved name %s', async (path, kept) => {
    savedAs = path;
    await expect(downloadFile(png, 'Shots/Page_1.png')).resolves.toBe(kept);
    expect(apiDownload).toHaveBeenCalledWith({
      url: png,
      filename: 'Shots/Page_1.png',
      saveAs: false,
    });
    expect(clicked).toEqual([]);
  });
});
