// 80s backdrop drawn in code: sunset, moving grid, vinyl, cassettes, disco ball.
const C = ['#ff3fa4', '#29d9ff', '#ffa02e', '#b04dff', '#ffe14d'];
export function startBackdrop(cv) {
  const x = cv.getContext('2d');
  let W, H, bits;
  const size = () => {
    W = cv.width = innerWidth; H = cv.height = innerHeight;
    bits = Array.from({ length: Math.round(W / 60) }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H * .95, k: i % 4, c: C[i % 5], r: H * (.012 + Math.random() * .016), a: Math.random() * 6, v: (Math.random() - .5) * .5 }));
  };
  size(); addEventListener('resize', size);
  const sun = cx => {
    const r = H * .24, y = H * .62;
    x.save(); x.beginPath(); x.arc(cx, y, r, Math.PI, 0); x.clip();
    const g = x.createLinearGradient(0, y - r, 0, y); g.addColorStop(0, '#ff3fa4'); g.addColorStop(1, '#ffa02e');
    x.fillStyle = g; x.fillRect(cx - r, y - r, 2 * r, r);
    x.fillStyle = '#07030f';
    for (let i = 1; i < 8; i++) x.fillRect(cx - r, y - r * (1 - i / 8), 2 * r, r * .012 * i);
    x.restore();
  };
  const vinyl = (cx, cy, r, col, t) => {
    x.save(); x.translate(cx, cy); x.rotate(t);
    x.fillStyle = '#0b0712'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
    x.strokeStyle = '#ffffff22'; x.lineWidth = 1;
    for (let i = .5; i < 1; i += .1) { x.beginPath(); x.arc(0, 0, r * i, 0, 7); x.stroke(); }
    x.fillStyle = '#ffffff1c';
    for (const a of [0, Math.PI]) { x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, r, a, a + .5); x.fill(); }
    x.fillStyle = col; x.beginPath(); x.arc(0, 0, r * .34, 0, 7); x.fill();
    x.fillStyle = '#07030f'; x.fillRect(-r * .2, -r * .16, r * .4, r * .06); x.beginPath(); x.arc(0, 0, r * .06, 0, 7); x.fill();
    x.strokeStyle = col; x.lineWidth = 3; x.shadowColor = col; x.shadowBlur = 16; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke();
    x.restore();
  };
  const tape = (cx, cy, w, col, a, t) => {
    const h = w * .64;
    x.save(); x.translate(cx, cy); x.rotate(a); x.fillStyle = '#140a24'; x.strokeStyle = x.shadowColor = col; x.lineWidth = 3; x.shadowBlur = 14;
    x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, w * .06); x.fill(); x.stroke();
    x.strokeRect(-w * .38, -h * .34, w * .76, h * .5);
    for (const s of [-1, 1]) { x.save(); x.translate(s * w * .19, -h * .05); x.rotate(t * 2); x.setLineDash([w * .04, w * .03]); x.beginPath(); x.arc(0, 0, w * .085, 0, 7); x.stroke(); x.restore(); }
    x.restore();
  };
  const ball = (cx, cy, r, t) => {
    x.strokeStyle = '#ffffff55'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, 0); x.lineTo(cx, cy - r); x.stroke();
    x.save(); x.shadowColor = '#b04dff'; x.shadowBlur = 40; x.fillStyle = '#5a2c96'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.restore();
    const n = 13;
    for (let j = 0; j < n; j++) {
      const la = (j + .5) / n * Math.PI, rr = Math.sin(la) * r, y = cy - Math.cos(la) * r, m = Math.max(6, Math.round(26 * Math.sin(la)));
      for (let i = 0; i < m; i++) {
        const lo = (i / m * 2 * Math.PI + t * .5) % (2 * Math.PI);
        if (Math.cos(lo) < 0) continue;
        x.fillStyle = `hsl(${255 + 70 * Math.sin(i * 3.1 + j * 1.7)} 80% ${42 + 38 * Math.abs(Math.sin(i * 12.9 + j * 78 + t))}%)`;
        x.fillRect(cx + Math.sin(lo) * rr - r * .055, y - r * .09, r * .2 * Math.cos(lo) + 1, r * .18);
      }
    }
  };
  let last = 0;
  const frame = ms => {
    requestAnimationFrame(frame);
    if (ms - last < 33) return;
    last = ms;
    const t = ms / 1000, hz = H * .62, side = W * .5 - H * .36;
    x.fillStyle = '#07030f'; x.fillRect(0, 0, W, H);
    sun(side * .12); sun(W - side * .12);
    x.fillStyle = '#07030f'; x.fillRect(0, hz, W, H);
    x.strokeStyle = '#ff3fa4'; x.lineWidth = 1.5;
    for (let i = -30; i <= 30; i++) { x.globalAlpha = .55; x.beginPath(); x.moveTo(W / 2 + i * W * .035, hz); x.lineTo(W / 2 + i * W * .16, H); x.stroke(); }
    for (let i = 0; i < 12; i++) { const p = ((i + t * .4) % 12) / 12; x.globalAlpha = .15 + p * .6; x.beginPath(); x.moveTo(0, hz + p * p * (H - hz)); x.lineTo(W, hz + p * p * (H - hz)); x.stroke(); }
    x.globalAlpha = 1;
    vinyl(side * .1, H * .9, H * .1, '#ffa02e', t); vinyl(W - side * .1, H * .9, H * .12, '#ff3fa4', t * .8); vinyl(W - side * .1, H * .12, H * .085, '#29d9ff', -t);
    tape(side * .86, H * .88, H * .15, '#29d9ff', .2 + Math.sin(t) * .05, t); tape(W - side * .84, H * .13, H * .13, '#b04dff', -.2 + Math.sin(t * .8) * .05, t);
    ball(side * .15, H * .15, H * .085, t);
    for (const b of bits) {
      b.x = (b.x + b.v + W) % W;
      x.save(); x.translate(b.x, b.y + Math.sin(t + b.a) * 10); x.rotate(b.a + t * b.v); x.globalAlpha = .5 + .4 * Math.sin(t * 1.5 + b.a);
      x.strokeStyle = x.shadowColor = b.c; x.shadowBlur = 12; x.lineWidth = 2.5; x.beginPath();
      const r = b.r;
      if (b.k === 0) { x.moveTo(0, -r); x.lineTo(r, r); x.lineTo(-r, r); x.closePath(); }
      else if (b.k === 1) { x.moveTo(-2 * r, 0); x.lineTo(-r, -r); x.lineTo(0, r * .5); x.lineTo(r, -r); x.lineTo(2 * r, 0); }
      else if (b.k === 2) { x.moveTo(-r, 0); x.lineTo(r, 0); x.moveTo(0, -r); x.lineTo(0, r); }
      else { x.arc(0, 0, r * .6, 0, 7); }
      x.stroke(); x.restore();
    }
  };
  requestAnimationFrame(frame);
}
