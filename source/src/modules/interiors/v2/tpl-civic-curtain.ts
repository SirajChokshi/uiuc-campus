import type { Item } from '../furnish.ts';
import { rgb, shade, type Mesher } from '../mesher.ts';
import type { Piece } from './tpl-civic-fit.ts';

export const CURTAIN = 'privacy_curtain';
const CLINICAL = [0x8fb0b8];
export const curtain = (w = 2.1, tint = CLINICAL[0]): Piece => ({ id: CURTAIN, kind: 'custom', key: '', w, h: 2.2, d: 0.1, y: 0, top: 2.2, seat: false, solid: true, tint });

function sheet(M: Mesher, c: number, x0: number, x1: number, y0: number, y1: number, folds: number, deep: number, per: number) {
  const B = M.buf('fabric'), col = rgb(c), n = folds * per, w = x1 - x0;
  for (const s of [1, -1]) {
    const i0 = B.n;
    for (const [y, k] of [[y0, 0.86], [y1, 1]]) for (let i = 0; i <= n; i++) {
      const u = i / n, ph = u * folds * Math.PI * 2, wave = Math.cos(ph), slope = (-Math.sin(ph) * deep * folds * Math.PI * 2) / w, l = Math.hypot(slope, 1);
      M.vert(B, x0 + u * w, y, wave * deep + s * 0.004, (-s * slope) / l, 0, s / l, u * w, y, col, k * (0.84 + 0.16 * wave * s));
    }
    for (let i = 0; i < n; i++) {
      const p = i0 + i, q = p + n + 1;
      if (s > 0) B.idx.push(p, p + 1, q + 1, p, q + 1, q); else B.idx.push(p, q + 1, p + 1, p, q, q + 1);
    }
  }
}

const DRAWN = Symbol.for('interiors.privacyCurtains');
export function drawCurtain(M: Mesher, it: Item, ceiling: number, lowDetail = false) {
  const held = M as Mesher & { [DRAWN]?: Set<Item> }, done = (held[DRAWN] ??= new Set());
  if (done.has(it)) return;
  done.add(it);
  const hw = it.w / 2, top = it.h, rail = 0xd8dadc, c = it.tint || CLINICAL[0];
  M.place(it.x, 0, it.z, it.yaw);
  M.box('metal', rail, 0, top, 0, it.w + 0.06, 0.04, 0.04);
  const hangers = Math.max(2, Math.round(it.w / 1.5) + 1);
  if (ceiling > top + 0.05) for (let i = 0; i < hangers; i++) M.box('metal', rail, -hw + 0.1 + (i * (it.w - 0.2)) / (hangers - 1), top + 0.04, 0, 0.02, ceiling - top - 0.04, 0.02, 'tb');
  const per = lowDetail ? 2 : 4, folds = Math.max(3, Math.round(it.w / (lowDetail ? 0.4 : 0.22)));
  const hem = 0.25, neck = top - 0.3, a = -hw + 0.03, b = hw - 0.03;
  sheet(M, shade(c, 0.88), a, b, hem, hem + 0.08, folds, 0.045, per);
  sheet(M, c, a, b, hem + 0.08, neck, folds, 0.045, per);
  sheet(M, 0xdcdcd6, a, b, neck, top - 0.01, folds, 0.045, per);
}
