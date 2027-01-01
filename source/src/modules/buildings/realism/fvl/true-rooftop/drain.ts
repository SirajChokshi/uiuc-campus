import { at, shade, type P3 } from '../../../mesh.ts';
import { inMass, type Wall } from '../../../model.ts';
import type { Edge } from '../../../poly.ts';
import { FIN, S, UP, poly } from '../../roofwork-kit.ts';
import type { Site } from '../../roofwork-site.ts';
import { dirOf, roofFacts, type Drain } from './facts.ts';

interface Paint { c: number; fin: number; surf: number }
interface Foot { foot: number; grounded: boolean; off: number }
export interface Pipes {
  find(): (w: Wall, t: number, top: number) => Foot | undefined;
  leader(e: Edge, t: number, y: number, out: number, f: Foot, paint: Paint, head: boolean): void;
}

const paintOf = (c: number | undefined, was: Paint): Paint => (c === undefined ? was : { c, fin: FIN.enamel, surf: S.plain });

export const drainOf = (s: Site) => roofFacts(s.model)?.drain;
export const gutterOf = (s: Site, was: Paint) => paintOf(drainOf(s)?.gutter, was);
export const pipeOf = (s: Site, was: Paint) => paintOf(drainOf(s)?.pipe, was);

const faces = (side: string, e: { nx: number; nz: number }) => {
  if (side === 'ALL') return true;
  const v = dirOf(side);
  return !!v && v[0] * e.nx + v[1] * e.nz > 0.75;
};
export const piped = (D: Drain | undefined, e: { nx: number; nz: number }) => !!D?.sides?.some((k) => faces(k, e));

export function head(s: Site, e: Edge, t: number, y: number, o: number, paint: Paint) {
  const m = s.m, w = 0.17, d = 0.2;
  m.paint({ c: paint.c, s: paint.surf }, paint.fin);
  const top = [at(e, t - w, y, 0), at(e, t + w, y, 0), at(e, t + w, y, o + d), at(e, t - w, y, o + d)];
  const low = [at(e, t - 0.07, y - 0.4, 0), at(e, t + 0.07, y - 0.4, 0), at(e, t + 0.07, y - 0.4, o + 0.06), at(e, t - 0.07, y - 0.4, o + 0.06)];
  const out: P3[] = [[e.tx, 0, e.tz], [e.nx, -0.3, e.nz], [-e.tx, 0, -e.tz]];
  for (let i = 1; i < 4; i++) { const j = (i + 1) & 3; poly(m, [low[i], low[j], top[j], top[i]], out[i - 1], 0.95); }
  m.paint({ c: shade(paint.c, 0.85), s: paint.surf }, paint.fin);
  poly(m, top, UP);
}

export function addPipes(s: Site, D: Drain, had: Edge[], paint: Paint, kit: Pipes) {
  const { q, d, model } = s, R = d.roof;
  if (q.area < 60 || q.y1 - q.y0 < 3) return;
  const main = Math.max(...model.masses.map((k) => k.area));
  if (q.area < main * 0.3) return;
  let find: ReturnType<Pipes['find']> | undefined;
  for (const side of D.sides ?? []) {
    const all = side === 'ALL';
    if (!all && had.some((e) => faces(side, e))) continue;
    const walls = d.walls.filter((w) => !w.ring && !w.arc && !w.taken.length && w.e.len > 4 && faces(side, w.e) && !had.includes(w.e)).sort((a, b) => b.e.len - a.e.len);
    let made = 0;
    for (const w of walls.slice(0, all ? 4 : 3)) {
      const e = w.e, want = all ? 1 : Math.max(2, Math.min(3, Math.round(e.len / 14)));
      const top = (R.slab ? Math.min(q.y1, R.slab.y0) : q.y1) - (w.style.cornice > 0 ? 1.1 : 0.35);
      const spots: number[] = [];
      for (let i = 0; i < want; i++) {
        const from = 0.6 + ((e.len - 1.2) * i) / Math.max(1, want - 1);
        for (let j = 0; j * 0.1 < e.len; j++) {
          const t = from + (j & 1 ? 1 : -1) * Math.ceil(j / 2) * 0.2;
          if (t < 0.3 || t > e.len - 0.3 || spots.some((u) => Math.abs(u - t) < 5)) continue;
          const H = (u: number) => { const p = at(e, u, 0, -0.3); return R.heightAt(p[0], p[2]); };
          if (Math.abs(H(t - 0.3) - H(t + 0.3)) > 0.1) continue;
          const y = Math.min(top, H(t) - 0.35), o = at(e, t, 0, 0.5);
          if (model.masses.some((k) => k !== q && inMass(k, o[0], o[2]) && k.y1 > y - 1)) continue;
          const f = (find ??= kit.find())(w, t, y);
          if (!f) continue;
          kit.leader(e, t, y, f.off + 0.15, f, paint, true);
          spots.push(t); made++;
          break;
        }
      }
      if (!all && made >= 2) break;
    }
  }
}
