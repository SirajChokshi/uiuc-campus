import { clockText, TICKER, type Icon, type Report, type Score, type Shot } from './program.ts';

export const W = 1280, H = 720;
export const MAP = { x: 440, y: 96, w: 840, h: 464 };
export const STRIP = 672;
type G = CanvasRenderingContext2D;

const SANS = '"GCL Sans", "Helvetica Neue", Arial, sans-serif', TALL = '"GCL Display", "Arial Narrow", Arial, sans-serif';
const NAVY = '#13294b', ORANGE = '#e84a27';

function text(g: G, s: string, x: number, y: number, size: number, o: { c?: string; w?: number; tall?: boolean; it?: boolean; align?: CanvasTextAlign; max?: number } = {}) {
  g.font = `${o.it ? 'italic ' : ''}${o.w ?? 600} ${size}px ${o.tall ? TALL : SANS}`;
  g.fillStyle = o.c ?? '#fff'; g.textAlign = o.align ?? 'left'; g.textBaseline = 'alphabetic';
  g.fillText(s, x, y, o.max);
}
function box(g: G, x: number, y: number, w: number, h: number, c: string | CanvasGradient, r = 0) {
  g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
}
function fade(g: G, x0: number, y0: number, x1: number, y1: number, a: string, b: string) {
  const f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, a); f.addColorStop(1, b); return f;
}
function bug(g: G, s: string) { g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 8; text(g, s, W - 44, 62, 30, { c: 'rgba(255,255,255,.85)', w: 700, tall: true, it: true, align: 'right' }); g.shadowBlur = 0; }

export function sports(g: G, s: Score) {
  bug(g, 'CAMPUS SPORTS');
  const x = 300, y = 612, h = 64;
  box(g, x + 3, y + 5, 680, h, 'rgba(0,0,0,.35)', 8);
  box(g, x, y, 680, h, '#0d1117', 8);
  const side = (at: number, name: string, pts: number, bg: string, edge: string, hot: boolean) => {
    box(g, at, y, 250, h, fade(g, 0, y, 0, y + h, bg, '#0b0f18'));
    box(g, at, y, 250, 6, edge);
    text(g, name, at + 20, y + 47, 36, { w: 700, tall: true });
    if (hot) box(g, at + 160, y + 6, 90, h - 6, edge);
    text(g, String(pts), at + 205, y + 50, 46, { w: 700, tall: true, align: 'center' });
  };
  side(x, s.rival, s.away, '#4a4f57', '#a7adb5', s.scored === 'away');
  side(x + 250, 'ILL', s.home, '#1d3a68', ORANGE, s.scored === 'home');
  if (s.period === '1ST' || s.period === '2ND') {
    text(g, s.period, x + 518, y + 43, 26, { c: '#ffb37a', w: 700, tall: true });
    text(g, s.clock, x + 664, y + 45, 34, { w: 700, tall: true, align: 'right' });
  } else text(g, s.period === 'HALF' ? 'HALFTIME' : 'FINAL', x + 590, y + 44, 32, { c: '#ffb37a', w: 700, tall: true, align: 'center' });
}

export function nature(g: G, s: Shot, shown: boolean) {
  bug(g, 'NATURE HOUR');
  if (!shown) return;
  box(g, 0, 470, W, 250, fade(g, 0, 470, 0, 720, 'rgba(0,0,0,0)', 'rgba(0,0,0,.6)'));
  box(g, 72, 566, 5, 92, '#e9c46a');
  text(g, s.title, 98, 612, 54, { w: 600 });
  text(g, s.sub, 100, 652, 28, { c: '#f1e6cc', w: 500 });
}

export function news(g: G, s: Shot, time: number) {
  box(g, 48, 40, 92, 38, '#d0202e', 4); text(g, 'LIVE', 94, 69, 28, { w: 700, tall: true, align: 'center' });
  bug(g, 'C-U NEWS 15');
  box(g, 0, 440, W, 240, fade(g, 0, 440, 0, 680, 'rgba(0,0,0,0)', 'rgba(0,0,0,.55)'));
  box(g, 60, 500, 250, 40, '#d0202e'); text(g, 'LATE NIGHT NEWS', 76, 530, 28, { w: 700, tall: true });
  box(g, 60, 540, 1160, 70, '#f5f6f8');
  text(g, s.title, 82, 589, 42, { c: '#101828', w: 700, max: 960 });
  box(g, 1060, 540, 160, 70, NAVY); text(g, clockText(time), 1140, 586, 30, { w: 700, tall: true, align: 'center' });
  box(g, 60, 610, 1160, 42, '#1b2f55'); text(g, s.sub, 82, 640, 26, { c: '#dbe4f3', w: 500 });
}

export function ticker(g: G, w: number, h: number) {
  box(g, 0, 0, w, h, '#0c1424');
  box(g, 0, 0, w, 3, '#d0202e');
  g.font = `600 28px ${SANS}`;
  g.save(); g.scale(w / g.measureText(TICKER).width, 1); text(g, TICKER, 0, 35, 28); g.restore();
}

function icon(g: G, k: Icon, x: number, y: number, r: number) {
  const disc = (a: number, b: number, q: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x + a * r, y + b * r, q * r, 0, 7); g.fill(); };
  const sun = (a: number, b: number, q: number) => {
    g.strokeStyle = '#ffc93c'; g.lineWidth = r * 0.1 * q * 1.4; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4, u = Math.cos(t), v = Math.sin(t); g.moveTo(x + (a + u * 0.68 * q) * r, y + (b + v * 0.68 * q) * r); g.lineTo(x + (a + u * 0.92 * q) * r, y + (b + v * 0.92 * q) * r); }
    g.stroke(); disc(a, b, 0.5 * q, '#ffc93c');
  };
  const moon = (a: number, b: number, q: number) => {
    const R = 0.75 * q * r, cx = x + a * r, cy = y + b * r, ox = cx + 0.5 * R, oy = cy - 0.35 * R, Q = 0.85 * R;
    const d = Math.hypot(ox - cx, oy - cy), t = Math.atan2(oy - cy, ox - cx), u = Math.acos((R * R + d * d - Q * Q) / (2 * R * d)), v = Math.acos((Q * Q + d * d - R * R) / (2 * Q * d));
    g.fillStyle = '#f3e7b3'; g.beginPath(); g.arc(cx, cy, R, t + u, t - u + 2 * Math.PI); g.arc(ox, oy, Q, t + Math.PI + v, t + Math.PI - v, true); g.fill();
  };
  const cloud = (a: number, b: number, c = '#eef2f7') => { disc(a - 0.4, b + 0.15, 0.32, c); disc(a, b - 0.1, 0.45, c); disc(a + 0.42, b + 0.15, 0.32, c); box(g, x + (a - 0.4) * r, y + (b + 0.1) * r, 0.82 * r, 0.37 * r, c); };
  g.save(); g.lineCap = 'round';
  if (k === 'sun') sun(0, 0, 1);
  else if (k === 'moon') moon(0, 0, 1.1);
  else if (k === 'partly' || k === 'partlyNight') { (k === 'partly' ? sun : moon)(-0.3, -0.3, 0.75); cloud(0.15, 0.25); }
  else if (k === 'cloud') { cloud(0.25, -0.2, '#aab6c6'); cloud(-0.1, 0.15); }
  else if (k === 'fog') { cloud(0, -0.3, '#c5ced9'); g.strokeStyle = '#dfe5ec'; g.lineWidth = r * 0.12; g.beginPath(); for (const [a, b, c] of [[-0.8, 0.45, 0.6], [-0.5, 0.75, 0.8]]) { g.moveTo(x + a * r, y + b * r); g.lineTo(x + c * r, y + b * r); } g.stroke(); }
  else {
    cloud(0, -0.3, k === 'storm' ? '#9aa5b5' : '#d5dce6');
    if (k === 'storm') { g.fillStyle = '#ffd23f'; g.beginPath(); [[0.1, 0.05], [-0.25, 0.55], [0, 0.55], [-0.12, 1], [0.3, 0.4], [0.05, 0.4], [0.25, 0.05]].forEach(([a, b]) => g.lineTo(x + a * r, y + b * r)); g.fill(); }
    else for (const a of [-0.4, 0, 0.4]) {
      if (k === 'snow') { disc(a, 0.5, 0.1, '#fff'); disc(a + 0.15, 0.82, 0.1, '#fff'); }
      else { g.strokeStyle = '#6cc0ff'; g.lineWidth = r * 0.11; g.beginPath(); g.moveTo(x + (a + 0.08) * r, y + 0.38 * r); g.lineTo(x + (a - 0.06) * r, y + 0.85 * r); g.stroke(); }
    }
  }
  g.restore();
}

const TOWNS: [string, number, number][] = [['Champaign', 0, 0], ['Rantoul', 4, 14], ['Mahomet', -9, 6], ['Monticello', -18, -6], ['Tuscola', -2, -22], ['Danville', 33, 1], ['Decatur', -38, -19], ['Bloomington', -40, 25], ['Gibson City', -19, 24], ['Paxton', 8, 24], ['Tolono', -1, -9]];
const MILE = 8.6;
const at = (e: number, n: number): [number, number] => [MAP.x + MAP.w / 2 + e * MILE, MAP.y + MAP.h / 2 - n * MILE];

export function weather(g: G, r: Report, time: number) {
  box(g, 0, 0, W, MAP.y, fade(g, 0, 0, W, 0, '#0b2545', '#13497a'));
  box(g, 0, MAP.y, MAP.x, MAP.h, fade(g, 0, MAP.y, 0, MAP.y + MAP.h, '#123a66', '#0a1f3a'));
  box(g, 0, MAP.y + MAP.h, W, H - MAP.y - MAP.h, '#0a1a30');
  box(g, 0, MAP.y - 5, W, 5, '#f2a900');
  text(g, 'CAMPUS WEATHER', 40, 64, 50, { w: 700, tall: true, it: true });
  text(g, clockText(time), W - 40, 62, 40, { w: 700, tall: true, align: 'right' });

  text(g, 'NOW IN CHAMPAIGN-URBANA', 40, 146, 24, { c: '#9cc7ee', w: 700, tall: true });
  icon(g, r.icon, 112, 240, 70);
  text(g, `${r.temp}°`, 205, 285, 128, { w: 700, tall: true });
  text(g, r.label, 40, 360, 46, { w: 600, max: 370 });
  const rows = [['High / Low', `${r.high}° / ${r.low}°`], ['Wind', `${r.from} ${r.wind} mph`], ['Humidity', `${r.humidity}%`], [r.kind === 'snow' ? 'Chance of snow' : 'Chance of rain', `${r.chance}%`]];
  rows.forEach(([a, b], i) => { const y = 412 + i * 40; text(g, a, 40, y, 26, { c: '#b9cde3', w: 500 }); text(g, b, 400, y, 28, { w: 600, align: 'right' }); });

  g.save(); g.beginPath(); g.rect(MAP.x, MAP.y, MAP.w, MAP.h); g.clip();
  if (r.kind === 'fog') box(g, MAP.x, MAP.y, MAP.w, MAP.h, 'rgba(205,212,220,.28)');
  if (r.kind === 'overcast') box(g, MAP.x, MAP.y, MAP.w, MAP.h, 'rgba(150,160,175,.25)');
  const road = (pts: [number, number][], c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); for (const [e, n] of pts) g.lineTo(...at(e, n)); g.stroke(); };
  g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5;
  for (const [e, n, w, h] of [[-14, -16, 28, 34], [14, -12, 30, 40], [-40, -22, 26, 28], [-60, 6, 46, 40], [-14, 18, 30, 24], [-40, -40, 54, 24]]) { const [x, y] = at(e, n + h); g.strokeRect(x, y, w * MILE, h * MILE); }
  road([[-60, -2], [-18, 0], [0, 1], [60, 2]], 'rgba(255,170,90,.8)', 3);
  road([[-6, -40], [-3, -20], [-3, 0], [2, 14], [8, 26], [12, 40]], 'rgba(255,170,90,.8)', 3);
  road([[-3, 2], [-19, 12], [-40, 25], [-60, 32]], 'rgba(255,170,90,.8)', 3);
  for (const [name, e, n] of TOWNS) {
    const [x, y] = at(e, n), main = !e && !n;
    if (y < MAP.y + 60 || y > MAP.y + MAP.h - 50) continue;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, main ? 7 : 4, 0, 7); g.fill();
    g.shadowColor = '#000'; g.shadowBlur = 6; g.font = `${main ? 700 : 600} ${main ? 32 : 22}px ${SANS}`; g.textAlign = 'left'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(name, x + 11, y + 8);
    text(g, name, x + 11, y + 8, main ? 32 : 22, { w: main ? 700 : 600 });
    g.shadowBlur = 0;
  }
  if (r.alert) { box(g, MAP.x, MAP.y, MAP.w, 46, r.kind === 'storm' ? '#c8202c' : '#b36b00'); text(g, r.alert, MAP.x + 24, MAP.y + 33, 30, { w: 700, tall: true }); }
  box(g, MAP.x + MAP.w - 290, MAP.y + MAP.h - 52, 270, 36, 'rgba(5,12,24,.75)', 4);
  text(g, r.cover > 0.2 ? (r.kind === 'snow' ? 'SNOW' : 'RADAR') : 'RADAR CLEAR', MAP.x + MAP.w - 278, MAP.y + MAP.h - 27, 20, { w: 700, tall: true });
  if (r.cover > 0.2) {
    const f = g.createLinearGradient(MAP.x + MAP.w - 210, 0, MAP.x + MAP.w - 34, 0);
    (r.kind === 'snow' ? ['#bfe3ff', '#5aa9ff', '#2b5fd9'] : ['#3fbf4f', '#f2d230', '#e8442a']).forEach((c, i) => f.addColorStop(i / 2, c));
    box(g, MAP.x + MAP.w - 210, MAP.y + MAP.h - 40, 176, 12, f, 3);
  }
  g.restore();

  text(g, r.line, 40, 600, 28, { c: '#dbe8f5', w: 500 });
  r.hours.forEach((q, i) => {
    const x = 40 + i * 305;
    box(g, x, 622, 285, 78, 'rgba(255,255,255,.07)', 8);
    text(g, q.at, x + 20, 671, 30, { c: '#9cc7ee', w: 700, tall: true });
    icon(g, q.icon, x + 140, 660, 28);
    text(g, `${q.temp}°`, x + 265, 677, 46, { w: 700, tall: true, align: 'right' });
  });
}

export function ground(g: G, w: number, h: number) {
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  box(g, 0, 0, w, h, '#26352a');
  for (let y = 0; y < h; y += 14) for (let x = 0; x < w; x += 14) {
    const v = r(); box(g, x, y, 14, 14, `hsl(${85 + v * 30},${18 + r() * 10}%,${19 + r() * 4}%)`);
  }
  for (let i = 0; i < 90; i++) box(g, r() * w, r() * h, 40 + r() * 120, 30 + r() * 90, r() < 0.5 ? 'rgba(90,80,50,.10)' : 'rgba(10,30,15,.14)');
  g.strokeStyle = 'rgba(60,110,160,.7)'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
  for (let i = 0; i <= 40; i++) { const [px, py] = at(6 - i * 1.5, 12 - i * 0.55 + Math.sin(i * 0.5) * 2); g.lineTo(px - MAP.x, py - MAP.y); }
  g.stroke();
  for (const [, e, n] of TOWNS) { const [x, y] = at(e, n); g.fillStyle = 'rgba(150,145,135,.35)'; g.beginPath(); g.arc(x - MAP.x, y - MAP.y, e || n ? 7 : 26, 0, 7); g.fill(); }
}

export function noise(n: number) {
  const out = new Uint8Array(n * n * 4);
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const sum = new Float32Array(n * n);
  for (let cells = 6, amp = 1; cells <= 96; cells *= 2, amp *= 0.6) {
    const grid = Float32Array.from({ length: cells * cells }, r), q = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v);
      const a = u - i, b = v - j, A = a * a * (3 - 2 * a), B = b * b * (3 - 2 * b);
      sum[y * n + x] += amp * ((q(i, j) * (1 - A) + q(i + 1, j) * A) * (1 - B) + (q(i, j + 1) * (1 - A) + q(i + 1, j + 1) * A) * B);
    }
  }
  let lo = Infinity, hi = -Infinity; for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let i = 0; i < sum.length; i++) { out[i * 4] = ((sum[i] - lo) / (hi - lo)) * 255; out[i * 4 + 3] = 255; }
  return out;
}
