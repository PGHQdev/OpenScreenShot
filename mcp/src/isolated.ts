import type { Page } from 'puppeteer-core';

/** Chrome's usual max texture height, so the tallest single screenshot. */
export const MAX_CAPTURE_HEIGHT = 16_384;

/** Taller full-page captures are refused: joined bands are held in memory. */
export const MAX_PAGE_HEIGHT = 65_536;

type Evaluated = {
  result?: { value?: unknown };
  exceptionDetails?: { text?: string; exception?: { description?: string } };
};

/**
 * Run a function in a fresh isolated world so the page cannot override the DOM
 * APIs it uses. The function must be self-contained: Chrome calls its source
 * text, not its closure.
 */
export async function evaluateIsolated<A extends unknown[], T>(
  page: Page,
  fn: (...args: A) => T,
  ...args: A
): Promise<T> {
  const client = await page.createCDPSession();
  try {
    const send = client.send.bind(client) as (method: string, params?: object) => Promise<unknown>;
    const tree = (await send('Page.getFrameTree')) as { frameTree: { frame: { id: string } } };
    const created = (await send('Page.createIsolatedWorld', {
      frameId: tree.frameTree.frame.id,
      worldName: 'openscreenshot',
    })) as { executionContextId: number };
    const expression = `(${fn.toString()})(${args.map((arg) => JSON.stringify(arg)).join(',')})`;
    const evaluated = (await send('Runtime.evaluate', {
      expression,
      contextId: created.executionContextId,
      returnByValue: true,
      awaitPromise: true,
    })) as Evaluated;
    if (evaluated.exceptionDetails) {
      const description =
        evaluated.exceptionDetails.exception?.description ??
        evaluated.exceptionDetails.text ??
        'page evaluation failed';
      throw new Error(description.replace(/^Error:\s*/, '').split('\n')[0]);
    }
    return evaluated.result?.value as T;
  } finally {
    await client.detach().catch(() => {});
  }
}

export async function measurePageHeight(page: Page): Promise<number> {
  const height = await evaluateIsolated(page, () => {
    window.scrollTo(0, 0);
    return document.documentElement.scrollHeight;
  });
  if (typeof height !== 'number' || !Number.isFinite(height) || height < 0) {
    throw new Error('could not measure the page height');
  }
  return height;
}

export function assertPageHeight(height: number, limit = MAX_CAPTURE_HEIGHT): void {
  if (height > limit) {
    throw new Error(`page is ${height}px tall, above the ${limit}px full-page limit`);
  }
}
