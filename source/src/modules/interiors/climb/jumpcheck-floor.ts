import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroSpec, Place } from '../hero-spec.ts';

export const CELL = 0.3;
const RISE = 0.42;
export const DROP = 1.8;
const MASK = groups(GROUP.all, GROUP.static), ID = { x: 0, y: 0, z: 0, w: 1 };
const MOST = 400000;

export interface Node {
  i: number; j: number; x: number; y: number; z: number;
  to: (Node | null)[];
  drop: number[];
  part: number;
}
export interface Patch {
  link: Node | null;
  area: number;
  wide: number;
  down: boolean;
}
export const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Probe {
  private w: RAPIER.World;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private torso = new RAPIER.Capsule(0.45, 0.2);
  private core = new RAPIER.Capsule(0.35, 0.12);
  private at = { x: 0, y: 0, z: 0 };
  constructor(ph: Physics) { this.w = ph.world; }
  cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) {
    const o = this.ray.origin, d = this.ray.dir;
    o.x = x; o.y = y; o.z = z; d.x = dx; d.y = dy; d.z = dz;
    return this.w.castRay(this.ray, far, true, undefined, MASK)?.timeOfImpact ?? Infinity;
  }
  down(x: number, top: number, z: number, depth: number) { return top - this.cast(x, top, z, 0, -1, 0, depth); }
  up(x: number, y: number, z: number, far: number) { return this.cast(x, y, z, 0, 1, 0, far); }
  side(x: number, y: number, z: number, dx: number, dz: number, far: number) { return this.cast(x, y, z, dx, 0, dz, far); }
  fits(x: number, y: number, z: number) {
    this.at.x = x; this.at.y = y + 1.1; this.at.z = z;
    return !this.w.intersectionWithShape(this.at, ID, this.torso, undefined, MASK);
  }
  sunk(x: number, y: number, z: number) {
    this.at.x = x; this.at.y = y + 1.05; this.at.z = z;
    return !!this.w.intersectionWithShape(this.at, ID, this.core, undefined, MASK);
  }
  span(p: V3) {
    let least = 4;
    for (let a = 0; a < 4; a++) {
      const dx = Math.cos((a * Math.PI) / 4), dz = Math.sin((a * Math.PI) / 4);
      const u = this.side(p.x, p.y + 1.1, p.z, dx, dz, 2);
      if (u < 2) least = Math.min(least, u + Math.min(2, this.side(p.x, p.y + 1.1, p.z, -dx, -dz, 2)));
    }
    return least;
  }
  crosses(a: V3, b: V3, lift = 0) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, n = Math.hypot(dx, dy, dz);
    return n > 1e-4 && this.cast(a.x, a.y + lift, a.z, dx / n, dy / n, dz / n, n) < Infinity;
  }
}

export function seeds(spec: HeroSpec): Place[] {
  return [spec.spawn, ...spec.exits.map((e) => e.inside), ...spec.hops.flatMap((k) => (k.leave ? [k.at] : [k.at, k.to])), ...spec.stairs.flatMap((k) => [k.at, k.to]),
    ...(spec.behind?.ways.map((w) => w.at) ?? []), ...(fittingOf(spec)?.links.map((k) => k.at) ?? []), ...spec.levels.flatMap((l) => l.rooms.map((r) => r.spot))];
}

const PATCH = 400;

export class Floor {
  readonly nodes: Node[] = [];
  private cols = new Map<number, Node[]>();
  private patches = new Map<number, { y: number; p: Patch }[]>();
  private x0: number; private z0: number;
  readonly P: Probe;
  constructor(P: Probe, from: Place[], x0: number, z0: number) {
    this.P = P; this.x0 = x0; this.z0 = z0;
    for (const s of from) {
      const i = Math.round((s.at[0] - x0) / CELL), j = Math.round((s.at[1] - z0) / CELL);
      for (const [a, b] of [[0, 0], ...SIDES, [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const x = x0 + (i + a) * CELL, z = z0 + (j + b) * CELL, y = P.down(x, s.y + 0.5, z, 1.1);
        if (y > -Infinity && P.fits(x, y, z)) { if (!this.in(i + a, j + b, y, 0.5)) this.add(i + a, j + b, y); break; }
      }
    }
    this.spread(this.nodes, MOST);
    let part = 0;
    for (const n of this.nodes) {
      if (n.part >= 0) continue;
      const todo = [n]; n.part = part;
      while (todo.length) for (const m of todo.pop()!.to) if (m && m.part < 0) { m.part = part; todo.push(m); }
      part++;
    }
  }
  private spread(list: Node[], most: number, stop?: (n: Node) => boolean) {
    const P = this.P;
    for (let k = 0; k < list.length && k < most; k++) {
      const n = list[k];
      for (let s = 0; s < 4; s++) {
        if (n.to[s]) continue;
        const [di, dj] = SIDES[s], i = n.i + di, j = n.j + dj, x = this.x0 + i * CELL, z = this.z0 + j * CELL;
        if (P.side(n.x, n.y + 1, n.z, di, dj, CELL) < Infinity) continue;
        const y = P.down(x, n.y + RISE + 0.05, z, RISE + 0.05 + 60);
        if (Math.abs(y - n.y) <= RISE) {
          let m = this.in(i, j, y, 0.3);
          if (m && stop?.(m)) return m;
          if (!m) { if (!P.fits(x, y, z)) continue; m = this.add(i, j, y, list); }
          n.to[s] = m; m.to[s ^ 1] = n;
        } else if (y < n.y && P.fits(x, n.y, z)) n.drop[s] = n.y - y;
      }
    }
    return null;
  }
  private key(i: number, j: number) { return i * 65536 + j; }
  private in(i: number, j: number, y: number, tol: number) { return this.cols.get(this.key(i, j))?.find((n) => Math.abs(n.y - y) <= tol); }
  private add(i: number, j: number, y: number, list = this.nodes) {
    const n: Node = { i, j, x: this.x0 + i * CELL, y, z: this.z0 + j * CELL, to: [null, null, null, null], drop: [0, 0, 0, 0], part: -1 };
    list.push(n);
    const k = this.key(i, j), c = this.cols.get(k);
    if (c) c.push(n); else this.cols.set(k, [n]);
    return n;
  }
  near(p: V3, r = 0.5, tol = 0.5, seen = false): Node | null {
    const i = Math.round((p.x - this.x0) / CELL), j = Math.round((p.z - this.z0) / CELL), R = Math.ceil(r / CELL);
    let best: Node | null = null, bd = r;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const c = this.cols.get(this.key(i + a, j + b));
      if (c) for (const n of c) {
        if (Math.abs(n.y - p.y) > tol) continue;
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d <= bd && (!seen || !this.P.crosses(p, n, 1))) { bd = d; best = n; }
      }
    }
    return best;
  }
  patch(p: V3): Patch {
    const P = this.P, i = Math.round((p.x - this.x0) / CELL), j = Math.round((p.z - this.z0) / CELL);
    const known = this.patches.get(this.key(i, j))?.find((q) => Math.abs(q.y - p.y) < 0.4);
    if (known) return known.p;
    const list: Node[] = [];
    let link: Node | null = null;
    for (const [a, b] of [[0, 0], ...SIDES, [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const x = this.x0 + (i + a) * CELL, z = this.z0 + (j + b) * CELL, y = P.down(x, p.y + 0.45, z, 0.95);
      if (y === -Infinity || P.crosses(p, { x, y, z }, 1)) continue;
      const m = this.in(i + a, j + b, y, 0.3);
      if (m) { link = m; break; }
      if (P.fits(x, y, z)) { this.add(i + a, j + b, y, list); break; }
    }
    link ??= this.spread(list, PATCH, (m) => m.part >= 0);
    let wide = 0, down = false;
    if (!link) {
      for (let k = 0; k < list.length; k += Math.max(1, list.length >> 3)) wide = Math.max(wide, P.span(list[k]));
      if (!list.length) wide = P.span(p);
      down = list.some((n) => n.drop.some((d, s) => d > 0 && d < DROP && (this.in(n.i + SIDES[s][0], n.j + SIDES[s][1], n.y - d, 0.3)?.part ?? -1) >= 0));
    }
    const out: Patch = { link, area: list.length * CELL * CELL, wide, down };
    for (const n of list) {
      const k = this.key(n.i, n.j), c = this.cols.get(k)!;
      c.splice(c.indexOf(n), 1);
      if (!c.length) this.cols.delete(k);
      for (const m of n.to) if (m && m.part >= 0) m.to[m.to.indexOf(n)] = null;
      if (!link) this.keep(k, n.y, out);
    }
    this.keep(this.key(i, j), p.y, out);
    return out;
  }
  private keep(k: number, y: number, p: Patch) { const c = this.patches.get(k); if (c) c.push({ y, p }); else this.patches.set(k, [{ y, p }]); }
  joined(a: Node, b: Node, most: number) {
    if (a === b) return true;
    if (a.part !== b.part) return false;
    const seen = new Set([a]), todo: [Node, number][] = [[a, 0]];
    for (let k = 0; k < todo.length; k++) {
      const [n, d] = todo[k];
      if (d > most) continue;
      for (const m of n.to) if (m && !seen.has(m)) { if (m === b) return true; seen.add(m); todo.push([m, d + CELL]); }
    }
    return false;
  }
}
