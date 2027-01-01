
import { SURF, type Surf } from '../mesh.ts';
import type { Detail, Model } from '../model.ts';

const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function unshade(c: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, l = r * 0.3 + g * 0.59 + b * 0.11;
  if (l >= 130) return c;
  const k = Math.max(l, 20);
  const cast = ramp(0.1, 0.25, (b - g) / k) * (1 - ramp(105, 130, l));
  if (cast <= 0) return c;
  const keep = 1 - 0.9 * cast;
  const to = l + Math.max(0, 70 + 0.3 * l - l) * cast;
  const f = (v: number, sh: number) => Math.min(255, Math.max(0, Math.round(to * (1 + ((v - l) / k) * keep)))) << sh;
  return f(r, 16) | f(g, 8) | f(b, 0);
}

const fix = (s: Surf): Surf => {
  if (s.s !== SURF.shingle) return s;
  const c = unshade(s.c);
  return c === s.c ? s : { s: s.s, c };
};

export function unshadeRoofs(m: Model, detail: Detail[]) {
  const p = m.b.provenance;
  if (!p || p.status !== 'inferred' || m.arch === 'canopy' || m.arch === 'greenhouse') return;
  const set = p.overridden ?? [];
  if (set.some((k) => k === 'roof' || k === 'roof.color')) return;
  const parts = set.includes('parts');
  detail.forEach((d, i) => {
    const q = m.masses[i], st = d.style;
    if (q.roofIn?.skirt || st.feat.has('solar') || (parts && q.part >= 0 && q.roofIn.color !== m.b.roof?.color)) return;
    const was = st.roof;
    if (typeof q.roofIn?.color !== 'string' || parseInt(q.roofIn.color.replace('#', ''), 16) !== was.c) return;
    const roof = fix(was);
    if (roof === was) return;
    const same = (x: Surf) => x.s === was.s && x.c === was.c;
    for (const s of [st, ...d.ids.keys(), ...d.walls.map((w) => w.style)]) {
      if (same(s.roof)) s.roof = roof;
      if (same(s.deck)) s.deck = roof;
    }
  });
}
