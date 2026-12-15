import { store, requireLogin, cropJpeg, isDemo } from './store.js?v=1797330504';
import { zipSync } from '../vendor/fflate.js?v=1797330504';
const $ = id => document.getElementById(id);
let settings, rows = [], kind = 'selfie', tt;
const cards = new Map();
const toast = m => { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 3500); };
const act = async (fn, msg) => { try { await fn(); if (msg) toast(msg); await refresh(); } catch (e) { console.error(e); toast("That didn't work: " + e.message); await refresh(); } };
// Destructive buttons need a second tap.
function arm(b, fn) {
  const label = b.textContent; let t;
  const reset = () => { b.classList.remove('armed'); b.textContent = label; };
  b.onclick = () => {
    if (b.classList.contains('armed')) { clearTimeout(t); reset(); fn(); return; }
    b.classList.add('armed'); b.textContent = 'Tap again'; t = setTimeout(reset, 3000);
  };
}
// Images load only when scrolled into view, so hundreds of photos stay light on a phone.
const lazy = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  lazy.unobserve(e.target);
  const p = e.target.p;
  store.blob(p, true).then(b => e.target.querySelector('img').src = URL.createObjectURL(b)).catch(() => {});
}), { rootMargin: '600px' });
function card(p) {
  const el = document.createElement('div'); el.p = p;
  el.innerHTML = '<img alt=""><p class="nm"></p><p class="cp"></p><div class="row"><button class="t"></button><button class="danger d">Delete</button></div>';
  el.querySelector('img').alt = `Photo from ${p.name || 'a guest'}`;
  el.querySelector('.nm').textContent = p.name || 'Guest';
  el.querySelector('.cp').textContent = p.caption || '';
  el.querySelector('.t').onclick = () => { const s = rows.find(r => r.id === p.id).status === 'visible' ? 'hidden' : 'visible'; act(() => store.setStatus(p.id, s)); };
  arm(el.querySelector('.d'), () => act(() => store.remove([p]), 'Photo deleted'));
  lazy.observe(el);
  return el;
}
// Preview of the portrait the mosaic is revealing.
let portraitShown;
async function showPortrait(path) {
  if (path === portraitShown) return;
  portraitShown = path;
  const img = $('portraitImg'), old = img.src;
  $('portraitCap').textContent = path ? 'Current portrait' : 'No portrait yet: the screen shows a 40';
  $('portraitBtn').firstChild.textContent = path ? 'Change portrait' : 'Upload portrait';
  img.hidden = !path;
  if (old) { URL.revokeObjectURL(old); img.removeAttribute('src'); }
  if (path) try { img.src = URL.createObjectURL(await store.portrait(path)); } catch (e) { console.warn(e); portraitShown = null; }
}
let busy = false, again = false;
async function refresh() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    settings = await store.settings(); rows = (await store.list()).reverse();
    for (const i of document.querySelectorAll('[data-k]')) i.checked = settings[i.dataset.k];
    for (const k of ['headline', 'finale_every', 'finale_seconds', 'expected_guests', 'blend', 'slide_seconds', 'slide_order']) if (document.activeElement !== $(k)) $(k).value = settings[k];
    $('bv').textContent = $('blend').value;
    showPortrait(settings.portrait_path); $('sv').textContent = $('slide_seconds').value;
    for (const [t, k] of [['tabSelfie', 'selfie'], ['tabMemory', 'memory']]) {
      const w = rows.filter(r => r.kind === k && r.status === 'pending').length;
      $(t).querySelector('span').innerHTML = w ? `<b>(${w} waiting)</b>` : '';
    }
    const mine = rows.filter(r => r.kind === kind), wait = mine.filter(r => r.status === 'pending').length;
    $('n').textContent = `(${mine.length}${wait ? `, ${wait} waiting` : ''})`;
    $('approveAll').hidden = !wait;
    for (const [id, el] of cards) if (!mine.some(r => r.id === id)) { lazy.unobserve(el); const u = el.querySelector('img').src; if (u) URL.revokeObjectURL(u); el.remove(); cards.delete(id); }
    mine.forEach((p, i) => {
      if (!cards.has(p.id)) cards.set(p.id, card(p));
      const el = cards.get(p.id); el.className = 'card ' + p.status;
      el.querySelector('.t').textContent = { visible: 'Hide', hidden: 'Show', pending: 'Approve' }[p.status];
      if ($('grid').children[i] !== el) $('grid').insertBefore(el, $('grid').children[i] || null);
    });
  } catch (e) { console.error(e); toast('Connection problem. Retrying…'); }
  busy = false;
  if (again) { again = false; refresh(); }
}
function tab(k) {
  kind = k;
  $('tabSelfie').ariaSelected = k === 'selfie'; $('tabMemory').ariaSelected = k === 'memory';
  $('pSelfie').hidden = k !== 'selfie'; $('pMemory').hidden = k !== 'memory';
  refresh();
}
await requireLogin();
const q = isDemo && location.search ? '?demo' : '';
$('wallLink').href = 'wall.html' + q; $('slideLink').href = 'slideshow.html' + q;
const share = new URL('./', location.href); share.search = q ? '?demo&share' : '?share';
$('shareLink').href = $('shareLink').textContent = share.href;
$('copy').onclick = () => navigator.clipboard.writeText(share.href).then(() => toast('Link copied'), () => toast('Copy failed'));
document.querySelector('main').hidden = false;
$('tabSelfie').onclick = () => tab('selfie'); $('tabMemory').onclick = () => tab('memory');
for (const i of document.querySelectorAll('[data-k]')) i.onchange = () => act(() => store.setSettings({ [i.dataset.k]: i.checked }));
$('headline').onchange = e => act(() => store.setSettings({ headline: e.target.value.trim() }), 'Saved');
$('expected_guests').onchange = e => act(() => store.setSettings({ expected_guests: Math.min(2000, Math.max(1, Math.round(+e.target.value) || 100)) }), 'Saved');
$('blend').oninput = e => $('bv').textContent = e.target.value;
$('blend').onchange = e => act(() => store.setSettings({ blend: +e.target.value }));
$('slide_seconds').oninput = e => $('sv').textContent = e.target.value;
$('slide_seconds').onchange = e => act(() => store.setSettings({ slide_seconds: +e.target.value }));
$('slide_order').onchange = e => act(() => store.setSettings({ slide_order: e.target.value }));
$('finale').onclick = () => act(() => store.setSettings({ finale_at: new Date().toISOString() }), 'Playing on the mosaic screen');
const num = (k, lo, hi, d) => $(k).onchange = e => act(() => store.setSettings({ [k]: Math.min(hi, Math.max(lo, Math.round(+e.target.value) || d)) }), 'Saved');
num('finale_every', 0, 240, 15); num('finale_seconds', 10, 600, 45);
$('approveAll').onclick = () => act(() => store.setStatus(rows.filter(r => r.kind === kind && r.status === 'pending').map(r => r.id), 'visible'), 'Approved');
$('portrait').onchange = e => { const f = e.target.files[0]; if (f) act(async () => store.setPortrait(await cropJpeg(f, 900, 1200)), 'Portrait updated'); e.target.value = ''; };
$('out').onclick = async () => { await store.logout(); location.reload(); };
$('zip').onclick = () => act(async () => {
  const files = {}, all = [...rows].reverse();
  for (const [i, p] of all.entries()) {
    toast(`Collecting ${i + 1} of ${all.length}`);
    const nm = `${String(i + 1).padStart(4, '0')}-${(p.name || 'guest').replace(/[^\p{L}\p{N} -]/gu, '')}.jpg`;
    files[(p.kind === 'memory' ? 'slideshow/' : 'mosaic/') + nm] = new Uint8Array(await (await store.blob(p)).arrayBuffer());
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([zipSync(files, { level: 0 })])), download: 'big40-photos.zip' }); a.click();
}, 'Download ready');
arm($('wipe'), () => act(() => store.remove(rows.filter(r => r.kind === kind)), 'Deleted'));
store.onChange(refresh); refresh();

// --- admins ---
async function loadAdmins() {
  try {
    const list = await store.admins();
    $('admins').replaceChildren(...list.map(a => {
      const li = document.createElement('li'); li.style.margin = '8px 0';
      li.append(a.email + (a.is_me ? ' (you)' : ''));
      if (!a.is_me) { const b = document.createElement('button'); b.className = 'btn alt danger'; b.style.marginLeft = '10px'; b.textContent = 'Remove';
        arm(b, async () => { try { await store.removeAdmin(a.email); toast('Removed'); } catch (e) { toast(e.message); } loadAdmins(); }); li.append(b); }
      return li;
    }));
  } catch (e) { console.error(e); }
}
$('addAdmin').onsubmit = async e => {
  e.preventDefault();
  try {
    const r = await store.addAdmin($('newAdmin').value);
    toast(r === 'ok' ? 'Admin added' : 'No login with that email yet. Create it in Supabase first.');
    if (r === 'ok') $('newAdmin').value = '';
  } catch (x) { toast(x.message); }
  loadAdmins();
};
loadAdmins();
