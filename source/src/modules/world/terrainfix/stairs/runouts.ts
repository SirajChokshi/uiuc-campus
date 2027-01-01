
import { hwAt, isShared, type Street } from '../../layout.ts';
import { liftOf, type CurbPlan } from '../../realism/curbs-plan.ts';

const RUN = 1.2;

export const nearEnd = (s: number, len: number) => s <= RUN || s >= len - RUN;

const memo = new WeakMap<CurbPlan, Map<Street, number>>();

function ends(plan: CurbPlan, st: Street, k: number, si: number) {
  const en = st.end[k], sd = st.side[si], Ln = st.e.line;
  if (!sd.curb || sd.walk || sd.verge || st.prof || en.junction || en.spur || en.trim > 0.01 || Ln.len < RUN * 3) return false;
  const n = en.next;
  if (n && (n.st.side[n.end === k ? 1 - si : si].curb || n.st.prof)) return false;
  const d = si ? 1 : -1;
  for (const t of [0.05, RUN]) {
    const s = k ? Ln.len - t : t;
    if (isShared(st, s, si)) return false;
    const [x, z] = Ln.pt(s, d * (hwAt(st, s) + 0.4));
    if (plan.inside(x, z) || plan.paved?.backs(x, z, 1)) return false;
  }
  const [x, z, dx, dz] = Ln.at(k ? Ln.len : 0), w = d * (hwAt(st, k ? Ln.len : 0) + 0.1), f = (k ? 1 : -1) * 0.6;
  return !plan.inside(x - dz * w + dx * f, z + dx * w + dz * f);
}

function mask(plan: CurbPlan, st: Street) {
  let m = memo.get(plan);
  if (!m) memo.set(plan, (m = new Map()));
  let v = m.get(st);
  if (v === undefined) {
    v = 0;
    for (let i = 0; i < 4; i++) if (ends(plan, st, i >> 1, i & 1)) v |= 1 << i;
    m.set(st, v);
  }
  return v;
}

export function runout(plan: CurbPlan, st: Street, s: number, side: number) {
  const len = st.e.line.len;
  if (!nearEnd(s, len)) return 0;
  const k = s <= RUN ? 0 : 1;
  if (!(mask(plan, st) & (1 << (k * 2 + side)))) return 0;
  return Math.min(1, Math.max(0, 1 - (k ? len - s : s) / RUN));
}

export function runoutStops(plan: CurbPlan, st: Street, s0: number, s1: number, out: number[]) {
  const len = st.e.line.len;
  if (s0 > RUN && s1 < len - RUN) return out;
  const v = mask(plan, st);
  for (const [on, s] of [[v & 3, RUN], [v & 12, len - RUN]]) if (on && s > s0 && s < s1) out.push(s);
  return out;
}

export function runoutStations(plan: CurbPlan, st: Street, side: number, S: { s: number; cut: number; top: number }[]) {
  if (!mask(plan, st)) return;
  for (const q of S) {
    const c = runout(plan, st, q.s, side);
    if (c > q.cut) { q.cut = c; q.top = liftOf(c); }
  }
}
