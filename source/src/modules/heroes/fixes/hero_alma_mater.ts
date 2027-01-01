import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { cloud, drawn, flat, linear, move, noise, onLevel, type Face } from './_green.ts';

const S = 512, WIDE = 2.076, TALL = 1.04;
const FRONT = new THREE.Vector3(-0.643, 0, -0.766).normalize(), RIGHT = new THREE.Vector3(FRONT.z, 0, -FRONT.x);
const LINES: [string, number, number, number][] = [
  ['ALMA MATER', 0.69, 0.14, 1.55],
  ['TO THY HAPPY CHILDREN', 0.532, 0.066, 1.27],
  ['OF THE FUTURE', 0.432, 0.066, 0.775],
  ['THOSE OF THE PAST', 0.332, 0.066, 1.0],
  ['SEND GREETINGS', 0.232, 0.066, 0.846],
];

function lettering(): Float32Array {
  const out = new Float32Array(S * S);
  if (typeof OffscreenCanvas === 'undefined') return out;
  const g = new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true });
  if (!g) return out;
  const kx = S / WIDE, ky = S / 2 / TALL;
  g.font = 'bold 100px "Times New Roman", "DejaVu Serif", Georgia, serif';
  g.fillStyle = '#fff';
  for (const [text, base, cap, wide] of LINES) {
    const gap = cap > 0.1 ? 30 : 8, chars = [...text], widths = chars.map((c) => g.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1), tall = g.measureText('H').actualBoundingBoxAscent || 70;
    g.setTransform((wide * kx) / total, 0, 0, (cap * ky) / tall, ((WIDE - wide) / 2) * kx, (TALL - base) * ky);
    let x = 0;
    chars.forEach((c, i) => { g.fillText(c, x, 0); x += widths[i] + gap; });
  }
  const px = g.getImageData(0, 0, S, S).data;
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4 + 3] / 255;
  return out;
}

const span = (f: Face) => { const xs = f.p.map((p) => p.dot(RIGHT)), ys = f.p.map((p) => p.y); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };

const fix: HeroFix = {
  revisions: ['2026-12-29T05:37:23Z', '2026-12-29T08:45:42Z'],
  model: onLevel(1, async (scene) => {
    let front: { name: string; x: number; y: number; d: number } | undefined;
    move(scene, /^(granite|bronze)$/, (f, m) => {
      if (front || f.area < 0.8 || f.n.dot(FRONT) < 0.995) return null;
      const [x0, x1, y0, y1] = span(f);
      if (Math.abs(x1 - x0 - WIDE) < 0.08 && Math.abs(y1 - y0 - TALL) < 0.08) front = { name: m.name, x: x0, y: y0, d: f.mid.dot(FRONT) };
      return null;
    });
    if (!front) return;
    const { name, x, y, d } = front;

    const ink = lettering(), white = linear(0x8a8984);
    const stone = await drawn('inscribed_granite', S, 1, 0.35, white, [1, 1, 1], (i, j, o) => {
      const speck = noise(i >> 1, j >> 1, 9), grain = cloud((i / S) * 64, (j / S) * 64, 64, 6) - 0.5, k = ink[j * S + i];
      const plain = 0.28 * (0.6 + 0.8 * speck + 0.4 * grain);
      o[0] = plain + (0.72 - plain) * k;
      o[1] = -2 * k;
    });
    stone.color = () => white;
    const metres = flat(1);
    stone.uv = (f, p) => {
      if (f.n.dot(FRONT) > 0.995 && Math.abs(f.mid.dot(FRONT) - d) < 0.02) return [(p.dot(RIGHT) - x) / WIDE, ((y + TALL - p.y) / TALL) * 0.5];
      const c = f.p.map((q) => metres(f, q)), [u, v] = metres(f, p), u0 = Math.min(...c.map((q) => q[0])), v0 = Math.min(...c.map((q) => q[1]));
      const w = Math.max(...c.map((q) => q[0])) - u0, h = Math.max(...c.map((q) => q[1])) - v0, k = Math.min(0.48, 0.96 / w, 0.44 / h);
      return [0.02 + noise(Math.round(u0 * 10), Math.round(v0 * 10), 1) * (0.96 - w * k) + (u - u0) * k, 0.54 + noise(Math.round(u0 * 10), Math.round(v0 * 10), 2) * (0.44 - h * k) + (v - v0) * k];
    };
    move(scene, new RegExp(`^${name}$`), (f) => (name === 'granite' || (f.su > 50 && f.p.every((p) => p.y > y - 0.5 && p.y < y + TALL + 0.02) && f.p.some((p) => p.y > y - 0.4)) ? stone : null));
  }),
};
export default fix;
