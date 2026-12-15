import { store, isDemo, requireLogin } from './store.js?v=1797330504';
import { startBackdrop } from './backdrop.js?v=1797330504';
import { qrcode } from '../vendor/qrcode.mjs?v=1797330504';

const $ = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
const COLORS = ['#ff3fa4', '#29d9ff', '#ffa02e', '#b04dff'];
let settings, rows = new Map(), fresh = [], deck = [], seen = new Set(), first = true, syncing = false;

// Photos are kept in the browser's cache, so a long slideshow loop does not re-download them.
const cacheP = caches.open('big40-slides').catch(() => null);
async function getBlob(p) {
  const cache = await cacheP, key = `/slide/${p.id}`;
  const hit = await cache?.match(key);
  if (hit) return hit.blob();
  const b = await store.blob(p);
  cache?.put(key, new Response(b));
  return b;
}

const wanted = p => p.status === 'visible' && (p.kind === 'memory' || settings.slide_selfies);
async function sync() {
  if (syncing) return; syncing = true;
  try {
    settings = await store.settings();
    const list = (await store.list()).filter(wanted);
    const ids = new Set(list.map(p => p.id));
    for (const p of list) if (!rows.has(p.id) && !first) fresh.push(p.id); // arrived during the show: play next
    rows = new Map(list.map(p => [p.id, p]));
    fresh = fresh.filter(id => ids.has(id)); deck = deck.filter(id => ids.has(id));
    $('empty').hidden = rows.size > 0;
    for (const id of [current]) if (id && !ids.has(id)) skip?.();
    $('net').textContent = isDemo ? 'DEMO' : '';
    first = false;
  } catch (e) { console.warn(e); $('net').textContent = 'Reconnecting…'; }
  syncing = false;
}
function nextId() {
  if (fresh.length) return fresh.shift();
  if (!deck.length) {
    deck = [...rows.values()].sort((a, b) => a.seq - b.seq).map(p => p.id);
    if (settings.slide_order === 'random') for (let i = deck.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [deck[i], deck[k]] = [deck[k], deck[i]]; }
  }
  return deck.shift();
}

let current = null, skip = null, side = 0;
async function show(p, ms) {
  const url = URL.createObjectURL(await getBlob(p));
  const el = side ? $('b') : $('a'), old = side ? $('a') : $('b'); side ^= 1;
  el.innerHTML = '<img class="blur" alt=""><img class="pic" alt=""><div class="cap"><div class="neon pink"></div><div class="by"></div></div>';
  for (const i of el.querySelectorAll('img')) i.src = url;
  const pic = el.querySelector('.pic');
  pic.alt = p.caption || `Photo shared by ${p.name || 'a guest'}`;
  await pic.decode().catch(() => {});
  el.style.setProperty('--c', COLORS[Math.floor(Math.random() * COLORS.length)]);
  el.style.setProperty('--r', (Math.random() * 4 - 2).toFixed(1) + 'deg');
  el.style.setProperty('--d', ms + 1500 + 'ms');
  el.querySelector('.neon').textContent = p.caption;
  el.querySelector('.by').textContent = p.name ? `Shared by ${p.name}` : '';
  el.querySelector('.cap').hidden = !p.caption && !p.name;
  el.classList.add('on'); old.classList.remove('on');
  setTimeout(() => { if (!old.classList.contains('on')) { const u = old.querySelector('img')?.src; old.innerHTML = ''; if (u) URL.revokeObjectURL(u); } }, 1600);
  await new Promise(r => { skip = r; setTimeout(r, ms); });
}
async function run() {
  for (;;) {
    if (!rows.size) { await wait(1000); continue; }
    const id = nextId(), p = rows.get(id);
    if (!p) continue;
    current = id;
    try { await show(p, settings.slide_seconds * 1000); }
    catch (e) { console.warn('slide', id, e); await wait(500); }
  }
}

startBackdrop($('bg'));
await requireLogin();
const share = new URL('./', location.href); share.search = isDemo && location.search ? '?demo&share' : '?share';
for (const [id, scale] of [['qr', 2], ['qr2', 2]]) { const q = qrcode(0, 'M'); q.addData(share.href); q.make(); $(id).innerHTML = q.createSvgTag({ scalable: true, margin: scale }); }
await sync(); while (first) { await wait(3000); await sync(); }
store.onChange(sync);
navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); });
addEventListener('keydown', e => { if (e.key === 'f') document.documentElement.requestFullscreen?.(); if (e.key === 'ArrowRight') skip?.(); });
run();
