
import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { City, Model } from '../model.ts';
import { edgesOf, segDist, type Edge } from '../poly.ts';
import { owned } from '../sites/_owned.ts';

const APART = 8;
const CORNER = 1;

const fitted = (m: Model) => !m.b.provenance || m.b.provenance.status === 'fixture' || !!m.b.landmark || owned(m.id);
const hand = (m: Model) => fitted(m) || !!m.b.provenance.overridden?.some((k) => k.startsWith('entrances'));

export function liftsForRamp(m: Model, src: Entrance) {
  if (src.steps !== 0) return !src.steps;
  return fitted(m) || !!m.terraces?.length || /\bramp\b/i.test(src.name ?? '');
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pitch = (e: Entrance) => Math.max(2.6, (e.width ?? 1.2) + 2.2);
const copyOf = (a: Entrance, b: Entrance) => b.ramp === true && !!b.inferred && !b.main && !b.name && !b.canopy && b.kind === a.kind && b.treatment === a.treatment && b.width === a.width && b.steps === a.steps && b.height === a.height && b.door === a.door && b.doorColor === a.doorColor && Math.cos(a.yaw - b.yaw) > 0.95;

export function rampedGroups(ents: Entrance[]): Entrance[][] {
  const out: Entrance[][] = [];
  for (let i = 0; i < ents.length - 1; i++) {
    const a = ents[i];
    if (a.ramp !== true || !a.inferred || a.kind || a.canopy || a.door === 'overhead') continue;
    const p = pitch(a), run = [a];
    for (let j = i + 1; j < ents.length && run.length < 4; j++) {
      const b = ents[j];
      if (!copyOf(a, b)) break;
      const d = gap(a.at, b.at), k = Math.round(d / p);
      if (k < 1 || k > 4 || Math.abs(d - k * p) > 0.3) break;
      run.push(b);
    }
    if (run.length > 1) { out.push(run); i += run.length - 1; }
  }
  return out;
}

const walked = (city: City, e: Entrance) => city.geo.roadsNear(e.at[0], e.at[1], 2, (r) => r.kind === 'footway' || r.kind === 'path' || r.kind === 'steps')
  .some((h) => Math.min(gap(h.road.points[0], e.at), gap(h.road.points[h.road.points.length - 1], e.at)) < 1.2);

function seated(m: Model, e: Entrance) {
  const [fx, fz] = yawForward(e.yaw);
  let best: Edge | undefined, bd = 1.5;
  for (const q of m.masses) if (q.grounded && q.kind !== 'porch') for (const w of edgesOf(q.poly[0])) {
    if (w.nx * fx + w.nz * fz < 0.9) continue;
    const { d } = segDist(e.at[0], e.at[1], w.a, w.b);
    if (d < bd) { bd = d; best = w; }
  }
  if (!best) return false;
  const s = (e.at[0] - best.a[0]) * best.tx + (e.at[1] - best.a[1]) * best.tz, need = (e.width ?? 1.2) / 2 + CORNER;
  return s >= need && s <= best.len - need;
}

export function thinRamped(city: City, m: Model | undefined, ents: Entrance[]): Entrance[] {
  if (!m || ents.length < 2 || !ents.some((e) => e.ramp && e.inferred) || hand(m)) return ents;
  const gone = new Set<Entrance>();
  for (const g of rampedGroups(ents)) {
    const fixed = g.filter((e, i) => i === 0 || walked(city, e)), kept = [...fixed];
    for (const e of g) {
      if (fixed.includes(e)) continue;
      if (kept.some((k) => gap(k.at, e.at) < APART) || !seated(m, e)) gone.add(e); else kept.push(e);
    }
  }
  return gone.size ? ents.filter((e) => !gone.has(e)) : ents;
}
