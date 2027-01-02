import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../core/physics.ts';
import { onBandTower } from './ntrap/band-tower.ts';
import { castDown } from './ntrap/seams.ts';

const CELL = 0.4;
const OPEN = 40;
const LIMIT = Math.round(OPEN / (CELL * CELL));
const RISE = 0.45;
const LOW = 0.5, HIGH = 1.7, R = 0.22;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const rooted = (c: RAPIER.Collider) => !c.parent() || c.parent()!.isFixed();
const DROP = -Infinity;

interface Node { i: number; j: number; y: number; far: number }
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

export class Roam {
  private w: RAPIER.World;
  private physics: Physics;
  private known = new Map<number, { y: number; open: boolean }[]>();
  private shape = new RAPIER.Capsule((HIGH - LOW) / 2 - R, R);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private ox = 0;
  private oz = 0;
  private depth = 0;

  constructor(physics: Physics) { this.physics = physics; this.w = physics.world; }

  private recall(i: number, j: number, y: number) {
    return this.known.get(key(i, j))?.find((k) => Math.abs(k.y - y) < RISE)?.open;
  }

  private walk(a: V3, x: number, z: number) {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz), mid = (LOW + HIGH) / 2;
    if (d > 1e-3 && this.w.castShape({ x: a.x, y: a.y + mid, z: a.z }, ID, { x: dx / d, y: 0, z: dz / d }, this.shape, 0, d, true, FLAGS, MASK, undefined, undefined, rooted)) return undefined;
    this.ray.origin.x = x; this.ray.origin.y = a.y + RISE; this.ray.origin.z = z;
    const hit = castDown(this.w, this.ray, RISE * 2, FLAGS, MASK, rooted);
    if (!hit) return DROP;
    if (hit.timeOfImpact <= 0) return undefined;
    const y = a.y + RISE - hit.timeOfImpact;
    if (Math.abs(y - a.y) > 0.02 && this.w.intersectionWithShape({ x, y: y + mid, z }, ID, this.shape, FLAGS, MASK, undefined, undefined, rooted)) return undefined;
    return y;
  }

  trapped(x: number, y: number, z: number): boolean {
    if (onBandTower(this.physics, x, y, z)) return false;
    const { ox, oz } = this, X = (i: number) => ox + i * CELL, Z = (j: number) => oz + j * CELL;
    const i0 = Math.floor((x - ox) / CELL), j0 = Math.floor((z - oz) / CELL);
    const heap: Node[] = [], seen = new Set<number>(), found: Node[] = [];
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1].far > heap[c].far) c++;
          if (heap[c].far <= last.far) break;
          heap[k] = heap[c]; k = c;
        }
        heap[k] = last;
      }
      return top;
    };
    let open: boolean | undefined;
    const step = (a: V3, i: number, j: number) => {
      if (open || seen.has(key(i, j))) return;
      const fy = this.walk(a, X(i), Z(j));
      if (fy === undefined) return;
      const known = fy === DROP ? true : this.recall(i, j, fy);
      if (known !== undefined) { open = known; return; }
      const n = { i, j, y: fy, far: Math.hypot(i - i0, j - j0) + (i - i0 + j - j0) * 0.5 };
      seen.add(key(i, j));
      found.push(n);
      let k = heap.push(n) - 1;
      while (k > 0 && heap[(k - 1) >> 1].far < n.far) { heap[k] = heap[(k - 1) >> 1]; k = (k - 1) >> 1; }
      heap[k] = n;
    };
    const start = { x, y, z };
    for (const i of [i0, i0 + 1]) for (const j of [j0, j0 + 1]) step(start, i, j);

    if (!found.length && open === undefined && !this.depth) {
      const memo = this.known;
      this.known = new Map(); this.ox = x; this.oz = z; this.depth = 1;
      try { return this.trapped(x, y, z); } finally { this.known = memo; this.ox = this.oz = this.depth = 0; }
    }

    let minI = i0, maxI = i0, minJ = j0, maxJ = j0;
    while (heap.length && open === undefined) {
      const n = pop();
      minI = Math.min(minI, n.i); maxI = Math.max(maxI, n.i); minJ = Math.min(minJ, n.j); maxJ = Math.max(maxJ, n.j);
      if (found.length >= LIMIT || Math.min(maxI - minI, maxJ - minJ) * CELL > Math.sqrt(OPEN)) { open = true; break; }
      const a = { x: X(n.i), y: n.y, z: Z(n.j) };
      step(a, n.i + 1, n.j); step(a, n.i - 1, n.j); step(a, n.i, n.j + 1); step(a, n.i, n.j - 1);
    }
    if (this.depth && found.length <= 1 && open === undefined) return false;
    const result = open ?? false;
    for (const n of found) {
      const k = key(n.i, n.j), l = this.known.get(k), e = { y: n.y, open: result };
      if (l) l.push(e); else this.known.set(k, [e]);
    }
    return !result;
  }
}
