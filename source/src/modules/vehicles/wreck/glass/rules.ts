import type { Blow } from '../api.ts';
import { CRAZE_MOST, FL, FOCUS, FRONT, REAR, RL, WEB_MOST } from './code.ts';
import type { Layout, Pane } from './layout.ts';

export const WEB_FROM = 0.36, CRAZE_FROM = 0.45;
export const OUT_AT = 0.74;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

type Hit = Pick<Blow, 'x' | 'z' | 'nx' | 'nz' | 'spread' | 'amount'>;

const gapTo = (p: Pane, z: number) => Math.max(0, Math.abs(z - p.z) - p.hw);

export function nearest(L: Layout, i: number, z: number): Pane | null {
  if (!L.row || i < RL) return L.main[i];
  let best: Pane | null = null;
  for (const p of L.panes) if (p.win === i && (!best || Math.abs(p.z - z) < Math.abs(best.z - z))) best = p;
  return best;
}

export function stress(L: Layout, b: Hit, w: number, l: number, focus: ArrayLike<number>, out: Float32Array) {
  out.fill(0);
  const hw = w / 2, hl = l / 2, a = b.amount;
  const end = smooth(0.35, 0.75, Math.abs(b.nz)), side = smooth(0.35, 0.75, Math.abs(b.nx));
  const fore = b.nz < 0, spread = clamp(b.spread, 0.1, 1.5);

  if (end > 0) {
    const i = fore ? FRONT : REAR, p = L.main[i];
    if (p) {
      const far = Math.max(0, hl - Math.abs(p.z) * (p.z * p.nz > 0 ? 1 : -1) - Math.abs(p.bz));
      const carry = 1 - 0.4 * smooth(fore ? 1.8 : 1.2, fore ? 4 : 3.6, far);
      out[i] = a * end * carry;
    }
    const off = clamp((b.x / hw) * 1.4, -1, 1);
    for (const sd of [-1, 1]) {
      const j = (fore ? FL : RL) + (sd > 0 ? 1 : 0), q = L.main[j];
      if (!q || (L.row && j >= RL)) continue;
      const far = Math.max(0, hl - (fore ? -q.z : q.z) - q.hw);
      out[j] = a * end * (0.62 + 0.16 * off * sd) * (1 - smooth(1.8, 3.2, far));
    }
  }

  if (side > 0) {
    const r = b.nx > 0 ? 1 : 0, f = FL + r, k = RL + r;
    const pf = L.main[f], pr = nearest(L, k, Number.isNaN(focus[k]) ? b.z : focus[k]);
    const reach = (p: Pane | null) => (p ? (1 - smooth(0.05, 0.75, gapTo(p, b.z) - spread * 0.35)) : 0);
    let sf = reach(pf), sr = reach(pr);
    if (pf && pr && spread < 1) {
      const df = Math.abs(b.z - pf.z) / pf.hw, dr = Math.abs(b.z - pr.z) / pr.hw;
      if (df <= dr) sr *= 0.6; else sf *= 0.6;
    }
    out[f] = Math.max(out[f], a * side * sf);
    out[k] = Math.max(out[k], a * side * sr);
    for (const i of [FRONT, REAR]) {
      const p = L.main[i];
      if (!p) continue;
      const gap = Math.max(0, Math.abs(b.z - p.z) - Math.abs(p.bz));
      out[i] = Math.max(out[i], a * side * 0.55 * (1 - smooth(0, 0.5, gap)));
    }
  }
  return out;
}

export const shares = (L: Layout, p: Pane, focus: number) => !L.row || p.win < RL || Math.abs(p.z - focus) < FOCUS;

export function webAfter(was: number, s: number) {
  if (s < WEB_FROM) return was;
  const t = clamp((s - WEB_FROM) / (0.95 - WEB_FROM));
  const now = 0.22 + 0.6 * t;
  return Math.min(WEB_MOST, was > 0 ? Math.max(was, now) + Math.min(was, now) * 0.45 : now);
}

export function crazeAfter(was: number, s: number) {
  if (was >= 1 || s < CRAZE_FROM) return was;
  const t = (s - CRAZE_FROM) / (OUT_AT - CRAZE_FROM);
  const next = was > 0 ? was + 0.3 + 0.8 * t : 0.25 + 0.75 * t;
  return next >= 0.999 ? 1 : Math.min(CRAZE_MOST, next);
}

export function wornGlass(i: number, z: ArrayLike<number>) {
  let s: number;
  if (i === FRONT) s = Math.max(z[0], z[1]);
  else if (i === REAR) s = Math.max(z[2], z[3]) * 0.95;
  else s = z[[4, 6, 5, 7][i - FL]] * 1.05;
  return i === FRONT ? webAfter(0, s) : crazeAfter(0, s);
}
