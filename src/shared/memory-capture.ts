import type { LastCapture } from './types';

/**
 * Captures that must stay off the disk and do not fit in session storage.
 * They live in the memory of the extension pages that use them. The worker
 * holds one first, and the browser can stop it after 30 idle seconds, so each
 * page that opens one keeps it and can hand it on.
 */
const held = new Map<string, LastCapture>();
const waiting = new Map<string, () => void>();
const HELD_LIMIT = 12;
/** Chrome refuses a runtime message above 64 MiB. */
const CHUNK_CHARS = 16 * 1024 * 1024;
const HAND_OVER_TIMEOUT_MS = 10000;

const ASK = 'MEMORY_CAPTURE_GET';
const TAKEN = 'MEMORY_CAPTURE_TAKEN';
const FORGET = 'MEMORY_CAPTURE_FORGET';

type Reply = { chunk: string; chunks: number; meta: Omit<LastCapture, 'dataUrl'> };
let listening = false;

function listen(): void {
  if (listening) return;
  listening = true;
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (message?.type === FORGET) held.clear();
    if (message?.type === TAKEN) waiting.get(message.id)?.();
    if (message?.type !== ASK) return false;
    const capture = held.get(message.id);
    if (!capture) return false;
    const { dataUrl, ...meta } = capture;
    const start = message.index * CHUNK_CHARS;
    sendResponse({
      chunk: dataUrl.slice(start, start + CHUNK_CHARS),
      chunks: Math.ceil(dataUrl.length / CHUNK_CHARS),
      meta,
    } satisfies Reply);
    return false;
  });
}

export function holdCapture(capture: LastCapture & { id: string }): void {
  listen();
  held.set(capture.id, capture);
  for (const id of held.keys()) {
    if (held.size <= HELD_LIMIT) break;
    held.delete(id);
  }
}

/** Read a capture from this page's memory, or from another extension page. */
export async function fetchHeldCapture(id: string): Promise<LastCapture | null> {
  const own = held.get(id);
  if (own) return own;
  try {
    let dataUrl = '';
    let reply: Reply | undefined;
    for (let index = 0; index === 0 || index < reply!.chunks; index++) {
      reply = await chrome.runtime.sendMessage({ type: ASK, id, index });
      if (!reply) return null;
      dataUrl += reply.chunk;
    }
    const capture = { ...reply!.meta, id, dataUrl };
    holdCapture(capture);
    void chrome.runtime.sendMessage({ type: TAKEN, id }).catch(() => {});
    return capture;
  } catch {
    // No other extension page is open.
    return null;
  }
}

/**
 * Resolves when another page has its own copy, so that this page can close.
 * Call it before that page opens. Resolves at once when nothing is held here.
 */
export function whenTaken(id: string): Promise<void> {
  if (!held.has(id)) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiting.delete(id);
      resolve();
    };
    const timer = setTimeout(done, HAND_OVER_TIMEOUT_MS);
    waiting.set(id, done);
  });
}

export function forgetHeldCaptures(): void {
  held.clear();
  try {
    void chrome.runtime.sendMessage({ type: FORGET }).catch(() => {});
  } catch {
    // No messaging in this context, so no other holder to tell.
  }
}
