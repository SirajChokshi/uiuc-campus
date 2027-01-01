import { footing } from '../bugwalk/dressed.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import { flowAlong, type Flow } from '../ncam/haul.ts';
import { carryTime, mantleExit, mantleTime, vaultCarry, vaultExit, vaultTime } from '../feel/traverse.ts';
import { deepEnough, SHIN } from '../agility/land-grab.ts';
import { tooTall } from '../njump/tallvault.ts';

const R = 0.27;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 }, UP = { x: 0, y: 1, z: 0 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const SOLID = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export const MIN_RISE = 0.43, MAX_VAULT = 1.55, MAX_MANTLE = 2.15, MAX_DEPTH = 1.3, MAX_TABLE = 1.75, MAX_DROP = 2.5;

const NEVER_VAULT = /\bbin\b|trash|home|interior|tree|signal|statue|sculpture|artwork|pole|lamp|phone|sign|board|kiosk|flag|hydrant|bollard|\bmeter\b|drinking|mailbox|charger|repair|crossbuck|fountain|stair|ramp|door|glass|window/i;
const NEVER_STAND = /bench|seat|rack|\bbin\b|table|picnic|hedge|bus_stop|storefront|bike|cart|cabinet/i;

export interface Traversal {
  kind: 'vault' | 'mantle';
  from: V3; to: V3;
  dx: number; dz: number;
  near: number; far: number; length: number;
  top: number;
  duration: number;
  exit: number;
  low: boolean;
  flow?: Flow;
  fitted?: boolean;
}

export interface Rules {
  allow?(c: RAPIER.Collider): boolean;
  safe?(p: V3, kind: Traversal['kind']): boolean;
  barred?(c: RAPIER.Collider, m: Traversal): boolean;
  reach?: number;
}

const loose = (c: RAPIER.Collider) => {
  const m = c.collisionGroups() >>> 16;
  return !!c.parent() || (m !== GROUP.all && (m & (GROUP.vehicle | GROUP.ped)) !== 0);
};

interface Hit { y: number; dist: number; nx: number; ny: number; nz: number; c: RAPIER.Collider }

export class Prober {
  private physics: Physics;
  private self: RAPIER.Collider | undefined;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private knee = new RAPIER.Ball(0.12);
  private lip = new RAPIER.Ball(0.06);
  private body = new RAPIER.Capsule(0.3, 0.24);
  private tuck = new RAPIER.Capsule(0.3, 0.22);
  private stand = new RAPIER.Capsule(0.55, R);

  constructor(physics: Physics, self?: RAPIER.Collider) { this.physics = physics; this.self = self; }

  private cast(o: V3, d: V3, max: number): Hit | null {
    this.ray.origin = o; this.ray.dir = d;
    const h = this.physics.world.castRayAndGetNormal(this.ray, max, true, NO_SENSORS, SOLID, this.self);
    return h ? { y: o.y, dist: h.timeOfImpact, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z, c: h.collider } : null;
  }
  private sweep(o: V3, d: V3, max: number, s: RAPIER.Shape) {
    return this.physics.world.castShape(o, ID, d, s, 0, max, true, NO_SENSORS, SOLID, this.self);
  }
  private open(o: V3, s: RAPIER.Shape) { return !this.physics.world.intersectionWithShape(o, ID, s, NO_SENSORS, SOLID, this.self); }
  private clear(o: V3, d: V3, max: number, s: RAPIER.Shape) { return !this.sweep(o, d, max, s); }

  ahead(f: V3, dx: number, dz: number, reach: number) {
    return !!this.sweep({ x: f.x, y: f.y + 0.5, z: f.z }, { x: dx, y: 0, z: dz }, reach, this.knee);
  }

  plan(f: V3, dx: number, dz: number, speed: number, air: boolean, rules: Rules = {}): Traversal | null {
    const reach = (air ? 0.6 : speed > 1 ? clamp(0.9 + speed * 0.15, 1.2, 1.8) : 0.6) + (rules.reach ?? 0);
    let shin = false;
    const face = (d: V3, max: number) => {
      let best: Hit | null = null;
      for (const hgt of shin ? SHIN : [0.6, 0.9, 1.25]) {
        const h = this.cast({ x: f.x, y: f.y + hgt, z: f.z }, d, max);
        if (h && h.dist > 0 && (!best || h.dist < best.dist - 0.1)) best = h;
      }
      return best;
    };
    let dir = { x: dx, y: 0, z: dz };
    let hit = face(dir, reach + R);
    if (!hit && !air) { shin = true; hit = face(dir, reach + R); }
    if (!hit || Math.abs(hit.ny) > 0.5) return null;
    const n = Math.hypot(hit.nx, hit.nz) || 1;
    let ix = -hit.nx / n, iz = -hit.nz / n;
    if (ix * dx + iz * dz < 0) { ix = -ix; iz = -iz; }
    if (ix * dx + iz * dz < 0.55) return null;
    const bx = mix(dx, ix, 0.7), bz = mix(dz, iz, 0.7), bl = Math.hypot(bx, bz);
    const squared = { x: bx / bl, y: 0, z: bz / bl }, again = face(squared, reach + R + 0.3);
    if (again && Math.abs(again.ny) <= 0.5) { dir = squared; hit = again; }
    const near = hit.dist, c = hit.c;

    const tag = footing(this.physics.tagOf(c)) ?? '';
    if (NEVER_VAULT.test(tag) || tag === 'net_fence' || loose(c) || rules.allow?.(c) === false) return null;

    const at = (d: number, y: number): V3 => ({ x: f.x + dir.x * d, y, z: f.z + dir.z * d });
    let ceiling = f.y + (air ? 1.9 : MAX_MANTLE + 0.15);
    for (let y = hit.y + 0.15; y < ceiling; y += 0.15) {
      const h = this.cast({ x: f.x, y, z: f.z }, dir, near + 0.25);
      if (h) continue;
      const roof = this.cast(at(Math.max(0, near - 0.1), y), UP, ceiling - y);
      if (roof) ceiling = y + Math.max(0, roof.dist - 0.1);
      break;
    }
    const under = (d: number) => {
      const h = this.sweep(at(d, ceiling), DOWN, ceiling - f.y + MAX_DROP, this.lip);
      return h ? { y: ceiling - h.time_of_impact - 0.06, c: h.collider, toi: h.time_of_impact } : null;
    };
    const first = under(near + 0.04);
    if (!first || first.toi <= 0) return null;
    let top = first.y;
    const rise = top - f.y;
    if (rise < (air ? 0.35 : MIN_RISE) || (!air && rise > MAX_MANTLE)) return null;
    if (shin) {
      const pre = this.cast(at(Math.max(0, near - 0.15), f.y + 0.5), DOWN, 1);
      if (rise > 0.65 || !pre || Math.abs(pre.dist - 0.5) > 0.15) return null;
    }
    const kind = footing(this.physics.tagOf(first.c)) ?? tag;
    if (NEVER_VAULT.test(kind) || kind === 'net_fence') return null;
    if (rules.allow?.(first.c) === false || loose(first.c)) return null;

    let far = near + 0.04, deep = true;
    const most = deepEnough(kind, rise, NEVER_STAND.test(kind) && rise < 1 ? MAX_TABLE : MAX_DEPTH);
    for (let d = near + 0.14; d <= near + most + 0.15; d += 0.1) {
      const h = this.cast(at(d, ceiling), DOWN, ceiling - f.y + MAX_DROP);
      const y = h ? ceiling - h.dist : -Infinity;
      if (h && h.dist <= 0) return null;
      if (shin && y > first.y + 0.15) return null;
      if (y > top) {
        if (y > top + 0.3 && (d > near + 0.9 || y - f.y > MAX_VAULT)) return null;
        top = y;
      }
      if (y > top - 0.25) { far = d; continue; }
      deep = false;
      break;
    }
    if (this.cast(at(near - 0.2, top + 0.25), dir, 0.5)) return null;

    const height = top - f.y, depth = far + 0.05 - near;
    if (!this.clear({ x: f.x, y: f.y + 1.2, z: f.z }, UP, Math.max(0.05, height - 0.4), this.body)) return null;

    const from = { x: f.x, y: f.y, z: f.z };
    const run = clamp(speed, 0, 7.5);

    if (!deep && depth <= most && height <= (air ? 1.5 : MAX_VAULT) && !(air && tooTall(this.physics, f, dir, near, far, top, MAX_VAULT))) {
      const carry = vaultCarry(run);
      for (const extra of carry > 0.05 ? [0.55 + carry, 0.55, 0.85, 1.2] : [0.55, 0.85, 1.2]) {
        const d = far + 0.05 + extra;
        const long = carry > 0.05 && extra === 0.55 + carry;
        const g = this.cast(at(d, top + 0.3), DOWN, height + 0.3 + MAX_DROP);
        if (!g || g.dist <= 0 || Math.abs(g.ny) < 0.75 || g.c.parent()) continue;
        const ly = top + 0.3 - g.dist;
        if (ly > top - 0.2 || ly > f.y + 0.6) continue;
        if (long && (Math.abs(ly - f.y) > 0.3 || !this.clear(at(d, ly + 1.1), dir, 1.2, this.tuck))) continue;
        if (rules.allow?.(g.c) === false) continue;
        const to = at(d, ly);
        if (!this.open(at(d, ly + 0.92), this.stand)) continue;
        if (!this.clear(at(0, top + 0.62), dir, d, this.tuck)) { if (long) continue; return null; }
        if (!this.clear(at(d, top + 0.62), DOWN, Math.max(0.01, top + 0.62 - (ly + 0.7)), this.tuck)) continue;
        if (!this.clear(at(d, ly + 1.1), dir, 0.4, this.tuck)) continue;
        if (rules.safe?.(to, 'vault') === false) { if (long) continue; return null; }
        const low = height < 0.7;
        const m: Traversal = {
          kind: 'vault', from, to, dx: dir.x, dz: dir.z, near, far, length: d, top,
          duration: long ? vaultTime(d - carry, height, run) + carryTime(carry) : vaultTime(d, height, run),
          exit: vaultExit(run), low,
        };
        if (!rules.barred?.(first.c, m)) return m;
        if (!long) return null;
      }
      return null;
    }

    if (NEVER_STAND.test(kind) || NEVER_STAND.test(tag) || height > (air ? 1.8 : MAX_MANTLE)) return null;
    const d = near + 0.45;
    const g = this.cast(at(d, top + 0.35), DOWN, 0.7);
    if (!g || g.dist <= 0 || Math.abs(g.ny) < 0.85 || g.c.parent() || rules.allow?.(g.c) === false) return null;
    const ly = top + 0.35 - g.dist;
    if (Math.abs(ly - top) > 0.3) return null;
    for (const [a, s] of [[0.3, 0], [-0.15, 0.28], [-0.15, -0.28]]) {
      const p = at(d + a, ly + 0.3);
      p.x += -dir.z * s; p.z += dir.x * s;
      const q = this.cast(p, DOWN, 0.6);
      if (!q || q.dist <= 0 || Math.abs(q.dist - 0.3) > 0.2) return null;
    }
    const beside = (s: number) => {
      const p = at(d, ly + 1);
      p.x -= dir.z * s; p.z += dir.x * s;
      const q = this.cast(p, DOWN, 2);
      return !q ? null : q.dist <= 0 ? 1 : 1 - q.dist;
    };
    const l = beside(-0.9), r = beside(0.9);
    if (l !== null && r !== null && Math.abs(l) < 0.95 && Math.abs(r) < 0.95 && l * r < 0 && Math.abs(l - r) > 0.5) return null;
    if (!this.open(at(d, ly + 0.92), this.stand)) return null;
    if (!this.clear(at(0, ly + 0.7), dir, d, this.tuck)) return null;
    const to = at(d, ly), h2 = ly - f.y;
    if (rules.safe?.(to, 'mantle') === false) return null;
    const m: Traversal = {
      kind: 'mantle', from, to, dx: dir.x, dz: dir.z, near, far: d, length: d, top: ly,
      duration: mantleTime(near, h2, run),
      exit: mantleExit(h2, run), low: h2 < 1,
    };
    return rules.barred?.(first.c, m) ? null : m;
  }
}

export function along(m: Traversal, k: number, out: V3): V3 {
  if (m.flow && !m.flow.plain) {
    flowAlong(m, m.flow, k, out);
    if (m.fitted) { const u = clamp(k / (m.low ? 0.5 : 0.62), 0, 1); out.y = mix(m.from.y, m.top, 1 - (1 - u) * (1 - u)) + (m.low ? 0.05 * Math.sin(clamp(k, 0, 1) * Math.PI) : 0); }
    return out;
  }
  k = clamp(k, 0, 1);
  let d: number, y: number;
  if (m.kind === 'vault') {
    const mid = clamp((m.near + m.far) / 2, 0.1, m.length - 0.3);
    d = k < 0.47 ? (k / 0.47) * mid : mix(mid, m.length, (k - 0.47) / 0.53);
    const sill = m.top - Math.min(0.3, (m.top - m.from.y) * 0.35), crest = 0.1;
    const a = Math.max(0.05, m.near - 0.2), b = Math.min(m.length - 0.05, m.far + 0.15);
    const pre = Math.max(0, a - 0.8);
    if (d < a) { const t = clamp((d - pre) / (a - pre), 0, 1); y = mix(m.from.y, sill, 1 - (1 - t) * (1 - t)); }
    else if (d > b) { const t = (d - b) / (m.length - b); y = mix(sill, m.to.y, t * t); }
    else y = sill + crest * Math.sin(((d - a) / Math.max(0.01, b - a)) * Math.PI);
  } else {
    const hold = Math.max(0, m.near - R - 0.06), lift = m.low ? 0.5 : 0.62;
    const over = clamp((k - lift * 0.8) / (1 - lift * 0.8), 0, 1);
    d = hold * (1 - (1 - clamp(k / 0.22, 0, 1)) ** 2) + (m.length - hold) * (m.exit > 0.5 ? mix(ease(over), over * over * (2 - over), 0.6) : ease(over));
    const u = clamp(k / lift, 0, 1);
    y = mix(m.from.y, m.top, 1 - (1 - u) * (1 - u));
    if (m.low) y += 0.05 * Math.sin(k * Math.PI);
  }
  out.x = m.from.x + m.dx * d; out.y = y; out.z = m.from.z + m.dz * d;
  return out;
}
