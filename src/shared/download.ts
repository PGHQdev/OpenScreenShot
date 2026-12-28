import { IS_FIREFOX } from './browser';
import { toDownloadPath } from './utils';

/** Fallback revoke delay when `chrome.downloads.onChanged` never reports a terminal state. */
export const BLOB_URL_REVOKE_FALLBACK_MS = 10000;

/** Firefox rejects data: downloads; its background page can own a blob URL. */
export async function downloadDataUrl(dataUrl: string, name: string): Promise<void> {
  const filename = toDownloadPath(name);
  if (!IS_FIREFOX) {
    await chrome.downloads.download({ url: dataUrl, filename, saveAs: false });
    return;
  }
  const blob = await (await fetch(dataUrl)).blob();
  const url = URL.createObjectURL(blob);
  try {
    await chrome.downloads.download({ url, filename, saveAs: false });
  } finally {
    // Match PDF export: let the browser begin reading before releasing the URL.
    setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_REVOKE_FALLBACK_MS);
  }
}

/**
 * Download a generated Blob through a blob: URL. Chrome serialises extension
 * download URLs over IPC with a ~2 MiB cap, so large data: URLs (a 100% PNG of a
 * tall capture, for example) fail to download; a blob: URL carries the bytes out
 * of band. PDF and recorder exports already use this shape.
 *
 * The URL is revoked once Chrome reports a terminal download state, or after
 * BLOB_URL_REVOKE_FALLBACK_MS if onChanged never fires. If download() itself
 * rejects, the URL is released immediately.
 */
export async function downloadBlob(blob: Blob, name: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  let id: number;
  try {
    id = await chrome.downloads.download({
      url,
      filename: toDownloadPath(name),
      saveAs: false,
    });
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
  let settled = false;
  let onChanged: (delta: chrome.downloads.DownloadDelta) => void = () => {};
  const timer = setTimeout(() => revoke(), BLOB_URL_REVOKE_FALLBACK_MS);
  function revoke() {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    chrome.downloads.onChanged?.removeListener(onChanged);
    URL.revokeObjectURL(url);
  }
  onChanged = (delta) => {
    if (delta.id !== id) return;
    const state = delta.state?.current;
    if (state === 'complete' || state === 'interrupted') revoke();
  };
  chrome.downloads.onChanged?.addListener(onChanged);
}
