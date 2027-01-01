import type { HeroFix } from '../fix.ts';
import { Decals, Faces, backed, letter, meshesOf, move, onLevel, type Cell, type Pen, type V3 } from './_north.ts';

const NORTH: V3 = [0, 0, -1];
const NAME: Cell = [8, 8, 496, 44], SWAG: Cell = [8, 64, 320, 144], DOOR: Cell = [344, 64, 160, 288];

const grey = (a: number) => `rgba(255,255,255,${a})`;

function swag(g: Pen, [x, y, w, h]: Cell) {
  g.save();
  g.translate(x, y);
  g.lineCap = 'round';
  const curve = (t: number): [number, number] => [w * (0.18 + 0.64 * t), h * (0.24 + 0.5 * Math.sin(Math.PI * t))];
  const leaf = (cx: number, cy: number, r: number, a: number) => {
    g.fillStyle = grey(0.5); g.beginPath(); g.ellipse(cx, cy + r * 0.35, r * 1.3, r * 0.8, a, 0, 7); g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = grey(0.55); g.beginPath(); g.ellipse(cx, cy - r * 0.15, r * 1.05, r * 0.6, a, 0, 7); g.fill();
    g.globalCompositeOperation = 'source-over';
  };
  g.filter = 'blur(3px)';
  g.strokeStyle = grey(0.6); g.lineWidth = 30; g.beginPath();
  for (let i = 0; i <= 20; i++) { const [cx, cy] = curve(i / 20); g.lineTo(cx, cy + 6); }
  g.stroke();
  g.filter = 'blur(0.8px)';
  for (const s of [-1, 1]) {
    const bx = w / 2 + s * w * 0.32, by = h * 0.2;
    for (let i = 0; i < 6; i++) leaf(bx + s * (6 + (i % 2) * 6), by + 16 + i * 11, 11 - i, 1.2 + (i % 2) * 0.7);
  }
  for (let i = 0; i <= 48; i++) {
    const t = i / 48, [cx, cy] = curve(t), slope = Math.atan2(h * 0.5 * Math.PI * Math.cos(Math.PI * t), w * 0.64);
    leaf(cx, cy + (((i * 7) % 5) - 2) * 5 * (0.5 + 0.6 * Math.sin(Math.PI * t)), 8 + 3 * Math.sin(Math.PI * t), slope + (i % 2 ? 0.6 : -0.6));
  }
  for (const s of [-1, 1]) {
    const bx = w / 2 + s * w * 0.32, by = h * 0.2;
    for (const k of [-1, 1]) {
      g.strokeStyle = grey(0.6); g.lineWidth = 4;
      g.beginPath(); g.ellipse(bx + k * 21, by + 6, 20, 12, k * -0.25, 0, Math.PI); g.stroke();
      g.beginPath(); g.ellipse(bx + k * 22, by - 1, 11, 4, k * -0.25, 0, 7); g.stroke();
    }
    g.fillStyle = grey(0.5); g.beginPath(); g.arc(bx, by + 5, 6, 0, 7); g.fill();
  }
  g.filter = 'none';
  g.fillStyle = grey(0.4); g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 3, h);
  g.restore();
}

function door(g: Pen, [x, y, w, h]: Cell) {
  g.save();
  g.translate(x, y);
  for (const [top, tall] of [[0.04, 0.11], [0.2, 0.16], [0.41, 0.22], [0.68, 0.2]]) {
    const l = w * 0.15, r = w * 0.85, t = h * top, b = h * (top + tall);
    g.fillStyle = grey(0.08); g.fillRect(l, t, r - l, b - t);
    g.fillStyle = grey(0.45); g.fillRect(l, t, r - l, 3);
    g.fillStyle = grey(0.25); g.fillRect(l, t, 2, b - t); g.fillRect(l, b - 2, r - l, 2); g.fillRect(r - 2, t, 2, b - t);
  }
  g.fillStyle = grey(0.9); g.fillRect(w * 0.41, h * 0.27, w * 0.18, 6); g.fillRect(w * 0.06, h * 0.45, 5, h * 0.16);
  g.restore();
}

const fix: HeroFix = {
  revisions: ['2026-12-29T06:03:54Z', '2026-12-29T07:14:45Z'],
  sharp: /^window_shr_windows_home$/,
  model: onLevel(1, async (scene) => {
    const paint = meshesOf(scene, /^(shr_sc_paint|lib_paint)__/), marks = new Decals(512, 360);
    const doors = [10.8, -12.4].filter((x) => backed(paint, [x, 2, -17.31], NORTH));
    move(paint, new Faces(), 1, (f) => f.n[2] < -0.95 && Math.abs(f.c[2] + 17.3) < 0.01 && f.c[1] > 1.4 && f.c[1] < 3.1 && doors.some((x) => Math.abs(Math.abs(f.c[0] - x) - 0.84) < 0.12));
    for (const x of doors) {
      const put = (cell: Cell, y: number, z: number, w: number, h: number, ink: V3) => { if (backed(paint, [x, y, z], NORTH)) marks.put(cell, [x, y, z], NORTH, w, h, ink); };
      put(NAME, 3.285, -17.44, 0.86, 0.07, [0.2, 0.1, 0.02]);
      put(SWAG, 5.04, -17.675, 1.6, 0.72, [0.1, 0.085, 0.065]);
      put(DOOR, 2.075, -17.31, 1.2, 2.15, [0.08, 0.08, 0.08]);
    }
    await marks.addTo(scene, 'north_doorway', (g) => { letter(g, 'BUSEY  HALL', NAME, 700); swag(g, SWAG); door(g, DOOR); });
  }),
};
export default fix;
