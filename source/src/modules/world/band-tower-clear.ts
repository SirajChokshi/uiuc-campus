import type { XZ } from '../../core/data.ts';
import { APPROACH, BAND_TOWER, STAIR_FOOT, TOWER, blocksBandTower, pinOf, type Area4 } from './band-tower-approach.ts';
import type { Model } from './model.ts';
import type { Barrier } from './props.ts';
import { planOf } from './realism/trails-plan.ts';
import { chunkId, dist, lerp, push } from './util.ts';

const FENCED: Area4[] = [TOWER, STAIR_FOOT, ...APPROACH];
const PAD = 0.15, SHORTEST = 0.3;

function inside(a: XZ, b: XZ, r: Area4): [number, number] | null {
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 2; k++) {
    const d = b[k] - a[k], lo = r[k] - PAD - a[k], hi = r[k + 2] + PAD - a[k];
    if (Math.abs(d) < 1e-9) { if (lo >= 0 || hi <= 0) return null; continue; }
    t0 = Math.max(t0, Math.min(lo / d, hi / d)); t1 = Math.min(t1, Math.max(lo / d, hi / d));
  }
  return t1 > t0 ? [t0, t1] : null;
}

function outside(pts: XZ[]): XZ[][] | null {
  const runs: XZ[][] = [];
  let cur: XZ[] = [pts[0]], cut = false;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], at = (t: number): XZ => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    const gaps = FENCED.map((r) => inside(a, b, r)).filter((g): g is [number, number] => !!g).sort((u, v) => u[0] - v[0]);
    let t = 0;
    for (const [t0, t1] of gaps) {
      cut = true;
      if (t0 > t) { cur.push(at(t0)); if (cur.length > 1) runs.push(cur); }
      if (t1 > t) { t = t1; cur = [at(t1)]; }
    }
    if (t < 1) cur.push(b);
  }
  if (cur.length > 1) runs.push(cur);
  return cut ? runs.filter((r) => r.reduce((l, p, i) => l + (i ? dist(r[i - 1], p) : 0), 0) >= SHORTEST) : null;
}

export function clearBandTower(M: Model) {
  if (!M.input.buildings.some((b) => b?.id === BAND_TOWER)) return;
  const F = M.F;
  for (const it of F.items) {
    if (it.fixed || it.yard) continue;
    const pin = pinOf(it);
    if (pin) {
      if (it.x !== pin.to[0] || it.z !== pin.to[1]) {
        const was = chunkId(it.x, it.z), now = chunkId(pin.to[0], pin.to[1]);
        if (was !== now) { const l = F.byChunk.get(was), k = l ? l.indexOf(it) : -1; if (l && k >= 0) l.splice(k, 1); push(F.byChunk, now, it); }
        [it.x, it.z] = pin.to;
        it.y = M.ground(it.x, it.z, -1e9).y;
      }
      if (pin.yaw !== undefined) it.yaw = pin.yaw;
      it.off = false;
    } else if (!it.off && blocksBandTower(it)) it.off = true;
  }
  const looks = planOf(M)?.fences, count = F.barriers.length;
  for (let i = 0; i < count; i++) {
    const b = F.barriers[i];
    if (b.off) continue;
    const runs = outside(b.pts);
    if (!runs) continue;
    if (!runs.length) { b.off = true; continue; }
    const was = chunkId(b.pts[0][0], b.pts[0][1]), now = chunkId(runs[0][0][0], runs[0][0][1]);
    if (was !== now) { const l = F.barByChunk.get(was), k = l ? l.indexOf(b) : -1; if (l && k >= 0) l.splice(k, 1); push(F.barByChunk, now, b); }
    b.pts = runs[0];
    for (const pts of runs.slice(1)) {
      const more: Barrier = { ...b, pts }, look = looks?.get(b);
      F.barriers.push(more); push(F.barByChunk, chunkId(pts[0][0], pts[0][1]), more);
      if (look) looks!.set(more, look);
    }
  }
}
