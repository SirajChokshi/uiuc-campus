import * as THREE from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { ReachKind } from '../api.ts';
import { align, clamp, COMFORT, damp, ease, gripOf, lower, mix, orient, Placed, plant, shoulderOf, toward, within } from '../hold/hand.ts';
import { link, type Ask } from '../hold/link.ts';
import type { Frame, Kit, Layer, Reaching } from '../types.ts';
import { Gather } from './gather.ts';
import { Handle } from './handle.ts';
import { Press } from './press.ts';
import { selfActed } from './whole.ts';
import { car, handleOf, heard, listen, tried, upright } from './hooks.ts';
import { CLIPS, LENGTH } from './kinds.ts';
import { BEND, move, pose } from './moves.ts';

let ctx: Ctx | null = null;
const blank = (): Ask => ({ kind: 'push', at: new THREE.Vector3(), aimed: false, normal: new THREE.Vector3(), follow: null, side: -1, seconds: 0, low: false, exact: false, door: null, when: -10 });
const ask = blank(), next = blank();
let pending = false;
let live = false, t = 0, len = 1, side = 1, mine: Reaching | null = null, last = -10, clip = '';
let own = false;
const P = pose(), hand = new Placed(), seenAt = new THREE.Vector3();
const goal = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
const seat = new THREE.Vector3(), F = new THREE.Vector3(), N = new THREE.Vector3(), inv = new THREE.Matrix4(), sh = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
let snapped = false, carAsked = -10, firm = false;
const lean = new THREE.Vector3();
let shown = 0, fade = 0, calm = 0, calmSide = 0;
const handle = new Handle(), press = new Press();
let pressing = false;
const gather = new Gather();
let gathering = false;

const copyAsk = (a: Ask, b: Ask) => { a.kind = b.kind; a.at.copy(b.at); a.aimed = b.aimed; a.normal.copy(b.normal); a.follow = b.follow; a.side = b.side; a.seconds = b.seconds; a.low = b.low; a.exact = b.exact; a.door = b.door; a.when = b.when; };

link.ask = (kind, at, o) => {
  if (!ctx) return;
  const now = ctx.time;
  const better = !!(o?.door || o?.exact || o?.follow);
  if (live && ask.door && !o?.door) return;
  if (live && ask.exact && !o?.door && !(o?.exact && pressing && t > len * 0.85)) return;
  if (live && !better && (t < 0.6 * len || !at)) return;
  next.kind = kind; next.aimed = !!at; if (at) next.at.set(at.x, at.y, at.z);
  if (o?.normal) next.normal.copy(o.normal); else next.normal.set(0, 0, 0);
  next.follow = o?.follow ?? null; next.side = o?.side ?? -1; next.seconds = o?.seconds ?? 0; next.low = !!o?.low; next.when = now;
  next.exact = !!o?.exact; next.door = o?.door ?? null;
  pending = true;
};

function beyond(f: Frame, s: number, at: THREE.Vector3, reach: number) {
  shoulderOf(f, s, sh, 0);
  return sh.distanceTo(at) - ((f.arms.upper + f.arms.fore) * COMFORT + reach);
}
const reachOf = (k: ReachKind) => (k === 'press' ? 0.15 : k === 'push' ? 0.07 : 0.09);

function settle(f: Frame) {
  firm = ask.exact || !!ask.follow;
  const ph = f.ctx.physics;
  if (!ph?.raycast || firm || !ask.aimed || ask.kind === 'take' || ask.kind === 'give') return;
  if (Math.hypot(ask.at.x - f.eye.x, ask.at.z - f.eye.z) < 0.5) {
    f.camera.getWorldDirection(v); v.y -= 0.25; v.normalize();
    ask.at.copy(f.eye).addScaledVector(v, 1.2);
  }
  v.subVectors(ask.at, f.eye);
  const d = v.length();
  if (d < 0.1) return;
  v.divideScalar(d);
  const hit = ph.raycast(f.eye, v, Math.min(3, d + 0.8), GROUP.static | GROUP.prop | GROUP.vehicle);
  if (hit && hit.dist > 0.25) {
    ask.at.set(hit.point.x, hit.point.y, hit.point.z); ask.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    if (Math.abs(ask.normal.y) < 0.6 && ask.kind !== 'pull') firm = true;
  }
}

function place(f: Frame, out: THREE.Vector3) {
  const cam = f.camera, x = side ? 1 : -1;
  if (ask.low) return out.set(x * 0.16, -0.2, -0.34);
  if (!ask.aimed) return out.set(x * 0.13, -0.16, -0.44);
  inv.copy(cam.matrixWorld).invert();
  out.copy(ask.at).applyMatrix4(inv);
  let d = out.length();
  if (out.z > -0.15) { out.z = -0.4; out.x = Math.sign(out.x || x) * 0.4; }
  const free = f.feed?.clearance ?? 9;
  const far = clamp(Math.min(d, free - 0.06), 0.38, 0.5);
  const sx = out.x / -out.z, sy = out.y / -out.z;
  d = far / Math.hypot(sx, sy, 1);
  return frame(f, out.set(sx * d, sy * d, -d));
}

function frame(f: Frame, out: THREE.Vector3) {
  const cam = f.camera, tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), x = side ? 1 : -1;
  const d = Math.max(out.length(), 0.3), z = Math.max(-out.z, 0.1);
  const wide = Math.min(tan * cam.aspect, tan * 1.8) * 0.45;
  const steep = ease(0.4, 1.1, -f.pitch);
  const sx = x * clamp((x * out.x) / z, mix(0, 0.12, steep) * tan, wide), sy = clamp(out.y / z, -tan * 0.55, tan * mix(0.25, 0, steep));
  return out.set(sx, sy, -1).setLength(d);
}

function begin(f: Frame) {
  live = true; t = 0; len = ask.seconds || LENGTH[ask.kind]; snapped = false; last = f.time;
  pressing = false; gathering = false; gather.end(); fade = 1; lean.set(0, 0, 0);
  if (ask.door) { firm = true; ask.door.at(ask.at, ask.normal); } else settle(f);
  side = ask.side;
  if (side < 0) {
    side = 1;
    if (ask.aimed && !ask.low) {
      inv.copy(f.camera.matrixWorld).invert();
      v.copy(ask.at).applyMatrix4(inv);
      if (v.x < (firm ? -0.05 : -0.3) * Math.max(0.3, -v.z)) side = 0;
    }
    if (link.busy & (1 << side) && !(link.busy & (1 << (1 - side))) && ask.kind !== 'give' && ask.kind !== 'take') side = 1 - side;
  }
  if (ask.door) handle.begin(ask.door, side);
  if (firm && !ask.door) {
    inv.copy(f.camera.matrixWorld).invert();
    v.copy(ask.at).applyMatrix4(inv);
    const far = beyond(f, side, ask.at, reachOf(ask.kind));
    if (far > (ask.exact ? 0.3 : 0.08) || v.z > -0.1) firm = false;
    else if (far > 0) lean.subVectors(ask.at, sh).setLength(far + 0.02);
  }
  if (ask.kind === 'press' && !firm && own) ask.kind = 'push';
  if (ask.kind === 'take' && ask.low && !firm && f.view === 'foot' && !link.busy) { gathering = true; gather.begin(f, side, ask.aimed ? ask.at : null); }
  if (ask.kind === 'press' && firm) { pressing = true; press.begin(side); if (!ask.seconds) len = press.m.seconds; }
}

function end() {
  if (ask.door) ask.door.met = true;
  handle.D = null; pressing = false;
  if (gathering) gather.end(); gathering = false;
  live = false; mine = null; ask.follow = null; ask.door = null; ask.exact = false; link.out = 0; link.kind = ''; shown = 0;
}

function watch(f: Frame) {
  const A = f.anim, name = A.layer && A.layer.at < A.layer.length - 0.2 ? A.layer.clip.clip.name : A.shotLength ? A.shown : '';
  if (name === clip) return;
  clip = name;
  const c = CLIPS[name];
  if (!c || pending || live || f.time - last < 1.2 || f.time - heard.prompt < 0.6) return;
  if (f.player.melee?.isFighting?.() || selfActed(f.ctx)) return;
  link.ask?.(c.kind, null, { low: c.low });
}

const layer: Layer = {
  start(c) { ctx = c; listen(c); },
  length: (k: ReachKind) => LENGTH[k] ?? 1,
  claim(c, view) { if (view === 'foot') upright(c); },
  pose(f, k) {
    if ((f.view !== 'foot' && f.view !== 'seat')) { if (live) end(); pending = false; calm = 0; return; }
    tried(f.ctx);
    if (car.v && car.door && carAsked !== car.t && f.time - car.t < 0.5) {
      carAsked = car.t;
      const cv = car.v, cd = car.door;
      handleOf(cv, cd, v, w);
      link.ask!('pull', v, { normal: w, seconds: 0.9, follow: (o, n) => { handleOf(cv, cd, o, n); return cd.open < 0.8; } });
    }
    watch(f);
    const r = f.reaching;
    if (r && r !== mine) {
      if (live) end();
      ask.kind = r.kind; ask.aimed = !!r.at; if (r.at) ask.at.set(r.at.x, r.at.y, r.at.z);
      ask.normal.set(0, 0, 0); ask.follow = null; ask.side = r.side; ask.seconds = r.seconds; ask.low = !!r.at && r.at.y < f.eye.y - 1.1;
      ask.exact = false; ask.door = null;
      pending = false; own = false; begin(f); mine = r;
    } else if (pending) {
      pending = false;
      if (f.time - next.when < 0.6) { if (live) end(); copyAsk(ask, next); own = true; begin(f); mine = r; }
      else if (next.door) next.door.met = true;
      next.door = null;
    }
    let busy = false;
    if (live) busy = run(f, k);
    calm = toward(calm, busy ? 1 : 0, f.dt * (busy ? 2.5 : 2));
    if (busy) calmSide = 1 - side;
    if (calm > 0 && !(link.busy & (1 << calmSide))) lower(f, k, calmSide, ease(0, 1, calm), 0.08);
  },
  stop() { end(); clip = ''; calm = 0; },
};

function run(f: Frame, k: Kit) {
  if (!own) { const r = f.reaching; if (!r) { end(); return false; } t = r.t; } else t += f.dt;
  if (ask.door) return door(f, k);
  if (t >= len) { end(); return false; }
  if (ask.follow && !ask.follow(ask.at, ask.normal)) ask.follow = null;
  const u = t / len;
  if (pressing) {
    if (beyond(f, side, ask.at, reachOf(ask.kind)) - lean.length() > 0.12) fade = toward(fade, 0, f.dt * 4);
    if (link.busy & (1 << side)) { fade = shown > 0 ? toward(fade, 0, f.dt * 6) : 0; if (fade <= 0) { shown = 0; return false; } }
    shown = press.pose(f, k, ask.at, ask.normal, u, fade);
    link.out = shown; link.kind = ask.kind; link.target.copy(ask.at);
    return true;
  }
  if (gathering) {
    if (link.busy) { end(); return false; }
    shown = link.out = gather.pose(f, k, u, 1); link.kind = ask.kind; link.target.copy(ask.at);
    return true;
  }
  move(ask.kind, u, ask.low, P, firm);
  if (firm) {
    if (beyond(f, side, ask.at, reachOf(ask.kind)) - lean.length() > 0.12) fade = toward(fade, 0, f.dt * 4);
    goal.copy(ask.at);
  } else {
    place(f, v);
    if (!snapped) { seenAt.copy(v); snapped = true; } else seenAt.lerp(v, damp(10, f.dt));
    goal.copy(seenAt).applyMatrix4(f.camera.matrixWorld);
  }
  link.out = P.out; link.kind = ask.kind; link.target.copy(goal);
  if ((link.busy && (ask.kind === 'take' || ask.kind === 'give')) || link.busy & (1 << side)) {
    fade = shown > 0 ? toward(fade, 0, f.dt * 6) : 0;
    if (fade <= 0) { shown = 0; return false; }
  }
  P.w *= fade;
  shown = P.w;
  draw(f, k);
  return true;
}

function draw(f: Frame, k: Kit) {
  const x = side ? 1 : -1, cam = f.camera;
  if (firm) {
    shoulderOf(f, side, sh, 0);
    v.subVectors(goal, sh).normalize();
    fwd.copy(ask.normal).negate();
    if (fwd.lengthSq() < 0.5) fwd.copy(v);
    fwd.lerp(v, ask.kind === 'press' ? 0.6 : 0.2).normalize();
    right.crossVectors(fwd, Math.abs(fwd.y) > 0.9 ? v.setFromMatrixColumn(cam.matrixWorld, 2).negate() : UP).normalize();
    up.crossVectors(right, fwd);
    w.copy(goal).addScaledVector(right, P.x * x).addScaledVector(up, P.y);
    if (ask.normal.lengthSq() > 0.5) w.addScaledVector(ask.normal, -P.z + 0.005); else w.addScaledVector(fwd, P.z);
  } else {
    fwd.set(0, 0, -1).transformDirection(cam.matrixWorld).lerp(v.subVectors(goal, f.eye).normalize(), 0.5).normalize();
    if (ask.normal.lengthSq() > 0.5 && Math.abs(ask.normal.y) < 0.6) {
      v.copy(ask.normal).negate();
      if (v.dot(fwd) > 0.5) fwd.lerp(v, 0.35).normalize();
    }
    v.setFromMatrixColumn(cam.matrixWorld, 1);
    right.crossVectors(fwd, v).normalize(); up.crossVectors(right, fwd);
    w.copy(goal).addScaledVector(right, P.x * x).addScaledVector(up, P.y).addScaledVector(fwd, P.z * 0.8);
    if (!ask.low) {
      inv.copy(cam.matrixWorld).invert();
      w.applyMatrix4(inv);
      const d = clamp(w.length(), 0.32, 0.58);
      frame(f, w).setLength(d).applyMatrix4(cam.matrixWorld);
    }
  }
  F.set(0, 0, 0).addScaledVector(right, P.fx * x).addScaledVector(up, P.fy).addScaledVector(fwd, P.fz);
  N.set(0, 0, 0).addScaledVector(right, P.px * x).addScaledVector(up, P.py).addScaledVector(fwd, P.pz);
  hand.begin(P.shape, P.shape2, P.mix);
  hand.g.curl[4] = P.thumb;
  gripOf(f.arms, side, hand.g, seat);
  orient(F, N, hand.q);
  if (firm) {
    align(hand, f, side, seat, w, BEND[ask.kind], 0);
    w.copy(hand.wrist).sub(lean); within(f, side, w, COMFORT + 0.04, 0); hand.wrist.copy(w).add(lean);
    touch(f, k, P.w);
    return;
  }
  const root = 0.6 * ease(0.4, 1.1, -f.pitch);
  align(hand, f, side, seat, w, BEND[ask.kind], root);
  within(f, side, hand.wrist, COMFORT, root);
  hand.g.rooted = root; hand.g.ease = 0.04;
  hand.put(f, k, side, P.w);
}

const bq = new THREE.Quaternion(), bv = new THREE.Vector3();
function touch(f: Frame, k: Kit, wt: number) {
  if (wt <= 0.001) return;
  plant(f, side, hand.g, wt, lean);
  hand.g.ease = 0.03;
  const g = k.goal(side);
  if (g.anchor === 'wrist' && wt < 0.999) {
    orient(g.fingers, g.palm, bq);
    g.at.add(gripOf(f.arms, side, g, bv).applyQuaternion(bq));
    g.anchor = 'grip';
  }
  hand.put(f, k, side, wt, true);
}

function door(f: Frame, k: Kit) {
  if (!handle.D || !handle.pose(f, k, !!(link.busy & (1 << side)))) { end(); return false; }
  shown = link.out = handle.out; link.kind = ask.kind; link.target.copy(handle.target);
  return true;
}

export default layer;
