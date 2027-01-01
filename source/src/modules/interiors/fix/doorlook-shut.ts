import type { XZ } from '../../../core/data.ts';
import type { Item, Stair } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { traffic } from '../gen/ease.ts';
import { isGrand } from '../gen/stairs.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';
import { swung } from '../v2/doors-leaves.ts';

export interface Hinge {
  x: number; z: number;
  len: number; h: number;
  yaw: number; swing: number;
}
export interface ShutDoor {
  d: Door; cut: Cut;
  room: number; n: XZ;
  leaves: Hinge[];
  rest: number;
  through?: boolean;
  open: number; want: number; hold: number;
}

const PRIVATE = new Set<Kind>(['dorm', 'bedroom', 'apartment', 'bathroom', 'restroom', 'office', 'storage', 'mechanical', 'kitchen_pro', 'locker', 'clinic', 'laundry']);
const NEVER = new Set<Kind>(['stairs', 'elevator', 'reserved', 'garage']);
const SINGLE = 1.45;

const floors = new WeakMap<Plan, Map<Door, ShutDoor>>();
const onWall = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
const cutOf = (d: Door): Cut | undefined => { const w = d.wall, t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz; return w.cuts.find((c) => c.kind !== 'window' && Math.abs((c.t0 + c.t1) / 2 - t) < 0.05); };
const hash = (x: number, z: number) => { let h = Math.imul(Math.round(x * 10), 73856093) ^ Math.imul(Math.round(z * 10), 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function pose(l: Hinge, k: number): [number, number, number] {
  const e = k * k * (3 - 2 * k), yaw = l.yaw + l.swing * e;
  return [l.x - (Math.cos(yaw) * l.len) / 2, l.z + (Math.sin(yaw) * l.len) / 2, yaw];
}
const tip = (l: Hinge, k = 1): XZ => { const yaw = l.yaw + l.swing * k; return [l.x - Math.cos(yaw) * l.len, l.z + Math.sin(yaw) * l.len]; };

export function owner(p: Plan, d: Door): PRoom | null {
  const A = p.rooms[d.a], B = p.rooms[d.b];
  if (!A || !B || [A, B].some((r) => NEVER.has(r.kind) || isGrand(r) || r.faces || r.src.home || branded(r)?.door === d)) return null;
  const unit = (r: PRoom) => r.src.unit ?? '';
  if (unit(A) !== unit(B)) { const r = unit(A) && !unit(B) ? A : unit(B) && !unit(A) ? B : null; return r ?? (A.area < B.area ? A : B); }
  if (unit(A)) return null;
  const a = PRIVATE.has(A.kind), b = PRIVATE.has(B.kind);
  if (!a && !b && between(A, B)) return A;
  if (a && b) return A.kind === B.kind ? null : A;
  const r = a ? A : b ? B : null;
  if (!r) return null;
  if (r.src.tenant && (r === A ? B : A).src.tenant !== r.src.tenant && !r.src.unit && isCirculation((r === A ? B : A).kind) && r.kind !== 'office' && !(SERVICE.has(r.kind) && hasFront(p, r))) return null;
  return r;
}

const SERVICE = new Set<Kind>(['restroom', 'bathroom', 'storage', 'mechanical', 'kitchen_pro']);
const hasFront = (p: Plan, r: PRoom) => p.rooms.some((o) => o !== r && o.src.tenant === r.src.tenant && !SERVICE.has(o.kind) && o.doors.some((d) => d.b < 0 || p.rooms[d.a === o.i ? d.b : d.a].src.tenant !== r.src.tenant));

const between = (A: PRoom, B: PRoom) => !!(A.src.tenant || B.src.tenant) && A.src.tenant !== B.src.tenant && !A.src.unit && !B.src.unit && !isCirculation(A.kind) && !isCirculation(B.kind);

export function shutDoors(p: Plan, stairs: Stair[] = []) {
  try { floors.set(p, choose(p, stairs)); } catch (err) { console.warn('[interiors] could not hang shut doors', err); }
}

function choose(p: Plan, stairs: Stair[]) {
  const out = new Map<Door, ShutDoor>(), byRoom = p.rooms.map((): Item[] => []);
  for (const it of p.items) if (it.y < 2 && it.h > 0.15) byRoom[it.room]?.push(it);
  const { route } = traffic(p), flights = new Set(stairs.map((s) => s.link.room));
  const landings = [...p.exits.flatMap((e) => (e.land ? [e.spot, e.land] : [e.spot])), ...p.links.map((l) => l.spot)];
  for (const d of p.doors) {
    const w = d.wall;
    if (swung.has(d)) continue;
    if (d.kind !== 'door' || d.b < 0 || d.gap || w.gap || w.left < 0 || w.right < 0 || (route.has(d) && !between(p.rooms[d.a], p.rooms[d.b]))) continue;
    const c = cutOf(d), r = c && owner(p, d);
    if (!c || !r || flights.has(r.i)) continue;
    const clear = c.t1 - c.t0 - 0.12, h = c.y1 - 0.08;
    if (clear < 0.7 || clear > 2.9 || h < 1.8 || h > 3.2) continue;
    if (landings.some((q) => Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) < 0.7)) continue;
    const sg = r.i === w.left ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg], pair = clear > SINGLE, len = pair ? clear / 2 - 0.004 : clear - 0.006;
    const near = byRoom[r.i].filter((it) => Math.hypot(it.x - d.at[0], it.z - d.at[1]) < clear + len + Math.max(it.w, it.d));
    const hinge = (dir: number): Hinge => {
      const [x, z] = onWall(w, dir < 0 ? c.t0 + 0.063 : c.t1 - 0.063, sg * 0.03);
      const ux = -w.dx * dir, uz = -w.dz * dir, yaw = Math.atan2(uz, -ux);
      const turn = Math.atan2(n[1], -n[0]) - yaw;
      return { x, z, len, h, yaw, swing: Math.atan2(Math.sin(turn), Math.cos(turn)) };
    };
    const hits = (l: Hinge) => {
      let k = 0;
      for (const s of [0.5, 1]) {
        const e = tip(l, s);
        for (const f of [0.4, 0.7, 1]) {
          const x = l.x + (e[0] - l.x) * f, z = l.z + (e[1] - l.z) * f;
          if (p.roomAt(x, z) !== r.i) { k += 2; continue; }
          for (const it of near) {
            const dx = x - it.x, dz = z - it.z, co = Math.cos(it.yaw), si = Math.sin(it.yaw);
            if (Math.abs(dx * co - dz * si) < it.w / 2 && Math.abs(dx * si + dz * co) < it.d / 2) { k++; break; }
          }
        }
      }
      return k;
    };
    const L = hinge(-1), R = hinge(1), hl = hits(L), hr = hits(R);
    const leaves = pair ? [L, R] : [hl !== hr ? (hl < hr ? L : R) : c.t0 <= w.len - c.t1 ? L : R];
    if ((pair ? Math.max(hl, hr) : Math.min(hl, hr)) > 2) continue;
    const [wx, wz] = p.frame.toWorld(d.at[0], d.at[1]), roll = hash(wx, wz + p.floor.level * 1000);
    const rest = (r.kind === 'dorm' || r.kind === 'office' || r.kind === 'bedroom') && roll < 0.125 ? 0.45 : 0;
    out.set(d, { d, cut: c, room: r.i, n, leaves, rest, through: route.has(d), open: rest, want: rest, hold: 0 });
  }
  return out;
}

export const shutDoor = (p: Plan, d: Door) => floors.get(p)?.get(d);
function rel(s: ShutDoor, x: number, z: number) {
  const dx = x - s.d.at[0], dz = z - s.d.at[1], across = dx * s.n[0] + dz * s.n[1], along = dx * s.n[1] - dz * s.n[0];
  return { across, along, gap: Math.hypot(Math.max(0, Math.abs(along) - s.d.w / 2), across) };
}

export interface Walker { x: number; z: number; vx: number; vz: number; fx: number; fz: number }

export function wants(s: ShutDoor, m: Walker) {
  const { across, along, gap } = rel(s, m.x, m.z);
  const far = s.through ? 1.6 : 1;
  if (gap > 2.6 * far) return false;
  if (gap < 0.55 * far + HALF) return true;
  const side = across >= 0 ? -1 : 1, toward = (m.vx * s.n[0] + m.vz * s.n[1]) * side, speed = Math.hypot(m.vx, m.vz);
  const lane = Math.abs(along) - s.d.w / 2;
  if (speed > 0.4) {
    if (toward < speed * 0.5) return false;
    const t = Math.abs(across) / toward, meet = along + (m.vx * s.n[1] - m.vz * s.n[0]) * t;
    return t < 0.9 * far + 0.5 / speed && Math.abs(meet) < s.d.w / 2 + 0.35;
  }
  return gap < 1.5 * far && lane < 0.3 && (m.fx * s.n[0] + m.fz * s.n[1]) * side > 0.6;
}

export function advance(s: ShutDoor, me: Walker, eye: XZ, others: Walker[], dt: number, snap = false) {
  let go = wants(s, me);
  if (!go && s.want === 1) {
    const a = rel(s, me.x, me.z), b = rel(s, eye[0], eye[1]);
    go = a.gap < 1.1 || b.gap < 0.7 || (a.across * b.across < 0 && Math.max(a.gap, b.gap) < 6 && Math.abs(a.along + ((b.along - a.along) * a.across) / (a.across - b.across)) < s.d.w / 2 + 0.3);
  }
  if (!go) for (const o of others) if (Math.abs(o.x - s.d.at[0]) < 3 && Math.abs(o.z - s.d.at[1]) < 3 && wants(s, o)) { go = true; break; }
  if (go) { s.want = 1; s.hold = 1.2; }
  else if (s.want === 1 && (snap || (s.hold -= dt) <= 0)) s.want = s.rest;
  if (s.open === s.want) return false;
  s.open = snap ? s.want : s.want > s.open ? Math.min(s.want, s.open + dt * 3.2) : Math.max(s.want, s.open - dt * 1.4);
  return true;
}
