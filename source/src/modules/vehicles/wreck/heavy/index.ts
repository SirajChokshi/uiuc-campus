

import { Matrix4, Quaternion, Vector3 } from 'three';
import { INSTANCE } from '../../batch.ts';
import { SLOTS } from '../../dooranim/mark.ts';
import type { Model, Part } from '../../model.ts';
import type { Car } from '../../vehicle.ts';
import type { Blow, PartName, PartState } from '../api.ts';
import { authoredOf, openMatrix, splitAuthored, type Split } from '../authored/index.ts';
import type { Cut } from '../debris/cut.ts';
import { running } from '../debris/index.ts';
import { groundAt, velocityOf } from '../debris/motion.ts';
import { measureSplit } from '../debris/real.ts';
import { CAPS, sheds } from '../debris/system.ts';
import { isHeavy } from '../kinds.ts';
import { clamp, Feel, Hinge, ramp, swingBumper, swingMirror } from '../panels/motion.ts';
import { SLOT, type Drawn, type Slice, type Stage, type Wreck } from '../state.ts';
import { BUMPER_F, GONE, MIRROR_L, RACK } from './code.ts';
import { gather, gain, LEAST, LOOSENS, MENDED, NAMES, shares, TEARS, worn } from './rules.ts';
import { Stock, type Fitting, type Level } from './stock.ts';

const O = SLOT.heavy * 4, N = NAMES.length;
const FAR = 70, THROW = 50, PATIENCE = 0.4, PIVOT = 0.4;
const CARS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police']);
const DOORS: PartName[] = ['doorFL', 'doorFR', 'doorRL', 'doorRR'];

export const fits = (v: Car) => !!v.model?.lods?.[1] && !v.trailer && !v.model.trailer && !sheds(v) && !(CARS.has(v.kind) && v.spec.l <= 7) && !v.model.doorNotes?.open;
const isBus = (v: Car) => v.kind === 'bus';

class Hang {
  a = new Hinge(); b = new Hinge();
  on: Fitting | null = null;
  side = 1; fold = 0; droop = 0; arm = 1; x = 0;
  roll = 0; yaw = 0;
  fresh = false;
}
interface Due { blow: Blow | null; vx: number; vz: number }
class Held {
  w: Wreck; model: Model;
  wear = new Float32Array(N);
  side = new Float32Array(N);
  due: (Due | null)[] = [null, null, null, null];
  hang: (Hang | null)[] = [null, null, null, null];
  rack = new Hinge();
  feel = new Feel();
  seen = -9; last = -9; waited = 0; waiting = false;
  level: Level | null = null;
  split: Split | null = null; splitKey = -1; splitOf: Part[] | null = null; splitAt = 0;
  constructor(w: Wreck) { this.w = w; this.model = w.car.model; this.feel.time = ((w.car.id || 0) % 97) * 0.37; }
}

const share = new Float32Array(N), m4 = new Matrix4(), t4 = new Matrix4(), lift = new Matrix4(), own = new Float32Array(INSTANCE), UP = new Vector3(0, 1, 0);
const hash = (n: number) => { const q = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return q - Math.floor(q); };
const coin = (v: Car, i: number) => (hash((v.id || 0) * 1.7 + i) < 0.5 ? -1 : 1);

export class Heavy {
  stage: Stage;
  stock: Stock;
  private due: Held[] = [];
  private frameNo = 0;
  private seed = 7;
  private warmed: Model | null = null;
  private cap: number;

  constructor(stage: Stage) {
    this.stage = stage; this.stock = new Stock(stage);
    this.cap = (CAPS[stage.ctx.config?.quality as keyof typeof CAPS] ?? CAPS.high).pieces;
    this.stock.gone = (from) => {
      const P = running()?.pieces;
      if (P) for (let i = P.length - 1; i >= 0; i--) if (P[i].cut.from === from) P.splice(i, 1);
    };
  }
  private rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  private of(w: Wreck): Held {
    let H: Held | undefined = w.own.heavy;
    if (!H) H = w.own.heavy = new Held(w);
    else if (H.model !== w.car.model) { H.model = w.car.model; H.hang.fill(null); H.level = null; H.splitKey = -1; }
    return H;
  }
  private far(v: Car) { const c = this.stage.ctx.camera; return c ? v.position.distanceTo(c.position) : 0; }
  private finest(m: Model) { return m.lods[0] !== m.lods[1] && this.stage.pick(m, 0) === 0 ? 0 : 1; }

  blow(w: Wreck, b: Blow) {
    const v = w.car;
    if (!fits(v)) return;
    const H = this.of(w), s = v.spec, replay = w.own.restoring === true;
    const echo = !replay && b.time > 0 && b.time >= H.last && b.time - H.last < 0.4;
    if (!echo) H.last = b.time;
    const hit = Math.min(1.2, b.amount * gain(s.tough)) * (echo ? 0.3 : 1);
    shares(b, s.w / 2, s.l / 2, (v.model.seat?.[2] ?? -s.l * 0.3) - 0.7, share);
    const near = !replay && this.far(v) < FAR;
    for (let i = 0; i < N; i++) {
      const a = hit * share[i];
      if (a <= 0) continue;
      H.wear[i] = gather(H.wear[i], a);
      if (a >= LEAST && (replay ? !H.side[i] : w.parts[NAMES[i]] === 'whole')) H.side[i] = this.wayOf(v, b, i);
      if (replay) continue;
      const q = H.hang[i];
      if (q) q.a.v += i < BUMPER_F ? 5 * a : 0.8 * a;
      if (a < LEAST) continue;
      const state = this.verdict(H, i);
      if (state) this.ask(H, i, b, near);
      else if (near && H.wear[i] > LOOSENS[i] * 0.5 && !v.waiting) this.stock.soon(v.model, this.finest(v.model), isBus(v));
    }
    if (H.waiting) this.settle(H, false);
  }

  private wayOf(v: Car, b: Blow, i: number) {
    if (i >= BUMPER_F) return Math.abs(b.x) > 0.08 * v.spec.w ? Math.sign(b.x) : coin(v, i);
    const by = b.by as Car | undefined;
    return by && by.yaw !== undefined && (by.speed ?? 0) * Math.cos(by.yaw - v.yaw) - (v.speed ?? 0) > 2 ? -1 : 1;
  }

  private verdict(H: Held, i: number): PartState | null {
    const now = H.w.parts[NAMES[i]], k = H.wear[i];
    if (now === 'gone') return null;
    if (k >= TEARS[i]) return 'gone';
    return now === 'whole' && k >= LOOSENS[i] ? 'loose' : null;
  }

  private ask(H: Held, i: number, b: Blow | null, near: boolean) {
    const v = H.w.car, c = velocityOf(v), pre = v.chassis?.preVel ?? c;
    H.due[i] = { blow: near ? b : null, vx: c.x * 0.7 + pre.x * 0.3, vz: c.z * 0.7 + pre.z * 0.3 };
    if (!H.waiting) { H.waiting = true; H.waited = 0; this.due.push(H); }
  }

  private settle(H: Held, force: boolean) {
    const w = H.w, v = w.car, m = v.model;
    if (v.waiting && !force) return;
    const l = this.finest(m), L = force ? this.stock.now(m, l, isBus(v)) : this.stock.soon(m, l, isBus(v));
    if (L === undefined) return;
    H.waiting = false;
    for (let i = 0; i < N; i++) {
      const d = H.due[i];
      if (!d) continue;
      H.due[i] = null;
      const state = this.verdict(H, i), f = L?.fit[i];
      if (!state || !f) continue;
      w.parts[NAMES[i]] = state; w.rev++;
      if (state === 'loose') { H.hang[i] = new Hang(); H.hang[i]!.fresh = !!d.blow; }
      else if (d.blow && this.far(v) < THROW) this.fling(v, L!, f, i, d);
      this.stage.tell(v, NAMES[i], state);
    }
  }

  private fling(v: Car, L: Level, f: Fitting, i: number, d: Due) {
    const D = running();
    if (!D || !v.color) return;
    const name = NAMES[i], b = d.blow!;
    let cut: Cut | null;
    if (f.real) { this.stage.batches(L.from, L.l); cut = measureSplit(splitAuthored(L.from, [name], this.stage.drop)?.pieces[name] ?? [], L.from); }
    else cut = this.stock.cut(L, i);
    if (!cut) return;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), side = i === MIRROR_L ? -1 : 1, along = b.by ? (cut.mid[2] < b.z ? -0.8 : 0.8) : 0.4;
    const turn = new Quaternion().setFromAxisAngle(UP, v.yaw);
    if (v.object?.quaternion) turn.copy(v.object.quaternion);
    const at = new Vector3(...cut.mid).applyQuaternion(turn).add(v.position);
    let ox = side * c + along * s, oz = along * c - side * s;
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    let mx = d.vx, mz = d.vz;
    const nx = b.nx * c + b.nz * s, nz = b.nz * c - b.nx * s, into = mx * nx + mz * nz;
    if (into > 0) { const k = b.by ? 0.3 : 1; mx -= nx * into * k; mz -= nz * into * k; }
    const ml = Math.hypot(mx, mz);
    if (ml > 14) { mx *= 14 / ml; mz *= 14 / ml; }
    const push = 1.6 + this.rnd() * 0.8, [sx, sy, sz] = cut.size;
    const up = sy <= sx && sy <= sz ? new Vector3(0, 1, 0) : sz <= sx ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    const data = new Float32Array(INSTANCE);
    data[0] = v.color.r; data[1] = v.color.g; data[2] = v.color.b; data[3] = v.health <= 0 ? 1 : Math.min(0.85, (1 - v.health / 100) * 0.85);
    data[5] = v.spec.l / 2; data[8] = v.dirt ?? 0; data[15] = v.spec.w / 2;
    while (D.pieces.length >= this.cap) D.pieces.shift();
    D.pieces.push({
      cut, car: v, by: (b.by as Car | undefined) ?? null, at, turn,
      vel: new Vector3(mx + ox * push, 1.2 + this.rnd() * 0.8, mz + oz * push),
      spin: new Vector3(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).normalize().multiplyScalar(8 + this.rnd() * 6),
      ground: groundAt(this.stage.ctx.physics, at.x, v.position.y + 1, at.z, v.position.y), gx: at.x, gz: at.z,
      age: 0, still: false, calm: 0, down: false, up, oneWay: false, bounce: 0.35, drag: 0.7, reach: Math.max(sx, sy, sz) / 2, outX: ox, outZ: oz,
      name, l: L.l, data, fade: 1, shed: { batches: this.stage.batches(cut.parts, L.l) },
    });
  }

  worn(w: Wreck, k: number) {
    const v = w.car;
    if (!fits(v)) return;
    if (k < 1) {
      const H: Held | undefined = w.own.heavy;
      if (!H) return;
      for (let i = 0; i < N; i++) {
        const n = NAMES[i], state = w.parts[n];
        H.wear[i] *= k;
        if (state === 'whole') continue;
        const from = state === 'gone' && TEARS[i] < Infinity ? TEARS[i] : LOOSENS[i];
        if (H.wear[i] > 0 ? H.wear[i] < from * MENDED : k < MENDED) { w.parts[n] = 'whole'; w.rev++; H.hang[i] = null; this.stage.tell(v, n, 'whole'); }
      }
      return;
    }
    const H = this.of(w), z = w.zones;
    for (let i = 0; i < N; i++) {
      const a = worn(z, i);
      if (a <= H.wear[i]) continue;
      H.wear[i] = a;
      if (i >= BUMPER_F && !H.side[i]) { const j = i === BUMPER_F ? 0 : 2; H.side[i] = Math.abs(z[j] - z[j + 1]) > 0.05 ? (z[j] > z[j + 1] ? -1 : 1) : coin(v, i); }
      if (w.own.restoring !== true && this.verdict(H, i)) this.ask(H, i, null, false);
    }
  }

  mend(w: Wreck) {
    const H: Held | undefined = w.own.heavy;
    if (!H) return;
    for (const n of NAMES) w.parts[n] = 'whole';
    w.data.fill(0, O, O + 16);
    H.waiting = false;
    delete w.own.heavy;
  }

  frame(dt: number) {
    this.frameNo++;
    this.stock.work();
    for (let i = this.due.length - 1; i >= 0; i--) {
      const H = this.due[i];
      if (H.waiting) { H.waited += dt; this.settle(H, H.waited > PATIENCE && !H.w.car.waiting && this.far(H.w.car) < FAR); }
      if (!H.waiting) this.due.splice(i, 1);
    }
    const v = this.stage.ctx.services?.player?.vehicle as Car | null | undefined, m = v?.model;
    if (v && m && m !== this.warmed && !v.waiting && (!m.stream || m.stream.state === 'ready' || m.stream.state === 'failed') && this.stage.pick(m, 0) === 0) {
      this.warmed = m;
      if (v.spec && isHeavy(v) && fits(v)) this.stock.soon(m, 0, isBus(v));
    }
  }

  pack(f: Drawn) {
    const w = f.w, D = w.data, P = w.parts;
    let any = false;
    for (let i = 0; i < N; i++) if (P[NAMES[i]] !== 'whole') { any = true; break; }
    let H: Held | undefined = w.own.heavy;
    if (!any) { if (H?.level) { D.fill(0, O, O + 16); H.level = null; H.hang.fill(null); } return; }
    if (!H && !fits(w.car)) return;
    H = this.of(w);
    D.fill(0, O, O + 16); H.level = null;
    if (f.l > 1 || (!f.mine && f.dist > FAR && P.mirrorL !== 'gone' && P.mirrorR !== 'gone')) return;
    const v = w.car, L = this.stock.soon(v.model, f.l, isBus(v));
    if (!L) return;
    H.level = L;
    if (this.frameNo - H.seen > 2) H.feel.forget();
    H.seen = this.frameNo;
    const dt = Math.min(f.dt, 0.1), F = H.feel, fade = f.mine ? 1 : 1 - ramp(FAR - 15, FAR, f.dist);
    F.sense(v.speed || 0, v.accel || 0, v.yawRate || 0, v.position.y, v.heaveV || 0, dt);
    D[O + 12] = L.boxA; D[O + 13] = L.boxB;
    for (let i = 0; i < N; i++) {
      const state = P[NAMES[i]], fit = L.fit[i];
      if (state === 'whole') { H.hang[i] = null; continue; }
      if (!fit) continue;
      if (state === 'gone') { if (i < BUMPER_F && !fit.real) D[O + i * 2] = GONE; if (i < BUMPER_F || fit.real) continue; }
      if (fade <= 0) continue;
      const q = (H.hang[i] ??= new Hang());
      if (q.on !== fit) this.seat(H, q, fit, i);
      if (i < BUMPER_F) {
        swingMirror(q.a, F, q.side, dt);
        q.yaw = -q.side * (q.fold + q.a.v * 0.03) * fade; q.roll = -q.side * (q.droop + q.a.x) * fade;
        if (!fit.real) { D[O + i * 2] = q.yaw; D[O + i * 2 + 1] = q.roll; }
        continue;
      }
      const end = i === BUMPER_F ? 1 : -1, j = i - BUMPER_F;
      swingBumper(q.a, q.b, F, end, dt);
      q.roll = -q.side * Math.asin(clamp(q.a.x / q.arm, -1, 1)) * fade;
      q.yaw = q.side * end * Math.asin(clamp(q.b.x / q.arm, -1, 1)) * fade;
      if (fit.real) continue;
      D[O + 4 + j * 2] = q.roll; D[O + 5 + j * 2] = q.yaw; D[O + 10 + j] = q.x;
      const R = i === BUMPER_F ? L.fit[RACK] : null;
      if (R) {
        H.rack.step(dt, F.accel * 0.5 + F.heave * 0.4 + F.road(4) * 8);
        D[O + 8] = -Math.max(0.02, H.rack.x) * fade; D[O + 9] = -q.side * 0.12 * fade;
        D[O + 14] = R.pivot[1]; D[O + 15] = R.pivot[2];
      }
    }
  }

  private seat(H: Held, q: Hang, f: Fitting, i: number) {
    const first = !q.on, v = H.w.car, k = clamp((H.wear[i] - LOOSENS[i]) / 0.35, 0.25, 1);
    q.on = f;
    const fresh = first && q.fresh;
    if (i < BUMPER_F) {
      q.side = i === MIRROR_L ? -1 : 1;
      const push = H.side[i] || 1, reach = Math.max(0.15, Math.abs((q.side < 0 ? f.lo[0] : f.hi[0]) - f.pivot[0]));
      const hangs = k > 0.5;
      if (f.pivot[2] - (f.lo[2] + f.hi[2]) / 2 > reach * 0.6) {
        q.fold = -(0.2 + 0.2 * k); q.droop = (hangs ? 0.3 : 0.15) + 0.1 * k;
      } else {
        q.fold = push * (0.55 + 0.35 * k);
        q.droop = hangs ? 0.8 + 0.25 * k : 0.15 + 0.3 * k;
      }
      if (first) {
        const give = hangs ? Math.min(0.3, q.droop) : 0.12;
        q.a.set(0, -give, give, hangs ? 60 : 180, hangs ? 3.5 : 10);
        q.a.v = fresh ? 5 : 0;
      }
      return;
    }
    q.side = H.side[i] || coin(v, i);
    const half = (f.hi[0] - f.lo[0]) / 2;
    q.x = -q.side * half * 0.8; q.arm = half * 1.8;
    const tall = f.hi[1] - f.lo[1], most = clamp(0.36 - Math.max(0, tall - 0.25) * 0.6, 0.2, 0.36);
    const room = clamp(f.lo[1] - 0.04, 0.04, most), rest = Math.min(room, 0.14 + 0.12 * k);
    q.a.set(rest, 0.02, room, 80, 6, 0.4);
    q.b.set(0.05 + 0.07 * k, 0.01, 0.2, 60, 6);
    if (first) {
      q.a.x = fresh ? 0.02 : rest; q.a.v = fresh ? 0.8 : 0;
      q.b.x = q.b.rest;
      if (i === BUMPER_F) { H.rack.set(0.25 + 0.25 * k, 0.05, 0.8, 50, 4); H.rack.x = fresh ? 0.05 : H.rack.rest; H.rack.v = fresh ? 3 : 0; }
    }
  }

  draw(f: Drawn) {
    const H: Held | undefined = f.w.own.heavy, L = H?.level;
    if (!H || !L?.real || H.seen !== this.frameNo) return false;
    const w = f.w, v = w.car, A = authoredOf(f.parts);
    if (!A) return false;
    let key = 0;
    for (let i = 0; i < N; i++) if (L.fit[i]?.real && w.parts[NAMES[i]] !== 'whole') key |= 1 << i;
    if (!key) return false;
    const leaves = v.leaves?.active ? v.leaves.leaves : null;
    for (let j = 0; j < 4; j++) if (this.openness(v, leaves, j) > 0.001) {
      if (!A.parts[DOORS[j]]) return false;
      key |= 16 << j;
    }
    const now = performance.now();
    if (key !== H.splitKey || f.parts !== H.splitOf || now - H.splitAt > 250) {
      const ids: PartName[] = [];
      for (let i = 0; i < N; i++) if (key & (1 << i)) ids.push(NAMES[i]);
      for (let j = 0; j < 4; j++) if (key & (16 << j)) ids.push(DOORS[j]);
      H.split = splitAuthored(f.parts, ids, this.stage.drop); H.splitKey = key; H.splitOf = f.parts; H.splitAt = now;
    }
    const S = H.split;
    if (!S) return false;
    const d = f.d, pitch = d[12], roll = d[13];
    d[10] = 0;
    this.stage.put(S.body, f.l, f.base, d);
    own.set(d); own[12] = own[13] = own[14] = 0;
    lift.set(1, -roll, 0, roll * PIVOT, roll, 1, -pitch, d[14], 0, pitch, 1, -pitch * PIVOT, 0, 0, 0, 1).premultiply(f.base);
    for (let i = 0; i < N; i++) {
      const piece = S.pieces[NAMES[i]], q = H.hang[i], fit = L.fit[i];
      if (!piece?.length || !q || !fit || w.parts[NAMES[i]] !== 'loose') continue;
      const x = i < BUMPER_F ? fit.pivot[0] : q.x, y = i < BUMPER_F ? fit.pivot[1] : fit.hi[1], z = i < BUMPER_F ? fit.pivot[2] : (fit.lo[2] + fit.hi[2]) / 2;
      m4.makeRotationY(q.yaw).multiply(t4.makeRotationZ(q.roll)).setPosition(x, y, z).multiply(t4.makeTranslation(-x, -y, -z));
      const up = fit.real!.parent, j = up ? DOORS.indexOf(up) : -1;
      if (j >= 0 && key & (16 << j)) m4.premultiply(openMatrix(A.parts[up!]!, this.openness(v, leaves, j), t4));
      this.stage.put(piece, f.l, m4.premultiply(lift), own);
    }
    for (let j = 0; j < 4; j++) if (key & (16 << j)) {
      const leaf = S.pieces[DOORS[j]];
      if (leaf?.length) this.stage.put(leaf, f.l, m4.multiplyMatrices(lift, openMatrix(A.parts[DOORS[j]]!, this.openness(v, leaves, j), t4)), own);
    }
    return true;
  }

  private openness(v: Car, leaves: readonly { id: string; open: number }[] | null, j: number) {
    let k = j === 0 ? v.flap || 0 : 0;
    if (leaves) for (let i = 0; i < leaves.length; i++) if (leaves[i].id === SLOTS[j]) k = Math.max(k, leaves[i].open);
    return k;
  }

  release(parts: Part[]) { this.stock.release(parts); }
}

let live: Heavy | null = null;
export const heavy = () => live;

export const slice: Slice = {
  open(stage) { live = new Heavy(stage); },
  blow: (w, b) => live?.blow(w, b),
  worn: (w, k) => live?.worn(w, k),
  mend: (w) => live?.mend(w),
  frame: (dt) => live?.frame(dt),
  pack: (f) => live?.pack(f),
  draw: (f) => live?.draw(f) ?? false,
  release: (parts) => live?.release(parts),
};
