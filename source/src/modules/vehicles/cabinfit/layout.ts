import * as THREE from 'three';
import type { SteeringWheel } from '../../characters/api.ts';
import type { AssetEntry } from '../../../core/assets.ts';
import type { VehicleKind } from '../api.ts';
import { Body } from '../body.ts';
import { carLook } from '../cars.ts';
import { cabShell } from '../heavy.ts';
import { at, RIG, type P3, type Rig } from '../mesh.ts';
import { SPECS } from '../specs.ts';
import { helmRig } from './helm.ts';
import type { SeatSpot } from './measure.ts';

export interface Layout {
  seats: SeatSpot[];
  eye?: P3;
  wheel?: SteeringWheel;
  rim?: boolean;
  common?: boolean;
}

const HIP = 0.03;
const isP3 = (a: unknown): a is P3 => Array.isArray(a) && a.length === 3 && a.every((n) => typeof n === 'number' && Number.isFinite(n));
const posOf = (a: unknown): P3 | undefined => (isP3(a) ? a : isP3((a as { position?: unknown })?.position) ? (a as { position: P3 }).position : undefined);
const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()).toArray() as P3;

const guessed = ([x, y, z]: P3, flat = false): SteeringWheel => ({ at: [x, y + 0.4, z - 0.45], axis: flat ? [0, 0.79, 0.61] : [0, 0.39, 0.92], r: flat ? 0.22 : 0.185 });

function ordered(driver: SeatSpot, rest: SeatSpot[]): SeatSpot[] {
  const kerb = driver.at[0] > 0.05 ? -1 : 1, ahead = (s: SeatSpot) => (Math.abs(Math.sin(s.yaw)) < 0.5 && Math.cos(s.yaw) > 0 ? 0 : 1);
  const beside = (s: SeatSpot) => (s.row !== undefined ? Math.min(1, s.row) : Math.abs(s.at[2] - driver.at[2]) < 0.3 && !ahead(s) ? 0 : 1);
  return [driver, ...rest.sort((a, b) => beside(a) - beside(b) || ahead(a) - ahead(b) || (Math.abs(a.at[2] - b.at[2]) > 0.25 ? a.at[2] - b.at[2] : (b.at[0] - a.at[0]) * kerb))];
}

function implied(d: P3, rear: number, cab: boolean): SeatSpot[] {
  if (Math.abs(d[0]) < 0.2) return [];
  const out: SeatSpot[] = [{ at: [-d[0], d[1], d[2]], yaw: 0, driver: false }];
  const z = d[2] + 0.85;
  if (cab && z < rear - 0.1) out.push({ at: [-d[0], d[1], z], yaw: 0, driver: false }, { at: [d[0], d[1], z], yaw: 0, driver: false });
  return out;
}

function numbered(l: SeatSpot[]): SeatSpot[] {
  const [d, ...rest] = l, order = [...rest].sort((a, b) => (Math.abs(a.at[2] - b.at[2]) > 0.25 ? a.at[2] - b.at[2] : a.at[0] - b.at[0]));
  return l.map((s): SeatSpot => ({ ...s, name: s === d ? 'driver' : order.indexOf(s) }));
}

export function builtInLayout(k: VehicleKind): Layout {
  const s = SPECS[k], [x, y, z] = s.seat, driver: SeatSpot = { at: [x, y - HIP, z], yaw: 0, driver: true };
  const spot = (a: number, c: number): SeatSpot => ({ at: [a, y - HIP, c], yaw: 0, driver: false });
  if (k === 'bus') return { seats: numbered([driver]), wheel: guessed(driver.at, true) };
  if (k === 'firetruck') {
    const up = 1.62, o = (a: number, c: number, d = false): SeatSpot => ({ at: [a, up, c], yaw: 0, driver: d }), back = -1.5 - 0.6;
    return { seats: numbered([o(x, z, true), o(-x, z), o(-x, back), o(x, back)]), wheel: { at: [x, up + 0.3, z - 0.4], axis: [0, 0.78, 0.62], r: 0.22 } };
  }
  const look = carLook(k);
  let belt: number, rest: SeatSpot[];
  if (look?.shell.cab) {
    const c = look.shell.cab; belt = new Body(look.shell).top(z);
    const more: SeatSpot[] = [spot(-x, z)];
    for (let i = 1; i < (look.rows ?? 2); i++) {
      const r = Math.min(z + 0.85 * i, c.z3 - 0.5);
      if (r - z > 0.5) more.push(spot(-0.38, r), spot(0.38, r));
    }
    rest = more;
  } else {
    const { body, mid } = cabShell(k);
    belt = body.top(z - mid);
    rest = [spot(-x, z)];
  }
  const axis = new THREE.Vector3(1, 0, 0).transformDirection(at(0, 0, 0, 0, Math.PI / 2, 0).multiply(at(0, 0, 0, 0, 0, -0.4)));
  if (axis.z < 0) axis.negate();
  return { seats: numbered(ordered(driver, rest)), wheel: { at: [x, belt - 0.02, z - 0.42], axis: axis.toArray() as P3, r: 0.172 }, rim: true };
}

export function rimOf(steer: THREE.Object3D, fallback: P3): SteeringWheel | null {
  steer.updateWorldMatrix(true, true);
  const pts: THREE.Vector3[] = [];
  steer.traverse((o) => {
    const g = (o as THREE.Mesh).geometry, P = g?.attributes.position;
    if (!(o as THREE.Mesh).isMesh || !P) return;
    const n = Math.max(1, Math.floor(P.count / 1500));
    for (let i = 0; i < P.count; i += n) pts.push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld));
  });
  if (pts.length < 12) return null;
  const o = steer.getWorldPosition(new THREE.Vector3());
  for (const p of pts) p.sub(o);
  let x0 = Infinity, x1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); }
  const mx = (x0 + x1) / 2, hw = (x1 - x0) / 2;
  if (hw < 0.08 || hw > 0.35) return null;
  const rim = pts.filter((p) => Math.abs(p.x - mx) > hw * 0.72);
  const mean = rim.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(rim.length);
  let yy = 0, yz = 0, zz = 0;
  for (const p of rim) { const a = p.y - mean.y, b = p.z - mean.z; yy += a * a; yz += a * b; zz += b * b; }
  const th = 0.5 * Math.atan2(2 * yz, yy - zz), spread = Math.hypot(yy - zz, 2 * yz) / Math.max(yy + zz, 1e-9);
  const axis = spread > 0.6 ? new THREE.Vector3(0, -Math.sin(th), Math.cos(th)) : new THREE.Vector3(...fallback);
  if (axis.z < 0) axis.negate();
  if (axis.y < 0.05) axis.set(0, Math.max(Math.abs(axis.y), 0.25), Math.abs(axis.z)).normalize();
  axis.normalize();
  const up = new THREE.Vector3(0, axis.z, -axis.y);
  let u0 = Infinity, u1 = -Infinity;
  for (const p of pts) { if (Math.abs(p.dot(axis) - mean.dot(axis)) > 0.08) continue; const u = p.dot(up); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
  const uh = (u1 - u0) / 2, centre = new THREE.Vector3(mx, 0, 0).addScaledVector(axis, mean.dot(axis)).addScaledVector(up, Math.abs(uh - hw) < 0.05 ? (u0 + u1) / 2 : mean.dot(up));
  const r = Math.min(0.28, Math.max(0.12, (Math.abs(uh - hw) < 0.05 ? (hw + uh) / 2 : hw) - 0.016));
  return { at: centre.add(o).toArray() as P3, axis: axis.toArray() as P3, r };
}

const NAMED = /^anchor_(seat|passenger)(_|$)/;

export function assetLayout(e: AssetEntry, scene: THREE.Object3D, kind: VehicleKind, surface: P3, named: boolean, down: number, rear: number): Layout {
  const x = e.extra ?? {}, driver: SeatSpot = { at: [surface[0], surface[1], surface[2]], yaw: 0, driver: true, name: 'driver' };
  const anchors = (x.anchors && typeof x.anchors === 'object' ? x.anchors : {}) as Record<string, unknown>;
  const pivots = (x.pivots && typeof x.pivots === 'object' ? x.pivots : {}) as Record<string, unknown>;
  const found = new Map<string, { at: P3; yaw: number }>();
  const node = (n: string) => { const o = scene.getObjectByName(n); return o ? world(o) : posOf(anchors[n]) ?? posOf(pivots[n]); };
  const dir = new THREE.Vector3(), qn = new THREE.Quaternion();
  scene.traverse((o) => {
    if (!NAMED.test(o.name) || found.has(o.name)) return;
    dir.set(0, 0, -1).applyQuaternion(o.getWorldQuaternion(qn));
    const yaw = dir.y * dir.y < 0.5 ? Math.round(Math.atan2(-dir.x, -dir.z) / (Math.PI / 2)) * (Math.PI / 2) : 0;
    found.set(o.name, { at: world(o), yaw });
  });
  for (const n of Object.keys(anchors)) {
    const p = NAMED.test(n) && !found.has(n) ? posOf(anchors[n]) : undefined, yaw = (anchors[n] as { yaw?: unknown })?.yaw;
    if (p) found.set(n, { at: p, yaw: typeof yaw === 'number' && Number.isFinite(yaw) ? yaw : 0 });
  }
  const first = typeof x.passenger_anchor === 'string' ? x.passenger_anchor : '';
  const key = (n: string) => (n === first ? -1 : parseInt(n.replace(/^\D+/, ''), 10) || 0);
  const names = [...found.keys()].filter((n) => !/driver/.test(n)).sort((a, b) => key(a) - key(b));
  const table = x.seats && typeof x.seats === 'object' && !Array.isArray(x.seats) ? x.seats as Record<string, { door?: unknown; exit?: unknown; row?: unknown } | null> : null;
  const told = (s: SeatSpot, n: string) => {
    const t = table?.[n];
    if (!t || typeof t !== 'object') return s;
    if (typeof t.row === 'number' && Number.isInteger(t.row) && t.row >= 0) s.row = t.row;
    const door = typeof t.door === 'string' ? /^door_([fr])([lr])$/.exec(t.door) : null;
    let exit = typeof t.exit === 'string' ? node(t.exit) : undefined;
    if (door && !exit) {
      const front = door[1] === 'f', left = door[2] === 'l', way = (left ? -1 : 1) * (Math.abs(surface[0]) + 0.95);
      exit = node(front ? (left ? 'anchor_exit' : 'anchor_exit_r') : `anchor_exit_r${door[2]}`);
      const off = (s.row ?? 0) > (front ? 0 : 1) || way * s.at[0] < 0;
      if (!exit && off) { const hinge = node(door[0]); exit = [way, 0, front ? surface[2] : hinge ? hinge[2] + 0.6 : surface[2] + 0.85]; }
    }
    if (exit && Math.abs(exit[0]) > 0.5) s.exit = exit;
    return s;
  };
  told(driver, 'anchor_seat_driver');
  const rest: SeatSpot[] = [], taken = new Set<number>();
  const strict = !!table && !!x.cabin_spec && names.some((n) => table[n]);
  for (const n of names) {
    if (strict && !table?.[n]) continue;
    const f = found.get(n)!, p: P3 = [f.at[0], f.at[1] - down, f.at[2]];
    if ([driver, ...rest].some((s) => Math.hypot(s.at[0] - p[0], s.at[2] - p[2]) < 0.25 && Math.abs(s.at[1] - p[1]) < 0.5)) continue;
    let name = parseInt(n.replace(/^\D+/, ''), 10);
    if (!Number.isFinite(name)) name = rest.length;
    while (taken.has(name)) name++;
    taken.add(name);
    rest.push(told({ at: p, yaw: kind === 'bus' ? f.yaw : 0, driver: false, name }, n));
  }
  const count = typeof x.seats === 'number' ? x.seats : 0;
  const alone = named && (!!table || count === 1 || (count <= 1 && Array.isArray(x.nodes)) || 'passenger_anchor' in x);
  const seats = names.length || alone ? rest : implied(driver.at, rear, ['sedan', 'hatchback', 'suv', 'taxi', 'police'].includes(kind));
  const sorted = kind === 'bus' ? [driver, ...seats.filter((s) => s.yaw === 0), ...seats.filter((s) => s.yaw !== 0)] : ordered(driver, seats), list = names.length ? sorted : numbered(sorted);

  let axis = [x.steer_axis_model, x.steer_axis].find(isP3);
  const steer = scene.getObjectByName('steer'), pivot = node('steer');
  let measured = steer ? rimOf(steer, axis ?? [0, 0.39, 0.92]) : null;
  const plausible = (w: SteeringWheel | null): w is SteeringWheel => !!w && Math.abs(w.at[0] - surface[0]) < 0.25 && w.at[1] - surface[1] > 0.05 && w.at[1] - surface[1] < 0.75 && surface[2] - w.at[2] > 0.12 && surface[2] - w.at[2] < 0.85;
  if (!plausible(measured)) measured = null;
  let wheel: SteeringWheel = measured ?? guessed(surface, kind === 'bus' || kind === 'truck' || kind === 'firetruck');
  if (!measured && pivot) {
    if (!axis || (axis[1] > 0.99 && !x.steer_axis_model)) { if (steer) axis = new THREE.Vector3(0, 1, 0).transformDirection(steer.matrixWorld).toArray() as P3; else axis = wheel.axis as P3; }
    const a = new THREE.Vector3(axis[0], Math.abs(axis[1]), Math.abs(axis[2])).normalize();
    if (Math.abs(a.y) > 0.97) a.set(...(wheel.axis as P3));
    const w: SteeringWheel = { at: pivot, axis: a.toArray() as P3, r: wheel.r };
    if (plausible(w)) wheel = w;
  }
  const eye = node('anchor_eye_driver');
  return { seats: list, wheel, ...(kind === 'bus' && { common: true }), ...(measured && { rim: true }), ...(eye && eye[1] > surface[1] + 0.4 && eye[1] < surface[1] + 1 && { eye }) };
}

export function refineLayout(l: Layout, scene: THREE.Object3D, e: AssetEntry, kind: VehicleKind, rear: number): boolean {
  scene.updateMatrixWorld(true);
  let changed = false;
  if (!l.rim && l.wheel) {
    const s = scene.getObjectByName('steer'), w = s && rimOf(s, l.wheel.axis as P3);
    if (w && Math.hypot(w.at[0] - l.wheel.at[0], w.at[1] - l.wheel.at[1], w.at[2] - l.wheel.at[2]) < 0.2) { l.wheel = w; l.rim = changed = true; }
  }
  if (kind === 'bus' && l.seats.every((s) => !s.yaw)) {
    const d = scene.getObjectByName('anchor_seat_driver');
    if (d) {
      const again = assetLayout(e, scene, kind, l.seats[0].at, true, world(d)[1] - l.seats[0].at[1], rear);
      const turned = new Map(again.seats.map((s) => [s.name, s.yaw]));
      if (again.seats.some((s) => s.yaw)) { l.seats = l.seats.map((s) => ({ ...s, yaw: turned.get(s.name) ?? s.yaw })); changed = true; }
    }
  }
  return changed;
}

export const helmOf = (l: Layout): Rig => (l.rim && l.wheel ? helmRig(l.wheel.at, l.wheel.axis) : [0, 0, 0, RIG.fixed]);
