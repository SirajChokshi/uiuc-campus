

import type { CurbPlan } from './realism/curbs-plan.ts';
import { lerp } from './util.ts';

interface Fill {
  x: number; z: number; mx: number; mz: number; nx: number; nz: number; s: number; y: number;
  cut: number; top: number; cw: number; vw: number; tw: number;
  crown: number; fill: number; fillEnd: number; hard: boolean; layer: number; tint: number;
  open?: unknown; bare?: boolean; over?: unknown; paved?: boolean;
}
type Back<Q> = (plan: CurbPlan, q: Q, limit: number, most?: number) => void;

const LOOK = 1, FINE = 0.2;
const OVER = 0.2;
const HOLD = 0.85;

const kind = (q: Fill) => (q.paved ? 3 : q.fill < 0.05 ? 0 : q.hard ? 2 : 1);

const pr = { s: 0, d: 0, off: 0 };

function near(plan: CurbPlan, P: Fill, R: Fill, limit: number) {
  const lay = plan.lay, reach = limit + 0.4;
  const xs = [P.x, R.x, P.x + P.nx * reach, R.x + R.nx * reach], zs = [P.z, R.z, P.z + P.nz * reach, R.z + R.nz * reach];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const cx = (P.x + R.x) / 2 + P.nx * reach * 0.5, cz = (P.z + R.z) / 2 + P.nz * reach * 0.5, r = Math.hypot(R.x - P.x, R.z - P.z) / 2 + reach / 2;
  for (const c of lay.cover.box(x0, z0, x1, z1)) if (c.st.e.cls === 'walk' && c.st.e.line.probe(c.k, cx, cz, pr).d < r + c.st.e.hw) return true;
  for (const z of lay.zones.grid.box(x0, z0, x1, z1)) if (z.hard && z.b.maxX >= x0 && z.b.minX <= x1 && z.b.maxZ >= z0 && z.b.minZ <= z1) return true;
  return false;
}

export function followBacking<Q extends Fill>(plan: CurbPlan, S: Q[], limit: number, back: Back<Q>): Q[] {
  if (S.length < 2) return S;
  const t = plan.lay.t;
  const reset = (q: Q) => { q.crown = q.cw; q.fill = 0; q.fillEnd = 0; q.hard = false; q.layer = 0; q.tint = 0xffffff; q.over = undefined; q.paved = undefined; };
  const hold = (q: Q) => { if (q.hard || q.bare || q.cw < 0.02) return; reset(q); back(plan, q, limit, HOLD); };
  for (let i = 1; i < S.length; i++) if (kind(S[i - 1]) === 2) hold(S[i]);
  for (let i = S.length - 2; i >= 0; i--) if (kind(S[i + 1]) === 2) hold(S[i]);
  const mid = (P: Q, R: Q, f: number, held: boolean): Q => {
    const x = lerp(P.x, R.x, f), z = lerp(P.z, R.z, f), mx = lerp(P.mx, R.mx, f), mz = lerp(P.mz, R.mz, f), l = Math.hypot(mx, mz) || 1;
    const q: Q = { ...P, x, z, mx, mz, nx: mx / l, nz: mz / l, s: lerp(P.s, R.s, f), y: t.at(x, z), cut: lerp(P.cut, R.cut, f), top: lerp(P.top, R.top, f),
      cw: lerp(P.cw, R.cw, f), vw: lerp(P.vw, R.vw, f), tw: lerp(P.tw, R.tw, f), crown: P.cw, fill: 0, fillEnd: 0, hard: false, layer: 0, tint: 0xffffff,
      open: (f < 0.5 ? P.open ?? R.open : R.open ?? P.open), over: undefined, paved: undefined };
    if (held) back(plan, q, limit, HOLD); else back(plan, q, limit);
    return q;
  };
  let out = null as Q[] | null;
  for (let i = 0; i < S.length - 1; i++) {
    const P = S[i], R = S[i + 1];
    out?.push(P);
    const len = Math.hypot(R.x - P.x, R.z - P.z);
    if (len < FINE * 2.5 || P.bare || R.bare || P.paved || R.paved || P.cw < 0.02 || R.cw < 0.02) continue;
    if (kind(P) === kind(R) && !near(plan, P, R, limit)) continue;
    const add = (q: Q) => { (out ??= S.slice(0, i + 1)).push(q); };
    const n = Math.ceil(len / LOOK);
    let lo = 0, a = P, kept = P, keptF = 0;
    for (let k = 1; k <= n; k++) {
      const f = k / n, held = kind(a) === 2 || kind(R) === 2, b = k === n ? R : mid(P, R, f, held);
      if (kind(a) !== kind(b)) {
        let l = lo, h = f, p = a, q = b;
        while ((h - l) * len > FINE) { const m = (l + h) / 2, c = mid(P, R, m, held); if (kind(c) === kind(p)) { l = m; p = c; } else { h = m; q = c; } }
        if (p !== P && (l - keptF) * len > 0.03) add(p);
        if (q !== R && (1 - h) * len > 0.03) { add(q); kept = q; keptF = h; } else { kept = q; keptF = h; }
      } else if (k < n && kind(b) !== 0) {
        const want = lerp(kept.fill, R.fill, (f - keptF) / (1 - keptF));
        const off = kind(R) === kind(b) ? b.fill - want : b.fill - kept.fill;
        if (Math.abs(off) > (b.hard ? OVER * 1.5 : OVER)) { add(b); kept = b; keptF = f; }
      }
      lo = f; a = b;
    }
  }
  if (!out) return S;
  out.push(S[S.length - 1]);
  return out;
}
