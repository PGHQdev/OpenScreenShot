/**
 * Page-context functions injected on demand via `chrome.scripting.executeScript`.
 *
 * IMPORTANT: every exported function here must be FULLY SELF-CONTAINED. When
 * injected with `{ func }`, Chrome serializes the function via `toString()` and
 * discards its closure — so no references to module-scope bindings are allowed
 * (only the function's own parameters and page-context globals like `document`,
 * `window`, `Image`, `getComputedStyle`). Helper code is therefore nested inside
 * each function that needs it. The functions are bundled into the service worker
 * (as part of its import graph) but are only ever *stringified* there, never
 * executed — so referencing DOM globals is safe at the type level and harmless at
 * runtime. Tile stitching and cropping are not injected; they run in the
 * extension process (`src/shared/compose-capture.ts`).
 */
import type { Metrics } from '../shared/types';

/** Visible, region, and element captures use window coordinates, even in inner scroll panels. */
export function getWindowViewport() {
  return {
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
  };
}

/**
 * Measure the page so the background can plan the scroll loop + canvas size.
 *
 * When an inner element scrolls further than the document (common in SPAs and
 * dashboards like Gmail, Claude, Notion — the body is pinned, or only a footer
 * overflows it), find that element, tag it `data-oss-scroller`, and report ITS
 * geometry + viewport rect so the capture loop scrolls it and crops each tile to it.
 *
 * Smaller scroll boxes inside the captured region (code blocks, tables, panel
 * widgets) are expanded to their full content height and tagged
 * `data-oss-expanded`, so the capture holds them whole. {@link restoreCapture}
 * puts them back.
 */
export function getMetrics(excludeScrollbars = false): Metrics {
  const de = document.documentElement;
  const dpr = window.devicePixelRatio || 1;
  // client dimensions exclude classic scrollbar gutters without reflowing
  // the page. Overlay scrollbars are made transparent during preparation.
  const measureViewport = () => {
    const viewport = document.compatMode === 'BackCompat' ? document.body : de;
    return {
      vw: excludeScrollbars
        ? Math.min(window.innerWidth, viewport?.clientWidth || window.innerWidth)
        : window.innerWidth,
      vh: excludeScrollbars
        ? Math.min(window.innerHeight, viewport?.clientHeight || window.innerHeight)
        : window.innerHeight,
      vl: excludeScrollbars ? (viewport?.clientLeft ?? 0) : 0,
    };
  };
  let { vw, vh, vl } = measureViewport();
  // A pinned body (overflow hidden) cannot scroll, so expanded boxes would fall off-screen.
  const documentScrolls = ![de, document.body].some(
    (el) => el && /^(hidden|clip)$/.test(getComputedStyle(el).overflowY),
  );

  // Pick the element with the most vertical overflow that also covers most of
  // the viewport — the dominant scroll region. It must outscroll the document.
  // When the document can grow, a panel that overflows by less than half a
  // viewport is expanded in place instead, which keeps the page around it.
  // ponytail: linear DOM scan, fine for a one-shot capture; index by overflow if it ever matters.
  let scroller: HTMLElement | null = null;
  let bestOverflow = Math.max(documentScrolls ? vh * 0.5 : 4, de.scrollHeight - vh);
  for (const el of document.querySelectorAll<HTMLElement>('*')) {
    const cs = getComputedStyle(el);
    if (cs.overflowY !== 'auto' && cs.overflowY !== 'scroll') continue;
    const overflow = el.scrollHeight - el.clientHeight;
    if (overflow <= bestOverflow) continue;
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.5 || r.height < vh * 0.5) continue;
    // Tiles are cropped to this rect, so it must sit inside the viewport.
    if (r.left < vl - 1 || r.top < -1 || r.right > vl + vw + 1 || r.bottom > vh + 1) continue;
    bestOverflow = overflow;
    scroller = el;
  }

  const root = scroller ?? de;
  if (scroller || documentScrolls) {
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (el === document.body || el.dataset.ossExpanded !== undefined) continue;
      if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') continue;
      const cs = getComputedStyle(el);
      if (cs.overflowY !== 'auto' && cs.overflowY !== 'scroll') continue;
      if (el.clientHeight === 0 || el.scrollHeight - el.clientHeight <= 4) continue;
      // A fixed or sticky panel, such as a docs sidebar, would add blank space below the page.
      const ancestors: HTMLElement[] = [];
      let pinned = false;
      for (let a: HTMLElement | null = el; a && a !== root; a = a.parentElement) {
        if (/^(fixed|sticky)$/.test(getComputedStyle(a).position)) pinned = true;
        if (a !== el) ancestors.push(a);
      }
      if (pinned) continue;
      // A virtual list renders only the rows in view; expanded, it shows blank rows.
      if (el.childElementCount) {
        const top = el.getBoundingClientRect().top + el.clientTop - el.scrollTop;
        let contentBottom = 0;
        for (const leaf of el.querySelectorAll('*')) {
          if (leaf.childElementCount) continue;
          const r = leaf.getBoundingClientRect();
          if (r.width && r.height) contentBottom = Math.max(contentBottom, r.bottom - top);
        }
        if (el.scrollHeight - contentBottom > el.clientHeight / 2) continue;
      }

      const before = ancestors.map((a) => ({ height: a.clientHeight, overflow: a.scrollHeight }));
      const style = el.getAttribute('style');
      el.dataset.ossExpanded = String(el.scrollTop);
      if (style !== null) el.dataset.ossStyle = style;
      el.style.setProperty('height', 'auto', 'important');
      el.style.setProperty('max-height', 'none', 'important');
      // Flex or grid sizing can keep the box short. A parent that does not grow
      // with it clips the box, or lets it spill over the content below.
      let fits = el.scrollHeight - el.clientHeight <= 4;
      for (let i = 0; fits && i < ancestors.length; i++) {
        const a = ancestors[i];
        if (a.clientHeight > before[i].height || a.scrollHeight <= before[i].overflow) continue;
        if (getComputedStyle(a).overflowY !== 'visible') fits = false;
        for (let s = a.nextElementSibling; fits && s; s = s.nextElementSibling)
          if (s.getBoundingClientRect().height > 0) fits = false;
      }
      if (!fits) {
        if (style === null) el.removeAttribute('style');
        else el.setAttribute('style', style);
        el.scrollTop = Number(el.dataset.ossExpanded);
        delete el.dataset.ossExpanded;
        delete el.dataset.ossStyle;
      }
    }
  }

  if (scroller) {
    scroller.dataset.ossScroller = '1';
    const r = scroller.getBoundingClientRect();
    return {
      scrollHeight: scroller.scrollHeight,
      viewportHeight: scroller.clientHeight,
      viewportWidth: scroller.clientWidth,
      devicePixelRatio: dpr,
      container: {
        x: r.left + scroller.clientLeft,
        y: r.top + scroller.clientTop,
        width: scroller.clientWidth,
        height: scroller.clientHeight,
      },
    };
  }

  // Expansion can add a document scrollbar, which narrows the viewport.
  ({ vw, vh, vl } = measureViewport());
  return {
    viewportLeft: vl,
    scrollHeight: de.scrollHeight,
    viewportHeight: vh,
    viewportWidth: vw,
    devicePixelRatio: dpr,
    container: null,
  };
}

/**
 * Disable smooth scrolling so capture scrolls are instant. Fixed/sticky
 * elements are NOT hidden here — the first tile is captured with them visible
 * (so a fixed header appears once at the top) and {@link hideFixedElements}
 * hides them for the remaining tiles.
 */
export function prepareCapture(): void {
  const win = window as Window & {
    __ossCaptureState?: {
      style: HTMLStyleElement;
      positions: Array<{ el: HTMLElement; left: number; top: number }>;
      behavior: Array<{ el: HTMLElement; value: string; priority: string }>;
      colors: Array<{ el: HTMLElement; value: string; priority: string }>;
    };
  };
  if (win.__ossCaptureState) return;
  const root = document.documentElement;
  const scroller = document.querySelector<HTMLElement>('[data-oss-scroller="1"]');
  const scrollRoot = (document.scrollingElement as HTMLElement | null) ?? root;
  const elements = [...new Set([root, scrollRoot, ...(scroller ? [scroller] : [])])];
  // Chromium's standard scrollbar-color takes precedence over WebKit rules.
  // Only override elements already using it, avoiding a switch of scrollbar
  // styling systems (which can change custom scrollbar dimensions).
  const colored = [...document.querySelectorAll<HTMLElement>('*')].filter((el) => {
    if (el !== root && el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)
      return false;
    const color = getComputedStyle(el).getPropertyValue('scrollbar-color');
    return color !== '' && color !== 'auto';
  });
  const style = document.createElement('style');
  // Preserve scrollbar width/gutters: display:none or scrollbar-width:none
  // would reflow text and invalidate the measured capture geometry.
  style.textContent = `
    @supports not selector(::-webkit-scrollbar) {
      * { scrollbar-color: transparent transparent !important; }
    }
    * { scroll-snap-type: none !important; overflow-anchor: none !important;
        animation-play-state: paused !important; transition: none !important;
        caret-color: transparent !important; }
    *::-webkit-scrollbar, *::-webkit-scrollbar-thumb,
    *::-webkit-scrollbar-track, *::-webkit-scrollbar-track-piece,
    *::-webkit-scrollbar-button, *::-webkit-scrollbar-corner {
      background: transparent !important; border-color: transparent !important;
      box-shadow: none !important; visibility: hidden !important;
    }
  `;
  win.__ossCaptureState = {
    style,
    colors: colored.map((el) => ({
      el,
      value: el.style.getPropertyValue('scrollbar-color'),
      priority: el.style.getPropertyPriority('scrollbar-color'),
    })),
    positions: elements.map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop })),
    behavior: elements.map((el) => ({
      el,
      value: el.style.getPropertyValue('scroll-behavior'),
      priority: el.style.getPropertyPriority('scroll-behavior'),
    })),
  };
  root.append(style);
  for (const el of colored)
    el.style.setProperty('scrollbar-color', 'transparent transparent', 'important');
  for (const el of elements) el.style.setProperty('scroll-behavior', 'auto', 'important');
}

/**
 * Hide fixed/sticky elements so they don't duplicate across tiles, including
 * floating chrome attached to a fixed app shell that holds the scroller.
 *
 * A pinned ancestor of the scroller cannot be hidden itself — that would blank
 * the scrolling content — but its non-scroller branches (headers, sidebars,
 * floating toolbars and popovers) stay pinned while the page scrolls and would
 * otherwise be painted into every tile. Those branches, plus absolute overlays
 * anchored to a pinned ancestor, are hidden with `visibility: hidden` (never
 * `display: none`, which would reflow the captured geometry). Hidden elements
 * are tagged with `data-oss-hidden` so {@link restoreCapture} can find them.
 */
export function hideFixedElements(): void {
  const scroller = document.querySelector<HTMLElement>('[data-oss-scroller="1"]');
  // The scroller and its ancestors must stay visible; everything else is fair game.
  const chain = new Set<Element>();
  for (let el: Element | null = scroller; el; el = el.parentElement) chain.add(el);
  const pinnedChain: Element[] = [];
  for (const el of chain) {
    if (el === document.documentElement || el === document.body) continue;
    const pos = getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky') pinnedChain.push(el);
  }

  const r = scroller?.getBoundingClientRect();
  const crop =
    scroller && r
      ? {
          left: r.left + scroller.clientLeft,
          top: r.top + scroller.clientTop,
          right: r.left + scroller.clientLeft + scroller.clientWidth,
          bottom: r.top + scroller.clientTop + scroller.clientHeight,
        }
      : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };

  const hide = (el: Element): void => {
    if (el.hasAttribute('data-oss-capture-overlay') || chain.has(el)) return;
    const node = el as HTMLElement;
    if (node.hasAttribute('data-oss-hidden')) return;
    node.dataset.ossVisibility = node.style.getPropertyValue('visibility');
    node.dataset.ossVisibilityPriority = node.style.getPropertyPriority('visibility');
    node.dataset.ossHidden = '1';
    node.style.setProperty('visibility', 'hidden', 'important');
  };

  // Inherited `visibility: hidden` can be overridden by a descendant with an
  // explicit `visibility: visible`, so hide those descendants too. Once the
  // root is hidden, computed visibility distinguishes them in one pass.
  const hideBranch = (el: Element): void => {
    hide(el);
    if (!el.hasAttribute('data-oss-hidden')) return;
    for (const d of el.querySelectorAll<HTMLElement>('*')) {
      if (chain.has(d) || d.hasAttribute('data-oss-capture-overlay')) continue;
      if (getComputedStyle(d).visibility !== 'hidden') hide(d);
    }
  };

  const els = document.querySelectorAll<HTMLElement>('*');
  for (const el of els) {
    if (chain.has(el) || el.hasAttribute('data-oss-capture-overlay')) continue;
    const cs = getComputedStyle(el);
    if (cs.position === 'fixed' || cs.position === 'sticky') hideBranch(el);
  }

  // Hide sibling branches along the path from the scroller up to the outermost
  // pinned ancestor: headers, sidebars, static bars and floating toolbars on
  // the app shell stay pinned while the logs scroll, so they would otherwise
  // repeat on every tile. Layout is untouched because only visibility changes.
  const outerPinned = pinnedChain[pinnedChain.length - 1];
  if (outerPinned) {
    for (const el of chain) {
      if (el === document.documentElement || el === document.body) continue;
      if (el !== outerPinned && !outerPinned.contains(el)) continue;
      const parent = el.parentElement;
      if (!parent) continue;
      for (const sibling of Array.from(parent.children)) {
        if (!chain.has(sibling)) hideBranch(sibling);
      }
    }
  }

  // Absolute toolbars/popovers anchored to a pinned ancestor (common in
  // dashboard UIs such as Splunk) do not scroll with the log rows, so they
  // would duplicate across tiles. Content inside the scroller does scroll with
  // it and is left alone.
  for (const el of els) {
    if (
      chain.has(el) ||
      (scroller && scroller.contains(el)) ||
      el.hasAttribute('data-oss-capture-overlay')
    )
      continue;
    if (getComputedStyle(el).position !== 'absolute') continue;
    if (!pinnedChain.some((pinned) => pinned.contains(el))) continue;
    if (el.hasAttribute('data-oss-hidden')) continue;
    const box = el.getBoundingClientRect();
    if (
      box.right > crop.left &&
      box.left < crop.right &&
      box.bottom > crop.top &&
      box.top < crop.bottom
    )
      hideBranch(el);
  }
}

/**
 * Scroll to `y` and report where we actually landed (may be clamped at the
 * bottom). Scrolls the tagged inner container if present, else the window.
 */
export function scrollToPosition(y: number): { scrollY: number; atBottom: boolean } {
  const scroller = document.querySelector<HTMLElement>('[data-oss-scroller="1"]');
  if (scroller) {
    scroller.scrollTop = y;
    const after = scroller.scrollTop;
    const max = scroller.scrollHeight - scroller.clientHeight;
    return { scrollY: after, atBottom: after >= max - 1 };
  }
  window.scrollTo(0, y);
  const after = window.scrollY;
  const max = document.documentElement.scrollHeight - document.documentElement.clientHeight;
  return { scrollY: after, atBottom: after >= max - 1 };
}

/** Restore the page to its pre-capture state. */
export function restoreCapture(): void {
  // Shrink expanded boxes first, so the scroll positions below land where they were.
  for (const el of document.querySelectorAll<HTMLElement>('[data-oss-expanded]')) {
    if (el.dataset.ossStyle === undefined) el.removeAttribute('style');
    else el.setAttribute('style', el.dataset.ossStyle);
    el.scrollTop = Number(el.dataset.ossExpanded);
    delete el.dataset.ossExpanded;
    delete el.dataset.ossStyle;
  }
  const hidden = document.querySelectorAll('[data-oss-hidden="1"]');
  for (const el of hidden) {
    const node = el as HTMLElement;
    if (node.dataset.ossVisibility)
      node.style.setProperty(
        'visibility',
        node.dataset.ossVisibility,
        node.dataset.ossVisibilityPriority || '',
      );
    else node.style.removeProperty('visibility');
    delete node.dataset.ossVisibility;
    delete node.dataset.ossVisibilityPriority;
    delete (el as HTMLElement).dataset.ossHidden;
  }
  const win = window as Window & {
    __ossCaptureState?: {
      style: HTMLStyleElement;
      positions: Array<{ el: HTMLElement; left: number; top: number }>;
      behavior: Array<{ el: HTMLElement; value: string; priority: string }>;
      colors: Array<{ el: HTMLElement; value: string; priority: string }>;
    };
  };
  const state = win.__ossCaptureState;
  if (state) {
    // Restore position while smooth scrolling and scroll snapping are disabled.
    for (const { el, left, top } of state.positions) {
      el.scrollLeft = left;
      el.scrollTop = top;
    }
    for (const { el, value, priority } of state.behavior) {
      if (value) el.style.setProperty('scroll-behavior', value, priority);
      else el.style.removeProperty('scroll-behavior');
    }
    for (const { el, value, priority } of state.colors) {
      if (value) el.style.setProperty('scrollbar-color', value, priority);
      else el.style.removeProperty('scrollbar-color');
    }
    state.style.remove();
    delete win.__ossCaptureState;
  }
  const scroller = document.querySelector<HTMLElement>('[data-oss-scroller="1"]');
  if (scroller) delete scroller.dataset.ossScroller;
}
