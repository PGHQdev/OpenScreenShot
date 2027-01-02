// Renders the Chrome Web Store gallery: five slides (store/screenshots/),
// the two promo tiles (media/store/) and, with --video, the store video
// (store/video/openscreenshot.mp4, not tracked).
//
// Slides and video come from gallery.html, and every piece of product UI in them is the
// built dist/, driven headless with real pointer input. Each interaction is
// taped one frame per pointer step; the slide shows a tape's last frame, and
// the video plays the tape with a drawn cursor, because headless Chrome draws
// none. The browser window around the sample page is drawn in gallery.html.
//
// Run with: pnpm run build && pnpm run shots:gallery [--video]
// The video needs ffmpeg on the PATH.
//
// OSS_LOCALE=de renders the slides in German into store/screenshots/de/: the
// UI from that locale's catalog, the headings and the sample shop's text from
// gallery-copy.json. The tiles and the video are English only, because the
// store takes one of each.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { assertDistFresh, loadPuppeteer, serveDist } from '../../tests/browser/dist-server.mjs';
import {
  installEditorChromeStub,
  installPopupChromeStub,
  installRecorderChromeStub,
  seedRecorderSession,
} from './render.mjs';

const CHROME =
  process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SHOTS_DIR, '..', '..');
const LOCALE = process.env.OSS_LOCALE || 'en';
const LANG = LOCALE.replace('_', '-');
const RTL = LOCALE === 'ar';
const SUBDIR = LOCALE === 'en' ? '' : LOCALE;
const CAPTURES_DIR = join(SHOTS_DIR, 'captures', SUBDIR);
const SLIDES_DIR = join(ROOT, 'store/screenshots', SUBDIR);
const VIDEO = join(ROOT, 'store/video/openscreenshot.mp4');
const SLIDES = ['page', 'steps', 'blur', 'pdf', 'zoom'];
const TILES = [
  { name: 'promo-tile', width: 440, height: 280 },
  { name: 'marquee', width: 1400, height: 560 },
];
const FPS = 30;
const DPR = 3;
const SETTINGS = { theme: 'light' };
const SEED_TIME = Date.UTC(2026, 7, 30, 9, 0, 0);

const settle = (ms) => new Promise((done) => setTimeout(done, ms));
const COPY =
  LOCALE === 'en'
    ? null
    : JSON.parse(await readFile(join(SHOTS_DIR, 'gallery-copy.json'), 'utf8'))[LOCALE];
if (COPY === undefined) throw new Error(`gallery-copy.json has no "${LOCALE}"`);
/** A sample page's x, mirrored where the page runs right to left. */
const pageX = (x) => (RTL ? 1100 - x : x);
const captureFile = (name) => join(CAPTURES_DIR, `gallery-${name}.png`);

/** A tab whose documents carry the locale, which picks the right Han glyphs. */
async function newPage(browser) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument((lang) => {
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.lang = lang;
    });
  }, LANG);
  return page;
}

/** Swaps the sample page's English text for the locale's, in the page. */
function translatePage(strings) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) if (walker.currentNode.data.trim()) texts.push(walker.currentNode);
  // System CJK fonts have taller lines. Each element keeps the height of its
  // English line, so every row stays where the scripted pointer expects it.
  const heights = texts.map((text) => {
    const range = document.createRange();
    range.selectNodeContents(text);
    const normal = getComputedStyle(text.parentElement).lineHeight === 'normal';
    return normal ? range.getClientRects()[0].height : null;
  });
  texts.forEach((text, i) => {
    if (heights[i]) text.parentElement.style.lineHeight = `${heights[i]}px`;
    const translated = strings[text.data.trim()];
    if (translated) text.data = translated;
  });
}

async function openSample(browser, name, dpr, copy = COPY) {
  const page = await newPage(browser);
  await page.setViewport({ width: 1100, height: 2100, deviceScaleFactor: dpr });
  await page.goto(pathToFileURL(join(SHOTS_DIR, name)).href);
  // Without the fixed min-height the page ends where its content does.
  await page.addStyleTag({ content: 'body { min-height: 0 !important; }' });
  if (copy && RTL) await page.$eval('html', (html) => (html.dir = 'rtl'));
  // Tight tracking pulls joined letters apart.
  if (copy && ['ar', 'hi'].includes(LOCALE)) {
    await page.addStyleTag({ content: '* { letter-spacing: 0 !important; }' });
  }
  if (copy) await page.evaluate(translatePage, copy.page);
  return page;
}

/** A sample page at its content height, or the `clip` region of it, as PNG bytes. */
async function samplePage(browser, name, dpr, clip) {
  const page = await openSample(browser, name, dpr);
  const height = await page.evaluate(() => document.body.offsetHeight);
  const whole = { x: 0, y: 0, width: 1100, height };
  const png = Buffer.from(await page.screenshot({ type: 'png', clip: clip ?? whole }));
  await page.close();
  return png;
}

const dataUrl = (png) => `data:image/png;base64,${png.toString('base64')}`;

/**
 * Real pointer input on `page`, with one taped frame per step when `dir` is
 * set. A frame is the `clip` area as a JPEG plus the pointer's place in it, as
 * fractions of its size.
 */
class Tape {
  constructor(page, name, clip, dir, start) {
    Object.assign(this, { page, name, clip, dir, frames: [], at: start, down: false });
  }
  async snap(count = 1) {
    if (!this.dir) return;
    if (this.track) this.clip = await boxOf(this.page, this.track);
    const file = join(this.dir, `${this.name}-${this.frames.length}.jpg`);
    await this.page.screenshot({
      path: file,
      type: 'jpeg',
      quality: 92,
      optimizeForSpeed: true,
      clip: this.clip,
    });
    const { x, y, width, height } = this.clip;
    const frame = {
      src: pathToFileURL(file).href,
      x: (this.at[0] - x) / width,
      y: (this.at[1] - y) / height,
      down: this.down,
    };
    for (let i = 0; i < count; i += 1) this.frames.push(frame);
  }
  /** Moves the pointer to `to` over `steps` eased frames. */
  async move(to, steps) {
    const from = this.at;
    for (let i = 1; i <= steps; i += 1) {
      const u = i / steps;
      const e = u * u * (3 - 2 * u);
      this.at = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      await this.page.mouse.move(...this.at);
      await this.snap();
    }
  }
  async press() {
    this.down = true;
    await this.page.mouse.down();
    await this.snap(3);
  }
  async release() {
    this.down = false;
    await this.page.mouse.up();
    await settle(200);
    await this.snap(4);
  }
  async click(to, steps) {
    await this.move(to, steps);
    await this.press();
    await this.release();
  }
}

/** The on-screen box of the first `selector`, as a screenshot clip. */
const boxOf = (page, selector) =>
  page.$eval(selector, (el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  });

/** The centre of the first element matching `selector` whose text is `text`. */
async function centreOf(page, selector, text) {
  const point = await page.$$eval(
    selector,
    (els, wanted) => {
      const el = els.find((e) => wanted == null || e.textContent.trim().startsWith(wanted));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    },
    text,
  );
  if (!point) throw new Error(`gallery: no ${selector} with the text "${text}"`);
  return point;
}

async function openEditor(browser, base, messages, png, size, settings, viewport) {
  const page = await newPage(browser);
  await page.setViewport({ ...viewport, deviceScaleFactor: DPR });
  await page.evaluateOnNewDocument(installEditorChromeStub, messages, {
    'openscreenshot:settings': { ...SETTINGS, ...settings },
    'openscreenshot:last-capture': {
      dataUrl: dataUrl(png),
      ...size,
      mode: 'region',
      title: 'Checkout',
      url: 'https://shop.example/checkout',
      capturedAt: SEED_TIME,
    },
  });
  await page.goto(`${base}/src/editor/index.html`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.toolbar');
  await settle(900);
  return page;
}

/** Where each filled-in checkout field's text ends, as an unmirrored page x. */
async function fieldEnds(browser) {
  const page = await openSample(browser, 'page-checkout.html', 1);
  const boxes = await page.$$eval('label span', (spans) =>
    spans.map((span) => {
      const range = document.createRange();
      range.selectNodeContents(span);
      const { left, right } = range.getBoundingClientRect();
      return { left, right };
    }),
  );
  const ends = boxes.map(({ left, right }) => (RTL ? pageX(left) : right));
  await page.close();
  const [email, , , address, , , payment] = ends;
  return { email, address, payment };
}

/**
 * The editor on one region of the checkout page. `act` draws on it through a
 * tape and a map from the page's own pixels to the screen.
 */
async function tapeMarkup(
  browser,
  base,
  messages,
  dir,
  { name, region: ltrRegion, density, key, last, marks, act },
) {
  const region = RTL ? { ...ltrRegion, x: pageX(ltrRegion.x + ltrRegion.width) } : ltrRegion;
  const png = await samplePage(browser, 'page-checkout.html', density, region);
  const size = { width: region.width * density, height: region.height * density };
  const settings = {
    annotationStrokeWidth: 14,
    annotationFontSize: 72,
    toolRail: ['step', 'highlight', 'arrow', 'text', 'blur'],
  };
  const page = await openEditor(browser, base, messages, png, size, settings, {
    width: 900,
    height: 723,
  });
  // The first tool opens the style bar, which resizes the stage: everything
  // below is measured after that.
  await page.$eval('.stage-canvas', (el) => el.focus());
  await page.keyboard.press(key);
  await page.waitForSelector('.stylebar');
  await settle(500);
  // The tool rail and the picture; the header and the banner stay out.
  const clip = await page.evaluate(() => {
    const rail = document.querySelector('.toolbar').getBoundingClientRect();
    const stage = document.querySelector('.stage-canvas').getBoundingClientRect();
    const y = Math.max(rail.top, stage.top);
    return { x: 0, y, width: innerWidth, height: stage.bottom - y };
  });
  // The picture is the only pure white in the stage, so one row and one
  // column of pixels give its box.
  const box = await page.$eval('.stage-canvas', (el) => {
    const ctx = el.getContext('2d');
    const rect = el.getBoundingClientRect();
    const dpr = el.width / rect.width;
    const span = (data) => {
      const hits = [];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] + data[i + 1] + data[i + 2] === 765) hits.push(i / 4);
      }
      return { from: hits[0] / dpr, to: hits[hits.length - 1] / dpr };
    };
    const row = span(ctx.getImageData(0, el.height >> 1, el.width, 1).data);
    const column = span(ctx.getImageData(el.width >> 1, 0, 1, el.height).data);
    return { x: rect.x + row.from, y: rect.y + column.from, width: row.to - row.from };
  });
  const scale = box.width / region.width;
  const at = (x, y) => [box.x + (pageX(x) - region.x) * scale, box.y + (y - region.y) * scale];
  const color = async (index) => {
    const swatch = (await page.$$('.stylebar .swatch'))[index];
    await swatch.click();
    await page.waitForFunction((el) => el.getAttribute('aria-pressed') === 'true', {}, swatch);
    await settle(200);
  };

  const tape = new Tape(page, name, clip, dir, [clip.x + 560, clip.y + clip.height - 20]);
  await act({ page, tape, at, color, ends: await fieldEnds(browser) });
  const drawn = await page.$eval('.toolbar-count span', (el) => Number(el.textContent));
  if (drawn !== marks) throw new Error(`gallery ${name}: expected ${marks} marks, found ${drawn}`);
  // Drop the last mark's handles, and the focus ring with them.
  await page.keyboard.press('Escape');
  await page.keyboard.press(last);
  await page.evaluate(() => document.activeElement?.blur());
  await settle(200);
  await tape.snap();
  await page.screenshot({ path: captureFile(name), clip });
  await page.close();
  return tape.frames;
}

const tapeSteps = (browser, base, messages, dir) =>
  tapeMarkup(browser, base, messages, dir, {
    name: 'steps',
    region: { x: 20, y: 426, width: 620, height: 318 },
    key: 'h',
    last: 's',
    density: 3,
    marks: 4,
    act: async ({ page, tape, at, color, ends }) => {
      await color(2); // yellow
      await tape.move(at(60, 613), 14);
      await tape.press();
      await tape.move(at(ends.payment - 2, 613), 16);
      await tape.release();
      // Deselect, because a color click also recolors the selected mark. The
      // tool comes straight back, so the style bar keeps the stage in place.
      await page.keyboard.press('Escape');
      await page.keyboard.press('h');
      await page.evaluate(() => document.activeElement?.blur());
      await settle(400);
      await tape.click(
        await centreOf(page, '.toolbar button', messages.editorToolStep.message),
        18,
      );
      await color(0); // red
      for (const y of [484, 613, 686]) await tape.click(at(572, y), y === 484 ? 20 : 12);
    },
  });

const tapeBlur = (browser, base, messages, dir) =>
  tapeMarkup(browser, base, messages, dir, {
    name: 'blur',
    region: { x: 20, y: 138, width: 620, height: 302 },
    key: 'b',
    last: 'b',
    density: 2,
    marks: 2,
    act: async ({ page, tape, at, ends }) => {
      // The default strength suits a 1x capture; at 2x it leaves the text readable.
      const slider = `.stylebar input[aria-label="${messages.editorAriaBlurStrength.message}"]`;
      await page.focus(slider);
      await page.keyboard.press('Home');
      for (let strength = 2; strength < 16; strength += 1) await page.keyboard.press('ArrowRight');
      const strength = await page.$eval(slider, (el) => el.value);
      if (strength !== '16') throw new Error(`gallery blur: the strength is ${strength}`);
      await settle(200);
      for (const [from, to] of [
        [at(54, 177), at(ends.email + 8, 209)],
        [at(54, 387), at(ends.address + 8, 419)],
      ]) {
        await tape.move(from, 16);
        await tape.press();
        await tape.move(to, 18);
        await tape.release();
      }
    },
  });

/** The export dialog: the pointer goes from PNG to PDF, then to Export. */
async function tapePdf(browser, base, messages, dir) {
  const png = await samplePage(browser, 'page-store.html', 1);
  const { width, height } = await sharp(png).metadata();
  const page = await openEditor(
    browser,
    base,
    messages,
    png,
    { width, height },
    {},
    { width: 1100, height: 900 },
  );
  await page.mouse.click(
    ...(await centreOf(page, 'header button', messages.editorSaveImage.message)),
  );
  await page.waitForSelector('.modal[role="dialog"]');
  await settle(500);
  const card = (label) => centreOf(page, '.format-card', label);
  const dialog = '.modal[role="dialog"]';
  const clip = await boxOf(page, dialog);
  const tape = new Tape(page, 'pdf', clip, dir, [clip.x + clip.width * 0.62, clip.y + 290]);
  // Picking PDF makes the dialog taller, so each frame follows its box.
  tape.track = dialog;
  await tape.snap(20);
  await tape.click(await card('PDF'), 24);
  await page.evaluate(() => document.activeElement?.blur());
  await settle(200);
  await tape.snap();
  await page.screenshot({ path: captureFile('pdf'), clip: await boxOf(page, dialog) });
  const selected = await page.$eval('.format-card.is-selected', (el) => el.textContent);
  if (!selected.startsWith('PDF')) throw new Error(`gallery pdf: "${selected}" is selected`);
  await page.close();
  return tape.frames;
}

/** How far a translation moves the store page's button, in page pixels. */
async function buttonShift(browser) {
  const [english, translated] = await Promise.all(
    [null, COPY].map(async (copy) => {
      const page = await openSample(browser, 'page-store.html', 1, copy);
      const centre = await centreOf(page, '.cta');
      await page.close();
      return centre;
    }),
  );
  return [translated[0] - english[0], translated[1] - english[1]];
}

/** The recorder's preview and timeline, played through its two auto zooms. */
// The tape ends inside the second zoom, before the recording's last frames.
const RECORDING = { ms: 7000, end: 5900, still: 2200 };
async function tapeZoom(browser, base, messages, dir) {
  const page = await newPage(browser);
  await page.setViewport({ width: 1200, height: 660, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(installRecorderChromeStub, messages, {
    'openscreenshot:settings': SETTINGS,
  });
  await page.goto(`${base}/src/recorder/index.html`, { waitUntil: 'load' });
  // Cursor events are in the recorded 960x600 viewport, which shows the
  // 1100-wide page scaled down. The page scrolls
  // between the two clicks, while the auto zoom is out.
  const [dx, dy] = (await buttonShift(browser)).map((d) => (d * 960) / 1100);
  const button = [150 + dx, 268 + dy];
  const path = [
    [0, 620, 470],
    [500, 620, 470],
    [1300, ...button],
    [3000, ...button],
    [4700, 478, 330],
    [7000, 478, 330],
  ];
  const events = [];
  for (let i = 1; i < path.length; i += 1) {
    const [t0, x0, y0] = path[i - 1];
    const [t1, x1, y1] = path[i];
    for (let t = t0; t < t1; t += 33) {
      const u = (t - t0) / (t1 - t0);
      const e = u * u * (3 - 2 * u);
      events.push({ kind: 'move', t, x: x0 + (x1 - x0) * e, y: y0 + (y1 - y0) * e });
    }
  }
  events.push(
    { kind: 'click', t: 1400, x: button[0], y: button[1] },
    { kind: 'click', t: 4900, x: 478, y: 330 },
  );
  events.sort((a, b) => a.t - b.t);
  const sessionId = 'gallery-session';
  await page.evaluate(seedRecorderSession, {
    sessionId,
    segmentId: 'gallery-segment',
    seedTime: SEED_TIME,
    pageDataUrl: dataUrl(await samplePage(browser, 'page-store.html', 2)),
    scene: {
      frames: (RECORDING.ms * 30) / 1000,
      density: 2,
      pan: { by: 674, from: 96, to: 132 },
      events,
    },
  });
  await page.goto(`${base}/src/recorder/index.html?session=${sessionId}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('.rec-tl-zoom').length === 2, {
    timeout: 15_000,
  });
  await settle(800);
  // The seek drag below must not select the ruler's time labels.
  await page.addStyleTag({ content: '* { user-select: none !important; }' });
  const clip = await boxOf(page, '.rec-main');
  const track = await boxOf(page, '.rec-tl-ruler');
  const ruler = { ...track, y: track.y + track.height / 2 };
  await page.waitForFunction(() => document.querySelector('.rec-video')?.duration > 0);
  const total = await page.$eval('.rec-video', (el) => el.duration * 1000);
  const seek = async (ms) => {
    await page.mouse.move(ruler.x + (ruler.width * ms) / total, ruler.y);
    await settle(110);
    // The preview is cleared until the video has decoded the sought frame.
    for (let tries = 0; ; tries += 1) {
      const drawn = await page.$eval('.rec-canvas', (el) => {
        const { width, height } = el;
        return el.getContext('2d').getImageData(width >> 1, height >> 1, 1, 1).data[3] > 0;
      });
      if (drawn) return;
      if (tries === 20) throw new Error(`gallery zoom: the preview is empty at ${ms} ms`);
      await settle(50);
    }
  };
  const frames = [];
  await page.mouse.move(ruler.x + 1, ruler.y);
  await page.mouse.down();
  if (dir) {
    for (let ms = 300; ms < RECORDING.end; ms += 1000 / FPS) {
      await seek(ms);
      const file = join(dir, `zoom-${frames.length}.jpg`);
      await page.screenshot({
        path: file,
        type: 'jpeg',
        quality: 92,
        optimizeForSpeed: true,
        clip,
      });
      frames.push({ src: pathToFileURL(file).href });
    }
  }
  await seek(RECORDING.still);
  await page.mouse.up();
  await settle(400);
  await page.screenshot({ path: captureFile('zoom'), clip });
  await page.close();
  return frames;
}

async function capturePopup(browser, base, messages) {
  const page = await newPage(browser);
  await page.setViewport({ width: 340, height: 900, deviceScaleFactor: DPR });
  await page.evaluateOnNewDocument(installPopupChromeStub, messages, {
    'openscreenshot:settings': SETTINGS,
  });
  await page.goto(`${base}/src/popup/index.html`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.modes');
  await settle(300);
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const height = await page.$eval('.app', (el) => Math.ceil(el.getBoundingClientRect().bottom));
  await page.screenshot({
    path: captureFile('popup'),
    clip: { x: 0, y: 0, width: 340, height },
  });
  await page.close();
}

async function openTemplate(browser, name, viewport) {
  const page = await browser.newPage();
  page.on('pageerror', (err) => {
    throw err;
  });
  await page.setViewport(viewport);
  await page.goto(pathToFileURL(join(SHOTS_DIR, name)).href, { waitUntil: 'networkidle0' });
  if (COPY) {
    await page.evaluate((headings, lang) => window.localize(headings, lang), COPY.headings, LOCALE);
    await page.waitForNetworkIdle();
  }
  await page.evaluate(() => document.fonts.ready);
  const broken = await page.evaluate(() =>
    [...document.images].filter((img) => !img.naturalWidth).map((img) => img.getAttribute('src')),
  );
  if (broken.length > 0) throw new Error(`${name}: did not load: ${broken.join(', ')}`);
  return page;
}

async function renderSlides(browser) {
  await mkdir(SLIDES_DIR, { recursive: true });
  const page = await openTemplate(browser, 'gallery.html', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 2,
  });
  for (const [i, id] of SLIDES.entries()) {
    await page.evaluate((scene) => window.showSlide(scene), id);
    const png = await page.screenshot({ type: 'png' });
    const out = join(SLIDES_DIR, `slide-${i + 1}.png`);
    // 24-bit PNG with no alpha at 1280x800, as the store requires.
    await sharp(png)
      .resize(1280, 800)
      .flatten({ background: '#ffffff' })
      .png({ compressionLevel: 9 })
      .toFile(out);
    console.log(`✓ ${join('store/screenshots', SUBDIR, `slide-${i + 1}.png`)}`);
  }
  await page.close();
}

/** The store takes one pair of tiles for every language, at exact sizes. */
async function renderTiles(browser) {
  for (const { name, width, height } of TILES) {
    const page = await openTemplate(browser, `${name}.html`, {
      width,
      height,
      deviceScaleFactor: 2,
    });
    const png = await page.screenshot({ type: 'png' });
    await sharp(png)
      .resize(width, height)
      .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
      .toFile(join(ROOT, `media/store/${name}.jpg`));
    await page.close();
    console.log(`✓ media/store/${name}.jpg`);
  }
}

async function renderVideo(browser, tapes, work) {
  await mkdir(dirname(VIDEO), { recursive: true });
  // Any frame can be drawn on its own, so four pages share the work.
  const workers = 4;
  const counts = await Promise.all(
    Array.from({ length: workers }, async (_, worker) => {
      // 1280x720 at 1.5x is 1920x1080.
      const page = await openTemplate(browser, 'gallery.html', {
        width: 1280,
        height: 720,
        deviceScaleFactor: 1.5,
      });
      const count = await page.evaluate((t) => window.loadVideo(t), tapes);
      for (let n = worker; n < count; n += workers) {
        await page.evaluate((i) => window.showFrame(i), n);
        await page.screenshot({
          path: join(work, `frame-${n}.jpg`),
          type: 'jpeg',
          quality: 96,
          optimizeForSpeed: true,
        });
      }
      await page.close();
      return count;
    }),
  );
  await promisify(execFile)('ffmpeg', [
    ...['-y', '-v', 'error', '-framerate', String(FPS), '-i', join(work, 'frame-%d.jpg')],
    ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'],
    ...['-c:v', 'libx264', '-crf', '16', '-colorspace', 'bt709'],
    ...['-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', VIDEO],
  ]);
  console.log(`✓ store/video/openscreenshot.mp4 (${(counts[0] / FPS).toFixed(1)} s)`);
}

const video = process.argv.includes('--video');
if (video && COPY) throw new Error('the video is English only');
await assertDistFresh(ROOT);
const catalog = async (locale) =>
  JSON.parse(await readFile(join(ROOT, 'dist/_locales', locale, 'messages.json'), 'utf8'));
// Chrome falls back to English for each key that a partial catalog leaves out.
const messages = { ...(await catalog('en')), ...(await catalog(LOCALE)) };
const puppeteer = await loadPuppeteer(ROOT);
const work = await mkdtemp(join(tmpdir(), 'oss-gallery-'));
const server = await serveDist(join(ROOT, 'dist'));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  userDataDir: join(work, 'profile'),
  args: ['--no-first-run', '--no-default-browser-check', '--hide-scrollbars'],
});
try {
  await mkdir(CAPTURES_DIR, { recursive: true });
  const dir = video ? work : null;
  // Every capture has its own page, so they run side by side.
  const [steps, blur, pdf, zoom] = await Promise.all([
    tapeSteps(browser, base, messages, dir),
    tapeBlur(browser, base, messages, dir),
    tapePdf(browser, base, messages, dir),
    tapeZoom(browser, base, messages, dir),
    capturePopup(browser, base, messages),
    samplePage(browser, 'page-store.html', 2).then((png) => writeFile(captureFile('page'), png)),
  ]);
  await renderSlides(browser);
  if (!COPY) await renderTiles(browser);
  if (video) await renderVideo(browser, { steps, blur, pdf, zoom }, work);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  await rm(work, { recursive: true, force: true });
}
// A leftover timer otherwise holds the finished process open for five minutes.
process.exit();
