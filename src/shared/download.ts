import { IS_FIREFOX } from './browser';
import { withOffscreen } from './offscreen';
import { toDownloadPath } from './utils';

/** Worker → offscreen document. It carries a Blob, which runtime messages cannot. */
export const SAVE_CHANNEL = 'oss-save-file';
const START_TIMEOUT_MS = 5000;
const NAME_CHECK_TRIES = 10;
const NAME_CHECK_INTERVAL_MS = 100;

/**
 * Save `source`, a data: URL or a Blob, as `name` inside Downloads. Resolves
 * to false when the file is saved but another extension replaced its name.
 *
 * In Chrome, any extension that listens to `downloads.onDeterminingFilename`
 * and suggests nothing erases the name given to `downloads.download`, and the
 * file becomes "download.png". The name on a link survives that, but a link
 * cannot save into a folder, so only names with a folder use the API.
 */
export async function downloadFile(source: string | Blob, name: string): Promise<boolean> {
  const filename = toDownloadPath(name);
  if (IS_FIREFOX) {
    // Firefox rejects data: downloads; its background page can own a blob URL.
    await downloadWithApi(await toBlob(source), filename);
    return true;
  }
  if (filename.includes('/')) return keptName(await downloadWithApi(source, filename), filename);

  const blob = await toBlob(source);
  const downloads = watchDownloads();
  let offscreenId: number | undefined;
  try {
    if (typeof document === 'undefined') {
      offscreenId = await withOffscreen(async () =>
        downloads.started(await clickInOffscreen(blob, filename)),
      );
    } else {
      await downloads.started(clickDownloadLink(blob, filename));
    }
  } finally {
    downloads.stop();
  }
  // "Ask where to save each file" needs a window for its dialog. Chrome cancels
  // a link download from a page without one, but opens the dialog for the API.
  // The name can still be lost here, but the user sees it in the dialog.
  if (offscreenId !== undefined && (await wasCanceled(offscreenId))) {
    await chrome.downloads.erase({ id: offscreenId }).catch(() => {});
    await downloadWithApi(source, filename);
  }
  return true;
}

/** Start a download from a link in this document. Returns its blob URL. */
export function clickDownloadLink(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  revokeLater(url);
  return url;
}

async function toBlob(source: string | Blob): Promise<Blob> {
  return typeof source === 'string' ? (await fetch(source)).blob() : source;
}

/** Let the browser begin reading before releasing the URL. */
function revokeLater(url: string): void {
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function downloadWithApi(source: string | Blob, filename: string): Promise<number> {
  if (typeof source === 'string') {
    return chrome.downloads.download({ url: source, filename, saveAs: false });
  }
  const url = URL.createObjectURL(source);
  try {
    return await chrome.downloads.download({ url, filename, saveAs: false });
  } finally {
    revokeLater(url);
  }
}

function clickInOffscreen(blob: Blob, filename: string): Promise<string> {
  const channel = new BroadcastChannel(SAVE_CHANNEL);
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('The save page did not answer')),
      START_TIMEOUT_MS,
    );
    channel.onmessage = (event: MessageEvent<{ url: string }>) => {
      clearTimeout(timer);
      resolve(event.data.url);
    };
    channel.postMessage({ blob, filename });
  }).finally(() => channel.close());
}

/** A link click reports nothing, so the download itself is the only proof that it began. */
function watchDownloads() {
  const seen = new Map<string, number>();
  let check = () => {};
  const onCreated = (item: chrome.downloads.DownloadItem) => {
    seen.set(item.url, item.id);
    check();
  };
  chrome.downloads.onCreated.addListener(onCreated);
  return {
    started: (url: string) =>
      new Promise<number>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('The download did not start')),
          START_TIMEOUT_MS,
        );
        check = () => {
          const id = seen.get(url);
          if (id === undefined) return;
          clearTimeout(timer);
          resolve(id);
        };
        check();
      }),
    stop: () => chrome.downloads.onCreated.removeListener(onCreated),
  };
}

/** Settles as soon as Chrome has chosen a path or given up. */
async function wasCanceled(id: number): Promise<boolean> {
  for (let i = 0; i < NAME_CHECK_TRIES; i++) {
    const [item] = await chrome.downloads.search({ id });
    if (item?.state === 'interrupted') return item.error === 'USER_CANCELED';
    if (item?.filename) return false;
    await new Promise((resolve) => setTimeout(resolve, NAME_CHECK_INTERVAL_MS));
  }
  return false;
}

/** Letters and digits only: Chrome can shorten a name, replace symbols or add " (1)". */
function comparableName(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? '';
  return base
    .replace(/\.[^.]*$/, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** A download still open after the last try, such as one in a Save dialog, counts as kept. */
async function keptName(id: number, filename: string): Promise<boolean> {
  for (let i = 0; i < NAME_CHECK_TRIES; i++) {
    const [item] = await chrome.downloads.search({ id });
    if (item?.state === 'complete') {
      return comparableName(item.filename).startsWith(comparableName(filename).slice(0, 40));
    }
    await new Promise((resolve) => setTimeout(resolve, NAME_CHECK_INTERVAL_MS));
  }
  return true;
}
