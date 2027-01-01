import type { XZ } from '../../../core/data.ts';
import { followsGlass } from '../fix/windowfix-glass.ts';
import type { Face } from '../gen/apartments-layout.ts';
import { inPoly } from '../geom.ts';
import type { Plan, PRoom, Wall } from '../plan.ts';
import { airy, cutWindow, free, isOuter, outward, pointAt } from '../v2/windows-wall.ts';
import { fittedOf, isHeld, reshutBeside, shutView } from './beside-plan.ts';
import { blindCores, inCoreAt } from './staircore-keep.ts';
import { wellsOn } from './walkstair-plan.ts';

const LEAST = 1.4;

export function litBeds(p: Plan) {
  const f = p.floor;
  return !f.basement && f.level >= 0 && (!!fittedOf(f) || wellsOn(f).length > 0);
}

export const relays = (p: Plan) => !followsGlass(p) && !p.floor.openings?.some((o) => o?.kind === 'window');

export function settleLight(p: Plan) { reshutBeside(p); blindCores(p); }

function lights(p: Plan, w: Wall, t: number) {
  if (!airy(p, w, t)) return false;
  const [ox, oz] = outward(w), m = fittedOf(p.floor), wells = wellsOn(p.floor);
  if (shutView(p, pointAt(w, t), [-ox, -oz], 1.2)) return false;
  return [0.6, 1.5, 3, 4.5].every((d) => {
    const [x, z] = pointAt(w, t, d), [u, v] = p.frame.toWorld(x, z);
    return !inCoreAt(p, x, z) && !(m && isHeld(m, u, v)) && !wells.some((q) => inPoly([q.well], u, v));
  });
}

export function litRuns(p: Plan, w: Wall): [number, number][] {
  if (!isOuter(w) || w.len < LEAST) return [];
  const out: [number, number][] = [];
  for (const [a, b] of free({ ...w, cuts: w.cuts.filter((c) => c.kind !== 'window') }, 0, w.len, 0.3)) {
    const n = Math.max(1, Math.ceil((b - a) / 0.25)), d = (b - a) / n;
    let from = -1;
    for (let i = 0; i <= n; i++) {
      const ok = i < n && lights(p, w, a + (i + 0.5) * d);
      if (ok && from < 0) from = a + i * d;
      if (ok || from < 0) continue;
      if (a + i * d - from >= LEAST) out.push([from, a + i * d]);
      from = -1;
    }
  }
  return out;
}

export function litFaces(p: Plan, r: PRoom, relay: boolean): Face[] {
  const faces: Face[] = [];
  for (const w of new Set(r.walls)) {
    const [ox, oz] = outward(w), n: XZ = Math.abs(ox) > 0.995 ? [-Math.sign(ox), 0] : Math.abs(oz) > 0.995 ? [0, -Math.sign(oz)] : [0, 0];
    if (!n[0] && !n[1]) continue;
    for (const [a, b] of litRuns(p, w)) faces.push({ at: pointAt(w, (a + b) / 2), n, w: b - a, glass: relay });
  }
  for (const d of r.windows) {
    if (Math.abs(d.n[0]) > 0.995 || Math.abs(d.n[1]) > 0.995) faces.push({ at: d.at, n: Math.abs(d.n[0]) > 0.995 ? [Math.sign(d.n[0]), 0] : [0, Math.sign(d.n[1])], w: d.w, glass: true });
  }
  return faces;
}

export function lightWall(p: Plan, w: Wall, h: number) {
  for (const [a, b] of litRuns(p, w).sort((m, n) => n[1] - n[0] - (m[1] - m[0]))) {
    const width = Math.min(1.4, b - a - 0.5), t = (a + b) / 2;
    if (width < 0.7 || w.cuts.some((c) => c.t0 < t + width / 2 && c.t1 > t - width / 2)) continue;
    cutWindow(p, w, t - width / 2, t + width / 2, 0.85, Math.min(2.2, h - 0.3));
    return true;
  }
  return false;
}

export function lightBeds(p: Plan) {
  if (!litBeds(p) || !relays(p)) return;
  reshutBeside(p);
  for (const r of p.rooms) {
    if (r.kind !== 'bedroom' || r.windows.length || !r.src.unit || r.src.home || r.h < 1.9) continue;
    for (const w of [...new Set(r.walls)].sort((m, n) => n.len - m.len)) if (lightWall(p, w, r.h)) break;
  }
}
