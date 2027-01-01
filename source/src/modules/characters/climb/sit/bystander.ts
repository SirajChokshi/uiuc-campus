import type { Anim } from '../../api.ts';

interface XZ { x: number; z: number }
interface Slot extends XZ { yaw: number }
interface Spot extends XZ { kind: string; anchor?: unknown; prop?: string; ax: number; az: number; slots: Slot[] }
interface Goal extends XZ { then: 'route' | 'spot' | 'door' | 'via'; next?: XZ; free?: string }

interface Walker {
  position: { x: number; y: number; z: number };
  velocity: { x: number; z: number };
  yaw: number; face: number; anim: Anim; speed: number; state: string; dist: number;
  view?: unknown; group?: unknown;
  spot: Spot | null;
  slot: Slot | null;
  goal: Goal | null;
}
interface Ground {
  free(x: number, z: number, r?: number): boolean;
  hits(x: number, z: number, r: number, ignore?: string): boolean;
  clearLine(ax: number, az: number, bx: number, bz: number, r?: number, ignore?: string): boolean;
}
interface Hold { phase: 'turn' | 'rise' | 'off'; t: number; x: number; z: number; spot?: Spot; slot?: Slot; ground?: Ground }

const holds = new WeakMap<object, Hold>();
const near = (a: Walker) => a.dist < 24 && !a.group && !!(a.view as { full?: unknown } | null | undefined)?.full;
const seated = (a: Walker) => a.spot?.kind === 'seat' || a.spot?.kind === 'lawn';
const wrap = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
const ahead = (q: Slot, d: number, turn = 0): XZ => ({ x: q.x - Math.sin(q.yaw + turn) * d, z: q.z - Math.cos(q.yaw + turn) * d });

export const RISE = { sit: 1.05, sit_ground: 1.25 };

export const seatingOn = (a: Walker) => !!a.spot || holds.has(a);

function stand(s: Spot, q: Slot, g?: Ground): XZ {
  if (!g) return ahead(q, 0.55);
  for (const turn of [0, 0.5, -0.5]) for (const d of [0.55, 0.65, 0.75]) {
    const p = ahead(q, d, turn);
    if (!g.hits(p.x, p.z, 0.3, s.prop) && g.clearLine(q.x, q.z, p.x, p.z, 0.2, s.prop)) return p;
  }
  return ahead(q, 0.55);
}

export function seating(a: Walker, dt: number, g?: Ground): 'hold' | 'sit' | null {
  let h = holds.get(a);
  if (h?.phase === 'off') { holds.delete(a); leave(a, h); h = undefined; }
  const to = a.goal?.then;
  if (a.state === 'walk' && (to === 'spot' || to === 'via') && a.slot && seated(a)) {
    const q = a.slot, s = a.spot!, p = a.position;
    if (h?.phase !== 'turn') {
      if (h) holds.delete(a);
      if (!near(a)) return null;
      const seat = s.kind === 'seat';
      const at = seat ? ahead(q, 0.55) : q;
      if (seat && to === 'spot' && !s.anchor && Math.hypot(q.x - p.x, q.z - p.z) < 4 && (p.x - q.x) * -Math.sin(q.yaw) + (p.z - q.z) * -Math.cos(q.yaw) < 0.2) {
        const w = round(s, q, p, at, g, 0.6);
        if (w) a.goal = { x: w.x, z: w.z, then: 'via', next: { x: q.x, z: q.z }, free: s.prop };
        return null;
      }
      if (Math.hypot(at.x - p.x, at.z - p.z) > (seat ? 0.7 : 0.8)) return null;
      if (seat && (p.x - q.x) * -Math.sin(q.yaw) + (p.z - q.z) * -Math.cos(q.yaw) < 0.2) return null;
      const go = seat ? stand(s, q, g) : q;
      if (g && !g.clearLine(p.x, p.z, go.x, go.z, 0.2, s.prop)) return null;
      holds.set(a, (h = { phase: 'turn', t: 0, x: go.x, z: go.z }));
    }
    h.t += dt;
    const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz);
    const v = Math.min(Math.max(a.speed, 0.5), 1.1, d * 4);
    const step = Math.min(d, v * dt);
    if (d > 1e-3) { p.x += (dx / d) * step; p.z += (dz / d) * step; }
    a.velocity.x = d > 1e-3 ? (dx / d) * v : 0; a.velocity.z = d > 1e-3 ? (dz / d) * v : 0;
    a.speed = d > 0.02 ? v : 0;
    const left = wrap(q.yaw - a.yaw), rate = (2.2 + Math.min(1, h.t / 0.3) * 1.8) * dt;
    a.face = a.yaw + Math.max(-rate, Math.min(rate, left));
    const there = d < 0.06 && Math.abs(left) < 0.08;
    if ((there && h.t > 0.25) || h.t > 1.6) {
      holds.delete(a); a.velocity.x = a.velocity.z = 0; a.speed = 0;
      return 'sit';
    }
    a.anim = 'walk'; a.speed = Math.max(a.speed, 0.4);
    return 'hold';
  }
  if (h?.phase === 'rise' && a.state === 'sit') {
    if ((h.t -= dt) <= 0) { if (h.slot) h.phase = 'off'; else holds.delete(a); return null; }
    a.anim = 'idle';
    return 'hold';
  }
  if (h) holds.delete(a);
  return null;
}

export function rise(a: Walker, g?: Ground): boolean {
  if (a.state !== 'sit' || !near(a) || (a.anim !== 'sit' && a.anim !== 'sit_ground')) return false;
  const h: Hold = { phase: 'rise', t: RISE[a.anim], x: 0, z: 0 };
  if (a.anim === 'sit' && a.spot && a.slot) {
    const p = stand(a.spot, a.slot, g);
    a.position.x = p.x; a.position.z = p.z;
    h.spot = a.spot; h.slot = a.slot; h.ground = g;
  }
  holds.set(a, h);
  a.anim = 'idle';
  return true;
}

function round(s: Spot, q: Slot, from: XZ, to: XZ, g?: Ground, f = 0.3): XZ | null {
  const fx = -Math.sin(q.yaw), fz = -Math.cos(q.yaw), rx = -fz, rz = fx;
  const lat = (o: XZ) => (o.x - q.x) * rx + (o.z - q.z) * rz;
  let lo = 0, hi = 0;
  for (const o of s.slots) { const l = lat(o); lo = Math.min(lo, l); hi = Math.max(hi, l); }
  const side = lat(from) + lat(to) >= lo + hi ? 1 : -1;
  for (const k of [side, -side]) {
    const l = k > 0 ? hi + 1.0 : lo - 1.0;
    const w = { x: q.x + rx * l + fx * f, z: q.z + rz * l + fz * f };
    if (g && !(g.free(w.x, w.z, 0.3) && g.clearLine(from.x, from.z, w.x, w.z, 0.25, s.prop))) continue;
    return w;
  }
  return null;
}

function leave(a: Walker, h: Hold) {
  const s = h.spot!, q = h.slot!, p = a.position;
  if (a.state !== 'walk' || !a.goal) return;
  const goal: Goal = { x: s.ax, z: s.az, then: 'route' };
  const back = (s.ax - q.x) * -Math.sin(q.yaw) + (s.az - q.z) * -Math.cos(q.yaw);
  if (back > 0.3) {
    const out = ahead(q, 1.0), g = h.ground;
    if (back <= 1.3) a.goal = { ...goal, free: s.prop };
    else if (!g || (g.free(out.x, out.z, 0.3) && g.clearLine(out.x, out.z, s.ax, s.az, 0.25))) a.goal = { x: out.x, z: out.z, then: 'via', next: goal, free: s.prop };
    return;
  }
  const w = round(s, q, p, goal, h.ground);
  if (w) a.goal = { x: w.x, z: w.z, then: 'via', next: goal, free: s.prop };
}
