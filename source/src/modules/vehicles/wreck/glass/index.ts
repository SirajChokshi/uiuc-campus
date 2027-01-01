import { Vector3 } from 'three';
import { GROUP } from '../../../../core/physics.ts';
import { brokenPanes } from '../../broken-glass.ts';
import { emptied, hushEmpty, reopenScreen } from '../../drive-popin/onceglass.ts';
import { toppled } from '../../drive-rollover/hook.ts';
import type { Car } from '../../vehicle.ts';
import { WINDOWS, type Blow } from '../api.ts';
import { isHeavy } from '../kinds.ts';
import { SLOT, type Drawn, type Slice, type Stage, type Wreck } from '../state.ts';
import { codePane, codeScreen, codeSplit, codeWebs, CRAZE_MOST, FL, FRONT, RL, RR, WEB_MOST } from './code.ts';
import { Fragments, type Burst } from './fragments.ts';
import { clearHeavy, heavyBlow, heavyPack, heavyWorn, type Kit } from './heavy.ts';
import { forget, layoutOf, type Layout, type Pane } from './layout.ts';
import { CRAZE_FROM, crazeAfter, WEB_FROM, nearest, shares, stress, webAfter, wornGlass } from './rules.ts';

export const HANG = 0.1, FALL = 0.22;
const SEEN = 45;
const AT = SLOT.glass * 4;
const PART = WINDOWS.map((n) => `glass:${n}` as const);
const SPARE: Record<string, number> = { front: 1, rear: 2, left: 4, right: 8 };

interface Own {
  hurt: Float32Array;
  shown: Float32Array;
  restored: boolean;
  fell: Float32Array;
  from: Float32Array;
  focus: Float32Array;
  due: Float32Array;
  webs: Float32Array; second: number;
  spare: number; spareAt: number;
  layout: Layout | null;
  dirty: boolean; inside: boolean; moving: boolean; struck: number;
}

let stage: Stage | null = null;
let chips: Fragments | null = null, clock = 0;
const spared = new WeakMap<object, number>();
const push = new Float32Array(6);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const rand = (s: number) => { const q = Math.sin(s * 12.9898 + 4.1) * 43758.5453; return q - Math.floor(q); };

function ownOf(w: Wreck): Own {
  const o: Own = (w.own.glass ??= {
    hurt: new Float32Array(6), shown: new Float32Array(6), restored: false, fell: new Float32Array(6).fill(-1), from: new Float32Array(6), focus: new Float32Array(6).fill(NaN), due: new Float32Array(6),
    webs: new Float32Array(4), second: 0, spare: 0, spareAt: 100, layout: null, dirty: true, inside: false, moving: false, struck: 0,
  } satisfies Own);
  if (w.own.restoring) o.restored = true;
  for (let i = 0; i < 6; i++) if (w.glass[i] !== o.shown[i]) { adopt(w, o); break; }
  return o;
}

function adopt(w: Wreck, o: Own) {
  const L = (o.layout = layoutOf(w.car.model, w.car.spec));
  o.restored = true; o.dirty = true;
  for (let i = 0; i < 6; i++) {
    const v = w.glass[i];
    if (v === o.shown[i]) continue;
    o.shown[i] = v;
    if (i === FRONT && v >= 1 && reopenScreen(w.car)) continue;
    const now = v > 0 ? Math.min(1, v) : 0, p = L?.main[i];
    if (now <= 0) { o.focus[i] = NaN; if (i === FRONT) o.second = 0; }
    else if (o.hurt[i] <= 0) settle(w, o, L, i, p);
    o.hurt[i] = now; o.due[i] = 0;
    if (i === FRONT && now > 0.6 && o.second <= 0) { o.webs[2] = -o.webs[0] * 0.9; o.webs[3] = 0.15; o.second = (now - 0.5) * 1.6; }
    o.fell[i] = i !== FRONT && now >= 1 ? HANG + FALL : -1;
  }
}

function settle(w: Wreck, o: Own, L: Layout | null, i: number, p: Pane | null | undefined) {
  const z = w.zones;
  if (i === FRONT) {
    if (p) place(w, o, p, (z[1] - z[0]) * 2, 0, 0); else { o.webs[0] = rand(w.car.id) < 0.5 ? -0.4 : 0.4; o.webs[1] = -0.3; }
    o.webs[2] = -o.webs[0] * 0.9; o.webs[3] = 0.15;
    return;
  }
  o.from[i] = (rand(w.car.id + i) - 0.5);
  if (L?.row && i >= RL) o.focus[i] = nearest(L, i, L.z0 + (L.z1 - L.z0) * (0.3 + 0.5 * rand(w.car.id + i)))!.z;
}

function layout(w: Wreck, o: Own) {
  const L = layoutOf(w.car.model, w.car.spec);
  if (L !== o.layout) {
    const guessed = o.layout?.guessed && !o.restored;
    o.layout = L; o.dirty = true;
    for (let i = 0; i < 6; i++) {
      if (guessed && L && !L.main[i]) { o.hurt[i] = 0; o.fell[i] = -1; o.due[i] = 0; }
      else if (L?.row && i >= RL && o.hurt[i] > 0 && Number.isNaN(o.focus[i])) settle(w, o, L, i, L.main[i]);
    }
  }
  return L;
}

function goneOf(car: Car, o: { spare: number; spareAt: number }) {
  const s = spared.get(car);
  if (s) { o.spare |= s; o.spareAt = car.health; spared.delete(car); }
  if (o.spare && car.health > o.spareAt + 0.5) o.spare = 0; else o.spareAt = Math.min(o.spareAt, car.health);
  return brokenPanes(car) | o.spare;
}

function publish(w: Wreck, o: Own) {
  const gone = goneOf(w.car, o);
  for (let i = 0; i < 6; i++) {
    const v = i < RL && gone & (1 << i) ? 1 : o.hurt[i];
    o.shown[i] = v;
    if (w.glass[i] !== v) { w.glass[i] = v; w.rev++; }
  }
}

function place(w: Wreck, o: Own, p: Pane, x: number, y: number, at: number) {
  const r = (k: number) => rand(w.car.id * 7.13 + at * 3.1 + k);
  let u = clamp(x / p.hw, -0.72, 0.72);
  if (Math.abs(u) < 0.2) u = (Math.abs(x) > 0.03 ? Math.sign(x) : r(0) < 0.5 ? -1 : 1) * (0.25 + r(1) * 0.2);
  const low = p.y - p.by;
  const v = y > low ? clamp(((y - p.y) / Math.max(p.by, 0.1)) * 0.8, -0.6, 0.5) : -0.5 + r(2) * 0.45;
  o.webs[at] = u; o.webs[at + 1] = v;
}

function crack(w: Wreck, o: Own, p: Pane, s: number, x: number, y: number) {
  const was = o.hurt[FRONT], now = webAfter(was, s);
  if (now <= was) return;
  o.hurt[FRONT] = now;
  if (was <= 0) { place(w, o, p, x, y, 0); return; }
  const grow = 0.25 + (now - was) * 1.5 + (s - 0.36) * 0.5;
  if (o.second <= 0 && s < WEB_FROM + 0.08) return;
  if (o.second <= 0) {
    place(w, o, p, x, y, 2);
    if (Math.abs(o.webs[2] - o.webs[0]) < 0.45) { o.webs[2] = clamp(o.webs[0] - Math.sign(o.webs[0]) * 0.8, -0.7, 0.7); o.webs[3] = clamp(-o.webs[1] * 0.6 + 0.1, -0.5, 0.4); }
    o.second = Math.min(0.8, 0.2 + grow);
  } else o.second = Math.min(1, o.second + grow * 0.6);
}

function craze(w: Wreck, o: Own, L: Layout, i: number, now: number, z: number, power: number) {
  const was = o.hurt[i];
  if (now <= was) return;
  const p = nearest(L, i, Number.isNaN(o.focus[i]) ? z : o.focus[i])!;
  if (was <= 0) {
    if (L.row && i >= RL) o.focus[i] = p.z;
    o.from[i] = clamp((z - p.z) / p.hw, -0.6, 0.6);
  }
  o.hurt[i] = now;
  if (now >= 1) {
    o.fell[i] = power > 0 ? 0 : HANG + FALL;
    o.due[i] = power; o.struck = clock;
    o.moving = true;
  }
}

function tell(w: Wreck, i: number, was: number, now: number) {
  if (w.own.restoring) return;
  if (now >= 1 && was < 1) stage?.tell(w.car, PART[i], 'broken');
  else if (now > 0 && was <= 0) stage?.tell(w.car, PART[i], 'loose');
}

function wear(w: Wreck, o: Own) {
  const L = layout(w, o), z = w.zones;
  if (L) for (let i = 0; i < 6; i++) {
    const p = L.main[i];
    if (!p) continue;
    const now = wornGlass(i, z);
    if (now <= o.hurt[i]) continue;
    if (o.hurt[i] <= 0) settle(w, o, L, i, p);
    o.hurt[i] = now;
    if (i === FRONT && now > 0.6 && o.second < (now - 0.5) * 1.6) { if (o.second <= 0) { o.webs[2] = -o.webs[0] * 0.9; o.webs[3] = 0.15; } o.second = (now - 0.5) * 1.6; }
    if (i !== FRONT && now >= 1) { o.fell[i] = HANG + FALL; o.due[i] = 0; }
    o.dirty = true;
  }
  publish(w, o);
}

function blow(w: Wreck, b: Blow) {
  const o = ownOf(w), L = layout(w, o), { w: wide, l } = w.car.spec, live = !w.own.restoring;
  if (live) o.restored = false;
  if (L) {
    stress(L, b, wide, l, o.focus, push);
    const out = live ? brokenPanes(w.car) | o.spare | (spared.get(w.car) ?? 0) : 0;
    for (let i = 0; i < 6; i++) {
      const s = push[i], was = o.hurt[i];
      if (s <= 0 || (live && emptied(w, L, i, out))) continue;
      if (i === FRONT) crack(w, o, L.main[i]!, s, Math.abs(b.nx) > Math.abs(b.nz) ? b.nx * 2 : b.x, b.y);
      else if (s >= CRAZE_FROM) craze(w, o, L, i, crazeAfter(was, s), i < FL ? b.x + L.main[i]!.z : b.z, live ? clamp(0.35 + (s - 0.5) * 1.3, 0.35, 1) : 0);
      if (o.hurt[i] !== was) { o.dirty = true; tell(w, i, was, o.hurt[i]); }
    }
  }
  publish(w, o);
}

function worn(w: Wreck, k: number) {
  const o = ownOf(w);
  if (k >= 1) {
    if (!o.restored) { wear(w, o); return; }
    o.restored = !!w.own.restoring; publish(w, o);
    return;
  }
  o.restored = false;
  for (let i = 0; i < 6; i++) {
    let v = o.hurt[i] * k;
    if (v < 0.08) v = 0;
    o.hurt[i] = i === FRONT ? v : Math.min(v, CRAZE_MOST);
    o.fell[i] = -1; o.due[i] = 0;
    if (!v) o.focus[i] = NaN;
  }
  o.second = o.hurt[FRONT] > 0 ? o.second * k : 0;
  o.dirty = true;
  publish(w, o);
}

const eye = new Vector3(), c = new Vector3(), A = new Vector3(), U = new Vector3(), O = new Vector3();
const DOWN = { x: 0, y: -1, z: 0 }, dir = { x: 0, y: 0, z: 0 };
const B: Burst = { x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, ox: 0, oz: 0, vx: 0, vz: 0, floor: 0, power: 0, delay: 0, room: 0, owner: 0 };

function shed(f: Drawn, L: Layout, o: Own, i: number) {
  const car = f.w.car, power = o.due[i], ctx = stage?.ctx;
  o.due[i] = 0;
  if (clock - o.struck > 0.5) { o.fell[i] = HANG + FALL; return; }
  if (!chips || !ctx || f.dist > SEEN || f.l > 1 || car.depth > 0.3) return;
  const e = f.body.elements, turn = (v: Vector3, x: number, y: number, z: number) => v.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z);
  let vx = 0, vz = 0;
  const lin = car.body?.linvel?.();
  if (lin) { vx = lin.x; vz = lin.z; } else if (car.speed) { vx = -Math.sin(car.yaw) * car.speed; vz = -Math.cos(car.yaw) * car.speed; }
  const sp = Math.hypot(vx, vz), keep = sp > 14 ? (0.6 * 14) / sp : 0.6;
  let thrown = 0;
  for (let k = -1; k < L.panes.length && thrown < 2; k++) {
    const p = k < 0 ? (L.row && i >= RL ? nearest(L, i, o.focus[i]) : L.main[i]) : L.panes[k];
    if (!p || p.win !== i || !shares(L, p, o.focus[i])) continue;
    if (k >= 0 && (p === L.main[i] || (L.row && i >= RL) || p.hw * p.hh < 0.04)) continue;
    thrown++;
    c.set(p.x, p.y, p.z).applyMatrix4(f.body);
    turn(A, p.ax, 0, p.az); turn(U, 0, p.by, p.bz); turn(O, p.nx, 0, p.nz);
    const n = Math.hypot(O.x, O.z) || 1; dir.x = O.x / n; dir.z = O.z / n;
    const gx = c.x + dir.x, gz = c.z + dir.z, base = f.base.elements[13];
    const ground = ctx.services?.world?.groundY?.(gx, gz, base) ?? ctx.physics?.raycast(c, DOWN, 6, GROUP.ground | GROUP.static)?.point.y ?? base;
    B.x = c.x; B.y = c.y; B.z = c.z; B.ax = A.x; B.ay = A.y; B.az = A.z; B.bx = U.x; B.by = U.y; B.bz = U.z;
    B.ox = dir.x; B.oz = dir.z; B.vx = vx * keep; B.vz = vz * keep;
    B.floor = Math.abs(ground - base) < 0.6 || toppled(e, ground) ? ground : base;
    B.room = ctx.physics?.raycast(c, dir, 3, GROUP.static | GROUP.vehicle, car.body ?? undefined)?.dist ?? 3;
    B.power = power; B.delay = Math.max(0, HANG - o.fell[i]); B.owner = car.id;
    chips.burst(B);
  }
}

function shedOne(f: Drawn, p: Pane, power: number, fell: number) {
  const car = f.w.car, ctx = stage?.ctx;
  if (!chips || !ctx || f.dist > SEEN || f.l > 1 || car.depth > 0.3) return;
  const e = f.body.elements, turn = (v: Vector3, x: number, y: number, z: number) => v.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z);
  let vx = 0, vz = 0;
  const lin = car.body?.linvel?.();
  if (lin) { vx = lin.x; vz = lin.z; } else if (car.speed) { vx = -Math.sin(car.yaw) * car.speed; vz = -Math.cos(car.yaw) * car.speed; }
  const sp = Math.hypot(vx, vz), keep = sp > 14 ? (0.6 * 14) / sp : 0.6;
  c.set(p.x, p.y, p.z).applyMatrix4(f.body);
  turn(A, p.ax, 0, p.az); turn(U, 0, p.by, p.bz); turn(O, p.nx, 0, p.nz);
  const n = Math.hypot(O.x, O.z) || 1; dir.x = O.x / n; dir.z = O.z / n;
  const gx = c.x + dir.x, gz = c.z + dir.z, base = f.base.elements[13];
  const ground = ctx.services?.world?.groundY?.(gx, gz, base) ?? ctx.physics?.raycast(c, DOWN, 6, GROUP.ground | GROUP.static)?.point.y ?? base;
  B.x = c.x; B.y = c.y; B.z = c.z; B.ax = A.x; B.ay = A.y; B.az = A.z; B.bx = U.x; B.by = U.y; B.bz = U.z;
  B.ox = dir.x; B.oz = dir.z; B.vx = vx * keep; B.vz = vz * keep;
  B.floor = Math.abs(ground - base) < 0.6 ? ground : base;
  B.room = ctx.physics?.raycast(c, dir, 3, GROUP.static | GROUP.vehicle, car.body ?? undefined)?.dist ?? 3;
  B.power = power; B.delay = Math.max(0, HANG - fell); B.owner = car.id;
  chips.burst(B);
}

function within(f: Drawn, L: Layout) {
  const cam = stage?.ctx.camera;
  if (!cam || f.dist > f.w.car.spec.l) return false;
  const e = f.base.elements;
  eye.subVectors(cam.position, c.set(e[12], e[13], e[14]));
  const x = eye.x * e[0] + eye.y * e[1] + eye.z * e[2], y = eye.x * e[4] + eye.y * e[5] + eye.z * e[6], z = eye.x * e[8] + eye.y * e[9] + eye.z * e[10];
  return Math.abs(x) < L.x1 && z > L.z0 + 0.1 && z < L.z1 && y > L.y0 - 0.5 && y < L.y1 + 0.1;
}

function write(w: Wreck, o: Own, L: Layout) {
  const d = w.data, k = L.row && Number.isNaN(o.focus[RL]) && !Number.isNaN(o.focus[RR]) ? RR : L.main[RL] ? RL : RR;
  const rear = nearest(L, k, Number.isNaN(o.focus[k]) ? (L.main[k]?.z ?? 0) : o.focus[k]), I = rear ? rear.inset : FLAT;
  const web = Math.min(w.glass[FRONT], WEB_MOST);
  d[AT] = codeScreen(web, o.second, o.inside, I[0], I[1]);
  for (let i = 1; i < 6; i++) {
    const v = i < RL && o.hurt[i] < w.glass[i] ? o.hurt[i] : w.glass[i], t = Math.max(0, o.fell[i]);
    d[AT + i] = v < 1 ? codePane(v, 0, o.from[i], o.focus[i]) : codePane(1, clamp((t - HANG) / FALL, 0, 1), o.from[i], o.focus[i]);
  }
  d[AT + 6] = codeWebs(o.webs[0], o.webs[1], o.webs[2], o.webs[3]);
  d[AT + 7] = codeSplit(L.split, I[2], I[3]);
}
const FLAT = [0, 0, 0, 0];

function pack(f: Drawn) {
  const w = f.w, o = ownOf(w);
  const L = layout(w, o);
  publish(w, o);
  if (!L) { if (o.dirty) { w.data.fill(0, AT, AT + 8); o.dirty = false; } return; }
  if (o.moving) {
    o.moving = false; o.dirty = true;
    for (let i = 1; i < 6; i++) {
      if (o.fell[i] < 0) continue;
      if (o.due[i] > 0) shed(f, L, o, i);
      if (o.fell[i] < HANG + FALL) { o.fell[i] += f.dt; o.moving = true; }
    }
  }
  const inside = within(f, L);
  if (inside !== o.inside) { o.inside = inside; o.dirty = true; }
  if (o.dirty) { write(w, o, L); o.dirty = false; }
}

const kit: Kit = {
  hang: HANG, fall: FALL, clock: () => clock, tell, shed: shedOne, within,
  gone(w) { return goneOf(w.car, (w.own.glassSpare ??= { spare: 0, spareAt: 100 })); },
};

export const slice: Slice = {
  open(s) {
    stage = s;
    chips = s.ctx.camera && s.ctx.renderer ? new Fragments(s.root, s.ctx.config?.quality ?? 'high') : null;
    const bus = s.ctx.events as unknown as { on(n: string, f: (e: { vehicle: Car; pane: string; shown?: boolean }) => void): unknown };
    bus?.on('vehicle:glass-shatter', (e) => { if (e.vehicle && e.shown === false && SPARE[e.pane]) spared.set(e.vehicle, (spared.get(e.vehicle) ?? 0) | SPARE[e.pane]); });
    hushEmpty(s.ctx);
    bus?.on('vehicle:repaired', (e) => { if (!e.vehicle) return; spared.delete(e.vehicle); chips?.clear(e.vehicle.id); });
  },
  blow: (w, b) => (isHeavy(w.car) ? heavyBlow(w, b, kit) : blow(w, b)),
  worn: (w, k) => (isHeavy(w.car) ? heavyWorn(w, k, kit) : worn(w, k)),
  pack: (f) => (isHeavy(f.w.car) ? heavyPack(f, kit) : pack(f)),
  mend(w) {
    if (w.own.glass && w.car.alive !== false) chips?.clear(w.car.id);
    spared.delete(w.car);
    w.glass.fill(0); w.data.fill(0, AT, AT + 8);
    if (w.own.glassSpare || isHeavy(w.car)) { clearHeavy(w); delete w.own.glassSpare; }
    delete w.own.glass;
  },
  frame(dt) { clock += dt; chips?.update(dt, stage?.ctx.services?.env?.night ?? 0); },
  release: forget,
};
