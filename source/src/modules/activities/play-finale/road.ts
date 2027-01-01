import { about } from '../play-story/people.ts';
import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist, type Path } from '../graph.ts';
import type { Trails } from '../nstory/trail.ts';
import type { Driver } from '../packs/story/driver.ts';
import type { EnRoute } from '../packs/story/enroute.ts';
import { Stack } from '../packs/story/mayhem.ts';
import { clamp, turnsOf } from '../packs/story/rules.ts';
import type { Stage } from '../packs/story/stage.ts';
import { isCarRoad } from '../sites.ts';

export const CLEAR = 3.6;

export interface Lane { mid: number;   line: number;   lo: number; hi: number }

const off = (p: Path, s: number, o: number): XZ => { const q = p.sample(s); return [q.at[0] - q.dz * o, q.at[1] + q.dx * o]; };
const across = (p: Path, s: number, at: XZ) => { const q = p.sample(s); return (at[0] - q.at[0]) * -q.dz + (at[1] - q.at[1]) * q.dx; };

export function freeSide(l: Lane, line = l.line): [number, number] {
  const left = line - l.lo, right = l.hi - line;
  return left >= right ? [Math.max(l.lo, line - CLEAR), l.lo] : [Math.min(l.hi, line + CLEAR), l.hi];
}

export function weave(i: number, n: number, [near, far]: [number, number], end: number, wave: boolean) {
  const other = Math.abs(end - far) < Math.abs(end - near) ? near : far;
  const k = n > 1 ? i / (n - 1) : 1, e = wave ? Math.cos(k * Math.PI * 2) * 0.5 + 0.5 : k * k * (3 - 2 * k);
  return other + (end - other) * e;
}

export function meets(v: Pick<Vehicle, 'position' | 'yaw' | 'size'>, speed: number, at: XZ, r: number, ahead = 0.12) {
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), x = at[0] - v.position.x, z = at[1] - v.position.z;
  const f = x * fx + z * fz, side = Math.abs(x * -fz + z * fx), half = (v.size?.z ?? 4.6) / 2;
  return side < (v.size?.x ?? 2) / 2 + r && f > -half - 0.5 && f < half + 0.6 + Math.max(0, speed) * ahead;
}

function laneAt(st: Stage, p: Path, s: number): Lane | null {
  const q = p.sample(s), h = st.ctx.geo.nearestRoad(q.at[0], q.at[1], 10, isCarRoad);
  if (!h) return null;
  const mid = across(p, s, [h.x, h.z]), w = h.road.width, half = clamp(w / 2 - 2.2, 1, 6);
  return { mid, line: mid + (h.road.oneway ? 0 : Math.min(2.2, w / 5)), lo: mid - half, hi: mid + half };
}

type Item = EnRoute['items'][number];

function burst(st: Stage, stack: Stack, v: Vehicle, speed: number) {
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), sp = Math.max(8, speed);
  const flying = stack.release().map((o, i) => {
    const k = (o.position.x - v.position.x) * -fz + (o.position.z - v.position.z) * fx >= 0 ? 1 : -1, out = k * (5 + i * 1.5);
    return { o, size: o.scale.x, floor: o.position.y, vx: fx * sp * 0.8 - fz * out, vz: fz * sp * 0.8 + fx * out, vy: 5 + i * 1.5 };
  });
  const at = flying[0].o.position;
  st.ctx.services.fx?.burst('confetti', { x: at.x, y: at.y + 1, z: at.z }, { count: 20 });
  st.sound('impact_wood', 0.7, [at.x, at.z]);
  let t = 0;
  st.set.movers.add((dt) => {
    t += dt;
    for (const f of flying) {
      f.vy -= 16 * dt; f.vx *= 1 - dt; f.vz *= 1 - dt;
      f.o.position.x += f.vx * dt; f.o.position.z += f.vz * dt; f.o.position.y = Math.max(f.floor - 0.2, f.o.position.y + f.vy * dt);
      f.o.rotation.x += 6 * dt; f.o.rotation.z += 4 * dt;
      f.o.scale.setScalar(Math.max(0.01, f.size * clamp((1.8 - t) / 0.5, 0, 1)));
    }
    if (t < 1.8) return;
    for (const f of flying) f.o.removeFromParent(); return false;
  });
}

export function shareRoad(st: Stage, way: EnRoute, rival: () => Driver) {
  const p = way.path, found = st.s.data.trails as Trails | undefined, trails = found?.along(way) ? found : null;
  const stacks = way.items.filter((it) => it.stack && !it.end);
  if (!stacks.length && !trails?.smash) return;
  const free = (at: XZ) => !st.ctx.services.vehicles.near(at[0], at[1], 3.5).some((v) => v !== st.car && Math.abs(v.speed) < 1);
  const stand = (it: Item, s: number, side: number) => {
    const q = p.sample(s), at = off(p, s, side);
    it.stack?.clear();
    it.s = s; it.side = side; it.at = at; it.y = st.set.crowd.height(at);
    it.stack = new Stack(st, at, it.y, Math.atan2(q.dx, q.dz));
  };
  const spot = (s: number, line?: number) => {
    const l = laneAt(st, p, s);
    if (!l) return null;
    const [near, far] = freeSide(l, line ?? l.line);
    return [near + (far - near) * 0.5, far, near].find((o) => free(off(p, s, o))) ?? null;
  };
  for (const it of stacks) { const o = spot(it.s); if (o !== null) stand(it, it.s, o); }
  const lay = (line?: number) => (s: number, i: number, n: number, end: number | undefined, wave: boolean) => {
    const l = laneAt(st, p, s);
    if (!l) return null;
    const side = freeSide(l, line ?? l.line), [a, b] = [Math.min(...side), Math.max(...side)];
    return weave(i, n, side, end === undefined ? side[1] : clamp(end, a, b), wave);
  };
  if (trails?.smash) trails.relay(lay());

  const turns = turnsOf(p), moved = new Set<Item>();
  let him = p.project(rival().at).s, live = true, look = 0;
  const replace = (it: Item, line: number) => {
    if (moved.has(it)) return false;
    const next = way.items.find((q) => q !== it && q.s > it.s)?.s ?? p.length - 40;
    for (let s = it.s + 45; s < Math.min(next - 35, p.length - 80); s += 10) {
      if (turns.some((t) => s > t.s - 24 && s < t.s + 22)) continue;
      const o = spot(s, line), at = o === null ? null : off(p, s, o);
      if (o === null || !at || (st.d(at) < 200 && st.sees(at, 200))) continue;
      it.stack = undefined; moved.add(it); stand(it, s, o);
      return true;
    }
    return false;
  };
  const spare = (s: number) => {
    if (s > p.length - 45 || turns.some((t) => s > t.s - 22 && s < t.s + 22)) return null;
    const l = laneAt(st, p, s), o = l && freeSide(l)[1];
    return o !== null && free(off(p, s, o)) ? o : null;
  };
  const watch = (dt: number) => {
    if (!live || !st.s.live) return false;
    const d = rival(), v = d.car, at: XZ = [v.position.x, v.position.z];
    let q = p.project(at, Math.max(0, him - 40), him + 120);
    if (q.d > 25) q = p.project(at);
    him = q.s;
    if (q.d > 20) return;
    const line = across(p, him, at), sp = Math.max(d.v, Math.abs(v.speed ?? 0));
    if (trails?.smash && (look -= dt) <= 0) {
      look = 0.5;
      trails.relay(lay(line), (b, all) => b.s - him > 20 && b.s - him < 70 && all.some((q) => Math.abs(q.side - line) < 2.6) && (st.d(b.at) > 150 || !st.sees(b.at, 220)));
    }
    trails?.bowl(v, sp, him, spare);
    for (const it of stacks) {
      if (it.end || !it.stack) continue;
      const ahead = it.s - him;
      if (ahead > 90 || ahead < -10) continue;
      if (ahead > 25 && Math.abs(it.side - line) < CLEAR - 0.6 && (dist(it.at, st.here) > 200 || !st.sees(it.at, 230))) {
        const o = spot(it.s, line);
        if (o !== null && Math.abs(o - line) > Math.abs(it.side - line) + 1) stand(it, it.s, o);
      }
      if (!meets(v, sp, it.at, 1.2)) continue;
      const old = it.stack, near = st.d(it.at);
      if (near < 200) burst(st, old, v, sp); else old.clear();
      it.stack = undefined;
      if (near < 45 && p.project(st.here, Math.max(0, him - 60), him + 60).s < it.s) { way.settle(it, true); st.s.hud.toast(about('Chip', 'Chip flattened {his} own cutout!'), 1.8); continue; }
      if (!replace(it, line)) way.settle(it, false);
    }
  };
  st.set.movers.add(watch);
  const clear = way.clear.bind(way);
  way.clear = () => { live = false; clear(); };
}
