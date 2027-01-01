import type { UV } from '../mesher.ts';
import type { Sheet } from './rule-workshop-art.ts';

type G = CanvasRenderingContext2D;
const css = (h: number) => `#${(h & 0xffffff).toString(16).padStart(6, '0')}`;
function dice(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 7;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const rect = (g: G, c: number, x: number, y: number, w: number, h: number) => { g.fillStyle = css(c); g.fillRect(x, y, w, h); };
const line = (g: G, c: number, t: number, x0: number, y0: number, x1: number, y1: number) => {
  g.strokeStyle = css(c); g.lineWidth = t; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
};
function say(g: G, text: string, x: number, y: number, most: number, size: number, c: number, weight = 700) {
  g.font = `${weight} ${size}px Helvetica, Arial, sans-serif`;
  const fit = Math.min(size, (size * most) / Math.max(1, g.measureText(text).width));
  g.font = `${weight} ${fit.toFixed(1)}px Helvetica, Arial, sans-serif`; g.fillStyle = css(c); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y);
}
function strands(g: G, R: () => number, base: number, cols: number[], n: number, len: number, tilt: number) {
  rect(g, base, -4, -4, 248, 168);
  for (let i = 0; i < n; i++) {
    const x = R() * 260 - 10, y = R() * 170 - 5, a = (R() - 0.5) * tilt, l = len * (0.5 + R());
    line(g, cols[Math.floor(R() * cols.length)], 1 + R() * 1.6, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
}
function chart(g: G, R: () => number, title: string, head: number, rows: number, cols: number) {
  rect(g, 0xeceae2, -4, -4, 248, 168);
  rect(g, head, -4, -4, 248, 32); say(g, title, 120, 14, 220, 17, 0xffffff);
  const rh = 124 / rows, cw = 224 / cols;
  for (let j = 0; j <= rows; j++) rect(g, 0x8a8c90, 8, 34 + j * rh, 224, 1);
  for (let i = 0; i <= cols; i++) rect(g, 0x8a8c90, 8 + i * cw, 34, 1, 124);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (i && R() < 0.3) continue;
    const x = 12 + i * cw, y = 34 + (j + 0.5) * rh, c = [0x2a3e7a, 0x2a2a2a, 0x9a2a24, 0x2a6a3a][i % 4];
    for (let k = 0; k < 3; k++) rect(g, c, x + k * (cw / 4), y - 1.5, (cw / 5) * (0.5 + R() * 0.5), 3);
  }
}

const PAINT = {
  straw: (g: G, R: () => number) => strands(g, R, 0xa88a48, [0xc8a860, 0xd8bc78, 0x8a6c34, 0xb89850, 0x9a8040], 900, 22, 0.7),
  bed: (g: G, R: () => number) => strands(g, R, 0x9a7c44, [0xc0a058, 0xd0b470, 0x7a5e30, 0xae8c4a], 900, 18, 6.3),
  fodder: (g: G, R: () => number) => strands(g, R, 0x7a7440, [0xa09a58, 0x6a6a34, 0xb8a860, 0x5e5228, 0x8a8a48], 900, 12, 6.3),
  blanket: (g: G, R: () => number, v: number) => {
    const [a, b, c] = [[0x7a2a26, 0xd8c8a0, 0x2a2a30], [0x2a3e6a, 0xd87a30, 0xe8e0d0], [0x3a5a40, 0xc8b080, 0x6a2a24], [0x5a4a6a, 0xc8c0b0, 0x2a2a30]][v % 4];
    rect(g, a, -4, -4, 248, 168);
    for (const y of [14, 128]) { rect(g, b, -4, y, 248, 6); rect(g, c, -4, y + 8, 248, 4); rect(g, b, -4, y + 14, 248, 3); }
    g.fillStyle = css(b);
    for (let i = 0; i < 4; i++) { const x = 30 + i * 60; g.beginPath(); g.moveTo(x, 50); g.lineTo(x + 24, 80); g.lineTo(x, 110); g.lineTo(x - 24, 80); g.fill(); }
    g.fillStyle = css(c);
    for (let i = 0; i < 4; i++) { const x = 30 + i * 60; g.beginPath(); g.moveTo(x, 66); g.lineTo(x + 11, 80); g.lineTo(x, 94); g.lineTo(x - 11, 80); g.fill(); }
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(R() * 240, R() * 160, 4, 2); }
  },
  feedbag: (g: G, _R: () => number, v: number) => {
    const c = [0x7a3a30, 0x46603e, 0x44546a, 0x8a6440][v % 4];
    rect(g, 0xc4b494, -4, -4, 248, 168); rect(g, c, -4, 30, 248, 70); rect(g, c, -4, 112, 248, 8);
    say(g, ['STOCK FEED', 'DAIRY RATION', 'SWEET FEED', 'CALF STARTER'][v % 4], 120, 66, 200, 30, 0xf4ecd8);
    say(g, '50 LB', 120, 138, 120, 18, 0x4a3a2a);
  },
  herd: (g: G, R: () => number, v: number) => chart(g, R, ['FEEDING CHART', 'HERD RECORDS', 'CHORES', 'DAILY CHECK'][v % 4], [0x7a2e24, 0x2e5a34, 0x2a4a7a, 0x6a4a2a][v % 4], 7, 5),
  dock: (g: G, R: () => number, v: number) => chart(g, R, ['INBOUND', 'OUTBOUND', 'DOCK SCHEDULE', 'LOAD PLAN'][v % 4], [0x2c4460, 0x8a4a1a, 0x2e5a44, 0x3a3a40][v % 4], 7, 4),
  jobs: (g: G, R: () => number, v: number) => chart(g, R, ['SERVICE BOARD', 'WORK ORDERS', 'BAY SCHEDULE', 'JOBS TODAY'][v % 4], [0xa82a24, 0x1f3a6a, 0x2a2c30, 0x2e5a44][v % 4], 6, 4),
  caution: (g: G, _R: () => number, v: number) => {
    rect(g, 0xe0b020, -4, -4, 248, 168); rect(g, 0x1e1e1e, -4, -4, 248, 52);
    say(g, 'CAUTION', 120, 26, 210, 32, 0xe0b020, 800);
    const [a, b] = [['FORKLIFT', 'TRAFFIC'], ['WATCH', 'YOUR STEP'], ['HARD HATS', 'REQUIRED'], ['KEEP', 'CLEAR']][v % 4];
    say(g, a, 120, 84, 210, 32, 0x1e1e1e, 800); say(g, b, 120, 126, 210, 32, 0x1e1e1e, 800);
  },
  carton: (g: G, R: () => number, v: number) => {
    rect(g, [0xa88458, 0x9c7a52, 0xb4926a, 0xa07c54][v % 4], -4, -4, 248, 168);
    for (let i = 0; i < 200; i++) { g.fillStyle = 'rgba(60,40,20,0.06)'; g.fillRect(R() * 240, R() * 160, 6, 2); }
    g.strokeStyle = 'rgba(50,35,20,0.5)'; g.lineWidth = 5; g.strokeRect(0, 0, 240, 160);
    rect(g, 0xc0a888, 108, -4, 24, 40); rect(g, 0xe8e4da, 140, 80, 76, 50);
    for (let i = 0; i < 14; i++) rect(g, 0x2a2a2a, 148 + i * 4.4, 108, 1 + R() * 2.5, 16);
    for (let i = 0; i < 3; i++) rect(g, 0x6a6a6a, 148, 86 + i * 6, 40 + R() * 20, 3);
    for (const x of [30, 56]) { rect(g, 0x3a2e24, x, 40, 6, 36); line(g, 0x3a2e24, 5, x - 9, 52, x + 3, 38); line(g, 0x3a2e24, 5, x + 15, 52, x + 3, 38); }
  },
  mesh: (g: G, R: () => number) => {
    rect(g, 0x3a3c40, -4, -4, 248, 168);
    for (let i = 0; i < 14; i++) rect(g, [0xb48c5c, 0xa67e50, 0xc09a6a, 0xd8d4cc][Math.floor(R() * 4)], R() * 220 - 10, 20 + R() * 120, 40 + R() * 30, 30 + R() * 20);
    for (let x = 0; x <= 240; x += 16) rect(g, 0x9aa0a6, x, -4, 2.5, 168);
    for (let y = 0; y <= 160; y += 16) rect(g, 0x9aa0a6, -4, y, 248, 2.5);
  },
  fan: (g: G) => {
    rect(g, 0x2a2c2e, -4, -4, 248, 168);
    g.save(); g.translate(120, 80); g.scale(1.5, 1);
    g.fillStyle = '#8a8e92';
    for (let i = 0; i < 5; i++) { g.rotate((Math.PI * 2) / 5); g.beginPath(); g.ellipse(0, -38, 14, 32, 0.3, 0, 7); g.fill(); }
    g.fillStyle = '#3a3c40'; g.beginPath(); g.arc(0, 0, 14, 0, 7); g.fill();
    g.strokeStyle = 'rgba(200,200,200,0.55)'; g.lineWidth = 1.5;
    for (let r = 20; r < 80; r += 12) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.restore();
  },
};
export type Picture = keyof typeof PAINT;

export function picture(sheet: Sheet, what: Picture, v = 0, scale = 1): UV {
  const k = Math.abs(v) % 4, s = Math.max(0.5, scale);
  return sheet.add(`wt|${what}|${k}|${s}`, Math.round(240 * s), Math.round(160 * s), (g, W, H) => { g.scale(W / 240, H / 160); PAINT[what](g, dice(k * 17 + what.length), k); });
}

export function plate(sheet: Sheet, text: string, bg: number, fg: number, scale = 1): UV {
  const s = Math.max(0.5, scale);
  return sheet.add(`wt|plate|${text}|${bg}|${fg}|${s}`, Math.round(400 * s), Math.round(80 * s), (g, W, H) => {
    g.scale(W / 400, H / 80);
    rect(g, bg, -4, -4, 408, 88);
    g.strokeStyle = css(fg); g.lineWidth = 3; g.strokeRect(6, 6, 388, 68);
    say(g, text, 200, 42, 360, 42, fg, 800);
  });
}
