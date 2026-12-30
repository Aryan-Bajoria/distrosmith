'use strict';
const DURATION = 60;
const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, start, duration) => clamp((t - start) / duration);
const lerp = (a, b, x) => a + (b - a) * x;
const E = {
  linear: (x) => x,
  out3: (x) => 1 - (1 - x) ** 3,
  out5: (x) => 1 - (1 - x) ** 5,
  outExpo: (x) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)),
  in3: (x) => x ** 3,
  inOut: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  inOut5: (x) => (x < 0.5 ? 16 * x ** 5 : 1 - (-2 * x + 2) ** 5 / 2),
  outBack: (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
};
const mix = (a, b, x) => (typeof a === 'number' ? lerp(a, b, x) : Object.fromEntries(Object.keys(a).map((k) => [k, k in b ? lerp(a[k], b[k], x) : a[k]])));
/** Each key starts moving towards its value at `t`, over `d` seconds. */
function track(keys, t) {
  let value = keys[0].v;
  for (const key of keys.slice(1)) {
    if (t <= key.t) break;
    value = mix(value, key.v, (key.e ?? E.inOut)(prog(t, key.t, key.d ?? 1)));
  }
  return value;
}
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const show = (element, visible) => { element.style.display = visible ? '' : 'none'; };

/* ---------- text ---------- */
function setWords(element, html) {
  element.innerHTML = html.split('\n').map((line) => line.split(' ').map((word) => {
    const accent = word.startsWith('*');
    return `<span class="w"><span${accent ? ' class="accent"' : ''}>${accent ? word.slice(1) : word}</span></span>`;
  }).join(' ')).join('<br>');
  return [...element.querySelectorAll('.w > span')];
}
function reveal(spans, t, start, stagger = 0.07, duration = 0.8) {
  spans.forEach((span, i) => {
    const x = E.outExpo(prog(t, start + i * stagger, duration));
    span.style.transform = `translateY(${(1 - x) * 112}%)`;
  });
}
const exit = (element, t, start, duration = 0.4, distance = -40) => {
  const x = E.in3(prog(t, start, duration));
  element.style.opacity = 1 - x;
  return x * distance;
};

/* ---------- static content ---------- */
const introA = setWords($('introA'), 'Every distro you’ve used');
const introB = setWords($('introB'), 'was someone else’s idea.');
$('introCInner').innerHTML = '<span class="w"><span>Make</span></span><span class="w"><span>your</span></span><span class="w" style="position:relative;margin-right:0"><span>own.</span></span><i id="underline"></i>';
const introC = [...$('introCInner').querySelectorAll('.w > span')];
$('underline').style.cssText += 'left:auto;right:0;width:1.97em;';
const wordmark = setWords($('wordmark'), 'Distrosmith');
const endWord = setWords($('endWord'), 'Distrosmith');
const endTag = setWords($('endTag'), 'Forge your *own Linux.');
const wallA = setWords($('wallA'), 'Not mockups.');
const wallB = setWords($('wallB'), 'Real systems,\n*built *and *booted.');
const carTitle = setWords($('carTitle'), 'Every screen, start to finish.');

const CAPTIONS = [
  { n: '01', title: 'Start from\nany base.', sub: 'Arch, Fedora, Mint, Ubuntu, NixOS or Alpine. Rolling or fixed, changeable or read-only.', in: 8.5, out: 15.45 },
  { n: '02', title: 'Pick your\ndesktop.', sub: 'Thirteen to choose from, GNOME to Hyprland. The preview keeps up.', in: 16.0, out: 23.45 },
  { n: '03', title: 'Make it\n*yours.', sub: 'Palette, windows, fonts, wallpaper. One look across every toolkit.', in: 24.0, out: 30.1 },
  { n: '04', title: 'Mistakes,\ncaught early.', sub: 'Every choice is checked against the distribution’s real package lists.', in: 36.2, out: 39.75 },
  { n: '05', title: 'Build\nthe ISO.', sub: 'Live session and installer, for UEFI and BIOS.', in: 40.3, out: 45.45 },
].map((caption) => {
  const element = document.createElement('div');
  element.className = 'cap';
  element.innerHTML = `<div class="num mono"><span>${caption.n}</span><i></i></div><h2 class="display"></h2><p></p>`;
  $('caption').append(element);
  const title = setWords(element.querySelector('h2'), caption.title);
  element.querySelector('p').textContent = caption.sub;
  return { ...caption, element, title, line: element.querySelector('i'), num: element.querySelector('.num'), sub: element.querySelector('p') };
});

/* ---------- window footage ---------- */
const SHOTS = ['base-ubuntu', 'base-fedora', 'base-nixos', 'base-alpine', 'base-arch', 'desk-gnome', 'desk-kde', 'desk-cinnamon', 'desk-sway', 'desk-hyprland',
  'pal-tidewater', 'pal-catppuccin', 'pal-gruvbox', 'pal-rose', 'pal-dracula', 'pal-tidewater2', 'build-fix', 'build-ok'];
const images = Object.fromEntries(SHOTS.map((name) => {
  const image = new Image(); image.src = `shots/${name}.png`; $('view').prepend(image);
  return [name, image];
}));
const R = window.RECTS;
/** [time, rect clicked, shot shown afterwards] */
const CLICKS = [
  [10, 'base-fedora', 'base-fedora'], [11, 'base-nixos', 'base-nixos'], [12, 'base-alpine', 'base-alpine'], [13, 'base-arch', 'base-arch'],
  [15.5, 'nav-desktop', 'desk-gnome'],
  [18, 'desk-kde', 'desk-kde'], [19, 'desk-cinnamon', 'desk-cinnamon'], [20, 'desk-sway', 'desk-sway'], [21, 'desk-hyprland', 'desk-hyprland'],
  [23.5, 'nav-studio', 'pal-tidewater'],
  [26, 'pal-catp', 'pal-catppuccin'], [27, 'pal-gruv', 'pal-gruvbox'], [28, 'pal-rosé', 'pal-rose'], [29, 'pal-drac', 'pal-dracula'], [30, 'pal-tide', 'pal-tidewater2'],
  [38, 'fix', 'build-ok'], [40, 'build-go2', 'build-ok'],
].map(([t, rect, shot]) => ({ t, shot, x: R[rect].x + R[rect].w * (R[rect].w > 200 ? 0.3 : 0.5), y: R[rect].y + R[rect].h * 0.55 }));
const SHOT_TIMES = [{ t: 0, shot: 'base-ubuntu' }, ...CLICKS.map(({ t, shot }) => ({ t: t + 0.02, shot })), { t: 31, shot: 'build-fix' }].sort((a, b) => a.t - b.t);
const WAYPOINTS = [{ t: 9.0, x: 1180, y: 800 }, ...CLICKS.slice(0, 15), { t: 30.45, x: 520, y: 520 }, { t: 36.9, x: 760, y: 560 }, ...CLICKS.slice(15)];
const ripples = CLICKS.map((click) => { const element = document.createElement('div'); element.className = 'ripple'; $('overlays').append(element); return { ...click, element }; });
const issueGlow = document.createElement('div'); issueGlow.id = 'issueGlow'; $('overlays').append(issueGlow);
Object.assign(issueGlow.style, { left: `${R.issue.x}px`, top: `${R.issue.y}px`, width: `${R.issue.w}px`, height: `${R.issue.h}px` });

const STAGE_START = 40.75, STAGE_STEP = 0.375;
const stages = R.stages.map((rect, i) => {
  const row = document.createElement('div'); row.className = 'stageRow';
  Object.assign(row.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
  const dot = document.createElement('div'); dot.className = 'stageDot';
  Object.assign(dot.style, { left: `${rect.x + 15}px`, top: `${rect.y + rect.h / 2}px` });
  dot.innerHTML = '<svg viewBox="0 0 20 20"><circle class="spin" cx="10" cy="10" r="7" fill="none" stroke="#5cc2b4" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="26 44"/><g class="done"><circle cx="10" cy="10" r="9" fill="#5cc2b4"/><path d="M5.8 10.3l2.8 2.8 5.6-5.9" fill="none" stroke="#07211d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
  $('overlays').append(row, dot);
  return { ...rect, row, dot, spin: dot.querySelector('.spin'), done: dot.querySelector('.done'), start: STAGE_START + i * STAGE_STEP };
});
const BUILD_DONE = STAGE_START + stages.length * STAGE_STEP;

const WIDE = { cx: 720, cy: 468, s: 0.84, px: 1236, py: 545, rx: 2, ry: -7, o: 1 };
const BASE = { cx: 719, cy: 436, s: 1.3, px: 1310, py: 540, rx: 0, ry: 0, o: 1 };
const DESK = { cx: 836, cy: 436, s: 1.04, px: 1310, py: 545, rx: 0, ry: 0, o: 1 };
const PREVIEW = { cx: 1133, cy: 334, s: 1.95, px: 1300, py: 520, rx: 0, ry: 0, o: 1 };
const CHECK = { cx: 560, cy: 290, s: 1.5, px: 1190, py: 470, rx: 0, ry: 0, o: 1 };
const BUILD = { cx: 1136, cy: 440, s: 1.6, px: 1190, py: 545, rx: 0, ry: 0, o: 1 };
const CAMERA = [
  { v: { ...WIDE, py: 1560, s: 0.72, rx: 30, ry: -22, o: 0 } },
  { t: 8.0, d: 1.2, e: E.outExpo, v: WIDE },
  { t: 9.2, d: 1.0, e: E.inOut5, v: BASE },
  { t: 14.2, d: 1.0, e: E.inOut5, v: WIDE },
  { t: 16.5, d: 1.0, e: E.inOut5, v: DESK },
  { t: 21.25, d: 1.0, e: E.inOut5, v: PREVIEW },
  { t: 22.5, d: 0.9, e: E.inOut5, v: WIDE },
  { t: 24.4, d: 1.0, e: E.inOut5, v: DESK },
  { t: 25.4, d: 5.0, e: E.linear, v: { ...DESK, s: 1.085 } },
  { t: 30.42, d: 0.42, e: E.in3, v: { ...DESK, s: 0.8, ry: 16, px: 1150, o: 0 } },
  { t: 35.5, d: 0.01, v: { ...CHECK, px: 2500, ry: -24, s: 1.3, o: 0 } },
  { t: 36.0, d: 1.0, e: E.outExpo, v: CHECK },
  { t: 38.5, d: 1.3, e: E.inOut, v: { ...CHECK, cx: 590, cy: 330, s: 1.36, px: 1180, py: 520 } },
  { t: 40.12, d: 1.0, e: E.inOut5, v: BUILD },
  { t: 41.12, d: 4.4, e: E.linear, v: { ...BUILD, s: 1.66 } },
  { t: 45.78, d: 0.22, e: E.in3, v: { ...BUILD, s: 2.1, o: 0 } },
];

/* ---------- carousel ---------- */
const SURFACES = [['boot', 'BOOT MENU'], ['startup', 'STARTUP'], ['login', 'LOGIN'], ['desktop', 'DESKTOP'], ['lock', 'LOCK SCREEN']];
const cards = SURFACES.map(([name, label]) => {
  const card = document.createElement('div'); card.className = 'card'; card.innerHTML = `<img src="shots/surf-${name}.png" alt="">`; $('cards').append(card);
  const chip = document.createElement('span'); chip.textContent = label; $('carLabels').append(chip);
  return { card, chip };
});
const CAROUSEL = [{ v: -1.6 }, { t: 30.55, d: 0.9, e: E.outExpo, v: 0 }, ...[1, 2, 3, 4].map((i) => ({ t: 31 + i - 0.42, d: 0.62, e: E.inOut5, v: i })), { t: 35.55, d: 0.5, e: E.in3, v: 5.7 }];

/* ---------- wall ---------- */
const WALL = [
  [['hyprland-launcher', 'Hyprland', 'Arch'], ['cinnamon', 'Cinnamon', 'Ubuntu'], ['cosmic', 'COSMIC', 'Fedora'], ['mate', 'MATE', 'Ubuntu'], ['sway', 'Sway', 'Alpine']],
  [['budgie', 'Budgie', 'Fedora'], ['i3', 'i3', 'Arch'], ['labwc', 'labwc', 'Arch'], ['lxqt', 'LXQt', 'Ubuntu'], ['hyprland-lock', 'Hyprland lock screen', 'Arch']],
  [['mate', 'MATE', 'Ubuntu'], ['hyprland-launcher', 'Hyprland', 'Arch'], ['lxqt', 'LXQt', 'Ubuntu'], ['budgie', 'Budgie', 'Fedora'], ['cinnamon', 'Cinnamon', 'Ubuntu']],
];
const rows = WALL.map((shots, i) => {
  const row = document.createElement('div'); row.className = 'row';
  row.innerHTML = [...shots, ...shots].map(([file, desktop, base]) => `<div class="shot"><img src="shots/real-${file}.png" alt=""><span class="mono"><b>${desktop}</b> · ${base}</span></div>`).join('');
  $('wallPlane').append(row);
  return { row, y: (i - 1) * 484 - 225, direction: i === 1 ? 1 : -1 };
});
const ROW_WIDTH = 5 * (720 + 34);

/* ---------- grain ---------- */
(() => {
  const tile = document.createElement('canvas'); tile.width = tile.height = 256;
  const context = tile.getContext('2d'); const pixels = context.createImageData(256, 256);
  let seed = 1234567;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const value = seed >>> 24;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value; pixels.data[i + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  $('grain').style.backgroundImage = `url(${tile.toDataURL()})`;
  $('grain').style.mixBlendMode = 'overlay';
})();

/* ---------- colour of the light behind everything ---------- */
const GLOW = [
  { v: hexRgb('#3f8f86') }, { t: 5.9, d: 0.5, v: hexRgb('#5cc2b4') },
  { t: 26, d: 0.5, v: hexRgb('#b99af0') }, { t: 27, d: 0.5, v: hexRgb('#e0a82e') }, { t: 28, d: 0.5, v: hexRgb('#e3a6a3') }, { t: 29, d: 0.5, v: hexRgb('#a985f2') }, { t: 30, d: 0.5, v: hexRgb('#5cc2b4') },
  { t: 36, d: 0.8, v: hexRgb('#e8736c') }, { t: 38, d: 0.6, v: hexRgb('#5cc2b4') },
].map((key) => ({ ...key, v: key.v && { r: key.v[0], g: key.v[1], b: key.v[2] } }));

const LOCKUP_W = 190 + 44, bugTarget = { x: 112, y: 76, s: 0.18 };
let lockupWidth = 0;

function render(t) {
  /* background */
  const glow = track(GLOW, t);
  const energy = track([{ v: 0.1 }, { t: 5.9, d: 0.3, e: E.out3, v: 0.3 }, { t: 6.4, d: 2, v: 0.17 }, { t: 45.95, d: 0.15, v: 0.34 }, { t: 46.4, d: 3, v: 0.2 }, { t: 53.9, d: 0.2, v: 0.32 }, { t: 54.4, d: 3, v: 0.2 }], t);
  const ax = 62 + 14 * Math.sin(t * 0.21), ay = 34 + 12 * Math.cos(t * 0.17), bx = 22 + 10 * Math.cos(t * 0.13), by = 82 + 8 * Math.sin(t * 0.19);
  $('bg').style.background = `radial-gradient(1100px 820px at ${ax}% ${ay}%, rgba(${glow.r | 0},${glow.g | 0},${glow.b | 0},${energy}), transparent 70%), radial-gradient(1000px 760px at ${bx}% ${by}%, rgba(232,139,115,${energy * 0.42}), transparent 70%), #0a1113`;
  $('grid').style.backgroundPosition = `${-t * 6}px ${-t * 3}px`;
  $('grid').style.opacity = track([{ v: 0 }, { t: 6, d: 1, v: 1 }], t);
  const frame = Math.round(t * 60);
  $('grain').style.backgroundPosition = `${(frame * 97) % 256}px ${(frame * 57) % 256}px`;

  /* intro */
  show($('intro'), t < 6.2);
  if (t < 6.2) {
    reveal(introA, t, 0.5, 0.075); reveal(introB, t, 2.0, 0.075);
    const lift = exit($('introA'), t, 3.55, 0.42);
    $('introA').style.transform = $('introB').style.transform = `translateY(${lift}px)`;
    $('introB').style.opacity = $('introA').style.opacity;
    introC.forEach((span, i) => {
      const x = E.outExpo(prog(t, 4 + i * 0.5, 0.55));
      span.style.transform = `translateY(${(1 - x) * 112}%)`;
    });
    $('underline').style.transform = `scaleX(${E.outExpo(prog(t, 5.1, 0.6))})`;
    const zoom = E.in3(prog(t, 5.62, 0.38));
    $('introC').style.transform = `scale(${1 + zoom * 0.5})`;
    $('introC').style.opacity = 1 - zoom;
  }

  /* logo lockup, which then becomes the corner mark */
  const logoOn = t >= 5.95 && t < 8.3;
  show($('logo'), logoOn);
  if (logoOn) {
    lockupWidth ||= $('lockup').offsetWidth;
    const pop = E.outExpo(prog(t, 6.0, 0.9));
    const travel = E.inOut5(prog(t, 7.4, 0.8));
    const scale = lerp(lerp(1.5, 1, pop), bugTarget.s, travel);
    const x = lerp(960 - (lockupWidth * scale) / 2, bugTarget.x, travel), y = lerp(480 - (190 * scale) / 2, bugTarget.y, travel);
    $('lockup').style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    $('lockup').style.opacity = prog(t, 6.0, 0.12);
    $('markRing').style.transform = `rotate(${(1 - E.out5(prog(t, 6.0, 1.1))) * -210}deg)`;
    $('markRing').style.transformOrigin = '256px 256px';
    const chip = E.outBack(prog(t, 6.3, 0.6));
    $('markChip').style.transform = `translate(${(1 - chip) * 70}px, ${(1 - chip) * -70}px)`;
    $('markChip').style.opacity = prog(t, 6.3, 0.2);
    reveal(wordmark, t, 6.15, 0, 0.9);
    $('wordmark').style.letterSpacing = `${lerp(0.02, -0.045, E.out5(prog(t, 6.15, 1.4)))}em`;
    $('tagline').style.opacity = prog(t, 6.75, 0.5) * (1 - prog(t, 7.3, 0.3));
    $('tagline').style.transform = `translateY(${(1 - E.out3(prog(t, 6.75, 0.6))) * 18}px)`;
  }
  $('bug').style.opacity = t >= 8.2 ? 1 - prog(t, 45.6, 0.25) : 0;

  /* window */
  const camera = track(CAMERA, t);
  const windowOn = camera.o > 0.002 && t >= 8 && t < 46;
  show($('scene3d'), windowOn); show($('scrim'), windowOn);
  if (windowOn) {
    $('win').style.transformOrigin = `${camera.cx}px ${camera.cy}px`;
    $('win').style.transform = `translate(${camera.px - camera.cx}px, ${camera.py - camera.cy}px) scale(${camera.s}) rotateX(${camera.rx}deg) rotateY(${camera.ry}deg)`;
    $('win').style.opacity = camera.o;
    $('scrim').style.opacity = camera.o * track([{ v: 0 }, { t: 9.2, d: 1, v: 1 }, { t: 14.2, d: 1, v: 0 }, { t: 16.5, d: 1, v: 1 }, { t: 22.5, d: 0.9, v: 0 }, { t: 24.4, d: 1, v: 1 }], t);
    const current = SHOT_TIMES.filter((entry) => entry.t <= t).at(-1).shot;
    for (const [name, image] of Object.entries(images)) image.style.display = name === current ? 'block' : 'none';

    let from = WAYPOINTS[0], to = WAYPOINTS[0];
    for (const point of WAYPOINTS) { if (point.t <= t) from = point; else { to = point; break; } }
    if (t >= WAYPOINTS.at(-1).t) from = to = WAYPOINTS.at(-1);
    const span = Math.min(0.62, (to.t - from.t) * 0.85);
    const move = E.inOut5(prog(t, to.t - span, span));
    const arc = Math.sin(move * Math.PI) * Math.min(26, Math.hypot(to.x - from.x, to.y - from.y) * 0.12);
    const cx = lerp(from.x, to.x, move), cy = lerp(from.y, to.y, move) - arc;
    const press = CLICKS.reduce((value, click) => Math.max(value, 1 - Math.abs(t - click.t - 0.02) / 0.09), 0);
    const cursorOn = Math.min(prog(t, 9.0, 0.3), 1 - prog(t, 30.3, 0.2)) + (t > 36 ? prog(t, 36.7, 0.3) * (1 - prog(t, 40.5, 0.3)) : 0);
    $('cursor').style.transform = `translate(${cx - 3}px, ${cy - 2}px) scale(${(1 - 0.16 * clamp(press)) / camera.s * 1.12})`;
    $('cursor').style.opacity = clamp(cursorOn);
    for (const ripple of ripples) {
      const x = prog(t, ripple.t, 0.5);
      ripple.element.style.opacity = x > 0 && x < 1 ? (1 - x) * 0.9 : 0;
      ripple.element.style.transform = `translate(${ripple.x}px, ${ripple.y}px) scale(${(0.25 + E.out3(x) * 0.9) / Math.max(1, camera.s * 0.8)})`;
    }
    issueGlow.style.opacity = t < 38.02 ? prog(t, 36.7, 0.4) * (0.55 + 0.45 * Math.sin((t - 36.7) * Math.PI * 2)) : 0;
    for (const stage of stages) {
      const active = t >= stage.start && t < stage.start + STAGE_STEP, done = t >= stage.start + STAGE_STEP;
      stage.row.style.opacity = active ? 1 : done ? 0.0 : 0;
      stage.dot.style.display = t >= stage.start ? '' : 'none';
      stage.spin.style.display = active ? '' : 'none';
      stage.spin.style.transformOrigin = '10px 10px';
      stage.spin.style.transform = `rotate(${t * 540}deg)`;
      stage.done.style.display = done ? '' : 'none';
      stage.done.style.transformOrigin = '10px 10px';
      stage.done.style.transform = `scale(${E.outBack(prog(t, stage.start + STAGE_STEP, 0.28))})`;
    }
  }

  /* captions */
  for (const caption of CAPTIONS) {
    const on = t >= caption.in - 0.05 && t < caption.out + 0.45;
    show(caption.element, on);
    if (!on) continue;
    const lift = exit(caption.element, t, caption.out, 0.4, -34);
    caption.element.style.transform = `translateY(${lift}px)`;
    caption.num.style.opacity = prog(t, caption.in, 0.3);
    caption.line.style.transform = `scaleX(${E.outExpo(prog(t, caption.in, 0.8))})`;
    reveal(caption.title, t, caption.in + 0.08, 0.09, 0.85);
    caption.sub.style.opacity = prog(t, caption.in + 0.45, 0.5);
    caption.sub.style.transform = `translateY(${(1 - E.out3(prog(t, caption.in + 0.45, 0.6))) * 16}px)`;
  }
  const stepsOn = Math.min(prog(t, 8.5, 0.4), 1 - prog(t, 45.45, 0.3)) * (1 - prog(t, 30.1, 0.3) + prog(t, 36.2, 0.3));
  $('steps').style.opacity = clamp(stepsOn);
  [...$('steps').children].forEach((step, i) => { step.firstChild.style.transform = `scaleX(${E.outExpo(prog(t, CAPTIONS[i].in, 0.7))})`; });

  /* build readout */
  const hudOn = prog(t, 40.75, 0.4) * (1 - prog(t, 45.6, 0.25));
  $('hud').style.opacity = hudOn;
  if (hudOn > 0) {
    const count = clamp((t - STAGE_START) / (BUILD_DONE - STAGE_START));
    const index = Math.min(stages.length - 1, Math.floor(count * stages.length));
    const complete = t >= BUILD_DONE;
    $('ringArc').setAttribute('stroke-dashoffset', 364.42 * (1 - count));
    $('pct').textContent = complete ? '✓' : `${Math.round(count * 100)}%`;
    $('pct').style.color = complete ? '#5cc2b4' : '';
    $('pct').style.transform = `scale(${complete ? E.outBack(prog(t, BUILD_DONE, 0.35)) * 1.25 : 1})`;
    $('hudStage').textContent = complete ? 'everyday-1.0-x86_64.iso' : stages[index].text;
    $('hudSub').textContent = complete ? '1.9 GB · ready to start' : `Stage ${index + 1} of ${stages.length}`;
    $('hud').style.transform = `translateY(${(1 - E.out3(prog(t, 40.75, 0.5))) * 20}px)`;
  }

  /* carousel */
  const carouselOn = t >= 30.5 && t < 36.1;
  show($('carousel'), carouselOn);
  if (carouselOn) {
    const position = track(CAROUSEL, t);
    cards.forEach(({ card, chip }, i) => {
      const offset = i - position, distance = Math.abs(offset);
      card.style.transform = `translateX(${offset * 930}px) translateZ(${-Math.min(1.5, distance) * 420}px) rotateY(${clamp(offset, -1.5, 1.5) * -30}deg)`;
      card.style.opacity = clamp(1.3 - distance * 0.75);
      card.style.zIndex = 10 - Math.round(distance * 2);
      const lit = clamp(1 - distance * 1.6);
      chip.style.color = lit > 0.5 ? '#07211d' : ''; chip.style.background = `rgba(92,194,180,${lit})`; chip.style.borderColor = lit > 0.5 ? 'transparent' : '';
    });
    reveal(carTitle, t, 30.75, 0.06, 0.8);
    $('carTitle').style.transform = `translateY(${exit($('carTitle'), t, 35.55, 0.4, -30)}px)`;
    $('carLabels').style.opacity = prog(t, 31.0, 0.4) * (1 - prog(t, 35.55, 0.35));
  }

  /* wall of real systems */
  const wallOn = t >= 45.98 && t < 54.4;
  show($('wall'), wallOn); show($('wallDim'), wallOn); show($('wallText'), wallOn);
  if (wallOn) {
    const local = t - 46;
    const push = E.outExpo(prog(t, 46, 1.4));
    const leave = E.in3(prog(t, 53.75, 0.5));
    $('wallPlane').style.transform = `scale(${lerp(1.5, 1.08, push) + local * 0.006 - leave * 0.2}) rotateX(${lerp(34, 16, push)}deg) rotateZ(${-7}deg)`;
    $('wall').style.opacity = prog(t, 45.98, 0.12) * (1 - leave);
    for (const { row, y, direction } of rows) {
      const travel = local * 62 + 620 * (1 - Math.exp(-local * 2.2));
      const x = direction < 0 ? -ROW_WIDTH * 0.62 - travel : -ROW_WIDTH * 1.36 + travel;
      row.style.transform = `translate(${x}px, ${y}px)`;
    }
    $('wallDim').style.opacity = lerp(0, 1, prog(t, 46.1, 0.5)) * track([{ v: 1 }, { t: 49.45, d: 0.4, v: 0.25 }, { t: 50.0, d: 0.5, v: 1 }], t) * (1 - leave);
    reveal(wallA, t, 46.2, 0.12, 0.8);
    $('wallA').style.transform = `translateY(${exit($('wallA'), t, 49.3, 0.4, -40)}px)`;
    reveal(wallB, t, 50.0, 0.1, 0.85);
    $('wallB').style.transform = `translateY(${exit($('wallB'), t, 53.5, 0.4, -40)}px)`;
  }

  /* end card */
  const endOn = t >= 53.95;
  show($('end'), endOn);
  if (endOn) {
    const pop = E.outExpo(prog(t, 54.0, 1.0));
    $('endLock').firstChild.style.transform = `scale(${lerp(1.7, 1, pop)}) rotate(${(1 - pop) * -120}deg)`;
    $('endLock').style.opacity = prog(t, 54.0, 0.15);
    reveal(endWord, t, 54.12, 0, 0.9);
    $('endWord').style.letterSpacing = `${lerp(0.02, -0.045, E.out5(prog(t, 54.12, 1.6)))}em`;
    reveal(endTag, t, 54.9, 0.09, 0.8);
    [...$('endRow').children].forEach((chip, i) => {
      const x = E.outExpo(prog(t, 55.7 + i * 0.12, 0.7));
      chip.style.opacity = prog(t, 55.7 + i * 0.12, 0.3); chip.style.transform = `translateY(${(1 - x) * 22}px)`;
    });
    $('end').style.transform = `scale(${1 + (t - 54) * 0.004})`;
  }
  $('fade').style.opacity = prog(t, 59.1, 0.8);
}

window.render = render;
window.DURATION = DURATION;
window.ready = Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode().catch(() => undefined))]).then(() => { render(0); return true; });
if (location.hash === '#play') { const started = performance.now(); const tick = () => { render(((performance.now() - started) / 1000) % DURATION); requestAnimationFrame(tick); }; window.ready.then(tick); }
