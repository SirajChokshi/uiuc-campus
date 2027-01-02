

import { levelOff } from '../hillclimb/walkin-dh-seat2-hook.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { wakeMatrix } from '../../../core/matrices.ts';
import { RAPIER, refreshQueries, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { MenuItem } from '../../hud/api.ts';
import { levelStop } from '../climb/stack-label.ts';
import { beyondBank, prepareBeyond } from '../climb/stack-lift.ts';
import { gap, levelOf, roomIn, type HeroHop, type HeroLevel, type HeroRoom, type HeroSpec, type Place } from '../hero-spec.ts';
import { floorLabel } from '../plan.ts';
import { across, depth, floorMenu, MENU, rideTime, spot, TAKE } from './elevator-links.ts';

export { across, depth, spot };

export interface ElevatorStopSpec {
  shaft: string;
  level: number;
  at: XZ;
  y?: number;
  yaw: number;
  width: number; height: number;
  cabWidth: number; cabDepth: number;
  panels: string[];
}

export interface Stop {
  shaft: string; level: number; x: number; y: number; z: number; yaw: number;
  ox: number; oz: number; rx: number; rz: number;
  width: number; height: number; cabWidth: number; cabDepth: number; panels: string[];
}

const OPENS = 0.9, CLOSES = 1.1, LINGER = 1.5;
const CALL = 2.4;
const BANK = 4;
const CLEAR = 0.36;
const BODY = 0.3;
const PASS = 0.7, DOORWAY = 0.4;
const PATIENCE = 20, STUCK = 15;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const ease = (t: number) => t * t * (3 - 2 * t);
const nameOf = (s: Stop) => `elevator ${s.shaft} on level ${s.level}`;

export function readStops(raw: unknown, spec: Pick<HeroSpec, 'origin' | 'levels'>, warn: (m: string) => void = () => {}): Stop[] {
  const list = obj(raw).elevators, out: Stop[] = [], [X, Y, Z] = spec.origin;
  if (!Array.isArray(list)) return out;
  list.forEach((v, i) => {
    const o = obj(v), shaft = typeof o.shaft === 'string' ? o.shaft.trim() : fin(o.shaft) ? String(o.shaft) : '';
    const no = (why: string) => warn(`elevator stop ${i}${shaft ? ` (${shaft})` : ''}: ${why}`);
    const l = fin(o.level) ? spec.levels.find((q) => q.level === o.level) : undefined, at = o.at;
    const panels = (Array.isArray(o.panels) ? o.panels : []).filter((n): n is string => typeof n === 'string' && !!n);
    if (!shaft) return no('needs "shaft"');
    if (!l) return no('needs a known "level"');
    if (!Array.isArray(at) || at.length !== 2 || !at.every(fin)) return no('needs "at": [x, z]');
    if (!fin(o.yaw)) return no('needs "yaw"');
    const { width, height, cabWidth, cabDepth } = o;
    if (!fin(width) || width < 0.7 || width > 4) return no('"width" must be 0.7 to 4');
    if (!fin(height) || height < 1.9 || height > 5) return no('"height" must be 1.9 to 5');
    if (!fin(cabWidth) || cabWidth < 0.9 || cabWidth > 6) return no('"cabWidth" must be 0.9 to 6');
    if (!fin(cabDepth) || cabDepth < 1 || cabDepth > 6) return no('"cabDepth" must be 1 to 6');
    if (!panels.length || panels.length > 2 || new Set(panels).size < panels.length) return no('"panels" must name two door nodes');
    if (out.some((s) => s.shaft === shaft && s.level === l.level)) return no(`a second stop on level ${l.level}`);
    const [ox, oz] = yawForward(o.yaw);
    out.push({ shaft, level: l.level, x: at[0] + X, y: fin(o.y) ? o.y + Y + levelOff(spec.origin, l.level) : l.y, z: at[1] + Z, yaw: o.yaw, ox, oz, rx: -oz, rz: ox, width, height, cabWidth, cabDepth, panels });
  });
  return out;
}

const level = (s: Stop, y: number) => y > s.y - 0.8 && y < s.y + 1.5;
export const inCab = (s: Stop, p: V3) => {
  const d = depth(s, p.x, p.z);
  return level(s, p.y) && d > 0 && d < s.cabDepth + 0.3 && Math.abs(across(s, p.x, p.z)) < Math.max(s.cabWidth, s.width) / 2 + 0.3;
};


interface Panel { o: THREE.Object3D; rest: THREE.Vector3; slide: THREE.Vector3 }
interface Fitted { stops: Stop[]; doors: Map<string, Panel[]>; split: boolean }
const key = (s: Stop) => `${s.shaft}\n${s.level}`;
const fitted = new WeakMap<object, Fitted>();

const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const meshesOf = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; };

function extent(s: Stop, o: THREE.Object3D) {
  const p = new THREE.Vector3(), e = { a0: Infinity, a1: -Infinity, d0: Infinity, d1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const m of meshesOf(o)) {
    const P = m.geometry.attributes.position;
    if (!P || (m as THREE.InstancedMesh).isInstancedMesh) return null;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      const a = across(s, p.x, p.z), d = depth(s, p.x, p.z);
      e.a0 = Math.min(e.a0, a); e.a1 = Math.max(e.a1, a); e.d0 = Math.min(e.d0, d); e.d1 = Math.max(e.d1, d); e.y0 = Math.min(e.y0, p.y); e.y1 = Math.max(e.y1, p.y);
    }
  }
  const fits = e.a1 - e.a0 > 0.1 && e.a0 > -s.width / 2 - 0.5 && e.a1 < s.width / 2 + 0.5 && e.d0 > -0.6 && e.d1 < 0.6 && e.y0 < s.y + 0.6 && e.y1 > s.y + 1.2;
  return fits ? e : null;
}

function hang(s: Stop, root: THREE.Object3D, warn: (m: string) => void, split: boolean): Panel[] | null {
  const found = s.panels.map((n) => find(root, n));
  for (const o of found) if (o) {
    o.userData.static = false; o.matrixAutoUpdate = true; wakeMatrix(o);
    if (o.userData.shut) o.position.copy(o.userData.shut); else o.userData.shut = o.position.clone();
    o.updateMatrix(); o.updateMatrixWorld(true);
  }
  if (split && found.every((o) => !o)) return null;
  const got = found.map((o, i) => {
    const e = o?.parent && o !== root ? extent(s, o) : null;
    if (!e) warn(`${nameOf(s)}: ${o ? `${s.panels[i]} is not a closed panel in the doorway` : `no node ${s.panels[i]}`}`);
    return e && { o: o!, e, mid: (e.a0 + e.a1) / 2 };
  });
  if (got.some((g) => !g)) return null;
  const all = got.map((g) => g!).sort((m, n) => m.mid - n.mid);
  return all.map(({ o, e, mid }, i) => {
    const side = all.length === 2 ? (i ? 1 : -1) : mid < -0.05 ? -1 : 1;
    const by = side > 0 ? s.width / 2 - e.a0 : -s.width / 2 - e.a1;
    const inv = o.parent!.matrixWorld.clone().invert(), from = new THREE.Vector3(s.x, s.y, s.z), to = new THREE.Vector3(s.x + s.rx * by, s.y, s.z + s.rz * by);
    return { o, rest: o.position.clone(), slide: to.applyMatrix4(inv).sub(from.applyMatrix4(inv)) };
  });
}

export function unblock(stops: Stop[], v: Float32Array, idx: Uint32Array) {
  if (!idx.length) return idx;
  const out = new Uint32Array(idx.length);
  let n = 0;
  const within = (s: Stop, k: number) => v[k + 1] > s.y - 0.1 && v[k + 1] < s.y + s.height + 0.15 && Math.abs(across(s, v[k], v[k + 2])) < s.width / 2 + 0.06 && Math.abs(depth(s, v[k], v[k + 2])) < 0.2;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    let drop = false;
    for (const s of stops) {
      if (Math.abs(v[a] - s.x) > 3 || Math.abs(v[a + 2] - s.z) > 3) continue;
      if (Math.max(v[a + 1], v[b + 1], v[c + 1]) > s.y + 0.3 && within(s, a) && within(s, b) && within(s, c)) { drop = true; break; }
    }
    if (!drop) { out[n++] = idx[t]; out[n++] = idx[t + 1]; out[n++] = idx[t + 2]; }
  }
  return n === idx.length || !n ? idx : out.slice(0, n);
}

export function fitElevators(e: { id: string; extra?: Record<string, unknown> }, spec: Pick<HeroSpec, 'origin' | 'levels'>, group: THREE.Object3D,
  mesh: { v: Float32Array; i: Uint32Array }, walls: THREE.Mesh[], made: { dispose(): void }[], split = false) {
  if (!Array.isArray(obj(e.extra?.interior).elevators)) return;
  const warn = (m: string) => console.warn(`[interiors] ${e.id}: ${m}`);
  let F = fitted.get(spec.levels);
  if (!F) fitted.set(spec.levels, (F = { stops: readStops(e.extra?.interior, spec, warn), doors: new Map(), split }));
  if (!F.stops.length) return;
  group.updateMatrixWorld(true);
  const doors = F.doors, moving = new Set<THREE.Mesh>();
  for (const s of F.stops) {
    const P = hang(s, group, warn, split);
    if (!P) continue;
    doors.set(key(s), P);
    made.push({ dispose: () => { if (doors.get(key(s)) === P) doors.delete(key(s)); } });
    for (const { o } of P) for (const m of meshesOf(o)) { moving.add(m); m.castShadow = false; }
  }
  mesh.i = unblock(F.stops, mesh.v, mesh.i);
  if (moving.size) { const still = walls.filter((m) => !moving.has(m)); walls.length = 0; for (const m of still) walls.push(m); }
}


const DOWN = { x: 0, y: -1, z: 0 }, ID = { x: 0, y: 0, z: 0, w: 1 };

class Ground {
  private cols: readonly RAPIER.Collider[];
  private shape = new RAPIER.Capsule(0.56, 0.26);
  constructor(cols: readonly RAPIER.Collider[]) { this.cols = cols; }
  floor(x: number, y: number, z: number) {
    const ray = new RAPIER.Ray({ x, y: y + 0.5, z }, DOWN);
    let best = -1;
    for (const c of this.cols) { const d = c.castRay(ray, 1, true); if (d >= 0 && (best < 0 || d < best)) best = d; }
    return best < 0 ? undefined : y + 0.5 - best;
  }
  stand(s: Stop, a: number, d: number) {
    const [x, z] = spot(s, a, d), f = this.floor(x, s.y, z);
    if (f === undefined) return undefined;
    const at = { x, y: f + 0.99, z };
    return this.cols.some((c) => c.intersectsShape(this.shape, at, ID)) ? undefined : f;
  }
  walled(s: Stop, a0: number, d0: number, a1: number, d1: number) {
    const [x, z] = spot(s, a0, d0), [u, v] = spot(s, a1, d1), n = Math.hypot(u - x, v - z);
    const ray = new RAPIER.Ray({ x, y: s.y + 1.2, z }, { x: (u - x) / n, y: 0, z: (v - z) / n });
    return this.cols.some((c) => c.castRay(ray, n, true) >= 0);
  }
  way(s: Stop, a0: number, d0: number, a1: number, d1: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(a1 - a0, d1 - d0) / 0.2));
    for (let i = 0; i <= n; i++) if (this.stand(s, a0 + ((a1 - a0) * i) / n, d0 + ((d1 - d0) * i) / n) === undefined) return false;
    return true;
  }
}


export interface ElevatorHost {
  ctx: Ctx; spec: HeroSpec;
  colliders: readonly RAPIER.Collider[];
  on(): boolean;
  move(p: Place): Promise<void>;
  arrived(p: Place): void;
  fade(h: HeroHop): void;
  ahead?(level: number, at?: [number, number]): Promise<() => void>;
  holds?(level: number, at?: [number, number]): boolean;
  solid?: boolean;
  tag?: string;
  menu?(title: string, items: MenuItem[]): void;
  item?(level: number): Partial<MenuItem>;
  hold?(): () => void;
}

class Cab {
  readonly s: Stop;
  open = 0;
  want = false;
  linger = 0;
  home: number;
  broken = false;
  bar: RAPIER.Collider | null = null;
  gate: RAPIER.Collider | null = null;
  gated = false;
  private posed: Panel[] | undefined;
  private shown = -1;
  constructor(s: Stop, home: number) { this.s = s; this.home = home; }
  pose(P: Panel[] | undefined) {
    if (!P || (P === this.posed && this.shown === this.open)) return;
    this.posed = P; this.shown = this.open;
    const k = ease(this.open);
    for (const q of P) {
      q.o.matrixAutoUpdate = true; wakeMatrix(q.o);
      q.o.position.copy(q.rest).addScaledVector(q.slide, k);
      q.o.updateMatrix(); q.o.updateMatrixWorld(true);
    }
  }
}

type Phase = 'closing' | 'riding' | 'moving' | 'arrived';
interface Ride { from: Cab; to: Cab; phase: Phase; t: number; loaded: boolean; failed: boolean; done?: () => void; at?: Place; rung?: boolean; free?: () => void }
export interface Choice { level: number; cab?: Cab; hop?: HeroHop; label?: string }

const stem = (id: string) => id.replace(/[\W_]*(m|n|-)?\d+$/, '');
const running = new WeakMap<object, Elevators>();

export class Elevators {
  readonly cabs: Cab[] = [];
  readonly taken = new Set<HeroHop>();
  ride: Ride | null = null;
  private H: ElevatorHost; private F: Fitted; private G: Ground;
  private links = new Map<Cab, HeroHop[]>();
  private off: (() => void)[] = [];
  private lone = new Set<Cab>();
  private fresh = true; private over = false;
  private last = { x: 0, y: 0, z: 0 };

  constructor(H: ElevatorHost, F: Fitted) {
    this.H = H; this.F = F; this.G = new Ground(H.colliders);
    for (const s of F.stops) {
      if (!F.split && !F.doors.has(key(s))) continue;
      const home = this.survey(s);
      if (home === null) { this.warn(`${nameOf(s)}: needs a clear doorway into a cab closed by walls behind "at"`); continue; }
      this.cabs.push(new Cab(s, home));
    }
    for (const c of this.cabs) this.links.set(c, this.gather(c));
    for (let i = this.cabs.length - 1; i >= 0; i--) if (!this.choices(this.cabs[i]).length) {
      if (H.spec.partial) { this.lone.add(this.cabs[i]); continue; }
      this.warn(`${nameOf(this.cabs[i].s)}: leads nowhere`); this.cabs.splice(i, 1);
    }
    if (H.solid) {
      for (const c of this.cabs) {
        const s = c.s;
        c.gate = H.ctx.physics.addBox({ x: s.x, y: s.y + s.height / 2, z: s.z }, { x: s.width + 0.1, y: s.height, z: 0.1 }, s.yaw, { kind: this.H.tag ?? 'interior', id: H.spec.b.id, ref: H.spec.b.id });
        c.gated = true;
      }
      refreshQueries(H.ctx.physics);
    }
    for (const c of this.cabs) {
      for (const h of H.spec.hops) if (this.near(c.s, h)) this.taken.add(h);
      const s = c.s, [x, z] = spot(s, 0, c.home);
      this.off.push(H.ctx.interactions.add({
        label: TAKE, at: { x, y: s.y, z }, radius: Math.max(3, s.cabWidth, s.cabDepth) + 0.5, reach: false, priority: 2,
        enabled: () => this.offers(c), run: () => this.ask(c),
      }));
    }
  }

  private warn(m: string) { console.warn(`[interiors] ${this.H.spec.id}: ${m}`); }
  private get me() { return this.H.ctx.services.player; }
  private panels(c: Cab) { return this.F.doors.get(key(c.s)); }

  private survey(s: Stop) {
    const m = s.cabDepth / 2, w = s.cabWidth / 2 + 0.6;
    if (!this.G.walled(s, 0, m, 0, s.cabDepth + 0.6) || !this.G.walled(s, 0, m, w, m) || !this.G.walled(s, 0, m, -w, m)) return null;
    for (const d of [s.cabDepth / 2, s.cabDepth * 0.4, s.cabDepth * 0.6, 0.6]) {
      const k = clamp(d, CLEAR + 0.05, Math.max(CLEAR + 0.05, s.cabDepth - BODY));
      if (this.G.way(s, 0, -0.6, 0, k)) return k;
    }
    return null;
  }

  private near(s: Stop, h: HeroHop) { return h.kind === 'elevator' && h.at.level === s.level && h.to.level !== s.level && gap(h.at.at, [s.x, s.z]) < BANK; }

  private gather(c: Cab) {
    const hops = this.H.spec.hops.filter((h) => h.kind === 'elevator'), mates = this.F.stops.filter((s) => s.shaft === c.s.shaft);
    const own = hops.filter((h) => this.near(c.s, h)), bank = hops.filter((h) => mates.some((s) => this.near(s, h)));
    const seeds = [...own, ...bank];
    const same = (o: HeroHop) => seeds.some((h) => gap(o.at.at, h.at.at) < 3 || (stem(o.id) === stem(h.id) && gap(o.at.at, h.at.at) < 10));
    return [...new Set([...own, ...bank, ...hops.filter(same)])];
  }

  passing(shaft: string) {
    const r = this.ride;
    if (!r || r.from.s.shaft !== shaft) return null;
    const a = r.from.s.level, b = r.to.s.level, way = this.H.spec.levels.map((l) => l.level).filter((l) => (l - a) * (l - b) <= 0).sort((u, v) => (u - v) * Math.sign(b - a));
    const k = r.phase === 'closing' ? 0 : r.phase === 'riding' ? Math.min(1, r.t / rideTime(a, b)) : 1;
    return { at: way[Math.round(k * (way.length - 1))] ?? a, to: b };
  }
  blocks(c: Cab) { return !!c.bar || c.gated; }

  choices(c: Cab): Choice[] {
    const out = new Map<number, Choice>();
    for (const o of this.cabs) if (o !== c && o.s.shaft === c.s.shaft) out.set(o.s.level, { level: o.s.level, cab: o });
    for (const h of this.links.get(c) ?? []) {
      const had = out.get(h.to.level);
      if (h.to.level === c.s.level) continue;
      if (!had || (had.hop?.leave && !h.leave)) out.set(h.to.level, { level: h.to.level, hop: h });
    }
    for (const o of beyondBank(this.H.spec, c.s.level, [c.s.x, c.s.z])) if (!out.has(o.level)) out.set(o.level, { level: o.level, hop: o.ride, label: o.label });
    return [...out.values()].sort((a, b) => b.level - a.level);
  }

  private offers(c: Cab) {
    if (this.ride || this.over || !this.H.on()) return false;
    const p = this.me.position, s = c.s;
    const inside = c.broken ? level(s, p.y) && Math.hypot(p.x - s.x, p.z - s.z) < 2 : inCab(s, p) && depth(s, p.x, p.z) >= CLEAR && !!this.panels(c);
    if (inside && this.lone.has(c)) { if (!this.choices(c).length) return false; this.lone.delete(c); }
    return inside;
  }

  private label(n: number) { return floorLabel(levelOf(this.H.spec, n)?.floor ?? ({ level: n } as HeroLevel['floor'])); }

  ask(c: Cab) {
    if (!this.offers(c)) return;
    const list = this.choices(c), hud = this.H.ctx.services.hud;
    if (!hud?.menu && !this.H.menu) { if (list[0]) this.choose(c, list[0]); return; }
    const lines = list.map((q) => ({ level: q.level, item: { label: q.label ?? (q.hop?.leave && this.H.spec.partial ? levelStop(this.H.spec, q.hop) : this.label(q.level)), run: () => this.choose(c, q), ...this.H.item?.(q.level) } as MenuItem }));
    const items = floorMenu(c.s.level, this.label(c.s.level), lines);
    if (this.H.menu) this.H.menu(MENU, items); else hud.menu(MENU, items);
  }

  choose(c: Cab, q: Choice) {
    if (!this.offers(c)) return;
    if (!q.cab) { if (q.hop) this.H.fade(q.hop); return; }
    if (c.broken || q.cab.broken) { this.H.fade(this.plain(c, q.cab)); return; }
    const r: Ride = (this.ride = { from: c, to: q.cab, phase: 'closing', t: 0, loaded: !this.H.ahead, failed: false });
    this.H.ahead?.(q.cab.s.level, [q.cab.s.x, q.cab.s.z]).then((done) => { if (this.ride === r) { r.done = done; r.loaded = true; } else done(); }, (err) => { this.warn(`${err}`); r.failed = true; });
    try { r.free = this.H.hold?.(); if (!this.H.solid) this.shut(c); } catch (err) { this.warn(`${err}`); this.end(); }
  }

  private plain(c: Cab, to: Cab): HeroHop {
    const had = this.links.get(c)?.find((h) => !h.leave && h.to.level === to.s.level);
    if (had) return had;
    const s = to.s;
    return { id: `elevator:${s.shaft}`, kind: 'elevator', label: '', leave: false, exact: true, at: { at: [c.s.x, c.s.z], y: c.s.y, yaw: c.s.yaw, level: c.s.level }, to: { at: spot(s, 0, -0.8), y: s.y, yaw: s.yaw, level: s.level } };
  }

  private sound(name: string, c: Cab, volume = 1) { this.H.ctx.services.audio?.play(name, { at: { x: c.s.x, y: c.s.y + 1.2, z: c.s.z }, volume }); }

  private shut(c: Cab) {
    const s = c.s, ph = this.H.ctx.physics, [x, z] = spot(s, 0, -0.05), id = this.H.spec.b.id;
    c.bar ??= ph.addBox({ x, y: s.y + s.height / 2, z }, { x: s.width + 0.2, y: s.height, z: 0.1 }, s.yaw, { kind: this.H.tag ?? 'interior', id, ref: id });
    refreshQueries(ph);
    if (c.want && c.open > 0) this.sound('elevator_door', c, 0.7);
    c.want = false;
  }
  private free(c: Cab) {
    if (!c.bar) return;
    this.H.ctx.physics.remove(c.bar); c.bar = null;
    refreshQueries(this.H.ctx.physics);
  }
  private end() {
    const r = this.ride;
    if (!r) return;
    this.ride = null;
    this.free(r.from); this.free(r.to);
    r.free?.();
    if (this.H.solid) this.fresh = true;
    r.done?.();
  }

  landing(from: Cab, to: Cab, p: V3, yaw: number): Place | null {
    const s = to.s, side = Math.max(0, s.cabWidth / 2 - BODY), a = clamp(across(from.s, p.x, p.z), -side, side), d = clamp(depth(from.s, p.x, p.z), CLEAR, Math.max(CLEAR, s.cabDepth - BODY));
    for (const k of [0, 0.15, 0.3, 0.5, 0.75, 1]) {
      const A = a * (1 - k), D = d + (to.home - d) * k, f = this.G.stand(s, A, D);
      if (f !== undefined && this.G.way(s, A, D, 0, to.home)) return { at: spot(s, A, D), y: f, yaw: wrapAngle(yaw + s.yaw - from.s.yaw), level: s.level };
    }
    return null;
  }

  private go(r: Ride) {
    const { from, to } = r, me = this.me;
    if (!this.panels(to)) { to.broken = true; this.warn(`${nameOf(to.s)}: its doors did not load`); }
    const at = to.broken ? null : this.landing(from, to, me.position, me.yaw);
    if (!at) { this.end(); this.H.fade(this.plain(from, to)); return; }
    r.phase = 'moving'; r.t = 0; r.at = at;
    to.open = 0; to.pose(this.panels(to)); this.shut(to);
    const move = () => this.H.move(at), turn = wrapAngle(to.s.yaw - from.s.yaw);
    const trip = me.carryView ? me.carryView(turn, move, () => { if (this.ride === r) this.H.arrived(at); }) : move();
    const landed = () => {
      if (this.ride !== r) return;
      r.done?.(); r.done = undefined;
      this.free(from);
      if (!inCab(to.s, me.position)) { this.end(); return; }
      r.phase = 'arrived'; r.t = 0;
      me.cameraAccent?.({ up: -0.02, seconds: 0.5 });
    };
    trip.then(landed, (err) => { this.warn(`${err}`); landed(); });
  }

  private step(r: Ride, dt: number, p: V3) {
    const { from, to } = r, me = this.me;
    r.t += dt;
    const next = (phase: Phase) => { r.phase = phase; r.t = 0; };
    if (me.dead) return this.end();
    if (r.phase === 'moving') { if (r.t > STUCK) this.end(); return; }
    if (r.phase === 'arrived') {
      if (!inCab(to.s, p)) return this.end();
      if (!r.rung && r.t > 0.25) { r.rung = true; this.H.ctx.services.audio?.play('elevator_ding'); }
      if (r.t > 0.55) { this.end(); if (this.H.solid) this.fresh = false; to.want = true; to.linger = LINGER; }
      return;
    }
    if (!inCab(from.s, p)) return this.end();
    if (r.failed || r.t > PATIENCE) { this.end(); this.H.ctx.services.hud?.toast?.("The elevator isn't moving."); return; }
    if (r.phase === 'closing') {
      if (this.H.solid && this.H.ctx.camera && !me.cameraShotActive && depth(from.s, this.H.ctx.camera.position.x, this.H.ctx.camera.position.z) < 0 && r.t < 1) { from.want = true; return; }
      if (this.H.solid && !from.bar) this.shut(from);
      if (from.open <= 0) { next('riding'); me.cameraAccent?.({ up: 0.02 * Math.sign(to.s.y - from.s.y), seconds: 0.6 }); }
      return;
    }
    const lens = this.H.ctx.camera?.position;
    const inside = !lens || me.cameraShotActive || depth(from.s, lens.x, lens.z) > -0.05 || r.t > 4;
    if (r.loaded && r.t >= rideTime(from.s.level, to.s.level) && inside && me.grounded !== false) this.go(r);
  }

  update(dt: number, p: V3) {
    if (this.over) return;
    try {
      if (!this.ride && Math.hypot(p.x - this.last.x, p.y - this.last.y, p.z - this.last.z) > 1.5) this.fresh = true;
      this.last.x = p.x; this.last.y = p.y; this.last.z = p.z;
      if (this.ride) this.step(this.ride, dt, p);
      const r = this.ride;
      for (const c of this.cabs) {
        const s = c.s, P = this.panels(c), held = !!r && (r.from === c || (r.to === c && (r.phase === 'moving' || r.phase === 'arrived')));
        if (!held) {
          const d = depth(s, p.x, p.z), a = Math.abs(across(s, p.x, p.z)), far = Math.hypot(Math.max(0, a - s.width / 2), Math.max(0, -d));
          const here = level(s, p.y), inside = inCab(s, p);
          if (this.F.split && !P && here && !c.broken && this.H.holds?.(s.level, [s.x, s.z])) { c.broken = true; this.warn(`${nameOf(s)}: its doors did not load`); }
          const calls = inside || (here && d > -CALL - 0.5 && far < CALL + (c.want ? 0.5 : 0));
          if (calls) {
            if (!c.want && !this.fresh && P) this.sound('elevator_door', c, 0.6);
            c.want = true; c.linger = LINGER;
          } else if (c.want && (this.fresh || (c.linger -= dt) <= 0)) c.want = false;
        }
        if (this.fresh) c.open = c.want ? 1 : 0;
        else if (c.want) c.open = Math.min(1, Math.max(c.open + dt / OPENS, this.hurry(c, p)));
        else c.open = Math.max(0, c.open - dt / CLOSES);
        if (c.gate && !held && this.inWay(c, p) && c.open < 1) { c.want = true; c.linger = LINGER; c.open = Math.max(c.open, 0.5); }
        c.pose(P);
        this.bar(c, p);
      }
      this.fresh = false;
    } catch (err) {
      this.warn(`${err}`);
      this.end();
      if (this.H.solid) for (const c of this.cabs) if (inCab(c.s, p) || this.inWay(c, p)) {
        c.open = 1; c.want = true; c.linger = LINGER;
        try { c.pose(this.panels(c)); } catch {   }
        this.bar(c, p);
      }
    }
  }

  private inWay(c: Cab, p: V3) {
    const s = c.s;
    return level(s, p.y) && Math.abs(depth(s, p.x, p.z)) < DOORWAY && Math.abs(across(s, p.x, p.z)) < s.width / 2 + BODY;
  }
  private bar(c: Cab, p: V3) {
    if (!c.gate) return;
    const on = c.open < PASS && !this.inWay(c, p) && !(c.want && inCab(c.s, p) && c.open >= 0.5);
    if (on === c.gated) return;
    c.gated = on; c.gate.setEnabled(on);
    refreshQueries(this.H.ctx.physics);
  }

  private hurry(c: Cab, p: V3) {
    const s = c.s, d = depth(s, p.x, p.z);
    if (!level(s, p.y) || d > 0.1 || Math.abs(across(s, p.x, p.z)) > s.width / 2 + 0.2) return 0;
    return clamp((d + 1.2) / 0.9, 0, 1);
  }

  room(l: HeroLevel, x: number, z: number): HeroRoom | null {
    for (const { s } of this.cabs) {
      if (s.level !== l.level || !inCab(s, { x, y: s.y, z })) continue;
      for (const d of [0.2, -0.4, -0.8, -1.2]) { const r = roomIn(l, ...spot(s, 0, d), s.y); if (r) return r; }
    }
    return null;
  }

  dispose() {
    this.end(); this.over = true;
    for (const f of this.off) f();
    for (const c of this.cabs) {
      c.open = 0; c.want = false; this.free(c); c.pose(this.panels(c));
      if (c.gate) { this.H.ctx.physics.remove(c.gate); c.gate = null; c.gated = false; }
    }
    if (this.H.solid) refreshQueries(this.H.ctx.physics);
    if (running.get(this.H.spec.levels) === this) running.delete(this.H.spec.levels);
  }
}

export function startElevators(H: ElevatorHost, done: Set<HeroHop>): (() => void) | null {
  const F = fitted.get(H.spec.levels);
  if (!F?.stops.length) return null;
  running.get(H.spec.levels)?.dispose();
  if (H.spec.partial) prepareBeyond(H.spec);
  const E = new Elevators(H, F);
  if (!E.cabs.length) return null;
  running.set(H.spec.levels, E);
  for (const h of E.taken) done.add(h);
  return () => E.dispose();
}
export const elevatorsOf = (spec: Pick<HeroSpec, 'levels'>) => running.get(spec.levels) ?? null;
export function runElevators(spec: Pick<HeroSpec, 'levels'>, dt: number, p: V3) { running.get(spec.levels)?.update(dt, p); }
export const cabRoom = (spec: Pick<HeroSpec, 'levels'>, l: HeroLevel, x: number, z: number) => running.get(spec.levels)?.room(l, x, z) ?? null;
export const cabsOf = (spec: Pick<HeroSpec, 'levels'>): readonly Stop[] => fitted.get(spec.levels)?.stops ?? [];
