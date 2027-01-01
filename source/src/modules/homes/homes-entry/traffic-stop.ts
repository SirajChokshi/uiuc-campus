
import type { Prop, Road, WorldData, XZ } from '../../../core/data.ts';
import type { Motion } from '../../../core/preload-approach.ts';
import type { Ctx } from '../../../core/types.ts';
import { gettingOut, parked } from '../seamless/near-homes-park.ts';
import type {} from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type {} from '../../world/api.ts';

export type StopKind = 'stop' | 'signal' | 'queue';

export const WAIT: Record<StopKind, number> = { stop: 8, signal: 40, queue: 15 };
export const CLEAR_S = 6;
export const BEFORE = 12;
const PAST = 3;
export const GAP = 10;
const CREEP = 30;
const EASY = 3;

const RANK: Partial<Record<Road['kind'], number>> = { primary: 6, secondary: 5, tertiary: 4, busway: 3, residential: 3, service: 1 };
const rank = (r: Road) => RANK[r.kind] ?? 0;
const isSignal = (p: Prop) => /signal|traffic_light/.test(p.kind) && !/pedestrian|crossing_only|rail|signal_pole|signal_cabinet/.test(p.kind) && p.tags?.highway !== 'crossing';
const isStop = (p: Prop) => p.kind === 'stop' || p.kind === 'all_way_stop' || /stop_?sign/.test(p.kind) || p.tags?.highway === 'stop';

export interface Approach {
  kind: 'stop' | 'signal';
  path: XZ[];
  at: number[];
  line: number;
  half: number;
  node: string; road: Road;
}

interface Seg { road: Road; pts: XZ[]; at: number[]; len: number; ends: [string, string] }
interface Arm { seg: Seg; end: 0 | 1 }

function project(pts: readonly XZ[], at: readonly number[], x: number, z: number) {
  let s = 0, d = Infinity, dx = 0, dz = 0, side = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = at[i] - at[i - 1];
    if (l < 1e-6) continue;
    const ux = (bx - ax) / l, uz = (bz - az) / l, u = Math.max(0, Math.min(l, (x - ax) * ux + (z - az) * uz));
    const q = Math.hypot(x - ax - ux * u, z - az - uz * u);
    if (q < d) { d = q; s = at[i - 1] + u; dx = ux; dz = uz; side = (x - ax) * -uz + (z - az) * ux; }
  }
  return { s, d, dx, dz, side };
}
const along = (pts: readonly XZ[]) => { const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return at; };

type Streets = Pick<WorldData, 'roads' | 'props'>;
interface Known { props: Prop[]; roads: { road: Road; x0: number; x1: number; z0: number; z1: number }[] }
const known = new WeakMap<object, Known>();
function knownIn(data: Streets): Known {
  let k = known.get(data);
  if (k) return k;
  k = { props: data.props.filter((p) => p.at && (isStop(p) || isSignal(p))), roads: [] };
  for (const road of data.roads) {
    if (!rank(road) || !(road.points?.length > 1)) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of road.points) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
    k.roads.push({ road, x0, x1, z0, z1 });
  }
  known.set(data, k);
  return k;
}

export function approachesNear(data: Streets | undefined, x: number, z: number, r: number): Approach[] {
  if (!Array.isArray(data?.roads) || !Array.isArray(data.props)) return [];
  const R = r + 80, K = knownIn(data);
  const props = K.props.filter((p) => Math.abs(p.at[0] - x) < R && Math.abs(p.at[1] - z) < R);
  if (!props.length) return [];
  const segs: Seg[] = [], nodes = new Map<string, { x: number; z: number; arms: Arm[] }>();
  const key = (id: string | undefined, p: XZ) => id ?? `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  for (const { road, x0, x1, z0, z1 } of K.roads) {
    if (x0 > x + R || x1 < x - R || z0 > z + R || z1 < z - R) continue;
    const pts = road.points;
    const at = along(pts), seg: Seg = { road, pts, at, len: at[at.length - 1], ends: [key(road.from, pts[0]), key(road.to, pts[pts.length - 1])] };
    segs.push(seg);
    seg.ends.forEach((k, e) => {
      let n = nodes.get(k);
      if (!n) { const p = pts[e ? pts.length - 1 : 0]; nodes.set(k, (n = { x: p[0], z: p[1], arms: [] })); }
      n.arms.push({ seg, end: e as 0 | 1 });
    });
  }
  const major = (k: string) => nodes.get(k)!.arms.filter((a) => rank(a.seg.road) > 1).length;
  const isJunction = (k: string, own: Road) => (rank(own) > 1 ? major(k) : nodes.get(k)!.arms.length) >= 3;
  const inbound = (a: Arm) => !a.seg.road.oneway || a.end === 1;
  const onward = (arm: Arm): Arm | null => {
    const k = arm.seg.ends[1 - arm.end];
    if (isJunction(k, arm.seg.road)) return null;
    const rest = nodes.get(k)!.arms.filter((a) => a.seg !== arm.seg), same = rest.filter((a) => (rank(a.seg.road) > 1) === (rank(arm.seg.road) > 1));
    return same.length === 1 ? same[0] : rest.length === 1 ? rest[0] : null;
  };
  const out: Approach[] = [], made = new Map<string, Approach>();
  const id = (a: Arm) => `${a.seg.road.id}|${a.end}`;
  const add = (arm: Arm, kind: Approach['kind'], sign = 0) => {
    if (!inbound(arm)) return;
    const had = made.get(id(arm));
    if (had) { if (kind === 'signal') had.kind = 'signal'; had.line = Math.max(had.line, sign); return; }
    const node = arm.seg.ends[arm.end], path: XZ[] = [];
    let len = 0;
    for (let a: Arm | null = arm, n = 0; a && len < 80 && n < 20; a = onward(a), n++) {
      const pts = a.end ? [...a.seg.pts].reverse() : a.seg.pts;
      path.push(...(path.length ? pts.slice(1) : pts));
      len += a.seg.len;
    }
    let cross = 0;
    for (const o of nodes.get(node)!.arms) if (o.seg !== arm.seg) cross = Math.max(cross, o.seg.road.width / 2);
    const A: Approach = { kind, path, at: along(path), line: Math.max(sign, Math.min(20, cross + (kind === 'signal' ? 6 : 4))), half: arm.seg.road.width / 2, node, road: arm.seg.road };
    made.set(id(arm), A); out.push(A);
  };
  const junctionNear = (px: number, pz: number, most: number, least = 3) => {
    let best: string | null = null, bd = most;
    for (const [k, n] of nodes) {
      if (n.arms.length < least) continue;
      const d = Math.hypot(n.x - px, n.z - pz) + (major(k) >= 3 ? 0 : 15);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };

  for (const p of props) {
    const [px, pz] = p.at;
    if (isSignal(p)) {
      const k = junctionNear(px, pz, 25);
      if (!k) continue;
      const c = nodes.get(k)!;
      const wide = c.arms.some((a) => rank(a.seg.road) >= 4);
      for (const [q, n] of nodes) if (q === k || (wide && major(q) >= 3 && Math.hypot(n.x - c.x, n.z - c.z) < 20)) for (const a of n.arms) add(a, 'signal');
      continue;
    }
    const dir = p.tags?.direction, all = p.tags?.stop === 'all' || dir === 'both' || p.kind === 'all_way_stop';
    const exact = junctionNear(px, pz, 1.5);
    if (exact) { for (const a of nodes.get(exact)!.arms) add(a, 'stop'); continue; }
    let best: { arm: Arm; left: number } | null = null, bs = Infinity;
    for (const seg of segs) {
      const h = project(seg.pts, seg.at, px, pz);
      if (h.d > Math.max(8, seg.road.width / 2 + 6)) continue;
      for (const end of [0, 1] as const) {
        const fwd = end === 1;
        let score = h.d * 2 + (rank(seg.road) > 1 ? 0 : 10);
        if (dir === 'forward' || dir === 'backward') { if ((dir === 'forward') !== fwd) score += 50; }
        else if (h.d >= 1 && (fwd ? h.side : -h.side) < 0) score += 20;
        if (p.yaw !== undefined && h.d >= 1 && (-Math.sin(p.yaw) * h.dx - Math.cos(p.yaw) * h.dz) * (fwd ? 1 : -1) > 0.5) score += 8;
        let arm: Arm | null = { seg, end }, left = fwd ? seg.len - h.s : h.s;
        while (arm && left < 40 && !isJunction(arm.seg.ends[arm.end], arm.seg.road)) {
          const back = onward({ seg: arm.seg, end: (1 - arm.end) as 0 | 1 });
          arm = back && { seg: back.seg, end: (1 - back.end) as 0 | 1 };
          if (arm) left += arm.seg.len;
        }
        if (!arm || left > 40 || !inbound(arm) || (left < 0.5 && h.d > 2)) continue;
        score += left * 0.3;
        if (score < bs) { bs = score; best = { arm, left }; }
      }
    }
    if (!best) continue;
    if (all) for (const a of nodes.get(best.arm.seg.ends[best.arm.end])!.arms) add(a, 'stop', a.seg === best.arm.seg && a.end === best.arm.end ? best.left : 0);
    else add(best.arm, 'stop', best.left);
  }
  return out.filter((a) => Math.hypot(a.path[0][0] - x, a.path[0][1] - z) < r + 40);
}

export function approachAt(list: readonly Approach[], x: number, z: number, fx: number, fz: number, slack = 0, over = 0): Approach | null {
  let best: Approach | null = null, bd = Infinity;
  for (const a of list) {
    if (Math.abs(a.path[0][0] - x) > 80 || Math.abs(a.path[0][1] - z) > 80) continue;
    const h = project(a.path, a.at, x, z);
    let s = h.s, d = h.d;
    if (s === 0 && over > 0) {
      const rx = x - a.path[0][0], rz = z - a.path[0][1];
      s = rx * h.dx + rz * h.dz; d = Math.abs(rx * h.dz - rz * h.dx);
    }
    if (d > a.half + 1.5 || s > a.line + BEFORE + slack || s < (over > 0 ? -over : PAST - slack)) continue;
    if (over > 0 && s < PAST && s + over * 2 < a.line - 2) continue;
    if (-(h.dx * fx + h.dz * fz) < 0.7) continue;
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

type World = Pick<Ctx, 'services' | 'time'> & Partial<Pick<Ctx, 'data'>>;
const lengthOf = (v: Vehicle) => v.size?.z || 4.5;

export function leaderOf(ctx: World, v: Vehicle, x: number, z: number, fx: number, fz: number, ahead: number): Vehicle | null {
  const S = ctx.services;
  if (!S.vehicles?.near) return null;
  const reach = ahead + GAP + 15;
  let best: Vehicle | null = null, bd = Infinity;
  for (const o of S.vehicles.near(x + fx * reach / 2, z + fz * reach / 2, reach / 2 + 5)) {
    if (o === v || o.driver !== 'ai' || o.kind === 'bike' || o.kind === 'scooter' || Math.abs(o.speed) > 5) continue;
    if (Math.abs((o.position.y ?? 0) - (v.position?.y ?? 0)) > 3) continue;
    const dx = o.position.x - x, dz = o.position.z - z, f = dx * fx + dz * fz;
    if (f <= 0 || Math.abs(dx * fz - dz * fx) > 1.8 || -Math.sin(o.yaw) * fx - Math.cos(o.yaw) * fz < 0.8) continue;
    const gap = f - (lengthOf(v) + lengthOf(o)) / 2;
    if (gap - ahead > GAP || gap > GAP + 25) continue;
    const doing = S.traffic?.info?.(o)?.doing;
    if (doing === 'park' || doing === 'parked' || doing === 'pullOut') continue;
    if (f < bd) { bd = f; best = o; }
  }
  return best;
}

export class TrafficStop {
  private list: Approach[] | null = null; private wide: Approach[] | null = null;
  private drove = false; private spent = false;
  private kind: StopKind | null = null;
  private on: Approach | null = null;
  private since = 0; private clear = -1; private sx = 0; private sz = 0; private stood = false;
  private t = -Infinity; private v = 0; private decel = 0;
  private fx = 0; private fz = 0;

  named = false;

  get why() { return this.kind; }

  get over() { return this.spent; }

  ahead(ctx: World, m: Motion, r: number, x: number, z: number, reach: number) {
    const v = ctx.services.player?.vehicle, fx = typeof v?.yaw === 'number' ? -Math.sin(v.yaw) : m.vx / (m.speed || 1), fz = typeof v?.yaw === 'number' ? -Math.cos(v.yaw) : m.vz / (m.speed || 1);
    if (this.named) return false;
    this.wide ??= approachesNear(ctx.data, x, z, reach);
    return !!approachAt(this.wide, m.x, m.z, fx, fz, r);
  }

  drop() { this.kind = this.on = null; this.spent = false; this.t = -Infinity; this.decel = 0; this.fx = this.fz = 0; }

  watch(riding: boolean, speed: number, fast: number) {
    if (!riding) { this.drove = false; this.drop(); } else if (speed >= fast) this.drove = true;
  }

  note(ctx: World, speed: number, x: number, z: number, reach: number) {
    const t = ctx.time;
    this.list ??= approachesNear(ctx.data, x, z, reach);
    if (t === this.t) return;
    const dt = t - this.t;
    this.decel = dt > 0 && dt < 2 ? (this.v - speed) / dt : 0;
    this.t = t; this.v = speed;
  }

  judge(ctx: World, m: Motion, fast: number, slow: number, asked: boolean, braking = 0) {
    const v = ctx.services.player?.vehicle, t = ctx.time, speed = v?.speed ?? m.speed;
    if (!m.riding || !this.drove) return false;
    if (speed >= fast && !asked) { this.kind = this.on = null; this.spent = false; return false; }
    if (this.spent) return false;
    if (typeof v?.yaw === 'number') { this.fx = -Math.sin(v.yaw); this.fz = -Math.cos(v.yaw); }
    else if (m.speed > 1) { this.fx = m.vx / m.speed; this.fz = m.vz / m.speed; }
    const { fx, fz } = this;
    if ((!this.kind && !asked) || (!fx && !fz)) return false;
    if (speed < -0.5 || gettingOut(ctx)) return this.end();

    const list = this.list ?? [];
    const decel = Math.max(this.decel, braking >= EASY * 0.6 ? braking : EASY);
    const ahead = speed < 1 ? 0 : Math.min(25, (speed * speed) / (2 * decel));
    const here = approachAt(list, m.x + fx * ahead, m.z + fz * ahead, fx, fz, 0, ahead / 2) ?? (ahead > 0 && speed < slow ? approachAt(list, m.x, m.z, fx, fz) : null);
    const lead = v ? leaderOf(ctx, v, m.x, m.z, fx, fz, ahead) : null;

    if (!this.kind) {
      if (here) { this.kind = here.kind; this.on = here; }
      else if (lead) {
        const a = approachAt(list, lead.position.x, lead.position.z, fx, fz, 30);
        this.on = a?.kind === 'signal' ? a : null;
        this.kind = this.on || ctx.services.traffic?.info?.(lead)?.waiting === 'red' ? 'signal' : 'queue';
      } else return false;
      this.since = t; this.clear = -1; this.stood = false; this.sx = m.x; this.sz = m.z;
      return true;
    }
    if (t < this.since || t - this.since >= WAIT[this.kind]) return this.end();
    if (!this.stood) {
      this.sx = m.x; this.sz = m.z;
      if (speed < 1) {
        this.stood = true;
        if (this.kind === 'stop' && !lead && !approachAt(list, m.x, m.z, fx, fz, 4)) return this.end();
      }
    } else if (Math.hypot(m.x - this.sx, m.z - this.sz) > CREEP) return this.end();
    if (this.stood && speed < 1 && parked(ctx, this.on, m.x, m.z, fx, fz, !!lead, this.named)) return this.end();
    const light = this.on?.kind === 'signal' ? ctx.services.world?.signal?.(this.on.node, this.on.road) : 'none';
    const over = !lead && (this.kind === 'queue' || light === 'green' || (this.kind === 'signal' && !this.on) || (this.kind === 'stop' && !here));
    if (!over) this.clear = -1;
    else if (this.clear < 0) this.clear = t;
    else if (t - this.clear >= CLEAR_S) return this.end();
    return true;
  }

  private end() { this.kind = this.on = null; this.spent = true; return false; }
}
