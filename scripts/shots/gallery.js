/* Draws one slide, or any one frame of the video. gallery.mjs calls these. */
const scene = (id) => document.getElementById(id);
const clamp = (u) => Math.min(1, Math.max(0, u));
/** Material's standard easing, near enough: fast out, slow in. */
const ease = (u) => 1 - (1 - clamp(u)) ** 3;
const smooth = (u) => clamp(u) ** 2 * (3 - 2 * clamp(u));
const between = (n, from, to) => (n - from) / (to - from);
const mix = (a, b, u) => a + (b - a) * u;

window.showSlide = (id) => {
  for (const el of document.querySelectorAll('.scene')) el.classList.toggle('on', el.id === id);
};

/** Puts a locale's headings and captures in place of the English ones. */
window.localize = (headings, locale) => {
  document.documentElement.lang = locale.replace('_', '-');
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  for (const img of document.images) {
    const src = img.getAttribute('src');
    if (src.startsWith('captures/')) img.src = src.replace('captures/', `captures/${locale}/`);
  }
  for (const [id, [before, phrase, after]] of Object.entries(headings)) {
    const h1 = document.querySelector(`#${id} h1`);
    const pill = h1.querySelector('.pill');
    pill.lastChild.data = phrase;
    h1.replaceChildren(before, pill, after);
    const text = document.createRange();
    text.selectNodeContents(h1);
    const { width } = text.getBoundingClientRect();
    if (width > 1200) h1.style.transform = `scale(${1200 / width})`;
  }
};

const IN = 12;
const OUT = 6;
const HOLD = 26;
const pointer = scene('cursor');
let plan = [];

function drawPointer(x, y, down) {
  pointer.removeAttribute('hidden');
  // The arrow's tip is at 5/24, 2.5/24 of its box.
  pointer.style.transform = `translate(${x - 7}px, ${y - 3.5}px) scale(${down ? 0.86 : 1})`;
  pointer.style.transformOrigin = '7px 3.5px';
}

/** One click takes the whole page: pointer, scroll, then the long result. */
function drawPage(n) {
  const [browser, long, popup, result, icon] = [
    '.browser',
    '.long',
    '.popup',
    '.result',
    '.ext',
  ].map((selector) => document.querySelector(`#page ${selector}`));
  popup.style.display = 'none';
  const split = ease(between(n, 118, 146));
  browser.style.left = `${mix(224, 48, split)}px`;
  result.style.opacity = split;
  result.style.transform = `translateY(calc(-50% + ${mix(160, 0, split)}px))`;
  const travel = long.offsetHeight - long.parentElement.offsetHeight + 120;
  const scroll = smooth(between(n, 56, 84)) * 0.5 + smooth(between(n, 88, 114)) * 0.5;
  long.style.transform = `translateY(${-travel * scroll}px)`;
  const r = icon.getBoundingClientRect();
  const u = smooth(between(n, 14, 42));
  if (n < 70) {
    drawPointer(mix(620, r.x + 12, u), mix(560, r.y + 12, u), n >= 46 && n < 51);
  }
}

/** Plays a tape into the scene's `.ui` image, with a slow push in. */
async function drawTape(id, frames, n, length, push) {
  const img = document.querySelector(`#${id} .ui`);
  const frame = frames[Math.min(frames.length - 1, Math.max(0, n - IN))];
  if (img.src !== frame.src) {
    img.src = frame.src;
    await img.decode();
  }
  img.style.scale = mix(1, push, smooth(n / length));
  if (frame.x == null) return;
  const r = img.getBoundingClientRect();
  drawPointer(r.x + frame.x * r.width, r.y + frame.y * r.height, frame.down);
}

window.loadVideo = (tapes) => {
  const taped = (id, push) => {
    const length = IN + tapes[id].length + HOLD;
    return { id, length, draw: (n) => drawTape(id, tapes[id], n, length, push) };
  };
  plan = [
    { id: 'page', length: 184, draw: drawPage },
    taped('steps', 1.04),
    taped('blur', 1.04),
    taped('pdf', 1),
    taped('zoom', 1),
    { id: 'end', length: 66, draw: () => {} },
  ];
  return plan.reduce((sum, part) => sum + part.length, 0);
};

window.showFrame = async (index) => {
  let n = index;
  let at = 0;
  while (n >= plan[at].length) n -= plan[at++].length;
  const { id, length, draw } = plan[at];
  window.showSlide(id);
  pointer.setAttribute('hidden', '');
  await draw(n);
  // The first frame is the video's thumbnail, so it starts fully drawn, and
  // the last scene stays until the end.
  const enter = at === 0 ? 1 : ease(between(n, 0, IN));
  const leave = at === plan.length - 1 ? 0 : clamp(between(n, length - OUT, length));
  const el = scene(id);
  el.style.opacity = enter * (1 - leave);
  el.style.transform = `translateY(${mix(28, 0, enter)}px)`;
  pointer.style.opacity = enter * (1 - leave);
};
