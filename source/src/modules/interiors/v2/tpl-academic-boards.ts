import { makeRng } from '../../../core/load.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';

export const SKETCH = 'labgear:sketch';

export function drawSketches(st: Stage, items: Item[], rooms: { has(i: number): boolean }) {
  const { M } = st;
  for (const it of items) {
    if (it.src !== SKETCH || !rooms.has(it.room)) continue;
    const v = (it.room + it.tint) % 6, w = it.w - 0.08, h = it.h - 0.08;
    const uv = st.atlas.add(`acad|sketch|${v}`, 384, 192, (g) => paint(g, v));
    M.place(it.x, it.y, it.z, it.yaw);
    M.quad('sign', 0xffffff, [w / 2, 0.04, -it.d / 2 - 0.004], [-w, 0, 0], [0, h, 0], uv);
  }
  M.place();
}

const INK = ['#1f3f8a', '#b02a2a', '#222222', '#2a7a4a'];
const TITLES = ['Run 14', 'Calibration', 'Protocol', 'Sample set B', 'Test matrix', 'Yield vs T'];
const NOTES = [['n = 24', 'pH 7.2', '37 °C, 2 h', 'repeat Fri'], ['R² = 0.98', 'σ = 0.04', 'blank ×3', 'dilute 1:10'], ['spin 10 min', 'wash ×2', 'elute 50 µL', 'store −80'], ['ΔT = 15 K', 'f = 2.4 kHz', 'check seal', 'log data'], ['load 5 kN', 'rate 1 mm/s', '3 replicates', 'anneal 600°'], ['T₀ = 300 K', 'E = 1.2 eV', 'λ = 532 nm', 'fit exp']];

function paint(g: CanvasRenderingContext2D, v: number) {
  const R = makeRng(4, `sketch${v}`), a = INK[v % 4], b = INK[(v + 1) % 4];
  g.fillStyle = '#f4f5f3'; g.fillRect(-2, -2, 388, 196);
  const line = (c: string, pts: number[][], close = false) => { g.strokeStyle = c; g.lineWidth = 2.5; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); g.stroke(); };
  const say = (s: string, x: number, y: number, c: string, size = 17) => { g.fillStyle = c; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = `italic ${size}px "Comic Sans MS", "Segoe Print", cursive, sans-serif`; g.fillText(s, x, y); };
  say(TITLES[v], 18, 30, a, 22); line(a, [[18, 37], [130, 36]]);
  NOTES[v].forEach((s, i) => say(`– ${s}`, 20, 70 + i * 30, i === 3 ? b : '#2a2a2a'));
  const x0 = 190, y0 = 160;
  if (v % 3 === 2) {
    for (const cx of [225, 330]) {
      line(a, Array.from({ length: 6 }, (_, i) => [cx + Math.cos(i * 1.047 + 0.52) * 24, 100 + Math.sin(i * 1.047 + 0.52) * 24]), true);
      g.beginPath(); g.arc(cx, 100, 13, 0, 7); g.stroke();
      line(b, [[cx, 76], [cx, 56]]); say(cx > 300 ? 'OH' : 'Br', cx - 10, 50, b);
    }
    line('#2a2a2a', [[258, 100], [296, 100], [288, 94]]);
  } else if (v % 3 === 1) {
    line('#2a2a2a', [[x0, 40], [x0, y0], [360, y0]]);
    line(b, [[x0 + 8, y0 - 12], [350, 60]]);
    g.fillStyle = a;
    for (let i = 0; i < 12; i++) { const t = i / 11; g.beginPath(); g.arc(x0 + 14 + t * 140, y0 - 16 - t * 80 + (R() - 0.5) * 26, 4, 0, 7); g.fill(); }
  } else {
    line('#2a2a2a', [[x0, 40], [x0, y0], [360, y0]]);
    line(a, Array.from({ length: 30 }, (_, i) => [x0 + 4 + i * 5.6, y0 - 8 - 100 * Math.exp(-(((i - 10) / 3) ** 2)) - 50 * Math.exp(-(((i - 21) / 2.5) ** 2))]));
    line(b, Array.from({ length: 30 }, (_, i) => [x0 + 4 + i * 5.6, y0 - 6 - 60 * (1 - Math.exp(-i / 8))]));
  }
}
