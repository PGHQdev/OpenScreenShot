import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { capture, CaptureOptions } from '../src/capture';
import { decodePng } from './png';

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const BLACK = [0, 0, 0];
const page = (css: string, body: string) =>
  `<!doctype html><style>body{margin:0;background:#fff}${css}</style><body>${body}</body>`;
const bar = (color: string, css = '') =>
  `<div style="height:50px;background:${color};${css}"></div>`;
const gap = (height: number) => `<div style="height:${height}px"></div>`;

const PAGES: Record<string, string> = {
  '/late': page(
    '',
    `Loading<script>setTimeout(() => { document.body.innerHTML = '${bar('#f00')}'; }, 1500)</script>`,
  ),
  '/reveal': page(
    '#end{visibility:hidden}',
    `${gap(1500)}<div id="end">${bar('#f00')}</div><script>
      new IntersectionObserver((e) => { if (e[0].isIntersecting) end.style.visibility = 'visible'; })
        .observe(end)</script>`,
  ),
  '/shell': page(
    'html,body{height:100%;overflow:hidden}.shell{display:flex;height:100vh}nav{width:100px;background:#00f}main{flex:1;overflow:auto}',
    `<div class="shell"><nav></nav><main>${gap(1500)}${bar('#f00')}</main></div>`,
  ),
  '/box': page(
    '.box{height:200px;overflow:auto}',
    `<div class="box">${gap(900)}${bar('#f00')}</div>${bar('#00f')}${gap(500)}`,
  ),
  '/hero': page('.hero{height:100vh;background:#00f}', `<div class="hero"></div>${bar('#f00')}`),
  '/feed': page(
    '',
    `<div id="feed">${gap(600)}</div><div id="more" style="height:1px"></div><script>
      const io = new IntersectionObserver((e) => {
        if (!e[0].isIntersecting) return;
        feed.insertAdjacentHTML('beforeend', '${gap(600)}');
        io.unobserve(more); io.observe(more);
      });
      io.observe(more)</script>`,
  ),
  '/tall': page('', `${bar('#f00')}${gap(19_900)}${bar('#00f')}`),
  '/endless': page('body{height:1000000px}', ''),
  '/redirect': page(
    '',
    `Redirecting<script>setTimeout(() => { location.href = '/target'; }, 1500)</script>`,
  ),
  '/target': page('', bar('#f00')),
  '/prose': page(
    '.box{height:100px;overflow:auto;font:20px/30px monospace}',
    `<div class="box"><p><a href="#">link</a> ${'word '.repeat(400)}</p></div>${bar('#f00')}${gap(400)}`,
  ),
  '/card': page(
    '.box{height:100px;overflow:auto}',
    `<div class="box"><div style="height:900px">Card</div></div>${gap(400)}`,
  ),
  '/rotator': page(
    '.hero{height:100vh}.hero div{height:100%;background:#00f}',
    `<div class="hero" id="hero"><div></div></div>${gap(600)}<script>
      setInterval(() => { hero.innerHTML = '<div></div>'; }, 100)</script>`,
  ),
};

let server: Server;
let base: string;
beforeAll(async () => {
  server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(PAGES[req.url ?? '/'] ?? '');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const shot = async (path: string, extra: Record<string, unknown> = {}) =>
  decodePng(
    await capture(
      CaptureOptions.parse({ url: base + path, width: 400, height: 300, fullPage: true, ...extra }),
    ),
  );

test.concurrent('content that replaces a loading screen is captured', async () => {
  expect((await shot('/late', { fullPage: false })).pixel(200, 25)).toEqual(RED);
});

test.concurrent('content that appears on scroll is captured', async () => {
  expect((await shot('/reveal')).pixel(200, 1525)).toEqual(RED);
});

test.concurrent('an app shell shows its whole panel and its side menu', async () => {
  const png = await shot('/shell');
  expect(png.height).toBe(1550);
  expect(png.pixel(200, 1525)).toEqual(RED);
  expect(png.pixel(50, 1525)).toEqual(BLUE);
});

test.concurrent('an inner scroll box grows, and the content below it moves down', async () => {
  const png = await shot('/box');
  expect(png.pixel(200, 925)).toEqual(RED);
  expect(png.pixel(200, 975)).toEqual(BLUE);
});

test.concurrent('a section sized to the window keeps its size', async () => {
  const png = await shot('/hero');
  expect(png.height).toBe(350);
  expect(png.pixel(200, 325)).toEqual(RED);
});

test.concurrent('a feed with no end stops growing', async () => {
  const png = await shot('/feed');
  expect(png.height).toBeGreaterThan(8000);
  expect(png.height).toBeLessThan(16_384);
});

test.concurrent('a page above the texture limit is joined from bands', async () => {
  const png = await shot('/tall');
  expect(png.height).toBe(20_000);
  expect(png.pixel(200, 25)).toEqual(RED);
  expect(png.pixel(200, 10_000)).toEqual([255, 255, 255]);
  expect(png.pixel(200, 19_975)).toEqual(BLUE);
});

test.concurrent('a page above the full-page limit fails', async () => {
  await expect(shot('/endless')).rejects.toThrow('above the 65536px full-page limit');
});

test.concurrent('a loading screen that redirects is followed', async () => {
  expect((await shot('/redirect', { fullPage: false })).pixel(200, 25)).toEqual(RED);
});

test.concurrent('a text box with a link in it grows', async () => {
  expect((await shot('/prose')).height).toBeGreaterThan(1500);
});

test.concurrent('a box that ends in a tall card grows', async () => {
  expect((await shot('/card')).height).toBe(1300);
});

test.concurrent('a section that replaces its content keeps its size', async () => {
  expect((await shot('/rotator')).height).toBe(900);
});

test.concurrent('redaction covers content inside an expanded app shell', async () => {
  const png = await shot('/shell', { redact: { selectors: ['main div:last-child'] } });
  expect(png.pixel(200, 1525)).toEqual(BLACK);
});
