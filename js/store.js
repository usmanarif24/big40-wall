// One data layer, two backends: Supabase, or a local demo (?demo, or no config).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const isDemo = !SUPABASE_URL || new URLSearchParams(location.search).has('demo');
const DEFAULTS = { accepting: true, moderation: false, paused: false, finale: false,
  expected_guests: 100, blend: 55, headline: 'Tulin', portrait_path: null };

function supabaseStore() {
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const bucket = db.storage.from('party');
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const file = id => `guest/${id}.jpg`;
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
    async submit(id, name, blob) {
      const up = await bucket.upload(file(id), blob, { contentType: 'image/jpeg' });
      // A retry after a dropped connection may find the first attempt already landed.
      if (up.error && !/exists|duplicate/i.test(up.error.message)) throw up.error;
      const { error } = await db.from('photos').insert({ id, name });
      if (error && error.code !== '23505') throw error;
    },
    async list() {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const rows = ok(await db.from('photos').select('id,name,status,seq').order('seq').range(from, from + 999));
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
    blob: async id => ok(await bucket.download(file(id))),
    setStatus: async (id, status) => ok(await db.from('photos').update({ status }).eq('id', id)),
    async remove(ids) {
      for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100);
        ok(await bucket.remove(part.map(file)));
        ok(await db.from('photos').delete().in('id', part));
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
    onChange(cb) {
      db.channel('wall')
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
  const put = (k, v) => run('readwrite', s => s.put(v, k));
  const del = k => run('readwrite', s => s.delete(k));
  const all = () => run('readonly', s => s.getAll(IDBKeyRange.bound('p/', 'p/\uffff')));
  return {
    user: async () => true, login: async () => {}, logout: async () => {},
    settings: async () => ({ ...DEFAULTS, ...(await get('settings')) }),
    async setSettings(p) { await put('settings', { ...(await get('settings')), ...p }); ping(); },
    async submit(id, name, blob) {
      const s = await this.settings();
      if (!s.accepting) throw new Error('closed');
      await put('p/' + id, { id, name, blob, seq: Date.now() + Math.random(), status: s.moderation ? 'pending' : 'visible' });
      ping();
    },
    list: async () => (await all()).map(({ blob, ...p }) => p).sort((a, b) => a.seq - b.seq),
    blob: async id => (await get('p/' + id)).blob,
    async setStatus(id, status) { await put('p/' + id, { ...(await get('p/' + id)), status }); ping(); },
    async remove(ids) { for (const id of ids) await del('p/' + id); ping(); },
    async setPortrait(blob) { await put('portrait', blob); await this.setSettings({ portrait_path: crypto.randomUUID() }); },
    portrait: () => get('portrait'),
    onChange(cb) { cbs.push(cb); },
  };
}

export const store = isDemo ? demoStore() : supabaseStore();

// Shared sign-in gate for the wall and admin pages.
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

// Load any image file and centre-crop it to a JPEG of the given size.
export async function cropJpeg(source, w, h) {
  const img = await createImageBitmap(source, { imageOrientation: 'from-image' });
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const s = Math.max(w / img.width, h / img.height);
  c.getContext('2d').drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .85));
}
