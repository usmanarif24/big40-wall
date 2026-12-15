import { store, isDemo, requireLogin } from './store.js?v=1797330504';
import { startBackdrop } from './backdrop.js?v=1797330504';
import { qrcode } from '../vendor/qrcode.mjs?v=1797330504';

const COLS = 24, ROWS = 32, TOTAL = COLS * ROWS;
const $ = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
const mz = $('mosaic'), mx = mz.getContext('2d'), fx = $('fx').getContext('2d');
let settings, tile = 24, portrait, portraitPath;
let shown = [];            // photos already part of the mosaic, oldest first
const pics = new Map();    // id -> { thumb, url, name }
let queue = [], known = new Map(), tiles = new Map(), spotting = null;
let finaleOn = false, finaleFill = 0, syncing = false, again = false;

// Reveal order: outside first and random within reason, so the face arrives last. Same on every reload.
const order = (() => {
  let s = 40; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: TOTAL }, (_, i) => {
    const dx = (i % COLS + .5) / COLS - .5, dy = (Math.floor(i / COLS) + .5) / ROWS - .47;
    return [i, rnd() - Math.hypot(dx, dy) * 1.1];
  }).sort((a, b) => a[1] - b[1]).map(a => a[0]);
})();

function cellsFor(k) {
  const per = TOTAL / Math.max(1, settings.expected_guests);
  const a = Math.floor(k * per), b = Math.max(a + 1, Math.floor((k + 1) * per)), out = [];
  for (let i = a; i < b; i++) out.push(order[i % TOTAL]);
  return out;
}
const cellXY = c => [c % COLS * tile, Math.floor(c / COLS) * tile];

function drawCell(c, id) {
  const [x, y] = cellXY(c), p = id && pics.get(id);
  mx.clearRect(x, y, tile, tile);
  if (!p) { mx.fillStyle = '#0d0719'; mx.fillRect(x, y, tile, tile); mx.strokeStyle = '#29d9ff2e'; mx.strokeRect(x + .5, y + .5, tile - 1, tile - 1); return; }
  mx.drawImage(p.thumb, x, y, tile, tile);
  mx.globalAlpha = Math.min(.9, settings.blend / 100);
  const sw = portrait.width / COLS, sh = portrait.height / ROWS;
  mx.drawImage(portrait, c % COLS * sw, Math.floor(c / COLS) * sh, sw, sh, x, y, tile, tile);
  mx.globalAlpha = 1;
  mx.fillStyle = '#0003'; mx.fillRect(x + tile - 1, y, 1, tile); mx.fillRect(x, y + tile - 1, tile, 1);
}
function rebuild() {
  tiles.clear();
  shown.forEach((id, k) => { for (const c of cellsFor(k)) tiles.set(c, id); });
  if (finaleOn && shown.length) order.slice(0, finaleFill).forEach((c, i) => { if (!tiles.has(c)) tiles.set(c, shown[i % shown.length]); });
  for (let c = 0; c < TOTAL; c++) drawCell(c, tiles.get(c));
  $('count').textContent = shown.length ? `${shown.length} ${shown.length === 1 ? 'photo' : 'photos'} so far` : 'Be the first!';
}
function layout() {
  tile = Math.max(8, Math.floor(Math.min(innerHeight * .92 / ROWS, innerWidth * .5 / COLS)));
  mz.width = tile * COLS; mz.height = tile * ROWS;
  document.documentElement.style.setProperty('--side', (innerWidth - mz.width) / 2 - innerHeight * .03 + 'px');
  fx.canvas.width = innerWidth; fx.canvas.height = innerHeight;
  if (portrait) rebuild();
}

function placeholder() {
  const c = Object.assign(document.createElement('canvas'), { width: 600, height: 800 }), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 800); g.addColorStop(0, '#2a0a55'); g.addColorStop(.55, '#ff3fa4'); g.addColorStop(1, '#ffa02e');
  x.fillStyle = g; x.fillRect(0, 0, 600, 800); x.font = 'italic 900 400px Exo'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 60; x.strokeStyle = '#07030f'; x.strokeText('40', 290, 410); x.fillStyle = '#29d9ff'; x.fillText('40', 290, 410);
  return c;
}
async function loadPortrait() {
  if (portrait && settings.portrait_path === portraitPath) return false;
  if (settings.portrait_path) portrait = await createImageBitmap(await store.portrait(settings.portrait_path));
  else { await document.fonts.load('italic 900 40px Exo'); portrait = placeholder(); }
  portraitPath = settings.portrait_path;
  return true;
}
async function load(p) {
  if (pics.has(p.id)) return;
  // Slideshow photos come with a small square preview: enough for a tile. The full photo loads only if spotlighted.
  const mem = p.kind === 'memory', blob = await store.blob(p, mem), img = await createImageBitmap(blob);
  const thumb = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  thumb.getContext('2d').drawImage(img, 0, 0, 64, 64); img.close();
  pics.set(p.id, { p, thumb, name: p.name, url: mem ? null : URL.createObjectURL(blob) });
}

// The database is the truth. Every change or poll simply re-syncs against it.
let first = true;
async function sync() {
  if (syncing) { again = true; return; }
  syncing = true;
  try {
    const old = settings;
    settings = await store.settings();
    const changed = await loadPortrait();
    const rows = (await store.list()).filter(p => p.status === 'visible' && (p.kind !== 'memory' || settings.mosaic_memories));
    known = new Map(rows.map(p => [p.id, p]));
    const fresh = rows.filter(p => !pics.has(p.id));
    for (let i = 0; i < fresh.length; i += 8) await Promise.all(fresh.slice(i, i + 8).map(p => load(p).catch(e => console.warn('photo', p.id, e))));
    const gone = [...pics.keys()].filter(id => !known.has(id));
    const before = shown.length;
    shown = shown.filter(id => known.has(id)); queue = queue.filter(id => known.has(id));
    if (spotting && !known.has(spotting)) $('spot').hidden = true;
    const add = rows.map(p => p.id).filter(id => pics.has(id) && !shown.includes(id) && !queue.includes(id) && id !== spotting);
    if (first) shown.push(...add); else queue.push(...add);
    if (first || changed || before !== shown.length || old.expected_guests !== settings.expected_guests || old.blend !== settings.blend) rebuild();
    gone.forEach(id => { const u = pics.get(id).url; if (u) URL.revokeObjectURL(u); pics.delete(id); });
    $('msg').textContent = settings.accepting ? 'Join the mosaic' : 'The wall is closed';
    $('qr').hidden = !settings.accepting;
    $('happy').textContent = `Happy 40th ${settings.headline}!`;
    if (first) { seenAt = settings.finale_at; nextAuto = Date.now() + settings.finale_every * 60000; }
    else if (settings.finale_at !== seenAt) { seenAt = settings.finale_at; startAuto(); }           // admin pressed Play now
    else if (old.finale_every !== settings.finale_every) nextAuto = Date.now() + settings.finale_every * 60000;
    updateFinale();
    $('net').textContent = isDemo ? 'DEMO: press D to add a test selfie' : '';
    first = false;
  } catch (e) { console.warn(e); $('net').textContent = 'Reconnecting…'; }
  syncing = false;
  if (again) { again = false; sync(); }
}

// --- animation layer: flying tiles and confetti ---
let flights = [], confetti = [];
(function loop(t) {
  requestAnimationFrame(loop);
  const W = innerWidth, H = innerHeight;
  if (!flights.length && !confetti.length) return;
  fx.clearRect(0, 0, W, H);
  flights = flights.filter(f => {
    const k = Math.min(1, (t - f.t0) / f.d); if (k < 0) return true;
    const e = 1 - (1 - k) ** 3, s = f.s0 + (tile - f.s0) * e;
    fx.drawImage(f.img, f.x0 + (f.x1 - f.x0) * e - s / 2, f.y0 + (f.y1 - f.y0) * e - s / 2 - Math.sin(k * Math.PI) * H * .12, s, s);
    if (k === 1) f.land();
    return k < 1;
  });
  confetti = confetti.filter(c => {
    c.x += c.vx; c.y += c.vy; c.vy += .12; c.vx *= .99; c.a += c.va;
    fx.save(); fx.translate(c.x, c.y); fx.rotate(c.a); fx.fillStyle = c.c; fx.fillRect(-c.s, -c.s / 2, c.s * 2, c.s); fx.restore();
    return c.y < H + 30;
  });
  if (!flights.length && !confetti.length) fx.clearRect(0, 0, W, H);
})(0);
function burst(n, x = innerWidth / 2, y = innerHeight / 2, p = 16) {
  if (confetti.length > 900) return;
  for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = Math.random() * p;
    confetti.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, a, va: Math.random() * .3 - .15, s: 3 + Math.random() * 6, c: ['#ff3fa4', '#29d9ff', '#ffa02e', '#b04dff', '#ffe14d'][i % 5] }); }
}

async function spotlight(id, ms) {
  const p = pics.get(id); if (!p) return false;
  if (!p.url) p.url = URL.createObjectURL(await store.blob(p.p));
  const el = $('spot'), img = el.querySelector('img');
  img.src = p.url; await img.decode().catch(() => {});
  if (!known.has(id)) return false;
  el.querySelector('.neon').textContent = p.name; el.hidden = false; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
  await wait(ms); el.hidden = true;
  return known.has(id);
}
async function join(id) {
  const k = shown.length, p = pics.get(id); shown.push(id);
  const r = mz.getBoundingClientRect(), cells = cellsFor(k), t0 = performance.now();
  await Promise.race([wait(2500), Promise.all(cells.map((c, i) => new Promise(land => {
    const [x, y] = cellXY(c);
    flights.push({ img: p.thumb, t0: t0 + i * Math.min(60, 700 / cells.length), d: 900, s0: innerHeight * .3, x0: innerWidth / 2, y0: innerHeight / 2, x1: r.left + x + tile / 2, y1: r.top + y + tile / 2,
      land: () => { if (known.has(id)) drawCell(c, id); land(); } });
  })))]);
  rebuild();
}
// The celebration (portrait fully revealed) plays on a timer, or when admin presses Play now.
let autoUntil = 0, nextAuto = Infinity, seenAt;
function updateFinale() { const want = !!settings.finale || Date.now() < autoUntil; if (want !== finaleOn) finale(want); }
function startAuto() { autoUntil = Date.now() + settings.finale_seconds * 1000; nextAuto = Date.now() + settings.finale_every * 60000; updateFinale(); }
setInterval(() => {
  if (!settings) return;
  if (settings.finale_every > 0 && Date.now() >= nextAuto && !finaleOn) { if (shown.length) startAuto(); else nextAuto = Date.now() + 60000; }
  else updateFinale();
}, 1000);
async function finale(on) {
  finaleOn = on; if (on) $('spot').hidden = true; document.body.classList.toggle('finale', on); $('happy').hidden = !on; finaleFill = 0;
  if (!on) return rebuild();
  for (let i = 0; i < 48 && finaleOn; i++) { finaleFill = Math.ceil(TOTAL * (i + 1) / 48); rebuild(); await wait(70); }
  for (let i = 0; i < 14 && finaleOn; i++) { burst(60, innerWidth * Math.random(), innerHeight * .5, 18); await wait(450); }
}
async function director() {
  let idle = 0;
  for (;;) {
    await wait(300);
    if (settings.paused || finaleOn) continue;
    const id = queue.shift();
    try {
      if (id) {
        idle = 0; spotting = id; burst(50);
        const ms = queue.length > 12 ? 1200 : queue.length > 4 ? 2500 : 5000;
        if (await spotlight(id, ms) && known.has(id)) await join(id);
      } else if (++idle > 50 && shown.length > 2) { // a quiet 15 s: revisit an earlier guest
        idle = 0; await spotlight(shown[Math.floor(Math.random() * shown.length)], 4000);
      }
    } catch (e) { console.error(e); }
    spotting = null;
  }
}

async function fakeSelfie() {
  const c = Object.assign(document.createElement('canvas'), { width: 900, height: 900 }), x = c.getContext('2d'), h = Math.random() * 360;
  x.fillStyle = `hsl(${h} 45% 30%)`; x.fillRect(0, 0, 900, 900);
  x.fillStyle = `hsl(${h + 60} 40% 45%)`; x.fillRect(200, 690, 500, 300);
  x.fillStyle = `hsl(25 45% ${35 + Math.random() * 40}%)`; x.beginPath(); x.ellipse(450, 440, 210, 270, 0, 0, 7); x.fill();
  x.fillStyle = '#111'; x.beginPath(); x.arc(370, 400, 24, 0, 7); x.arc(530, 400, 24, 0, 7); x.fill();
  x.lineWidth = 18; x.strokeStyle = '#611'; x.beginPath(); x.arc(450, 500, 90, .3, 2.8); x.stroke();
  const name = ['Maya', 'Omar', 'Leyla', 'Sam', 'Zeynep', 'Adam'][Math.floor(Math.random() * 6)];
  x.font = 'italic 900 130px Exo'; x.textAlign = 'center'; x.lineWidth = 12; x.strokeStyle = x.shadowColor = '#ff3fa4'; x.shadowBlur = 30; x.strokeText('Happy 40!', 450, 850);
  await store.submit({ id: crypto.randomUUID(), kind: 'selfie', name }, await new Promise(r => c.toBlob(r, 'image/jpeg', .85)));
}

startBackdrop($('bg'));
await requireLogin();
const guest = new URL('./', location.href); guest.search = isDemo && location.search ? '?demo&selfie' : '?selfie';
const q = qrcode(0, 'M'); q.addData(guest.href); q.make(); $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 2 });
tile = 8; await sync(); while (first) { await wait(3000); await sync(); }
layout(); addEventListener('resize', layout);
store.onChange(sync);
navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); });
addEventListener('keydown', e => {
  if (e.key === 'f') document.documentElement.requestFullscreen?.();
  if (isDemo && e.key === 'd') fakeSelfie();
});
director();
