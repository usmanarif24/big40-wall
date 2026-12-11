import { store, requireLogin, cropJpeg, isDemo } from './store.js';
import { zipSync } from '../vendor/fflate.js';
const $ = id => document.getElementById(id);
let settings, rows = [], tt;
const cards = new Map();
const toast = m => { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 3500); };
const act = async (fn, msg) => { try { await fn(); if (msg) toast(msg); await refresh(); } catch (e) { console.error(e); toast('That didn\'t work: ' + e.message); await refresh(); } };
// Destructive buttons need a second tap.
function arm(b, fn) {
  const label = b.textContent; let t;
  b.onclick = () => {
    if (b.classList.contains('armed')) { clearTimeout(t); reset(); fn(); return; }
    b.classList.add('armed'); b.textContent = 'Tap again'; t = setTimeout(reset, 3000);
  };
  const reset = () => { b.classList.remove('armed'); b.textContent = label; };
}
function card(p) {
  const el = document.createElement('div'); let armed;
  el.innerHTML = '<img alt=""><p></p><div class="row"><button class="t"></button><button class="danger d">Delete</button></div>';
  el.querySelector('img').alt = `Photo from ${p.name || 'a guest'}`; el.querySelector('p').textContent = p.name || 'Guest';
  el.querySelector('.t').onclick = () => { const s = rows.find(r => r.id === p.id).status === 'visible' ? 'hidden' : 'visible'; act(() => store.setStatus(p.id, s)); };
  arm(el.querySelector('.d'), () => act(() => store.remove([p.id]), 'Photo deleted'));
  store.blob(p.id).then(b => el.querySelector('img').src = URL.createObjectURL(b)).catch(() => {});
  return el;
}
let busy = false, again = false;
async function refresh() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    settings = await store.settings(); rows = (await store.list()).reverse();
    for (const i of document.querySelectorAll('[data-k]')) i.checked = settings[i.dataset.k];
    for (const k of ['headline', 'expected_guests', 'blend']) if (document.activeElement !== $(k)) $(k).value = settings[k];
    $('bv').textContent = $('blend').value;
    $('finale').textContent = settings.finale ? 'Stop the finale' : 'Play the finale';
    const wait = rows.filter(r => r.status === 'pending').length;
    $('n').textContent = `(${rows.length}${wait ? `, ${wait} waiting` : ''})`;
    for (const [id, el] of cards) if (!rows.some(r => r.id === id)) { URL.revokeObjectURL(el.querySelector('img').src); el.remove(); cards.delete(id); }
    rows.forEach((p, i) => {
      if (!cards.has(p.id)) cards.set(p.id, card(p));
      const el = cards.get(p.id); el.className = 'card ' + p.status;
      el.querySelector('.t').textContent = { visible: 'Hide', hidden: 'Show', pending: 'Approve' }[p.status];
      if ($('grid').children[i] !== el) $('grid').insertBefore(el, $('grid').children[i] || null);
    });
  } catch (e) { console.error(e); toast('Connection problem. Retrying…'); }
  busy = false;
  if (again) { again = false; refresh(); }
}
await requireLogin();
if (isDemo && location.search) $('wallLink').href = 'wall.html?demo';
document.querySelector('main').hidden = false;
for (const i of document.querySelectorAll('[data-k]')) i.onchange = () => act(() => store.setSettings({ [i.dataset.k]: i.checked }));
$('headline').onchange = e => act(() => store.setSettings({ headline: e.target.value.trim() }), 'Saved');
$('expected_guests').onchange = e => act(() => store.setSettings({ expected_guests: Math.min(2000, Math.max(1, Math.round(+e.target.value) || 100)) }), 'Saved');
$('blend').oninput = e => $('bv').textContent = e.target.value;
$('blend').onchange = e => act(() => store.setSettings({ blend: +e.target.value }));
$('finale').onclick = () => act(() => store.setSettings({ finale: !settings.finale }));
$('portrait').onchange = e => { const f = e.target.files[0]; if (f) act(async () => store.setPortrait(await cropJpeg(f, 900, 1200)), 'Portrait updated'); e.target.value = ''; };
$('out').onclick = async () => { await store.logout(); location.reload(); };
$('zip').onclick = () => act(async () => {
  const files = {};
  for (const [i, p] of [...rows].reverse().entries()) { toast(`Collecting ${i + 1} of ${rows.length}`); files[`${String(i + 1).padStart(4, '0')}-${(p.name || 'guest').replace(/[^\p{L}\p{N} -]/gu, '')}.jpg`] = new Uint8Array(await (await store.blob(p.id)).arrayBuffer()); }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([zipSync(files, { level: 0 })])), download: 'big40-photos.zip' }); a.click();
}, 'Download ready');
arm($('wipe'), () => act(() => store.remove(rows.map(r => r.id)), 'All photos deleted'));
store.onChange(refresh); refresh();
