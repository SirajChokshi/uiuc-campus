
import type { ChunkBuild } from '../build.ts';
import type { Controls } from '../controls.ts';
import type { Frontage } from '../layout.ts';
import { SURF, type Builder, type Paint } from '../mesh.ts';
import { font } from '../paint.ts';
import type { Style } from '../style.ts';

type C2 = CanvasRenderingContext2D;
interface Host { cb: ChunkBuild; b: Builder; f: Frontage; st: Style; ctl: Controls; near: boolean; gooseneck(u: number, v: number, d0: number, d: number): void }

const FRAME: Paint = { c: '#2a2c2e', rough: 0.5, metal: 0.3, surf: SURF.metal };
const ASPECT = 2.9;
const POSTS = 0.25;
export const MARGIN = 0.13;

export function layoutPanel(w: number, h: number, textAt100: number) {
  const m = h * MARGIN, room = w - 2 * m, mark = h * 0.56, gap = h * 0.1;
  const size = Math.min((100 * (room - mark - gap)) / Math.max(textAt100, 1), h * 0.62);
  const text = (textAt100 * size) / 100, x0 = (w - mark - gap - text) / 2;
  return { mark: { x: x0 + mark / 2, y: h / 2, r: mark / 2 }, text: { x: x0 + mark + gap, w: text, size } };
}

function emblem(c: C2, x: number, y: number, r: number, ink: string) {
  c.save(); c.translate(x, y); c.scale(r / 50, r / 50);
  c.strokeStyle = c.fillStyle = ink; c.lineCap = 'round'; c.lineJoin = 'round';
  c.lineWidth = 5; c.beginPath(); c.ellipse(0, 0, 40, 47, 0, 0, Math.PI * 2); c.stroke();
  for (const [a, b, k] of [[0, -31, 5], [-11, -12, 4.5], [11, -12, 4.5]]) { c.beginPath(); c.arc(a, b, k, 0, Math.PI * 2); c.fill(); }
  c.lineWidth = 5.5;
  const curve = (...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo(p[2], p[3], p[4], p[5]); c.stroke(); };
  for (const s of [-1, 1]) {
    curve(s * 7, -38, s * 9, -22, 0, -14);
    curve(s * 24, 2, 0, -2, -s * 6, -12);
    curve(s * 8, -2, s * 16, 10, s * 10, 30);
    curve(s * 5, 4, s * 2, 18, s * 3, 34);
  }
  c.restore();
}

export function drawPanel(c: C2, w: number, h: number, st: Style) {
  c.fillStyle = st.bg; c.fillRect(0, 0, w, h);
  c.letterSpacing = '0px'; c.font = font(st.font, 100);
  const { mark, text } = layoutPanel(w, h, c.measureText(st.text).width);
  emblem(c, mark.x, mark.y, mark.r, st.fg);
  c.font = font(st.font, text.size); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = st.fg;
  const m = c.measureText(st.text), up = m.actualBoundingBoxAscent || text.size * 0.72, down = m.actualBoundingBoxDescent || text.size * 0.2;
  c.fillText(st.text, text.x, h / 2 + (up - down) / 2, text.w);
}

export function hangPanel(s: Host, u0: number, v0: number, u1: number, v1: number, d: number, thick: number, glow: [number, number, number?]): boolean {
  const { f, st, b } = s;
  if ((f.detail as { panel?: unknown }).panel !== 'village-roots' || f.side || s.ctl.mount || st.text.toLowerCase() !== 'village roots') return false;
  const w = Math.min(u1 - u0, f.width - 2 * POSTS, 1.9), h = Math.min(w / ASPECT, v1 - v0 - 0.25);
  if (h < 0.3) return false;
  const a = (u0 + u1 - w) / 2, lo = v0 + (v1 - v0 - h) * 0.3, e = 0.025, back = d - thick;
  b.box(FRAME, a - e, lo - e, back, a + w + e, lo + h + e, d, 'bf');
  const tile = s.cb.atlas.add(w, h, st.bg, (c, W, H) => drawPanel(c, W, H, st), 2);
  const z = d + 0.004;
  s.cb.sign(tile, (p) => p.quad([a, lo, z], [a + w, lo, z], [a + w, lo + h, z], [a, lo + h, z]), glow, 0.8);
  if (s.near) for (let i = 0; i < 3; i++) s.gooseneck(a + (w * (i + 0.5)) / 3, lo + h + 0.08, back, d);
  return true;
}
