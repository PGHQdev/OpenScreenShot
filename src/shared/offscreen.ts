/**
 * The one offscreen document Chrome allows, shared by the recorder engine and
 * quick saves. Every open and close runs in one queue, so a save that opened
 * the document cannot close it under a recording that started meanwhile.
 */
let queue: Promise<unknown> = Promise.resolve();

function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

export async function hasOffscreenDocument(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
  });
  return contexts.length > 0;
}

/** Returns whether this call opened the document. */
async function open(): Promise<boolean> {
  if (await hasOffscreenDocument()) return false;
  await chrome.offscreen.createDocument({
    url: 'src/offscreen/index.html',
    reasons: ['USER_MEDIA', 'BLOBS'] as chrome.offscreen.Reason[],
    justification: 'Record the current tab with MediaRecorder, and save screenshots to disk.',
  });
  return true;
}

async function close(): Promise<void> {
  try {
    await chrome.offscreen.closeDocument();
  } catch {
    // No offscreen document open — nothing to close.
  }
}

export async function ensureOffscreen(): Promise<void> {
  await inTurn(open);
}

export function closeOffscreenSafe(): Promise<void> {
  return inTurn(close);
}

/** Run `task` with the document open, and leave a recording's document alone. */
export function withOffscreen<T>(task: () => Promise<T>): Promise<T> {
  return inTurn(async () => {
    const opened = await open();
    try {
      return await task();
    } finally {
      if (opened) await close();
    }
  });
}
