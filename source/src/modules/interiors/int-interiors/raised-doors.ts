
import { levelOff } from '../hillclimb/walkin-dh-seat2-hook.ts';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Entrance, XZ } from '../../../core/data.ts';
import { GROUP, groups, RAPIER, refreshQueries, type V3 } from '../../../core/physics.ts';
import { spawnGuard } from '../../../core/spawn-guard.ts';
import type { Ctx } from '../../../core/types.ts';
import { ahead, isOwnDoor, stepOf, type SiteDoor } from '../hero-site.ts';
import { gap, type HeroExit, type HeroSpec } from '../hero-spec.ts';
import { doorY } from '../threshold.ts';

const RAISED = 0.5;
const HIGH = 1.6;
const UP = 0.6, DOWN = 1.2;
const STRIDE = 0.3, CLIMB = 0.45, DROP = 0.6;
const LEAD = 1.2;
const NEAR = 6;
const OUT = 1.8, STEEPEST = 0.65;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);

interface Sill { y: number; at: XZ | null }
const sills = new WeakMap<HeroExit, Sill>();

export function noteSills(spec: HeroSpec, e: AssetEntry) {
  const s = obj(e.extra?.interior), [ox, oy, oz] = spec.origin;
  const valid = (Array.isArray(s.exits) ? s.exits.map(obj) : []).filter((x) => pts(x.at, 2) || pts(x.at, 3));
  const raw = [...valid.filter((x) => x.main === true), ...valid.filter((x) => x.main !== true)];
  spec.exits.forEach((x, i) => {
    const r = raw[i]?.outside, o = Array.isArray(r) ? { at: r } : obj(r), p = pts(o.at, 2) || pts(o.at, 3) ? o.at : null;
    const y = p?.length === 3 ? p[1] : fin(o.y) ? o.y : undefined;
    sills.set(x, { y: y === undefined ? x.at.y : y + oy + levelOff(spec.origin, x.at.level), at: p && [p[0] + ox, p[p.length - 1] + oz] });
  });
}

export interface Grounds {
  ground(x: number, z: number): number;
  floor(x: number, z: number, top: number, depth: number): number | undefined;
  free(x: number, y: number, z: number): boolean;
  clear(a: V3, b: V3): boolean;
}

export interface Stand { at: XZ; y: number }

export function raisedStand(W: Grounds, from: XZ, to: XZ, y: number, sill = y): Stand | undefined {
  const len = gap(from, to), n = Math.max(1, Math.ceil(len / STRIDE - 1e-6));
  const along = (i: number): XZ => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n];
  const over = (s: Stand) => s.y - W.ground(...s.at);
  const path: Stand[] = [];
  let whole = false;
  for (let i = 0; i <= n; i++) {
    const at = along(i), last = path.at(-1);
    if (!last) {
      const d = (len * i) / n;
      if (d > LEAD) return undefined;
      const top = Math.max(y, sill) + UP, f = d < 0.2 ? undefined : W.floor(...at, top, top - Math.min(y, sill) + DOWN);
      if (f !== undefined && f - W.ground(...at) >= RAISED && W.clear({ x: at[0], y: f + 0.3, z: at[1] }, { x: at[0], y: f + 1.6, z: at[1] })) path.push({ at, y: f });
      continue;
    }
    if (!W.clear({ x: last.at[0], y: last.y + 1, z: last.at[1] }, { x: at[0], y: last.y + 1, z: at[1] })) {
      if (path.length > 1 || (len * i) / n > LEAD) break;
      path.length = 0; i--;
      continue;
    }
    const f = W.floor(...at, last.y + CLIMB, CLIMB + DROP);
    if (f === undefined) break;
    path.push({ at, y: f });
    whole = i === n;
  }
  const end = path.at(-1);
  if (!end || path.length < 2) return undefined;
  if (over(end) < (whole ? RAISED : HIGH)) return undefined;
  for (let i = path.length - 1; i > 0; i--) {
    const s = path[i];
    if (over(s) >= RAISED && W.free(s.at[0], s.y, s.at[1])) return s;
  }
  return undefined;
}

const BODY = { r: 0.25, half: 0.56 };
let capsule: RAPIER.Capsule | undefined;

function groundsOf(ctx: Ctx): Grounds {
  const ph = ctx.physics, guard = spawnGuard(ctx), still = GROUP.ground | GROUP.static, mask = groups(GROUP.all, still | GROUP.prop);
  const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, turn = { x: 0, y: 0, z: 0, w: 1 }, down = { x: 0, y: -1, z: 0 };
  const body = (capsule ??= new RAPIER.Capsule(BODY.half, BODY.r));
  return {
    ground: (x, z) => { const g = ctx.services.world?.groundY(x, z); return fin(g) ? g : ctx.geo.height(x, z); },
    floor: (x, z, top, depth) => {
      const h = ph.raycast({ x, y: top, z }, down, depth, still);
      return h && h.dist > 0 && Math.abs(h.normal.y) >= STEEPEST ? h.point.y : undefined;
    },
    free: (x, y, z) => !ph.world.intersectionWithShape({ x, y: y + 0.99, z }, turn, body, flags, mask) && !guard.inside(x, y, z),
    clear: (a, b) => {
      const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      return d < 1e-3 || !ph.raycast(a, { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d }, d, GROUP.static);
    },
  };
}

interface Way { host: { spec: HeroSpec; broken: boolean }; from: XZ; to: XZ; y: number; sill: number }

export class RaisedDoors {
  private ctx: Ctx;
  private ways = new Map<Entrance, Way>();
  private W: Grounds | null = null;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private get grounds() { return (this.W ??= groundsOf(this.ctx)); }

  add(host: Way['host']) {
    if (!this.ctx.physics) return;
    const W = this.grounds;
    for (const x of host.spec.exits) {
      const s = sills.get(x), d = x.door;
      if (!s || x.serves || doorY(d) !== undefined || this.ways.has(d)) continue;
      const spot = stepOf(d), to = spot ?? ahead(d.at, d.yaw, OUT);
      const near = Math.min(gap(x.at.at, d.at), s.at ? gap(s.at, to) : Infinity);
      if (near > NEAR || (!x.matched && !isOwnDoor(d) && !(s.at && gap(s.at, to) < 0.5))) continue;
      if (s.y - W.ground(...to) < RAISED && s.y - W.ground(...d.at) < RAISED) continue;
      let from = d.at;
      if (gap(from, to) < 0.5) {
        const back = gap(x.at.at, to);
        from = back >= 0.5 && back <= 4 ? x.at.at : ahead(to, d.yaw, -OUT);
      }
      const sill = x.at.y > s.y && x.at.y - s.y <= 2.5 ? x.at.y : s.y;
      this.ways.set(d, { host, from, to, y: s.y, sill });
    }
  }

  private way(d: Entrance) {
    let w = this.ways.get(d);
    if (!w && doorY(d) === undefined) for (const [q, v] of this.ways) if (Math.abs(q.at[0] - d.at[0]) < 0.5 && gap(q.at, d.at) < 0.5 && (q as SiteDoor).level === (d as SiteDoor).level) { w = v; break; }
    return w && !w.host.broken ? w : undefined;
  }

  find(d: Entrance): Stand | undefined {
    if (!this.ways.size) return undefined;
    const w = this.way(d);
    if (!w) return undefined;
    return raisedStand(this.grounds, w.from, w.to, w.y, w.sill);
  }

  approach(d: Entrance | undefined): (Entrance & { stand: XZ; y?: number; doorY: number }) | undefined {
    const w = d && this.ways.size ? this.way(d) : undefined;
    if (!d || !w || w.y - this.grounds.ground(...w.to) < HIGH) return undefined;
    const s = this.out(d);
    return { ...d, stand: s?.at ?? w.to, y: s?.y, doorY: s?.y ?? w.y };
  }

  out(d: Entrance): Stand | undefined {
    if (!this.ways.size || !this.way(d)) return undefined;
    refreshQueries(this.ctx.physics);
    return this.find(d);
  }

  lift(shown: Iterable<{ e: Entrance; at: V3 }>, p: V3) {
    if (!this.ways.size) return;
    for (const t of shown) {
      if (Math.abs(t.at.x - p.x) > 12 || Math.abs(t.at.z - p.z) > 12) continue;
      const w = this.ways.get(t.e);
      if (!w) continue;
      const s = w.host.broken ? undefined : this.find(t.e);
      t.at.y = s ? s.y : this.grounds.ground(t.at.x, t.at.z);
    }
  }
}
