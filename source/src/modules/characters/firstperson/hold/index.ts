import * as THREE from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import { linked } from '../arms/link.ts';
import type { Held, Frame, Kit, Layer } from '../types.ts';
import { Carrying, GONE, HOME } from './carry.ts';
import { Drinking, drinks } from './drink.ts';
import { finish, type Steps } from './bear.ts';
import { fitting, LEAST, pinchPoint, type Carry as Opts, type Fit } from './fit.ts';
import { fitFound } from './found.ts';
import { Partner } from './giver.ts';
import { bump, Carry, clamp, COMFORT, damp, ease, Follow, gripOf, lower, mix, orient, Placed, shoulderOf, toward, upright } from './hand.ts';
import { Haul } from './haul.ts';
import { link } from './link.ts';
import { Eating, FALL, fitMeal, RISE } from './meal.ts';
import { DRAW, fitPhone, Phoning, STOW, warmPhone } from './phone.ts';
import { facing, lift, lying, Pickup, type Lying } from './pickup.ts';
import { thing } from './props.ts';
import { skins } from './skin.ts';
import { find, forget, groundHook, listen, mealHook, offering, prolong, want, type Want } from './sources.ts';

const W = want(), eating = new Eating(), drinking = new Drinking(), phoning = new Phoning();
let meals = 0;
const C = new Carry(), V = new Carry();
const hands = [new Placed(), new Placed()];
const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), q2 = new THREE.Quaternion(), hq = new THREE.Quaternion();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), wr = new THREE.Vector3(), sh = new THREE.Vector3();
const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), final = new THREE.Matrix4();
const E = new THREE.Euler(0, 0, 0, 'YXZ');

const now = {
  key: null as unknown, item: null as THREE.Object3D | null, fit: null as Fit | null, lent: false,
  k: 0, use: 0, left: 1, pass: 0, other: new THREE.Vector3(), tilt: new THREE.Vector3(), bit: '', placed: null as Want['placed'],
  was: { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), parent: null as THREE.Object3D | null },
  world: new THREE.Matrix4(), live: false, put: new THREE.Vector3(),
};
const fits = new WeakMap<object, Fitted>();
let bitObj: THREE.Object3D | null = null;
const bitAt = new THREE.Vector3(), bitQ = new THREE.Quaternion(), bitSeat = new THREE.Vector3(), bitDir = new THREE.Vector3();
let bitBack = 0.06, bitOn = false;

const lagX = new Follow(), lagY = new Follow(), swayX = new Follow(), swayZ = new Follow(), swing = new Follow(), swing2 = new Follow(), out = new Follow();
let lastYaw = 0, lastPitch = 0, stride = 0, room = 2, probe = 0, pull = 0, idle = 0, idleSide = 0, root = 0, amp = 0, ph = 0, carried = 0, tapK = 0, age = 0, settle = 0;

const pickup = new Pickup(), haul = new Haul();

const load = new Carrying(), partner = new Partner();
let offered: THREE.Object3D | null = null, offeredFit: Fit | null = null, dealt: unknown = null, handed: unknown = null, loads = 0, neared: unknown = null;
let left: { item: THREE.Object3D; fit: Fit; t: number } | null = null;
const starts = [new THREE.Vector3(), new THREE.Vector3()], turns = [new THREE.Quaternion(), new THREE.Quaternion()];

function unoffer() {
  if (offered && offered !== now.item) offered.removeFromParent();
  offered = offeredFit = null;
}
function unleave() {
  if (left && left.item !== now.item) left.item.removeFromParent();
  left = null;
}
function alone() { hurried = false; unoffer(); unleave(); partner.leave(); load.F = null; load.mode = 'held'; }

function onPartner(item: THREE.Object3D, F: Fit) {
  q2.setFromAxisAngle(UP, partner.yaw + Math.PI);
  final.compose(partner.held, q2, one).multiply(F.inner);
  setWorld(item, final);
}

function tend(f: Frame) {
  partner.update(f.dt);
  if (left) {
    left.t += f.dt;
    const far = partner.held.distanceTo(f.eye);
    if (!partner.on || (left.t > 1.5 && (far > 9 || !inView(f, partner.held)))) { unleave(); partner.leave(); }
    else { partner.w = 1; partner.follow = partner.out = 0; onPartner(left.item, left.fit); }
    return;
  }
  if (load.F && load.mode !== 'held') return;
  const o = now.item ? null : offering(f);
  if (!o?.actor || !o.item) {
    if (offered) { unoffer(); partner.leave(); }
    return;
  }
  const A = o.actor, gap = Math.hypot(A.position.x - f.player.position.x, A.position.z - f.player.position.z);
  const F = (gap < 8 ? fitOf(f, o.item, o.o) : soonAt === f.time ? fitted(f, o.item, o.o) : fitSoon(f, o.item, o.o, AHEAD))?.fit;
  if (!F) { unoffer(); return; }
  if (!F.borne || !partner.join(f.ctx, A.position, F.half)) { unoffer(); return; }
  if (offered !== o.item) { unoffer(); offered = o.item; offeredFit = F; f.ctx.scene.add(o.item); }
  const me = f.player.position;
  partner.w = 1; partner.follow = 0; partner.out = 0.35 * (1 - ease(1.6, 3.5, gap));
  if (neared !== A && gap > 1.25 && gap < 2.6 && (A.speed ?? 0) < 0.3 && Math.hypot(f.vel.x, f.vel.z) < 1) {
    neared = A;
    const k = 1.0 / gap;
    void Promise.resolve(A.walkTo?.([me.x + (A.position.x - me.x) * k, me.z + (A.position.z - me.z) * k], { speed: 1.4, within: 0.1, direct: true }))
      .then((ok: boolean) => { if (ok && offered) A.face?.(me); }, () => {});
  }
  offered.visible = partner.ready;
  if (partner.ready && offeredFit) onPartner(offered, offeredFit);
}
const seen = new THREE.Vector3();
function inView(f: Frame, p: THREE.Vector3) { seen.copy(p).project(f.camera); return seen.z < 1 && Math.abs(seen.x) < 1.4 && Math.abs(seen.y) < 1.6; }

function release() {
  const o = now.item;
  if (now.fit?.found) pickup.stop();
  haul.stop();
  if (load.F) {
    load.F = null;
    if (o && load.mode === 'give' && load.done && partner.ready && now.fit && !now.lent) {
      unleave(); left = { item: o, fit: now.fit, t: 0 }; now.item = null;
    } else if (!left) partner.leave();
    load.mode = 'held';
  }
  now.fit?.eat?.bites?.hide();
  if (o) {
    if (now.lent) { o.position.copy(now.was.p); o.quaternion.copy(now.was.q); o.scale.copy(now.was.s); if (!now.was.parent) o.removeFromParent(); else o.updateMatrixWorld(true); }
    else o.removeFromParent();
  }
  bitObj?.removeFromParent(); bitObj = null; bitOn = false;
  now.key = now.item = now.fit = null; now.k = 0; now.live = false; link.busy = 0;
}

type Fitted = { o: Opts; fit: Fit; arms: unknown; measured: boolean };
let job: { item: THREE.Object3D; o: Opts; arms: unknown; measured: boolean; steps: Steps<Fit>; waited: number } | null = null;
const AHEAD = 2, HURRY = 8, PATIENCE = 12;
let soonAt = -1, hurried = false;

function fitted(f: Frame, item: THREE.Object3D, o: Opts) {
  const e = fits.get(item);
  return e && e.o === o && e.arms === f.arms && e.measured === !!skins(f.ctx, f.member.model?.female ?? f.member.look.female) ? e : null;
}
function keepFit(f: Frame, item: THREE.Object3D, o: Opts, plain: Fit): Fitted {
  const sk = skins(f.ctx, f.member.model?.female ?? f.member.look.female);
  const e = { o, fit: o.found ? fitFound(o.found, plain, f.arms) : fitPhone(item, o, fitMeal(item, o, plain, f.arms, sk), f.arms), arms: f.arms, measured: !!sk };
  if (o.load && plain.grasps.length > 1) { plain.load = true; if (!plain.borne) { plain.rest.y -= 0.035; plain.rest.x += 0.03; } }
  fits.set(item, e);
  return e;
}
function fitSoon(f: Frame, item: THREE.Object3D, o: Opts, ms: number): Fitted | null {
  const e = fitted(f, item, o);
  if (e) return e;
  const sk = skins(f.ctx, f.member.model?.female ?? f.member.look.female);
  if (!job || job.item !== item || job.o !== o || job.arms !== f.arms || job.measured !== !!sk) job = { item, o, arms: f.arms, measured: !!sk, steps: fitting(item, o, f.arms, sk), waited: 0 };
  const end = performance.now() + ms;
  for (;;) {
    const n = job.steps.next();
    if (n.done) { job = null; return keepFit(f, item, o, n.value); }
    if (performance.now() >= end) return null;
  }
}
function fitOf(f: Frame, item: THREE.Object3D, o: Opts): Fitted {
  const e = fitted(f, item, o);
  if (e) return e;
  if (job && job.item === item && job.o === o && job.arms === f.arms) { const g = job.steps; job = null; return keepFit(f, item, o, finish(g)); }
  return keepFit(f, item, o, finish(fitting(item, o, f.arms, skins(f.ctx, f.member.model?.female ?? f.member.look.female))));
}
function fitReady(f: Frame, item: THREE.Object3D, o: Opts) {
  hurried = !(f.fresh || fitSoon(f, item, o, HURRY));
  if (hurried && ++job!.waited > PATIENCE) hurried = false;
  return !hurried;
}

const ground = { item: null as THREE.Object3D | null, prop: null as THREE.Object3D | null };
const lies: Lying = { at: new THREE.Vector3(), q: new THREE.Quaternion(), scale: 1 };
const gq = new THREE.Quaternion(), gs = new THREE.Vector3();
const sizeOf = (F: Fit) => 2 * Math.max(F.half.x, F.half.y, F.half.z);
function unlay() {
  if (!ground.item) return;
  ground.item.removeFromParent();
  if (ground.prop) ground.prop.visible = true;
  ground.item = ground.prop = null;
}
groundHook.clear = unlay;
groundHook.soon = (f, item, o) => { if (!now.item && !hurried && soonAt !== f.time) { soonAt = f.time; fitSoon(f, item, o, AHEAD); } };
groundHook.lay = (f, item, o, prop) => {
  const far = Math.hypot(prop.position.x - f.eye.x, prop.position.z - f.eye.z);
  if (now.item || far > (ground.item ? 16 : 12)) return null;
  const F = fitOf(f, item, o).fit;
  if (!F.found) return null;
  const fresh = ground.item !== item || ground.prop !== prop;
  if (fresh) { unlay(); ground.item = item; ground.prop = prop; f.ctx.scene.add(item); }
  if (fresh || far > 6) lying(F, F.found, facing(f.eye, prop.position, f.yaw, gq), lies.q);
  lies.scale = clamp(0.2 / sizeOf(F), 1, 2.2) * (1 + clamp((far - 4) / 10, 0, 1));
  lies.at.set(prop.position.x, prop.position.y + lift(F, lies.q) * lies.scale + 0.012, prop.position.z);
  prop.visible = false; item.visible = true;
  setWorld(item, M.compose(lies.at, lies.q, gs.setScalar(lies.scale)).multiply(F.inner));
  return lies;
};

groundHook.from = (f, item, o, at, size) => {
  if (now.item) return null;
  const F = fitOf(f, item, o).fit;
  if (!F.found && !F.borne) return null;
  const scale = size > 0 ? clamp(size / sizeOf(F), 1, 2.2) : 1.25;
  facing(f.eye, at, f.yaw, gq);
  const L: Lying = { at: at.clone(), q: F.found ? lying(F, F.found, gq, new THREE.Quaternion()) : gq.clone(), scale };
  L.at.y += lift(F, L.q) * L.scale;
  return L;
};

function take(f: Frame, w: Want) {
  release();
  const e = fitOf(f, w.item, w.o), F = e.fit;
  const given = offered === w.item && partner.ready && w.deal > 0 && Math.hypot(w.giver.x - f.eye.x, w.giver.z - f.eye.z) < 3.2;
  if (given) offered = offeredFit = null; else { unoffer(); if (left?.item === w.item) unleave(); if (!left) partner.leave(); }
  now.tilt.set(0, 0, 0); now.key = w.key; now.item = w.item; now.fit = e.fit; now.lent = w.lent; now.use = w.use; now.pass = 0; w.deal = 0; now.left = w.left;
  now.was.p.copy(w.item.position); now.was.q.copy(w.item.quaternion); now.was.s.copy(w.item.scale); now.was.parent = w.item.parent; now.put.copy(w.item.position);
  if (!w.lent) { f.ctx.scene.add(w.item); w.item.visible = false; }
  now.bit = w.bit;
  if (w.bit) { bitObj = thing(w.bit); f.ctx.scene.add(bitObj); pinchPoint(f.arms, skins(f.ctx, f.member.model?.female ?? f.member.look.female), bitSeat); }
  out.set(w.pass); age = 0; tapK = 0; settle = 0; eating.start(++meals * 0.731); drinking.start(meals * 0.731);
  if (e.fit.phone) phoning.start(e.fit.phone, w.key === w.o);
  if (e.fit.found) {
    if (ground.item === w.item) ground.item = ground.prop = null;
    pickup.start(f, w.from && !f.fresh ? w.from : null);
    if (pickup.reaching) { now.k = 1; own[1] = 1; }
  } else if (e.fit.load && w.from && !f.fresh) {
    haul.start(f, w.from); now.k = 1; own[0] = own[1] = 1;
  }
  dealt = w.key;
  if (F.borne) {
    load.reset(f, F, ++loads * 1.37);
    C.set(f, 0.5, -0.55, 0.15);
    const L = linked(f.arms);
    if (given && !f.fresh && L && ahead(f, w.giver)) {
      for (let s = 0; s < 2; s++) { starts[s].copy(L.limbs[s].wrist); turns[s].copy(L.limbs[s].hand); }
      load.take(f, C, tmp3.set(w.giver.x, w.giver.y + 1.15, w.giver.z), partner, starts, turns);
      prolong(HOME + 0.6);
      own[0] = own[1] = 1; now.k = 1;
    } else { if (given) partner.leave(); if (w.deal > 0 && ahead(f, w.giver)) load.onward = 1; }
  }
}
const tmp3 = new THREE.Vector3();
function ahead(f: Frame, p: THREE.Vector3) {
  const dx = p.x - f.eye.x, dz = p.z - f.eye.z, l = Math.hypot(dx, dz);
  return l > 0.4 && l < 4.5 && (-dx * Math.sin(f.yaw) - dz * Math.cos(f.yaw)) / l > 0.5;
}


function asked(h: Held, w: Want) {
  w.key = h; w.item = h.item; w.o = h.o; w.lent = true; w.use = h.o.use ? clamp(h.o.use()) : 0; w.show = 1; w.left = 1; w.bit = ''; w.pass = 0; w.deal = 0; w.course = null; w.sip = null; w.placed = null; w.from = null; w.tilt.set(0, 0, 0);
  return true;
}

function sway(f: Frame, heavy: number) {
  let dy = f.yaw - lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  let dp = f.pitch - lastPitch;
  lastYaw = f.yaw; lastPitch = f.pitch;
  if (f.fresh || Math.abs(dy) > 1) { dy = dp = 0; lagX.set(); lagY.set(); }
  const dt = f.dt, speed = Math.hypot(f.vel.x, f.vel.z);
  stride += dt * (speed > 0.2 ? 4.2 + speed * 1.6 : 0);
  ph = stride;
  amp += (clamp(speed / 1.6) * (0.8 + 0.4 * clamp((speed - 1.6) / 3)) - amp) * damp(5, dt);
  if (dt > 0) {
    lagX.x = clamp(lagX.x + dy * 0.26, -0.08, 0.08); lagY.x = clamp(lagY.x - dp * 0.2, -0.06, 0.06);
    const zeta = heavy ? 1 : 0.6;
    lagX.to(0, 6 - 1.5 * heavy, dt, zeta); lagY.to(0, 6 - 1.5 * heavy, dt, zeta);
    swayX.to(clamp(-f.vel.x * 0.012, -0.04, 0.04), 5, dt, zeta);
    swayZ.to(clamp(-f.vel.z * 0.008, -0.03, 0.03), 5, dt, zeta);
    swing.to(clamp(Math.sin(ph) * 0.24 * amp + lagX.x * 2.5 - swayX.x * 4, -0.35, 0.35) + Math.sin(f.time * 1.7) * 0.05, 8, dt, 0.45);
    swing2.to(Math.cos(ph * 2) * 0.12 * amp + swayZ.x * 8 + Math.sin(f.time * 1.1) * 0.03, 7, dt, 0.35);
  }
}

function clearance(f: Frame) {
  if (f.feed?.clearance !== undefined) return f.feed.clearance;
  if ((probe -= f.dt) <= 0) {
    probe = 0.15;
    C.dir(0, -0.3, 1, a);
    const hit = f.ctx.physics?.raycast?.(f.eye, a, 1.2, GROUP.static | GROUP.prop | GROUP.vehicle);
    room = hit ? hit.dist : 2;
  }
  return room;
}

function place(f: Frame, F: Fit) {
  if (F.phone) { C.set(f, 0.55, -0.65, 0.3); phoning.place(f, now.k, clearance(f), out.x, now.other, pos, rot); return; }
  if (F.borne) {
    const down = ease(0.35, 1.1, -f.pitch);
    pull += (clamp(F.rest.z + F.half.z + 0.1 - clearance(f), 0, 0.12) - pull) * damp(6, f.dt);
    C.point(F.rest.x + now.tilt.z, F.rest.y - down * 0.08 - pull * 0.8, F.rest.z - down * 0.08 - pull, pos);
    rot.setFromEuler(E.set(0.03 + now.tilt.x, -0.1, 0.025 + now.tilt.y)).premultiply(C.q);
    if (now.use > 0.001) pos.lerp(C.point(0.04, -0.1, 0.32, b), now.use);
    load.step(f, C, V, pos, rot, root, now.k, haul.on ? haul : null);
    pos.copy(load.pos); rot.copy(load.rot);
    return;
  }
  const g = F.grasps[0], x = g.side ? 1 : -1, both = F.grasps.length > 1, t = f.time;
  const br = Math.sin(t * 1.6) * 0.006, drift = Math.sin(t * 0.9) * 0.007;
  const step = both ? 0.022 : 0.026;
  let px = F.rest.x + lagX.x + swayX.x + drift + Math.sin(ph) * step * amp;
  let py = F.rest.y + lagY.x + br + Math.cos(ph * 2) * step * 0.6 * amp, pz = F.rest.z + swayZ.x;
  const down = F.film ? 0 : ease(0.35, 1.1, -f.pitch);
  pz -= down * 0.08; py -= down * 0.05; px += both ? 0 : x * down * 0.02;
  pull += (clamp(F.rest.z + F.half.z + 0.1 - clearance(f), 0, 0.12) - pull) * damp(6, f.dt);
  pz -= pull; py -= pull * 0.8;

  const roll = lagX.x * 3.5 + Math.sin(ph) * 0.12 * amp + Math.sin(t * 1.1) * 0.02, nod = lagY.x * 3.5 + Math.cos(ph * 2) * 0.06 * amp, turn = lagX.x * 3 + Math.sin(ph) * 0.06 * amp;
  switch (F.way) {
    case 'slab': E.set(-0.2 - down * 0.35 + nod + tapK * 0.03, -x * 0.22 + turn, x * 0.08 + roll); break;
    case 'pinch': E.set((F.meal ? -0.2 : -0.15) + nod, -x * 0.3 + turn, x * 0.25 + roll); break;
    case 'bar': E.set((F.meal === 'food' ? -0.1 : -0.05) + nod, turn, x * (F.meal === 'food' ? 0.2 : 0.03) + roll); break;
    case 'cradle': E.set(0.12 + nod, -x * 0.3, roll); break;
    case 'clasp': E.set(0.05 + nod, turn, roll); break;
    case 'hang': {
      E.set(swing2.x - carried, 0, swing.x);
      b.copy(g.on).applyEuler(E).negate().add(g.on);
      px += b.x; py += b.y; pz -= b.z;
      break;
    }
    case 'hose': E.set(0.12, 0.12, 0); break;
    default: E.set(0.02 + nod * 0.5, -0.08 + turn * 0.5, 0.02 + roll * 0.5);
  }
  if (both) { E.x += now.tilt.x; E.z += now.tilt.y; px += now.tilt.z; }
  if (F.meal === 'dish') { px = -0.09 + lagX.x; py = -0.18 + lagY.x + br; pz = 0.38; E.set(0.2, 0, roll); }
  if (F.film) { px = 0.09 + lagX.x; py = -0.09 + lagY.x + br; pz = 0.35; E.set(nod, -0.15, roll); }
  const o = out.x;
  if (o > 0.001) {
    b.subVectors(now.other, f.eye).applyQuaternion(q2.copy(C.q).invert());
    if (!both) { px += clamp(b.x, -0.3, 0.3) * 0.25 * o; pz += 0.1 * o; py += 0.05 * o; E.x += 0.2 * o; }
  }
  rot.setFromEuler(E).premultiply(C.q);
  C.point(px, py, pz, pos);
  if (F.eat) {
    C.point(mix(px, F.rest.x, 0.5), mix(py, F.rest.y, 0.5), mix(pz, F.rest.z, 0.5), pos);
    rot.setFromEuler(E.set(nod * 0.5, turn * 0.5, roll * 0.5)).premultiply(C.q);
    eating.place(f, F.eat, C, V, pos, rot);
  }

  const u = now.use, sipped = drinks(F);
  if (sipped) drinking.place(f, F, C, V, pos, rot);
  if (u > 0.001 && F.meal !== 'dish' && !F.eat && !sipped) {
    if (F.meal) {
      const tan = Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2);
      let deep = 0.2, low = 0.92, sx = -0.01;
      if (F.way === 'clasp') { E.set(0.1, 0.2 * x, 0.1 * x); deep = 0.21; low = 1.08; sx = 0; }
      else if (F.way === 'cradle') { E.set(0.4, 0.3 * x, 0.1 * x); deep = 0.2; }
      else if (F.way === 'bar') { E.set(0.8, 0, 0.35 * x); deep = 0.2; low = 0.85; }
      else { E.set(0.7, -0.2 * x, 0.4 * x); deep = 0.21; low = 0.82; }
      q2.setFromEuler(E).premultiply(V.q);
      V.point(sx * x, -deep * tan * low, deep, b);
      c.subVectors(F.edge, g.keep ?? g.on).multiplyScalar(now.left).add(g.keep ?? g.on);
      b.sub(c.applyQuaternion(q2));
      pos.lerp(b, u); rot.slerp(q2, u);
    } else {
      C.point(both ? 0.04 : x * 0.08, F.way === 'ball' ? -0.04 : -0.1, F.way === 'ball' ? 0.38 : 0.32, b);
      pos.lerp(b, u);
      if (F.way === 'hose') rot.premultiply(q2.setFromAxisAngle(C.dir(1, 0, 0, c), 0.08 * u));
    }
  }
  const arm = (f.arms.upper + f.arms.fore) * (COMFORT - 0.08 * down);
  for (let i = 0; i < F.grasps.length * (both ? 3 : 1); i++) {
    const G = F.grasps[i % F.grasps.length];
    hq.multiplyQuaternions(rot, G.turn);
    wr.copy(G.seat).applyQuaternion(hq).negate().add(a.copy(G.on).applyQuaternion(rot)).add(pos);
    shoulderOf(f, G.side, sh, root);
    b.subVectors(wr, sh);
    const dist = b.length();
    if (dist > arm) pos.addScaledVector(b, -(dist - arm) / dist);
  }
  const k = ease(0, 1, now.k);
  if (k < 1) {
    c.subVectors(pos, f.eye).applyQuaternion(q2.copy(V.q).invert());
    const deep = Math.max(0.25, -c.z), tan = Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2);
    const size = Math.max(F.half.x, F.half.y, F.half.z);
    const drop = both ? Math.max(0.12, c.y + deep * tan + F.half.y + F.half.z * tan + 0.06) : F.eat ? Math.max(0.12, c.y + deep * tan + size * 1.2 + 0.06) : Math.max(0.15, c.y + deep * tan + size * (1 + tan * 0.5) + 0.07);
    pos.addScaledVector(V.dir(0, -1, 0, b), (both ? (1 - now.k) ** 2 : 1 - k) * drop);
    if (F.eat) {
      const d1 = 1 - k;
      pos.addScaledVector(V.dir(1, 0, 0, b), 0.07 * Math.sin(Math.PI * d1 * 0.8) + 0.03 * d1).addScaledVector(V.dir(0, 0, -1, b), 0.05 * d1 * d1);
      rot.premultiply(q2.setFromAxisAngle(V.dir(0, 0, 1, b), 0.45 * d1));
    }
    rot.premultiply(q2.setFromAxisAngle(V.dir(1, 0, 0, b), both ? -0.6 * (1 - now.k) ** 2 : -0.3 * (1 - k)));
  }
}

function tapping(t: number) {
  const c = (t + 0.1) % 2.6;
  if (c < 1.2) { const u = (c % 0.4) / 0.4; return bump(0.05, 0.35, 0.5, 0.9, u) * 0.85; }
  return bump(1.3, 1.5, 1.95, 2.25, c) * mix(1, 0.45, ease(1.55, 1.95, c));
}

function life(f: Frame, F: Fit, h: Placed, i: number) {
  const g = F.grasps[i], C5 = h.g.curl;
  if (F.eat) { eating.fingers(f, F.eat, C5); return; }
  if (drinks(F)) { drinking.fingers(f, F, C5); return; }
  if (g.curl) for (let j = 0; j < 5; j++) C5[j] = g.curl[j];
  const t = f.time + i * 1.7;
  if (g.tap !== undefined && g.curl) {
    C5[4] = mix(g.curl[4], g.tap, tapK);
  } else if (g.closed && g.curl) {
    const t2 = clamp((1 - now.left) / (1 - LEAST));
    for (let j = 0; j < 5; j++) C5[j] = mix(g.curl[j], g.closed[j], t2);
  } else if (F.meal === 'food') {
    const c5 = (1 - now.left) * 1.6;
    for (let j = 0; j < 5; j++) C5[j] += c5;
  } else if (!F.meal && !g.firm) {
    const s = bump(0, 0.3, 0.5, 1.0, (t * 1.2) % 3.4) * 0.1;
    C5[0] += s; C5[1] += s * 0.6; C5[4] += s * 0.5;
  }
}

const own = [0, 0];
const kept = [new Placed(), new Placed()], keptAt = [new THREE.Vector3(), new THREE.Vector3()], keptQ = [new THREE.Quaternion(), new THREE.Quaternion()];
const UP = new THREE.Vector3(0, 1, 0);

function giveBack(f: Frame, k: Kit) {
  for (let s = 0; s < 2; s++) {
    if (own[s] <= 0 || link.busy & (1 << s)) continue;
    own[s] = toward(own[s], 0, f.dt * 3);
    const h = kept[s];
    q2.setFromAxisAngle(UP, f.yaw);
    h.wrist.copy(keptAt[s]).applyQuaternion(q2).add(f.eye);
    h.q.multiplyQuaternions(q2, keptQ[s]);
    h.g.ease = 0.03;
    h.put(f, k, s, ease(0, 1, own[s]));
  }
}
function keep(f: Frame, s: number, h: Placed) {
  q2.setFromAxisAngle(UP, -f.yaw);
  keptAt[s].subVectors(h.wrist, f.eye).applyQuaternion(q2);
  keptQ[s].multiplyQuaternions(q2, h.q);
  kept[s].g.copy(h.g);
}

function pose(f: Frame, k: Kit) {
  if ((f.view !== 'foot' && f.view !== 'seat') || f.player.vehicle || !f.showArms) { if (now.item) release(); unlay(); alone(); idle = 0; own[0] = own[1] = 0; return; }
  let got = f.held ? asked(f.held, W) : !f.player.melee?.target && !f.player.traversing && find(f, W);
  if (got && W.key === handed) got = false;
  if (!got || W.key === now.key) hurried = false;
  if (got && W.deal > 0 && offered && W.item === offered) partner.update(f.dt); else tend(f);
  if (ground.item && (f.held || f.player.melee?.target || f.player.traversing)) unlay();
  if (idle > 0 && (!now.item || link.busy === 3 || !(link.busy & (1 << (1 - idleSide))))) idle = toward(idle, 0, f.dt * 2.5);
  if (!got && !now.item) {
    warmPhone(f);
    if (idle > 0) lower(f, k, idleSide, ease(0, 1, idle), 0.3);
    giveBack(f, k);
    lastYaw = f.yaw; lastPitch = f.pitch;
    return;
  }
  if (got && W.key !== now.key && load.F && now.item === W.item) {
    now.key = W.key;
    if (W.deal < 0 && dealt !== W.key && load.mode === 'held' && now.k > 0.8 && ahead(f, W.giver)) {
      dealt = W.key;
      if (left) unleave();
      if (Math.hypot(W.giver.x - f.eye.x, W.giver.z - f.eye.z) < 2.4 && partner.join(f.ctx, W.giver, load.F.half)) {
        load.give(tmp3.set(W.giver.x, W.giver.y + 1.15, W.giver.z), partner);
        prolong(GONE + 0.3);
      } else partner.leave();
    }
  }
  if (load.F && load.mode === 'give' && (load.done || !got)) { handed = now.key; release(); giveBack(f, k); return; }
  if (got && W.key !== now.key) {
    if (now.item && now.item === W.item) now.key = W.key;
    else if (now.item && now.k > 0 && !(now.lent && !now.item.parent)) now.k = toward(now.k, 0, f.dt * 3);
    else if (W.show > 0.5) { if (fitReady(f, W.item, W.o)) take(f, W); else if (now.item) release(); }
    else if (now.item) release();
  }
  if (!now.item) { giveBack(f, k); return; }
  const same = got && W.key === now.key;
  const G0 = now.fit!, ready = own[G0.grasps[0].side] >= 1 && (G0.grasps.length < 2 || own[G0.grasps[1].side] >= 1) && (!bitObj || own[1] >= 1);
  if (same && load.F && load.mode !== 'held') now.k = 1;
  else if (same) {
    if (ready && G0.grasps.length > 1 && now.k === 0 && settle < 0.15) settle += f.dt;
    else if (ready) now.k = toward(now.k, W.show > 0.5 ? 1 : 0, f.dt * (G0.grasps.length > 1 ? 1.6 : G0.eat ? 1 / (W.show > 0.5 ? RISE : FALL) : G0.phone ? 1 / (W.show > 0.5 ? DRAW : STOW) : W.show > 0.5 ? 2 : 2.1));
  }
  if (same) {
    now.use += (W.use - now.use) * (W.lent && !W.o.meal ? 1 : damp(14, f.dt));
    if (G0.eat) { if (W.course) { const c = eating.c, s = W.course; c.lift = s.lift; c.bite = s.bite; c.taken = s.taken; c.tug = s.tug; c.sweep = s.sweep; } else eating.follow(W.use); }
    if (drinks(G0)) { if (W.sip) drinking.take(W.sip); else drinking.follow(now.use, f.dt); }
    now.tilt.copy(W.tilt); now.left = G0.eat?.bites ? 1 : W.left; now.pass = W.pass; now.other.copy(W.other); now.placed = W.placed;
  } else if (!got) {
    now.placed = null;
    if (load.F && load.mode === 'take') { if (!load.holding) now.k = 0; load.mode = 'held'; partner.leave(); }
    if ((G0.found && !pickup.held) || (haul.on && !haul.held)) now.k = 0;
    now.k = now.lent && !now.item.parent ? 0 : toward(now.k, 0, f.dt * (G0.phone ? 1 / STOW : 2.6));
    if (now.k <= 0) { release(); giveBack(f, k); if (idle > 0) lower(f, k, idleSide, ease(0, 1, idle), 0.3); return; }
  }
  const F = now.fit!;
  if (F.found) {
    out.to(same ? now.pass : 0, 6, f.dt);
    link.busy = 2; own[1] = 1;
    if (f.fresh && same) now.k = 1;
    pickup.run(f, k, F, F.found, now.k, out.x);
    const h = hands[1];
    h.g.copy(k.goal(1)); h.g.digits = null;
    orient(h.g.fingers, h.g.palm, h.q);
    h.wrist.copy(gripOf(f.arms, 1, h.g, a)).applyQuaternion(h.q).negate().add(h.g.at);
    keep(f, 1, h);
    giveBack(f, k);
    idleSide = 0; idle = toward(idle, 1, f.dt * 2.5);
    lower(f, k, 0, ease(0, 1, idle), 0.3);
    f.notes.busy = link.busy;
    now.live = true;
    return;
  }
  if (now.lent && now.k > 0 && !now.item.position.equals(now.put)) { now.was.p.copy(now.item.position); now.was.q.copy(now.item.quaternion); now.was.s.copy(now.item.scale); }
  const both = F.grasps.length > 1;
  if (F.film) C.set(f, 0.9, -1.0, 0.8);
  else if (both) C.set(f, 0.5, -0.55, 0.15);
  else if (F.way === 'hang') C.set(f, 0.5, -0.55, 0.15);
  else C.set(f, 0.55, -0.65, 0.3);
  carried = F.way === 'hang' ? clamp(f.pitch * 0.5, -0.55, 0.15) : 0;
  V.set(f, 1, -1.5, 1.5);
  root = 0.4 * ease(0.4, 1.2, -f.pitch);
  sway(f, both || F.eat || drinks(F) ? 1 : 0);
  out.to(same ? now.pass : 0, 6, f.dt);
  if (now.k > 0.8) age += f.dt;
  tapK = F.grasps[0].tap !== undefined && !F.film ? tapping(age) : 0;
  const rising = same && W.show > 0.5;
  if (F.phone) phoning.update(f, now.k, rising);
  if (F.borne && haul.on && !same) haul.stop();
  place(f, F);
  if (haul.on && !F.borne) { if (same) haul.place(f, V, pos, rot); else haul.stop(); }
  link.busy = 0;
  if (F.borne) for (let i = 0; i < 2; i++) {
    const s = F.borne.hands[i].side, h = hands[s], G = load.grips[i];
    link.busy |= 1 << s;
    h.begin('relaxed');
    h.g.digits = G.pose;
    h.q.copy(G.wq); h.wrist.copy(G.wrist);
    h.g.ease = 0; h.g.rooted = root;
    claim(f, k, s, h, rising);
  }
  else for (let i = 0; i < F.grasps.length; i++) {
    const g = F.grasps[i], h = hands[g.side];
    link.busy |= 1 << g.side;
    h.begin(g.shape, g.shape2, g.mix, g.radius);
    life(f, F, h, i);
    h.q.multiplyQuaternions(rot, g.turn);
    a.copy(g.on).applyQuaternion(rot).add(pos);
    if (haul.on) {
      a.addScaledVector(b.set(g.side ? 1 : -1, 0, 0).applyQuaternion(rot), haul.off);
      for (let j = 0; j < 5; j++) h.g.curl[j] = mix(h.g.curl[j], -0.7, haul.open);
    }
    h.seat(g.seat, a);
    h.g.ease = 0; h.g.rooted = root;
    if (F.phone) phoning.apply(h.g);
    claim(f, k, g.side, h, rising);
  }
  if (bitObj) morsel(f, k, F, rising);
  giveBack(f, k);
  if (link.busy !== 3) { idleSide = link.busy === 2 ? 0 : 1; idle = toward(idle, 1, f.dt * 2.5); }
  if (idle > 0 && !(link.busy & (1 << idleSide))) lower(f, k, idleSide, ease(0, 1, idle), 0.3);
  f.notes.busy = link.busy;
  now.live = true;
}

const hv = new THREE.Vector3();
function hidden(f: Frame, at: THREE.Vector3) {
  hv.subVectors(at, f.eye).applyQuaternion(q2.copy(V.q).invert());
  return hv.z < 0 && hv.y < hv.z * Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2) - 0.18;
}

function claim(f: Frame, k: Kit, s: number, h: Placed, rising: boolean) {
  if (f.fresh && rising) { own[s] = 1; now.k = 1; }
  else if (rising || now.k > 0) {
    if (own[s] === 0 && hidden(f, k.goal(s).at)) own[s] = 1;
    own[s] = toward(own[s], 1, f.dt * 6);
  }
  else own[s] = toward(own[s], 0, f.dt * 3);
  keep(f, s, h);
  h.put(f, k, s, Math.max(0.002, ease(0, 1, own[s])), true);
}

function morsel(f: Frame, k: Kit, F: Fit, rising: boolean) {
  const u = now.use, h = hands[1], sticks = now.bit === 'sticks';
  a.copy(F.edge).applyQuaternion(rot).add(pos);
  V.point(0.01, -0.19 * Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2), 0.19, b);
  a.addScaledVector(C.dir(1, 0, 0, c), 0.02);
  bitAt.copy(a).lerp(b, u * ease(0.5, 1, now.k));
  bitAt.y += Math.sin(Math.PI * u) * 0.03 - 0.01 * (1 - u);
  C.dir(mix(-0.9, -0.3, u), mix(-0.3, 0.4, u), mix(0.3, -0.9, u), bitDir);
  upright(C.dir(0, 1, 0, c), bitDir, bitQ);
  bitBack = sticks ? 0.12 : 0.055;
  a.copy(bitAt).addScaledVector(bitDir, -bitBack);
  h.begin('pinch');
  orient(C.dir(-0.7, mix(0.45, 0.7, u), 0.6, c), C.dir(-0.6, -0.6, mix(0.2, -0.2, u), d), h.q);
  h.seat(bitSeat, a);
  h.g.ease = 0; h.g.rooted = root;
  link.busy |= 2;
  claim(f, k, 1, h, rising);
  bitOn = sticks || u > 0.02;
}

const closed = () => { const G = now.fit!.grasps; return now.k > (now.fit!.phone ? 0 : 0.05) && own[G[0].side] >= 1 && (G.length < 2 || own[G[1].side] >= 1); };

function setWorld(o: THREE.Object3D, m: THREE.Matrix4) {
  const p = o.parent;
  if (p && !(p as THREE.Scene).isScene) { M2.copy(p.matrixWorld).invert().multiply(m); M2.decompose(o.position, o.quaternion, o.scale); }
  else m.decompose(o.position, o.quaternion, o.scale);
  o.updateMatrixWorld(true);
}

function after(f: Frame) {
  const o = now.item, F = now.fit;
  if (!o || !F || !now.live) return;
  if (now.lent && !o.parent) { if (!f.held) { release(); return; } f.ctx.scene.add(o); }
  const g = F.grasps[0];
  if (F.borne) {
    for (let i = 0; i < 2; i++) {
      const s = F.borne.hands[i].side;
      load.guard.seen[s] = load.holding ? hq.setFromRotationMatrix(f.arms.hand(s, M)).angleTo(load.grips[i].wq) : 0;
    }
    now.world.compose(pos, rot, one);
    final.multiplyMatrices(haul.on && !haul.held ? haul.free : now.world, F.inner);
    o.visible = haul.on ? haul.shown : load.mode !== 'held' || closed() || now.lent;
    setWorld(o, final); now.put.copy(o.position);
    now.placed?.(now.world);
    return;
  }
  now.world.multiplyMatrices(f.arms.hand(g.side, M), F.inHand);
  if (F.grasps.length > 1) {
    const o2 = F.grasps[1];
    a.setFromMatrixPosition(now.world);
    b.copy(o2.seat).applyMatrix4(f.arms.hand(o2.side, M2)).sub(c.copy(o2.on).applyQuaternion(rot));
    now.world.compose(a.lerp(b, 0.5), rot, one);
  }
  const s = now.left;
  if (F.eat) now.world.multiply(M2.makeRotationFromQuaternion(eating.shift));
  M.copy(now.world);
  if (s < 1) {
    const o3 = g.keep ?? g.on;
    M.multiply(M2.makeTranslation(o3.x, o3.y, o3.z)).multiply(M2.makeScale(s, s, s)).multiply(M2.makeTranslation(-o3.x, -o3.y, -o3.z));
  }
  if (F.found && !pickup.held) M.copy(pickup.free);
  if (haul.on && !haul.held) M.copy(haul.free);
  final.multiplyMatrices(M, F.inner);
  o.visible = F.found ? pickup.shown && now.k > 0.05 : haul.on ? haul.shown : closed() || (now.lent && !F.meal);
  setWorld(o, final); now.put.copy(o.position);
  if (F.eat?.bites) F.eat.bites.show(o, f.ctx.scene, o.visible ? eating.c.taken : 0, now.world);
  now.placed?.(now.world);
  if (bitObj) {
    bitObj.visible = bitOn && own[1] >= 1;
    if (bitObj.visible) { bitObj.position.copy(bitSeat).applyMatrix4(f.arms.hand(1, M)).addScaledVector(bitDir, bitBack); bitObj.quaternion.copy(bitQ); bitObj.updateMatrixWorld(true); }
  }
}

mealHook.owns = (item) => {
  if (now.item !== item || !now.live) return false;
  item.visible = closed(); setWorld(item, final);
  return true;
};

const layer: Layer = {
  start(ctx) { listen(ctx); },
  pose, after,
  stop() { release(); alone(); forget(); out.set(); idle = 0; own[0] = own[1] = 0; },
};
export default layer;
