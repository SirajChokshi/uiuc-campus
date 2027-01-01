
import { OPEN, SPOT } from './roam-demand.js';

const MOST = 3;

export function atlases(L, mark) {
  (L.textures ?? []).forEach((t, i) => { if ((t.kind ?? 'color') === 'color' && /atlas|^signs\//i.test(t.name ?? '')) mark(i); });
  for (const m of L.materials ?? []) {
    const i = m.tex?.color;
    if (i >= 0 && (m.family === 'foliage' || m.family === 3)) mark(i);
  }
}

export function capTextures(texs, P) {
  for (const t of texs) if (t.cls >= 0) t.cls = Math.min(t.cls, t.atlas ? P.atlas : P.tex);
}

export const steps = (lods, base) => lods.filter((s) => s === 1 || s * base <= MOST + 1e-6);

export function reachAt(c, s, base) {
  if (c.ends === undefined) return Math.min(c.reach, c.reach / (base * s) + 16);
  return c.ends * base >= OPEN ? c.reach : Math.min(c.reach, c.ends / s + c.past);
}

export function fitPlan(P, base, texs, tell) {
  capTextures(texs, P);
  if (!(base > 1)) return (gov) => gov;
  for (const t of texs) for (const S of t.spots ?? []) for (let i = 0; i < S.length; i += SPOT) S[i + 6] /= base;
  return (gov) => {
    const { keep, ready } = gov;

    const known = (c) => {
      if (c.ends === undefined || c.presetTold) return;
      c.presetTold = true;
      const r = reachAt(c, 1, base);
      if (r < reachAt({ reach: c.reach }, 1, base)) tell({ op: 'reach', id: c.id, r });
    };
    gov.keep = (c) => { const k = keep(c); known(c); return k; };
    gov.ready = (c) => { ready(c); known(c); };
    return gov;
  };
}
