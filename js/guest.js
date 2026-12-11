import { store } from './store.js';
const $ = id => document.getElementById(id);
const COLORS = { Pink: '#ff3fa4', Cyan: '#29d9ff', Yellow: '#ffe14d', Orange: '#ff8a1f', Green: '#4dff88', Violet: '#b04dff' };
const shot = $('shot').getContext('2d'), glow = $('glow').getContext('2d'), ink = $('ink').getContext('2d');
let stream, strokes = [], color = COLORS.Pink, photoId, busy = false;

const show = id => { for (const s of document.querySelectorAll('section')) s.hidden = s.id !== id; scrollTo(0, 0); };
const stopCam = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; $('video').srcObject = null; };
const wait = ms => new Promise(r => setTimeout(r, ms));

store.settings().then(s => {
  if (s.headline) $('who').textContent = `${s.headline}'s birthday`;
  if (!s.accepting) { $('start').disabled = true; $('homeErr').textContent = 'The wall is closed. Thanks for celebrating!'; }
}).catch(() => {});

async function openCam() {
  show('cam'); $('camMsg').textContent = ''; $('snap').disabled = true; $('count').textContent = '';
  try {
    stopCam();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } } });
    if ($('cam').hidden) return stopCam();
    $('video').srcObject = stream; await $('video').play(); $('snap').disabled = false;
  } catch { $('camMsg').textContent = "We couldn't open the camera here. Use the button below instead."; }
}

function usePhoto(src, w, h, mirror) {
  const s = Math.max(900 / w, 900 / h);
  shot.save();
  if (mirror) { shot.translate(900, 0); shot.scale(-1, 1); }
  shot.drawImage(src, (900 - w * s) / 2, (900 - h * s) / 2, w * s, h * s);
  shot.restore();
  stopCam(); strokes = []; redraw(); photoId = crypto.randomUUID(); $('err').textContent = ''; show('edit');
}

$('start').onclick = $('retake').onclick = $('again').onclick = openCam;
$('snap').onclick = async () => {
  $('snap').disabled = true;
  for (const n of [3, 2, 1]) { $('count').textContent = n; await wait(900); if (!stream) return; }
  $('count').textContent = '';
  const v = $('video'); usePhoto(v, v.videoWidth, v.videoHeight, true);
};
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); usePhoto(b, b.width, b.height, false); }
  catch { $('camMsg').textContent = "That photo didn't open. Please try another."; }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCam(); else if (!$('cam').hidden) openCam();
});

// --- neon ink: a coloured glow layer with a white core layer on top ---
for (const [n, c] of Object.entries(COLORS)) {
  const b = document.createElement('button');
  b.className = 'sw'; b.style.setProperty('--s', c); b.ariaLabel = n + ' ink'; b.ariaPressed = c === color;
  b.onclick = () => { color = c; for (const x of $('colors').children) x.ariaPressed = x === b; };
  $('colors').append(b);
}
function segment(st, from) {
  const p = st.pts, trace = ctx => {
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(...p[Math.max(0, from)]);
    if (p.length === 1) ctx.lineTo(p[0][0] + .1, p[0][1]);
    for (let i = from + 1; i < p.length; i++) ctx.lineTo(...p[i]);
    ctx.stroke();
  };
  glow.strokeStyle = glow.shadowColor = st.color; glow.lineWidth = 18; glow.shadowBlur = 26; trace(glow);
  ink.strokeStyle = '#fff'; ink.lineWidth = 7; trace(ink);
}
function redraw() { for (const c of [glow, ink]) c.clearRect(0, 0, 900, 900); strokes.forEach(s => segment(s, 0)); }
const at = e => { const r = $('ink').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 900, (e.clientY - r.top) / r.height * 900]; };
let cur = null, pid;
$('ink').onpointerdown = e => { if (cur || busy) return; pid = e.pointerId; $('ink').setPointerCapture(pid); cur = { color, pts: [at(e)] }; strokes.push(cur); segment(cur, 0); };
$('ink').onpointermove = e => { if (!cur || e.pointerId !== pid) return; const from = cur.pts.length - 1; for (const c of e.getCoalescedEvents?.() ?? [e]) cur.pts.push(at(c)); segment(cur, from); };
$('ink').onpointerup = $('ink').onpointercancel = e => { if (e.pointerId === pid) cur = null; };
$('undo').onclick = () => { strokes.pop(); redraw(); };
$('clear').onclick = () => { strokes = []; redraw(); };

$('send').onclick = async () => {
  if (busy) return;
  busy = true; $('send').disabled = $('retake').disabled = true; $('send').textContent = 'Sending…'; $('err').textContent = '';
  try {
    const c = Object.assign(document.createElement('canvas'), { width: 900, height: 900 }), x = c.getContext('2d');
    for (const l of ['shot', 'glow', 'ink']) x.drawImage($(l), 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    await Promise.race([store.submit(photoId, $('name').value.trim(), blob), wait(30000).then(() => { throw new Error('timeout'); })]);
    show('done');
  } catch (e) {
    console.error(e);
    const s = await store.settings().catch(() => null);
    $('err').textContent = s && !s.accepting ? 'The wall has closed. Thanks for celebrating!' : "That didn't send. Check your signal and tap Send again.";
  }
  busy = false; $('send').disabled = $('retake').disabled = false; $('send').textContent = 'Send to the big screen';
};
