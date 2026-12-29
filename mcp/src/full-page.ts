import type { Page } from 'puppeteer-core';
import {
  assertPageHeight,
  evaluateIsolated,
  MAX_CAPTURE_HEIGHT,
  MAX_PAGE_HEIGHT,
  measurePageHeight,
} from './isolated.js';
import { joinPngRows } from './join-png.js';

/** A feed that loads more on scroll has no end, so follow its growth only this far. */
const GROWTH_LIMIT = 8192;

const networkQuiet = (page: Page, timeout: number) =>
  page.waitForNetworkIdle({ idleTime: 500, concurrency: 0, timeout }).catch(() => {});

/**
 * `networkidle2` allows two open requests, so a page can still wait for its data.
 * A page that shows almost nothing is probably a loading screen: give it 3 s to change.
 */
export async function waitForContent(page: Page): Promise<void> {
  await networkQuiet(page, 5000);
  // The evaluation fails while the page navigates away, as a redirect screen does.
  const sparse = () => evaluateIsolated(page, isSparse).catch(() => true);
  if (!(await sparse())) return;
  const end = Date.now() + 3000;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 100));
    if (!(await sparse())) break;
  }
  await networkQuiet(page, 5000);
}

// Runs in the page.
function isSparse(): boolean {
  return (
    (document.body?.innerText ?? '').trim().length < 40 &&
    !document.querySelector('img, svg, canvas, video, iframe')
  );
}

// Runs in the page. Grows inner scroll boxes to their content, then reports how far the
// main scroll panel still overflows. Same rules as getMetrics in the extension's
// src/content/scroll-capture.ts.
function expandScrollBoxes(): number {
  const de = document.documentElement;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const documentScrolls = ![de, document.body].some(
    (el) => el && /^(hidden|clip)$/.test(getComputedStyle(el).overflowY),
  );
  const boxes = [...document.querySelectorAll<HTMLElement>('body *')].filter(
    (el) =>
      el.style &&
      !/^(TEXTAREA|SELECT)$/.test(el.tagName) &&
      el.clientHeight > 0 &&
      el.scrollHeight - el.clientHeight > 4 &&
      /^(auto|scroll)$/.test(getComputedStyle(el).overflowY),
  );
  for (const el of documentScrolls ? boxes : []) {
    const ancestors: HTMLElement[] = [];
    for (let a = el.parentElement; a && a !== de; a = a.parentElement) ancestors.push(a);
    // A fixed or sticky panel would add blank space below the page.
    if ([el, ...ancestors].some((a) => /^(fixed|sticky)$/.test(getComputedStyle(a).position)))
      continue;
    // A virtual list renders only the rows in view; expanded, it shows blank rows.
    const top = el.getBoundingClientRect().top + el.clientTop - el.scrollTop;
    let bottom = 0;
    const range = document.createRange();
    const nodes = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
      if (n instanceof Element && n.childElementCount) continue;
      if (!(n instanceof Element)) range.selectNodeContents(n);
      const r = (n instanceof Element ? n : range).getBoundingClientRect();
      if (r.width && r.height) bottom = Math.max(bottom, r.bottom);
    }
    if (el.childElementCount && el.scrollHeight - (bottom - top) > el.clientHeight / 2) continue;

    const before = ancestors.map((a) => ({ height: a.clientHeight, overflow: a.scrollHeight }));
    const style = el.getAttribute('style');
    el.style.setProperty('height', 'auto', 'important');
    el.style.setProperty('max-height', 'none', 'important');
    // A parent that does not grow with the box clips it, or lets it cover what follows.
    const fits =
      el.scrollHeight - el.clientHeight <= 4 &&
      ancestors.every((a, i) => {
        if (a.clientHeight > before[i].height || a.scrollHeight <= before[i].overflow) return true;
        if (getComputedStyle(a).overflowY !== 'visible') return false;
        for (let s = a.nextElementSibling; s; s = s.nextElementSibling)
          if (s.getBoundingClientRect().height > 0) return false;
        return true;
      });
    if (fits) continue;
    if (style === null) el.removeAttribute('style');
    else el.setAttribute('style', style);
  }

  let most = Math.max(documentScrolls ? vh * 0.5 : 4, de.scrollHeight - vh);
  let panel = 0;
  for (const el of boxes) {
    const overflow = el.scrollHeight - el.clientHeight;
    const r = el.getBoundingClientRect();
    if (overflow <= most || r.width < vw * 0.5 || r.height < vh * 0.5) continue;
    if (r.top < -1 || r.bottom > vh + 1) continue;
    most = panel = overflow;
  }
  return panel;
}

// Runs in the page. Scrolls to the bottom so lazy content loads, then back to the top.
// Returns true when the first screen's elements left the DOM: the page is a virtual list.
async function scrollThrough(growthLimit: number): Promise<boolean> {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const de = document.documentElement;
  const vh = window.innerHeight;
  const first = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((y) =>
    [0.1, 0.5].flatMap((x) => document.elementFromPoint(window.innerWidth * x, vh * y) ?? []),
  );
  const limit = Math.max(de.scrollHeight, growthLimit);
  for (let y = 0; y < Math.min(limit, de.scrollHeight); y += vh) {
    window.scrollTo({ top: y, behavior: 'instant' });
    await sleep(100);
    // At the bottom, give a feed time to add its next page.
    for (let i = 0; i < 5 && y + vh >= de.scrollHeight && de.scrollHeight > vh; i++)
      await sleep(100);
  }
  const virtual = de.scrollHeight > vh * 1.5 && first.some((el) => !el.isConnected);
  window.scrollTo({ top: 0, behavior: 'instant' });
  return virtual;
}

// Runs in the page. Lets images decode and finite animations end.
async function settle(): Promise<void> {
  const images = [...document.images].filter((img) => !img.complete);
  const work = [
    ...images.map((img) => new Promise((r) => (img.onload = img.onerror = r))),
    ...document
      .getAnimations()
      .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
      .map((a) => a.finished.catch(() => {})),
  ];
  await Promise.race([Promise.all(work), new Promise((r) => setTimeout(r, 2000))]);
}

async function growViewport(page: Page, height: number): Promise<void> {
  const { width } = page.viewport()!;
  if (height > MAX_CAPTURE_HEIGHT)
    process.stderr.write(
      `openscreenshot: a scroll panel is taller than ${MAX_CAPTURE_HEIGHT}px, so the capture stops there.\n`,
    );
  await page.setViewport({ width, height: Math.min(height, MAX_CAPTURE_HEIGHT) });
  await networkQuiet(page, 3000);
}

/** Load and lay out everything a full-page screenshot must show. */
export async function prepareFullPage(page: Page): Promise<void> {
  // An app shell sized to the window shows its whole panel in a taller window.
  let overflow = await evaluateIsolated(page, expandScrollBoxes);
  for (let i = 0; i < 3 && overflow > 0; i++) {
    const before = page.viewport()!;
    if (before.height >= MAX_CAPTURE_HEIGHT) break;
    await growViewport(page, before.height + overflow);
    const left = await evaluateIsolated(page, expandScrollBoxes);
    if (left >= overflow) {
      await page.setViewport(before);
      break;
    }
    overflow = left;
  }
  assertPageHeight(await measurePageHeight(page), MAX_PAGE_HEIGHT);
  const virtual = await evaluateIsolated(page, scrollThrough, GROWTH_LIMIT);
  if (virtual) {
    const height = await measurePageHeight(page);
    const before = page.viewport()!;
    if (height <= MAX_CAPTURE_HEIGHT) {
      await growViewport(page, height);
      // A taller page has sections sized to the window, which must keep their size.
      if ((await measurePageHeight(page)) > height) await page.setViewport(before);
    } else {
      process.stderr.write(
        'openscreenshot: this page removes rows that are out of view, so some rows can be blank.\n',
      );
    }
  }
  await networkQuiet(page, 3000);
  await evaluateIsolated(page, settle);
}

export async function screenshotFullPage(page: Page): Promise<Buffer> {
  const height = await measurePageHeight(page);
  if (height <= MAX_CAPTURE_HEIGHT)
    return Buffer.from(await page.screenshot({ fullPage: true, type: 'png' }));
  assertPageHeight(height, MAX_PAGE_HEIGHT);
  const { width } = page.viewport()!;
  const bands: Buffer[] = [];
  for (let y = 0; y < height; y += MAX_CAPTURE_HEIGHT) {
    const clip = { x: 0, y, width, height: Math.min(MAX_CAPTURE_HEIGHT, height - y) };
    bands.push(Buffer.from(await page.screenshot({ clip, type: 'png' })));
  }
  return joinPngRows(bands);
}
