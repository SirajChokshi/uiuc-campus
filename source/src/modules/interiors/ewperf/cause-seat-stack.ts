
import type { InteriorLayout } from '../api.ts';
import { LEAST_CLEAR, LEAST_PITCH } from '../gen/fit-stack-mark.ts';
import { clearHeight } from '../plan.ts';

const CLEAR = LEAST_CLEAR, PITCH = Math.max(LEAST_PITCH, 2.7);

interface Storey { i: number; y: number; c: number; over: number; give: number;   drop: (cut: number) => number }

function storeys(L: InteriorLayout, generated: boolean): Storey[] {
  const out: Storey[] = [];
  L.floors.forEach((f, i) => {
    if (f.basement) return;
    const c = clearHeight(L, i, generated);
    out.push({ i, y: f.y, c, over: f.stack ? Math.max(0, f.stack.lid - (f.y + c)) : 0, give: 0, drop: (cut) => cut });
  });
  out.forEach((s, k) => {
    const n = out[k + 1];
    if (!n) { s.give = Math.max(0, s.c - CLEAR); return; }
    const pitch = n.y - s.y, slab = Math.min(0.3, Math.max(0.1, pitch - s.c));
    s.give = Math.max(0, pitch - PITCH);
    s.drop = (cut) => Math.max(0, Math.min(s.c - CLEAR, s.c - (pitch - cut - slab)));
  });
  return out;
}

const fits = (S: Storey[], by: number, k: number) => {
  let up = by;
  for (const s of S) {
    const cut = s.give * k;
    if (up - s.drop(cut) > s.over + 1e-6) return false;
    up -= cut;
  }
  return true;
};

export function headroom(L: InteriorLayout, generated: boolean, squeeze = true) {
  if (!L.floors.some((f) => f.stack?.wings)) return freeHeadroom(L, generated, squeeze);
  const floors = L.floors.map((f) => {
    const w = f.stack?.wings;
    return w ? { ...f, height: w.low, stack: { ...f.stack!, lid: f.y + w.low, fitted: true } } : f;
  });
  return freeHeadroom({ ...L, floors }, generated, squeeze);
}

export function freeHeadroom(L: InteriorLayout, generated: boolean, squeeze = true) {
  const S = storeys(L, generated);
  if (!S.length || L.floors.some((f) => !f.basement && !f.stack)) return 0;
  let lo = 0, hi = 4;
  for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (fits(S, m, squeeze ? 1 : 0)) lo = m; else hi = m; }
  return lo;
}

export function shiftStack(L: InteriorLayout, generated: boolean, by: number) {
  const S = storeys(L, generated), took = new Map<number, number>();
  if (by <= 0 || fits(S, by, 0)) {
    for (const f of L.floors) { f.y += by; took.set(f.level, by); }
    return took;
  }
  let lo = 0, hi = 1;
  for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (fits(S, by, m)) hi = m; else lo = m; }
  let up = by;
  for (const s of S) {
    const f = L.floors[s.i], cut = s.give * hi;
    f.y = s.y + up; took.set(f.level, up);
    f.height = Math.max(LEAST_CLEAR, s.c - s.drop(cut));
    if (f.stack) f.stack.fitted = true;
    up -= cut;
  }
  for (const f of L.floors) if (f.basement) { f.y += by; took.set(f.level, by); }
  return took;
}
