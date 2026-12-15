// One data layer, two backends: Supabase, or a local demo (?demo, or no config).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=1797330504';

export const isDemo = !SUPABASE_URL || new URLSearchParams(location.search).has('demo');
const DEFAULTS = { accepting: true, moderation: false, paused: false, finale: false,
  expected_guests: 100, blend: 55, headline: 'Tala & Toulin', portrait_path: null,
  accepting_memories: true, moderation_memories: true, slide_seconds: 6, slide_order: 'random', slide_selfies: false,
  mosaic_memories: true, finale_every: 15, finale_seconds: 45, finale_at: null };
// p = { id, kind }. Memories also keep a small preview for the admin page.
export const fileOf = (p, thumb) => p.kind === 'memory' ? `memory/${thumb ? 'thumb/' : ''}${p.id}.jpg` : `guest/${p.id}.jpg`;

function supabaseStore() {
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const bucket = db.storage.from('party');
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const put = async (path, blob) => {
    const up = await bucket.upload(path, blob, { contentType: 'image/jpeg' });
    // A retry after a dropped connection may find the first attempt already landed.
    if (up.error && !/exists|duplicate/i.test(up.error.message)) throw up.error;
  };
  return {
    async user() {
      const { data } = await db.auth.getSession();
      if (!data.session) return false;
      return ok(await db.rpc('is_admin'));
    },
    async login(email, password) {
      ok(await db.auth.signInWithPassword({ email, password }));
      if (!ok(await db.rpc('is_admin'))) { await db.auth.signOut(); throw new Error('This account is not an admin.'); }
    },
    logout: () => db.auth.signOut(),
    settings: async () => ok(await db.from('settings').select('*').eq('id', 1).single()),
    setSettings: async patch => ok(await db.from('settings').update(patch).eq('id', 1)),
    // p = { id, kind, name, caption }; thumb only for memories.
    async submit(p, blob, thumb) {
      await put(fileOf(p), blob);
      if (thumb) await put(fileOf(p, true), thumb);
      const { error } = await db.from('photos').insert({ id: p.id, kind: p.kind, name: p.name, caption: p.caption || '' });
      if (error && error.code !== '23505') throw error;
    },
    async list() {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const rows = ok(await db.from('photos').select('id,kind,name,caption,status,seq').order('seq').range(from, from + 999));
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
    blob: async (p, thumb) => ok(await bucket.download(fileOf(p, thumb))),
    setStatus: async (ids, status) => ok(await db.from('photos').update({ status }).in('id', [].concat(ids))),
    async remove(rows) {
      for (let i = 0; i < rows.length; i += 100) {
        const part = rows.slice(i, i + 100);
        ok(await bucket.remove(part.flatMap(p => p.kind === 'memory' ? [fileOf(p), fileOf(p, true)] : [fileOf(p)])));
        ok(await db.from('photos').delete().in('id', part.map(p => p.id)));
      }
    },
    async setPortrait(blob) {
      const path = `portrait/${crypto.randomUUID()}.jpg`;
      ok(await bucket.upload(path, blob, { contentType: 'image/jpeg' }));
      const old = (await this.settings()).portrait_path;
      await this.setSettings({ portrait_path: path });
      if (old) await bucket.remove([old]);
    },
    portrait: async path => ok(await bucket.download(path)),
    admins: async () => ok(await db.rpc('admin_list')),
    addAdmin: async email => ok(await db.rpc('admin_add', { p_email: email })),
    removeAdmin: async email => ok(await db.rpc('admin_remove', { p_email: email })),
    onChange(cb) {
      db.channel('live-' + Math.random())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'photos' }, cb)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, cb)
        .subscribe();
      setInterval(cb, 10000); // safety net if a live message is missed
    },
  };
}

function demoStore() {
  const bc = new BroadcastChannel('big40-demo'), cbs = [];
  const ping = () => { bc.postMessage(1); cbs.forEach(f => f()); };
  bc.onmessage = () => cbs.forEach(f => f());
  const open = new Promise((res, rej) => {
    const r = indexedDB.open('big40-demo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const run = async (mode, fn) => {
    const s = (await open).transaction('kv', mode).objectStore('kv'), q = fn(s);
    return new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  };
  const get = k => run('readonly', s => s.get(k));
  const set = (k, v) => run('readwrite', s => s.put(v, k));
  const del = k => run('readwrite', s => s.delete(k));
  const all = () => run('readonly', s => s.getAll(IDBKeyRange.bound('p/', 'p/￿')));
  return {
    user: async () => true, login: async () => {}, logout: async () => {},
    settings: async () => ({ ...DEFAULTS, ...(await get('settings')) }),
    async setSettings(p) { await set('settings', { ...(await get('settings')), ...p }); ping(); },
    async submit(p, blob, thumb) {
      const s = await this.settings(), mem = p.kind === 'memory';
      if (!(mem ? s.accepting_memories : s.accepting)) throw new Error('closed');
      await set('p/' + p.id, { caption: '', ...p, blob, thumb, seq: Date.now() + Math.random(),
        status: (mem ? s.moderation_memories : s.moderation) ? 'pending' : 'visible' });
      ping();
    },
    list: async () => (await all()).map(({ blob, thumb, ...p }) => ({ kind: 'selfie', ...p })).sort((a, b) => a.seq - b.seq),
    blob: async (p, thumb) => { const r = await get('p/' + p.id); return (thumb && r.thumb) || r.blob; },
    async setStatus(ids, status) { for (const id of [].concat(ids)) await set('p/' + id, { ...(await get('p/' + id)), status }); ping(); },
    async remove(rows) { for (const p of rows) await del('p/' + p.id); ping(); },
    async setPortrait(blob) { await set('portrait', blob); await this.setSettings({ portrait_path: crypto.randomUUID() }); },
    portrait: () => get('portrait'),
    admins: async () => [{ email: 'you@demo', is_me: true }], addAdmin: async () => 'no_account', removeAdmin: async () => 'ok',
    onChange(cb) { cbs.push(cb); },
  };
}

export const store = isDemo ? demoStore() : supabaseStore();

// Shared sign-in gate for the screens and admin page.
export async function requireLogin() {
  if (await store.user().catch(() => false)) return;
  const f = document.createElement('form');
  f.className = 'login';
  f.innerHTML = `<h1 class="neon pink">The Big 40</h1><input type="email" placeholder="Email" autocomplete="username" required>
    <input type="password" placeholder="Password" autocomplete="current-password" required><button class="btn">Sign in</button><p class="err"></p>`;
  document.body.append(f);
  await new Promise(done => f.onsubmit = async e => {
    e.preventDefault();
    const [em, pw] = f.querySelectorAll('input');
    try { await store.login(em.value, pw.value); f.remove(); done(); }
    catch (x) { f.querySelector('.err').textContent = x.message; }
  });
}

// Decode any image file (respecting phone rotation).
export const decode = f => createImageBitmap(f, { imageOrientation: 'from-image' });
const toJpeg = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));
// Centre-crop to exactly w x h.
export async function cropJpeg(source, w, h) {
  const img = source instanceof Blob ? await decode(source) : source;
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const s = Math.max(w / img.width, h / img.height);
  c.getContext('2d').drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
  return toJpeg(c, .85);
}
// Shrink to fit inside max x max, keeping the shape, and stay under the 1 MB storage limit.
export async function fitJpeg(img, max) {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * s), height: Math.round(img.height * s) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  for (const q of [.82, .7, .55, .4]) { const b = await toJpeg(c, q); if (b.size < 950000) return b; }
  throw new Error('too big');
}
