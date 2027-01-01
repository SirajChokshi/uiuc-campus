import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { FxEmitter } from '../../../fx/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { driverIn } from '../../nfollow/owndoor.ts';
import type { Env } from '../../packs/encounters/common.ts';
import { add, fwd, right, type Kerb } from '../../packs/encounters/layout.ts';
import { toolbox, trafficCone, triangle } from '../../packs/encounters/props.ts';
import { groundAt, local, xz, type Person, type Stage } from '../../packs/encounters/stage.ts';
import { once } from '../../play-fix/road/fixes.ts';
import { dropProp, held, stageProp } from '../../play-real/sweep/encounters.ts';
import { nudge } from './early.ts';
import { ahead, claim, claimed, earlyOf, hostOf, noticed, placeKey, Scene } from './scene.ts';
import { seatDriver, shownLook, stampLook } from '../persona.ts';
import { lookOf } from '../../packs/encounters/common.ts';

export interface Breakdown { k: Kerb; kit: XZ | null; place: string; who: string; kind: VehicleKind; len: number }

interface Memo { l: Breakdown; home: XZ; steam: FxEmitter | null; spots: Map<string, { at: XZ; yaw: number }>; kit: { at: XZ; place: string; len: number } | null }


const busLane = (sites: object, p: XZ, yaw: number) =>
  !!hostOf(sites)?.ctx.services.transit?.blocks?.({ position: { x: p[0], y: 0, z: p[1] }, yaw, size: { x: 2, y: 1.5, z: 4.8 } } as Vehicle);

export function clearKerb(e: Env, find: () => Kerb | null): Kerb | null {
  let first: Kerb | null = null;
  for (let i = 0; i < 3; i++) {
    const k = find();
    if (!k) break;
    first ??= k;
    for (const o of [0, 0.3, 0.5]) {
      const park = add(k.park, right(k.yaw), o);
      if (!busLane(e.sites, park, k.yaw)) return o ? nudge(k, park) : k;
    }
  }
  return first;
}

export function standing(e: Env): Breakdown | null {
  const car = e.mode === 'car';
  if (earlyOf(e)) return null;
  for (const sc of Scene.resting(e.sites, 'stranded')) {
    const m = sc.memo as Memo, v = sc.get<Vehicle>('car'), p = sc.get<Person>('driver');
    if (!v || !p || held(p) || dist(xz(v), m.l.k.park) > 4 || dist(p.pos, m.home) > 12) continue;
    const d = dist(e.at, m.l.k.park);
    if (car ? d < 30 || d > 220 || ahead(e.at, e.yaw, m.l.k.park) < 0.6 : d > (e.force || sc.early ? 100 : 90)) continue;
    if (!car && !m.kit) continue;
    return claim({ ...m.l, kit: car ? null : m.kit!.at, place: car ? '' : m.kit!.place, len: car ? 0 : m.kit!.len }, sc);
  }
  return null;
}

export interface Wreck {
  sc: Scene; car: Vehicle; driver: Person; steam: FxEmitter | null;
  fixed(): void;
  took(): void;
}

const area = (k: Kerb) => ({ at: k.park, r: 8 });

export function wreck(l: Breakdown, st: Stage, e: Env, look: () => Appearance, kitFor: () => { at: XZ; place: string; len: number } | null): Wreck | null {
  let sc = claimed(l);
  if (sc && Scene.of(st) !== sc) sc = undefined;
  if (!sc) {
    const car = st.car(l.kind, l.k.park, l.k.yaw, { kinematic: false });
    if (!car) return null;
    sc = new Scene(st, 'stranded', { key: placeKey('stranded', l.k.park), area: area(l.k), layout: `${l.kind}` }, e.rng);
    const L = car.size.z / 2, W = car.size.x / 2, asked = look(), dressed = stampLook(asked, { name: l.who, gender: lookOf(l.who, asked).gender, role: 'driver' }, st.ctx.services.characters), spot = local(car, W + 1.1, L - 1.6);
    const home = e.sites.blocked(spot, 0.3) ? l.k.walk : spot;
    seatDriver(st.ctx.services.characters, car, dressed, { name: l.who, role: 'driver' });
    sc.car('car', car);
    sc.person('driver', st.person(l.who, home, l.k.yaw, dressed, 'phone'));
    const m: Memo = { l, home, steam: null, spots: new Map(), kit: l.kit ? { at: l.kit, place: l.place, len: l.len } : kitFor() };
    sc.memo = m;
    sc.memo.look = dressed;
    put(sc, m, 'triangle', triangle(), local(car, 0, -L - 7), l.k.yaw);
    put(sc, m, 'cone', trafficCone(), local(car, -0.5, -L - 2.5), 0);
  }
  const S = sc, m = S.memo as Memo, car = S.get<Vehicle>('car')!, driver = S.get<Person>('driver')!;
  const L = car.size.z / 2, W = car.size.x / 2, jump = !l.kit;
  car.indicator = 'hazard';
  S.reserve({ parked: true }, { path: [add(l.k.park, fwd(l.k.yaw), -10), add(l.k.park, fwd(l.k.yaw), 6)], r: 2.5 });
  for (const [id, make] of [['triangle', triangle], ['cone', trafficCone]] as const) {
    const o = S.get<THREE.Object3D>(id), at = m.spots.get(id)!;
    if (!o) { if (!noticed(st.host, at.at, 1)) put(S, m, id, make(), at.at, at.yaw); }
    else if (dist([o.position.x, o.position.z], at.at) > 0.5 && !noticed(st.host, at.at, 1) && !noticed(st.host, [o.position.x, o.position.z], 1)) {
      dropProp(st, o); o.rotation.set(0, at.yaw, 0); o.position.set(at.at[0], groundAt(st.ctx, at.at[0], at.at[1]), at.at[1]); stageProp(st, o);
    }
  }
  if (jump) { m.steam?.stop(); m.steam = null; }
  else if (m.steam) m.steam.strength = 1;
  else m.steam = st.emit('steam', st.host.ground(local(car, 0, L - 0.6), Math.min(1.2, car.size.y * 0.7)), { rate: 4, scale: 0.35, radius: 0.2 });
  let box = S.get<THREE.Object3D>('kit') ?? null;
  if (l.kit && !box) box = put(S, m, 'kit', toolbox(), l.kit, e.rng() * 6);
  if (S.resumed) { if (S.memo.retry) S.memo.retried = true; S.memo.retry = S.memo.asked = false; }
  if (S.resumed) { driver.stop().play('phone').face = null; if (dist(driver.pos, m.home) > 0.8) driver.goTo(m.home, 1.4); }

  let fixed = false;
  S.rest = (how) => {
    if (fixed) { depart(S, car, driver, W); return; }
    const stays = S.has('car') && S.has('driver') && dist(xz(car), l.k.park) < 4;
    const T = st.ctx.services.transit, inLane = !!T?.blocks?.(car);
    if (m.steam) m.steam.strength = 0.6;
    if (!stays) {
      S.leaveAll(8);
      if (S.has('driver')) { driver.stop().play('phone'); if (!S.has('car') || dist(xz(car), l.k.park) > 8) S.walkOff('driver', 2); }
      return;
    }
    S.again = true;
    S.spot = l.k.walk;
    S.memo.retry = how === 'lost' && !S.memo.retried;
    S.memo.left = false;
    driver.stop().play(how === 'lost' ? 'idle' : 'phone').face = null;
    if (how === 'lost') driver.gesture('shrug');
    st.after(2.5, () => { driver.play('phone'); if (dist(driver.pos, m.home) > 0.8) driver.goTo(m.home, 1.3); });
    let t = 0;
    S.tend('car', (dt) => {
      if ((t += dt) < 2 || !S.again) return;
      t = 0;
      if (dist(xz(car), l.k.park) > 6) { S.again = false; S.leaveAll(); S.walkOff('driver', 2); }
      else if (inLane && T!.buses.some((b) => dist(xz(b.vehicle), l.k.park) < 150)) { S.again = false; S.leaveAll(); }
    });
  };
  return {
    sc: S, car, driver, steam: m.steam,
    took() { if (box) { S.unhook('kit'); st.take(box); box = null; } },
    fixed() { fixed = true; m.steam?.stop(); m.steam = null; },
  };
}

function put<T extends THREE.Object3D>(sc: Scene, m: Memo, id: string, o: T, at: XZ, yaw: number) {
  m.spots.set(id, { at, yaw });
  return sc.prop(id, sc.st.prop(o, at, yaw));
}

function depart(sc: Scene, car: Vehicle, driver: Person, W: number) {
  const { st } = sc;
  sc.again = false;
  if (sc.has('kit')) sc.leave('kit');
  driver.stop().play('cheer');
  const climbing = () => Object.prototype.hasOwnProperty.call(driver, 'update');
  seatDriver(st.ctx.services.characters, car, shownLook(driver.actor ?? driver.ch, sc.memo.look, { name: driver.name, role: 'driver' }, st.ctx.services.characters), { name: driver.name, role: 'driver' });
  const go = once((climbed) => {
    for (const id of ['triangle', 'cone']) sc.leave(id);
    car.indicator = null;
    st.sound('car_door', xz(car));
    if (!climbed) car.doors?.use('driver', { sound: false });
    if (st.people.includes(driver)) sc.remove('driver');
    st.after(1, () => { if (sc.has('car')) sc.driveAway('car'); });
  }, () => !st.people.includes(driver) || (late > 40 && !noticed(st.host, driver.pos, 1, 130)), Infinity);
  let late = 0;
  sc.leave('car', 90);
  st.every((dt) => { late += dt; if (!climbing()) go.tick(dt); });
  const board = () => {
    if (!sc.has('car')) { sc.walkOff('driver', 0); return; }
    if (!driverIn(st, driver, car, go.fire)) driver.goTo(local(car, W + 0.5, 0), 1.6, () => go.fire(false));
  };
  const signs = ['cone', 'triangle'].filter((id) => sc.has(id));
  const fetch = () => {
    const id = signs.shift(), o = id && sc.get<THREE.Object3D>(id);
    if (!id) { board(); return; }
    if (!o) { fetch(); return; }
    const at: XZ = [o.position.x, o.position.z];
    if (dist(at, xz(car)) > 16) { sc.leave(id); fetch(); return; }
    const to = add(at, right(car.yaw), 0.7);
    driver.goTo(to, 3.2, () => {
      driver.face = at; driver.gesture('pick_up');
      st.after(0.4, () => { sc.remove(id); driver.face = null; fetch(); });
    });
  };
  st.after(2, () => { driver.play('idle').face = null; if (noticed(st.host, driver.pos, 1, 80)) fetch(); else board(); });
}
