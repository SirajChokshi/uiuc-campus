import { Frustum, Matrix4, Quaternion, Sphere, Vector3 } from 'three';
import { GROUP } from '../../../../core/physics.ts';
import { INSTANCE, type Batch } from '../../batch.ts';
import { packBand } from '../../bugdrive/bumper.ts';
import { pose } from '../../dooranim/draw.ts';
import { SLOTS } from '../../dooranim/mark.ts';
import { layoutFor } from '../../dooranim/layout.ts';
import type { Model, Part } from '../../model.ts';
import type { Car } from '../../vehicle.ts';
import { glazed } from '../../wipeout/pane.ts';
import type { Blow } from '../api.ts';
import { authoredOf, openMatrix, type Authored } from '../authored/index.ts';
import { SLOT, type Drawn, type Stage, type Wreck } from '../state.ts';
import { BAND_AT, BEAM_AT, DOORS_AT, packMount } from './bits.ts';
import { chipParts, Chips } from './chips.ts';
import { clamp } from './cut.ts';
import { advance, drop, groundAt, knock, velocityOf, type Moving } from './motion.ts';
import { carveAndSplit, dropWith, forgetSplits, measureSplit, realLevel, realMask, realOf, realPart, splitOff } from './real.ts';
import { opens, Stock, type Made } from './stock.ts';
import { BEARS, DOORS, FINISHING, kindOf, LOOSENED, shares, strain, TEARABLE, TRUNK, type Kind, type Tearable } from './wear.ts';

export const CAPS = {
  low: { pieces: 6, calls: 8, chips: 80, seen: 50, cars: 3 },
  medium: { pieces: 8, calls: 10, chips: 120, seen: 60, cars: 4 },
  high: { pieces: 10, calls: 12, chips: 160, seen: 70, cars: 5 },
  ultra: { pieces: 14, calls: 16, chips: 240, seen: 90, cars: 6 },
};
const LIFE = 60, LINGER = 40, FADE = 1.5;
const CALM = 1, HURRY = 3;
const PATIENCE = 0.5;
const AHEAD: Tearable[] = ['bumperF', 'bumperR', 'mirrorL', 'mirrorR'];
const PIVOT = 0.4;
const BEAM_FAR = 45, BEAM_CARS = 8;

interface Own {
  strain: Float32Array;
   
  gone: number; asked: number; never: number;
  bands: number[];
  leaves: number; leaf: number[];
  bay: number;
  beams: number;
  restored: boolean;
  l: number;
  last: number;
  model: Model;
  fit?: { from: Part[] | null; gone: number };
  known?: Authored | null;
}
interface Due { w: Wreck; i: number; b: Blow | null; wait: number; vx: number; vz: number; px: number; pz: number; given: boolean }

export interface Piece extends Moving {
  name: Tearable; l: number; data: Float32Array; fade: number;
  shed: { batches: Batch[] };
}

const FEEL: Record<Kind, { bounce: number; drag: number; spin: number; lift: number; push: number }> = {
  bumper: { bounce: 0.3, drag: 0.65, spin: 7, lift: 2, push: 2 },
  mirror: { bounce: 0.35, drag: 0.7, spin: 14, lift: 1.6, push: 1.6 },
  door: { bounce: 0.22, drag: 0.7, spin: 4.5, lift: 1.2, push: 1.5 },
  hood: { bounce: 0.25, drag: 0.6, spin: 5, lift: 3.4, push: 2 },
  trunk: { bounce: 0.25, drag: 0.6, spin: 4.5, lift: 2.6, push: 2 },
};

const share = new Float32Array(TEARABLE.length);
const m4 = new Matrix4(), t4 = new Matrix4(), lift = new Matrix4(), one = new Vector3(), o3 = new Vector3(), d3 = new Vector3();
const own = new Float32Array(INSTANCE), UP = new Vector3(0, 1, 0);

function lostOf(w: Wreck) {
  let bits = 0;
  for (let i = 0; i < TRUNK; i++) if (w.parts[TEARABLE[i]] === 'gone') bits |= 1 << i;
  if (w.parts.trunk === 'gone' && realOf(w.car.model)) bits |= 1 << TRUNK;
  return bits;
}

export function sheds(v: Car) {
  const m = v.model, s = v.spec;
  return !!m?.lods?.[1] && !s.two && !v.trailer && !m.doorTime && !m.trailer && s.l <= 7 && (s.mass ?? 1500) <= 3200 && !/plow|cart/.test(m.key) && !m.doorNotes?.open;
}

export class Debris {
  readonly pieces: Piece[] = [];
  readonly chips: Chips;
  readonly stock: Stock;
  private stage: Stage;
  private caps: (typeof CAPS)['high'];
  private due: Due[] = [];
  private flake = chipParts();
  private warm = 30;
  private opened = 0;
  private view = new Frustum();
  private ball = new Sphere();
  private seed = 11;

  constructor(stage: Stage) {
    this.stage = stage;
    this.caps = CAPS[stage.ctx.config?.quality as keyof typeof CAPS] ?? CAPS.high;
    this.chips = new Chips(this.caps.chips);
    this.chips.terrain = (x, z, y) => stage.ctx.services?.world?.groundY?.(x, z, y) ?? NaN;
    dropWith(stage.drop);
    this.stock = new Stock(stage);
    this.stock.gone = (from) => { for (let i = this.pieces.length - 1; i >= 0; i--) if (this.pieces[i].cut.from === from) this.pieces.splice(i, 1); };
  }

  private rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  private sym(k: number) { return (this.rnd() * 2 - 1) * k; }
  private far(v: Car) { return v.position.distanceTo(this.stage.ctx.camera.position); }

  private of(w: Wreck): Own {
    let O: Own | undefined = w.own.debris;
    if (!O) {
      const v = w.car, near = v.driver === 'player' || this.far(v) < 25;
      O = w.own.debris = { strain: new Float32Array(TEARABLE.length), gone: 0, asked: 0, never: 0, bands: [0, 0], bay: 0, beams: 0, leaves: 0, leaf: [-1, -1, -1, -1], restored: false, l: near ? 0 : 1, last: -9, model: v.model };
    }
    return O;
  }

  blow(w: Wreck, b: Blow) {
    const v = w.car;
    if (v.spec.two || !v.model?.lods) return;
    const O = this.of(w), replay = w.own.restoring === true, near = !replay && this.far(v) < this.caps.seen;
    if (replay) O.restored = true;
    const echo = !replay && b.time > 0 && b.time - O.last < 0.4 && b.time >= O.last;
    if (!echo && !replay) O.last = b.time;
    if (near && !echo) this.scatter(v, b);
    if (!sheds(v) || (v.waiting && !replay)) return;
    const s = strain(b.amount) * (echo ? 0.3 : 1);
    if (s <= 0) return;
    shares(b, this.stock.placesOf(v.model, v.kind), share);
    const lost = lostOf(w);
    let door = -1;
    for (let i = 0; i < TEARABLE.length; i++) {
      const name = TEARABLE[i], kind = kindOf(name), add = s * share[i];
      if (add <= 0 || (lost | O.never) & (1 << i)) continue;
      O.strain[i] += add;
      const bears = BEARS[kind] * (w.parts[name] === 'loose' ? LOOSENED : 1);
      if (O.strain[i] >= bears && add >= bears * FINISHING) {
        if (kind === 'door') { if (door < 0 || O.strain[i] > O.strain[door]) door = i; } else this.lose(w, i, near ? b : null, replay);
      } else if (near && O.strain[i] > bears * 0.3) this.prepare(w, O, i);
    }
    if (door >= 0 && !(lost & DOORS) && !this.due.some((d) => d.w === w && DOORS & (1 << d.i))) this.lose(w, door, near ? b : null, replay);
  }

  worn(w: Wreck, k: number) {
    const v = w.car;
    if (v.spec.two || !sheds(v)) return;
    if (w.own.restoring === true) this.of(w).restored = true;
    const O = this.of(w);
    if (k < 1) {
      for (let i = 0; i < O.strain.length; i++) O.strain[i] *= k;
      if (k < 0.6 && lostOf(w)) { this.mend(w); O.restored = false; }
      return;
    }
    this.follow(w, O);
    if (O.restored || this.far(v) > this.caps.seen) return;
    const z = w.zones, lost = lostOf(w) | O.never;
    const wear = (i: number, a: number, from: number) => {
      if (a < from || lost & (1 << i)) return;
      O.strain[i] = Math.max(O.strain[i], BEARS[kindOf(TEARABLE[i])]);
      this.lose(w, i, null, false);
    };
    wear(0, Math.max(z[0], z[1]), 0.8); wear(1, Math.max(z[2], z[3]), 0.85);
    wear(3, z[4], 0.7); wear(4, z[6], 0.7);
  }

  mend(w: Wreck) {
    const O: Own | undefined = w.own.debris;
    if (O) {
      for (const n of TEARABLE) if (w.parts[n] === 'gone' && (n !== 'trunk' || realOf(O.model))) w.parts[n] = 'whole';
      this.hide(w, O, ~0);
    }
    w.dents.bare = 0;
    this.due = this.due.filter((d) => d.w !== w);
    if (w.car.alive === false) return;
    for (let i = this.pieces.length - 1; i >= 0; i--) if (this.pieces[i].car === w.car) this.pieces.splice(i, 1);
    this.chips.clear(w.car);
  }

  private hide(w: Wreck, O: Own, bits: number) {
    O.gone &= ~bits; O.asked &= ~bits;
    if (bits & 1) O.bands[0] = 0;
    if (bits & 2) O.bands[1] = 0;
    if (bits & 4) O.bay = 0;
    if (O.fit) O.fit.from = null;
    for (let i = 5; i < TRUNK; i++) if (bits & (1 << i) && O.leaf[i - 5] >= 0) { O.leaves &= ~(1 << O.leaf[i - 5]); O.leaf[i - 5] = -1; }
    w.dents.bare = O.bands[0] || O.bands[1];
    this.fill(w, O);
  }

  private follow(w: Wreck, O: Own) {
    const v = w.car;
    if (O.model !== v.model) { this.hide(w, O, ~0); O.never = 0; O.model = v.model; delete O.fit; }
    const want = lostOf(w);
    if (want) {
      const A = realOf(v.model);
      if (A && A !== O.known) { O.known = A; O.never = 0; O.asked &= O.gone; }
    }
    if (want === O.asked) return;
    if (O.asked & ~want) this.hide(w, O, O.asked & ~want);
    if (v.waiting || !sheds(v)) return;
    const more = want & ~O.asked;
    O.asked = want;
    for (let i = 0; i < TEARABLE.length; i++) if (more & (1 << i)) {
      const d: Due = { w, i, b: null, wait: 0, vx: 0, vz: 0, px: 0, pz: 0, given: true };
      if (!this.settle(d, false)) this.due.push(d);
    }
  }

  private source(v: Car, O: Own, name: Tearable) {
    const m = v.model, l = Math.min(this.stage.pick(m, Math.min(O.l, 1)), 1);
    const r = realLevel(m, l, name, this.stage.pick);
    if (r >= 0) return { l: r, from: glazed(v, m.lods[r]) };
    return { l, from: opens(name) ? glazed(v, m.lods[l]) : m.lods[l] };
  }

  private pinned(from: Part[], name: Tearable) {
    const p = authoredOf(from)?.parts[name];
    return p ? !p.separable : name === 'trunk';
  }

  private prepare(w: Wreck, O: Own, i: number) {
    const name = TEARABLE[i], { l, from } = this.source(w.car, O, name);
    if (realPart(from, name)) { this.ready(from, l, (O.gone & realMask(from)) | (1 << i), name); return; }
    if (authoredOf(from)?.parts[name] || i === TRUNK) return;
    if (opens(name) && !this.stock.carves(w.car.model, l)) return;
    const made = this.stock.known(from, name);
    if (made === undefined) this.stock.soon(w.car.model, l, from, name);
    else if (made && made.hole >= 0) this.stock.soonBody(from, this.mask(from, O.gone) | (1 << made.hole), false);
  }

  private warming: { from: Part[]; l: number; bits: number; name: Tearable }[] = [];
  private ready(from: Part[], l: number, bits: number, name: Tearable) {
    if (this.warming.length < 12 && !this.warming.some((q) => q.from === from && q.bits === bits)) this.warming.push({ from, l, bits, name });
  }

  private mask(from: Part[], gone: number) {
    let mask = 0;
    for (let i = 2; i < TRUNK; i++) if (gone & (1 << i)) { const q = this.stock.known(from, TEARABLE[i]); if (q && q.hole >= 0) mask |= 1 << q.hole; }
    return mask;
  }

  private lose(w: Wreck, i: number, b: Blow | null, replay: boolean) {
    if (this.due.some((d) => d.w === w && d.i === i)) return;
    const v = w.car;
    if (replay) {
      const O = this.of(w), name = TEARABLE[i];
      if (v.waiting) { w.parts[name] = 'gone'; return; }
      const { l, from } = this.source(v, O, name);
      if (realPart(from, name)) { w.parts[name] = 'gone'; this.riders(w, from, name, false); return; }
      if (this.pinned(from, name)) { O.never |= 1 << i; return; }
      if (opens(name) && !this.stock.carves(v.model, l)) return;
      if (this.stock.now(v.model, l, from, name)) w.parts[name] = 'gone'; else O.never |= 1 << i;
      return;
    }
    const c = velocityOf(v), pre = v.chassis?.preVel;
    const d: Due = { w, i, b, wait: 0, vx: c.x, vz: c.z, px: pre?.x ?? c.x, pz: pre?.z ?? c.z, given: false };
    if (!this.settle(d, false)) this.due.push(d);
  }

  private settle(d: Due, force: boolean): boolean {
    const { w, i } = d, v = w.car, O = this.of(w), name = TEARABLE[i], m = v.model, bit = 1 << i;
    if (d.given && w.parts[name] !== 'gone') return true;
    const { l, from } = this.source(v, O, name);
    if (realPart(from, name)) return this.settleReal(d, O, l, from);
    if (this.pinned(from, name)) {
      if (d.given) O.gone |= bit; else O.never |= bit;
      return true;
    }
    if (opens(name) && !this.stock.carves(m, l)) {
      if (d.given) O.gone |= bit;
      return true;
    }
    let made = this.stock.known(from, name);
    if (made === undefined) {
      if (!force) { this.stock.soon(m, l, from, name, true); return false; }
      made = this.stock.now(m, l, from, name);
    }
    if (!made) { O.never |= bit; if (d.given && opens(name)) O.gone |= bit; return true; }
    if (made.hole >= 0 && d.given) this.stock.soonBody(from, this.mask(from, O.gone) | (1 << made.hole), true);
    else if (made.hole >= 0) {
      const mask = this.mask(from, O.gone) | (1 << made.hole);
      if (!this.stock.hasBody(from, mask)) {
        if (!force) { this.stock.soonBody(from, mask, true); return false; }
        this.stock.openNow(from, mask);
      }
    }
    O.gone |= bit; O.asked |= bit;
    if (made.band) {
      O.bands[i] = packBand(made.band);
      if (!w.dents.bare) w.dents.bare = O.bands[i];
    }
    if (made.bay) O.bay = made.bay;
    if (made.leaf >= 0) { O.leaves |= 1 << made.leaf; O.leaf[i - 5] = made.leaf; }
    this.fill(w, O);
    if (d.given) return true;
    w.parts[name] = 'gone'; w.rev++;
    if (d.b) this.fling(v, name, made, l, d);
    this.stage.tell(v, name, 'gone');
    return true;
  }

  private settleReal(d: Due, O: Own, l: number, from: Part[]) {
    const { w, i } = d, v = w.car, name = TEARABLE[i], bit = 1 << i;
    let cut = null;
    if (!d.given) {
      const up = authoredOf(from)!.parts[name]!.parent;
      if (up && w.parts[up] === 'gone') { O.never |= bit; return true; }
    }
    if (d.b && !d.given) {
      const was = O.gone & realMask(from);
      this.stage.batches(from, l);
      cut = measureSplit(splitOff(from, was | bit).pieces[name] ?? [], from);
      if (!cut) { O.never |= bit; return true; }
    }
    O.gone |= bit; O.asked |= bit;
    this.fill(w, O);
    if (d.given) return true;
    w.parts[name] = 'gone'; w.rev++;
    if (cut) this.fling(v, name, { cut, hole: -1, fill: [], leaf: -1 }, l, d);
    this.stage.tell(v, name, 'gone');
    this.riders(w, from, name, true);
    return true;
  }

  private riders(w: Wreck, from: Part[], name: Tearable, tell: boolean) {
    const A = authoredOf(from)!, O = this.of(w);
    for (let i = 0; i < TEARABLE.length; i++) {
      const n = TEARABLE[i], p = A.parts[n];
      if (p?.parent !== name || !p.separable || w.parts[n] === 'gone') continue;
      w.parts[n] = 'gone';
      if (tell) { O.gone |= 1 << i; O.asked |= 1 << i; this.stage.tell(w.car, n, 'gone'); }
    }
  }

  private fitTo(w: Wreck, O: Own, l: number, from: Part[]) {
    const F = (O.fit ??= { from: null, gone: 0 });
    if (F.from === from && F.gone === O.gone) return;
    const m = O.model, A = authoredOf(from), cut = O.gone & ~realMask(from);
    let ready = true, mirrors = 0, leaves = 0;
    const bands = [0, 0];
    for (let i = 0; i < TRUNK; i++) {
      if (!(cut & (1 << i)) || i === 2) continue;
      const name = TEARABLE[i];
      if (A?.parts[name]) continue;
      if (i >= 5) { if (O.leaf[i - 5] >= 0) leaves |= 1 << O.leaf[i - 5]; continue; }
      if (i < 2 && O.bands[i]) { bands[i] = O.bands[i]; continue; }
      if (i >= 3 && this.stock.mountOf(m)) { mirrors |= 1 << (i - 3); continue; }
      const at = Math.min(l, 1), src = m.lods[at], q = this.stock.known(src, name);
      if (q === undefined) { this.stock.soon(m, at, src, name, true); ready = false; }
      else if (q?.band) O.bands[i] = bands[i] = packBand(q.band);
      else if (q) mirrors |= 1 << (i - 3);
    }
    F.from = ready ? from : null; F.gone = O.gone;
    w.dents.bare = bands[0] || bands[1];
    const at = SLOT.debris * 4, D = w.data;
    D[at] = mirrors + DOORS_AT * leaves + BAND_AT * (bands[0] && bands[1] ? bands[1] : 0);
    const M = mirrors ? this.stock.mountOf(m) : null;
    if (M) [D[at + 1], D[at + 2]] = packMount(M); else D[at + 1] = D[at + 2] = 0;
    D[at + 3] = (cut & 4 ? O.bay : 0) + BEAM_AT * O.beams;
  }

  private fill(w: Wreck, O: Own) {
    if (realOf(O.model)) {
      const l = Math.min(this.stage.pick(O.model, Math.min(O.l, 1)), 1);
      this.fitTo(w, O, l, O.model.lods[l]);
      return;
    }
    const at = SLOT.debris * 4, D = w.data, mirrors = (O.gone >> 3) & 3;
    const second = O.bands[0] && O.bands[1] ? (w.dents.bare === O.bands[0] ? O.bands[1] : O.bands[0]) : 0;
    D[at] = mirrors + DOORS_AT * O.leaves + BAND_AT * second;
    const M = mirrors ? this.stock.mountOf(O.model) : null;
    if (M) [D[at + 1], D[at + 2]] = packMount(M); else D[at + 1] = D[at + 2] = 0;
    D[at + 3] = O.bay + BEAM_AT * O.beams;
  }

  private fling(v: Car, name: Tearable, made: Made, l: number, d: Due) {
    const b = d.b!, cut = made.cut, kind = kindOf(name), F = FEEL[kind], ph = this.stage.ctx.physics;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const wx = (x: number, z: number) => x * c + z * s, wz = (x: number, z: number) => z * c - x * s;
    const turn = new Quaternion().setFromAxisAngle(UP, v.yaw);
    if (v.object?.quaternion) turn.copy(v.object.quaternion);
    const at = new Vector3(...cut.mid).applyQuaternion(turn).add(v.position);
    const nx = wx(b.nx, b.nz), nz = wz(b.nx, b.nz);

    let ox: number, oz: number;
    const power = clamp(0.6 + b.amount * 0.7, 0.7, 1.3);
    if (kind === 'bumper' || kind === 'hood' || kind === 'trunk') {
      let side = Math.abs(b.x) > 0.2 ? Math.sign(b.x) : this.rnd() < 0.5 ? -1 : 1;
      const slide = (d.px * c - d.pz * s);
      if (Math.abs(slide) > 3) side = Math.sign(slide);
      const back = (cut.mid[2] < 0 ? 1 : -1) * (kind === 'hood' ? 0.5 : 0.45);
      const room = (sd: number) => {
        d3.set(wx(sd, back), 0, wz(sd, back)).normalize();
        return ph?.raycast(o3.set(v.position.x, v.position.y + 0.6, v.position.z), d3, 5, GROUP.static)?.dist ?? 5;
      };
      if (room(side) < 3.5 && room(-side) > room(side)) side = -side;
      ox = wx(side, back); oz = wz(side, back);
    } else {
      const side = cut.mid[0] < 0 ? -1 : 1;
      const along = b.by ? (cut.mid[2] < b.z ? -1 : 1) * 0.9 : 0.3;
      ox = wx(side, along); oz = wz(side, along);
    }
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;

    let mx = d.vx * 0.75 + d.px * 0.25, mz = d.vz * 0.75 + d.pz * 0.25;
    const into = mx * nx + mz * nz;
    if (into > 0) { const k = b.by ? 0.3 : 1; mx -= nx * into * k; mz -= nz * into * k; }
    const ml = Math.hypot(mx, mz);
    if (ml > 14) { mx *= 14 / ml; mz *= 14 / ml; }
    const push = F.push * power * (0.85 + this.rnd() * 0.3);
    const vel = new Vector3(mx + ox * push, F.lift * power * (0.8 + this.rnd() * 0.4), mz + oz * push);

    const [sx, sy, sz] = cut.size, up = new Vector3();
    let oneWay = false;
    if (kind === 'bumper') { up.set(0, 0, cut.mid[2] < 0 ? -1 : 1); oneWay = true; }
    else if (kind === 'door') up.set(cut.mid[0] < 0 ? -1 : 1, 0, 0);
    else if (kind === 'hood') up.set(0, 1, 0);
    else if (kind === 'trunk') up.set(0, sy <= sz ? 1 : 0, sy <= sz ? 0 : 1);
    else if (sy <= sx && sy <= sz) up.set(0, 1, 0); else if (sz <= sx) up.set(0, 0, 1); else up.set(1, 0, 0);

    const spin = new Vector3(this.sym(1), this.sym(1), this.sym(1)).normalize().multiplyScalar(F.spin * power * (0.7 + this.rnd() * 0.6));
    const D = new Float32Array(INSTANCE), spec = v.spec;
    D[0] = v.color.r; D[1] = v.color.g; D[2] = v.color.b; D[3] = v.health <= 0 ? 1 : Math.min(0.85, (1 - v.health / 100) * 0.85);
    D[5] = spec.l / 2; D[8] = v.dirt ?? 0; D[15] = spec.w / 2;
    const zone = kind === 'bumper' || kind === 'hood' || kind === 'trunk' ? (cut.mid[2] < 0 ? 0 : 2) : cut.mid[0] < 0 ? 4 : 6;
    D[16 + zone] = D[17 + zone] = kind === 'mirror' ? 0 : 0.3;

    const ground = groundAt(ph, at.x, v.position.y + 1, at.z, v.position.y);
    const q: Piece = {
      cut, car: v, by: (b.by as Car | undefined) ?? null, at, vel, turn, spin, ground, gx: at.x, gz: at.z, age: 0, still: false, calm: 0, down: false,
      up, oneWay, bounce: F.bounce, drag: F.drag, reach: Math.max(sx, sy, sz) / 2, outX: ox, outZ: oz,
      name, l, data: D, fade: 1, shed: { batches: this.stage.batches(cut.parts, l) },
    };
    this.room(q.shed.batches.length);
    this.pieces.push(q);
  }

  private room(calls: number) {
    const used = () => { let n = 0; const seen = new Set<Batch[]>(); for (const q of this.pieces) if (!seen.has(q.shed.batches)) { seen.add(q.shed.batches); n += q.shed.batches.length; } return n; };
    while (this.pieces.length && (this.pieces.length >= this.caps.pieces || used() + calls > this.caps.calls)) {
      let k = this.pieces.findIndex((q) => !this.seen(q.at.x, q.at.y, q.at.z, q.reach));
      if (k < 0) k = 0;
      this.pieces.splice(k, 1);
    }
  }

  private thrown = new WeakMap<object, number>();
  threw(v: object) { return (this.stage.ctx.time ?? 0) - (this.thrown.get(v) ?? -9) < 1; }

  private scatter(v: Car, b: Blow) {
    if (b.amount < 0.25) return;
    this.thrown.set(v, this.stage.ctx.time ?? 0);
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), nx = b.nx * c + b.nz * s, nz = b.nz * c - b.nx * s;
    const heavy = !sheds(v), k = clamp((b.amount - 0.2) / 0.7, 0, 1);
    const n = Math.round((6 + 26 * k) * (b.by ? 0.7 : 1) * (heavy ? 0.6 : 1) * (this.caps.chips / 160));
    const vel = velocityOf(v), pre = v.chassis?.preVel;
    let mx = vel.x * 0.6 + (pre?.x ?? vel.x) * 0.2, mz = vel.z * 0.6 + (pre?.z ?? vel.z) * 0.2;
    const into = mx * nx + mz * nz;
    if (into > 0 && !b.by) { mx -= nx * into; mz -= nz * into; }
    const ml = Math.hypot(mx, mz);
    if (ml > 8) { mx *= 8 / ml; mz *= 8 / ml; }
    const bx = clamp(b.x, -v.spec.w / 2, v.spec.w / 2), bz = clamp(b.z, -v.spec.l / 2, v.spec.l / 2);
    const x = v.position.x + bx * c + bz * s, z = v.position.z + bz * c - bx * s;
    const floor = groundAt(this.stage.ctx.physics, x, v.position.y + 1, z, v.position.y), y = v.position.y + clamp(b.y, 0.35, 0.9);
    const wide = clamp(b.spread, 0.25, 0.9), col = v.color, C = this.chips;
    const ends = Math.abs(b.nz) > 0.7;
    for (let i = 0; i < n; i++) {
      const t = this.sym(1), side = t < 0 ? -1 : 1, tx = -nz, tz = nx;
      const out = (0.5 + this.rnd() * 2) * (0.6 + k * 0.7), off = 0.2 + this.rnd() * (b.by ? 0.6 : 1.4);
      const carry = 0.5 + this.rnd() * 0.7, start = ends ? side * (wide * 0.5 + Math.abs(t) * 0.5) : t * wide;
      const plastic = this.rnd() < 0.45, g = 0.02 + this.rnd() * 0.03, big = this.rnd(), tone = 0.6 + this.rnd() * 0.4;
      const size = 0.05 + big * big * (0.09 + 0.07 * k);
      C.add(v, x + tx * start + nx * 0.05, y + this.sym(0.15), z + tz * start + nz * 0.05,
        mx * carry + tx * side * out + nx * off + this.sym(0.5), 0.3 + this.rnd() * (1.2 + 1.6 * k), mz * carry + tz * side * out + nz * off + this.sym(0.5),
        floor, size, plastic ? g : col.r * tone, plastic ? g : col.g * tone, plastic ? g * 1.05 : col.b * tone);
    }
  }

  private seen = (x: number, y: number, z: number, r: number) => {
    const e = this.stage.ctx.camera.position, dx = x - e.x, dz = z - e.z;
    if (dx * dx + dz * dz > this.caps.seen * this.caps.seen) return false;
    this.ball.center.set(x, y, z); this.ball.radius = r + 0.5;
    return this.view.intersectsSphere(this.ball);
  };

  frame(dt: number, cars: readonly Car[]) {
    this.opened = 0; this.beamed = 0;
    if (this.due.length) {
      for (let i = 0; i < this.due.length; i++) {
        const d = this.due[i];
        d.wait += dt;
        if (d.w.car.alive === false || this.stock.room.settle(this, this.settle, this.due, d, PATIENCE)) this.due.splice(i--, 1);
      }
    }
    this.ahead();
    const r = this.warming.shift();
    if (r) {
      const piece = splitOff(r.from, r.bits).pieces[r.name];
      if (piece?.length) { measureSplit(piece, r.from); this.stage.batches(r.from, r.l); this.stage.batches(piece, r.l); }
    }
    this.stock.work(CALM, HURRY);
    const cam = this.stage.ctx.camera;
    if (this.warm > 0) { this.warm--; const b = this.stage.batches(this.flake, 1)[0]; if (b) this.chips.warm(b, cam.position); }
    if (!this.pieces.length && !this.chips.count) return;
    this.view.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    if (this.chips.count) {
      this.chips.step(dt, cars, this.seen);
      const b = this.stage.batches(this.flake, 1)[0];
      if (b) this.chips.draw(b, this.seen);
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const q = this.pieces[i];
      q.age += dt;
      const vis = this.seen(q.at.x, q.at.y, q.at.z, q.reach);
      if (q.age > LIFE && !vis) { this.pieces.splice(i, 1); continue; }
      if (q.age > LIFE + LINGER && (q.fade -= dt / FADE) <= 0) { this.pieces.splice(i, 1); continue; }
      knock(q, cars);
      if (!q.still) advance(q, dt, this.stage.ctx.physics);
      if (!vis) continue;
      m4.compose(q.at, q.turn, one.setScalar(q.fade)).multiply(t4.makeTranslation(-q.cut.mid[0], -q.cut.mid[1], -q.cut.mid[2]));
      for (const b of q.shed.batches) b.add(m4, q.data);
      if (q.still || q.at.y - q.ground - drop(q) < 0.15) {
        const e = m4.elements, [sx, sy, sz] = q.cut.size;
        const ax = Math.hypot(e[0], e[2]) * sx, ay = Math.hypot(e[4], e[6]) * sy, az = Math.hypot(e[8], e[10]) * sz;
        const j = ax >= ay && ax >= az ? 0 : ay >= az ? 4 : 8, long = Math.max(ax, ay, az), short = ax + ay + az - long - Math.min(ax, ay, az);
        this.stage.shadow(t4.makeRotationY(Math.atan2(e[j], e[j + 2])).setPosition(q.at.x, q.ground, q.at.z), Math.max(0.15, short) * q.fade, long * q.fade);
      }
    }
  }

  private warmed: Model | null = null;
  private ahead() {
    const v = this.stage.ctx.services?.player?.vehicle as Car | null | undefined;
    const m = v?.model;
    if (!v || !m || m === this.warmed || v.waiting || !sheds(v) || (m.stream && m.stream.state !== 'ready' && m.stream.state !== 'failed') || this.stage.pick(m, 0) !== 0) return;
    this.warmed = m;
    for (const n of AHEAD) {
      if (realPart(m.lods[0], n)) this.ready(m.lods[0], 0, 1 << TEARABLE.indexOf(n), n);
      else if (!authoredOf(m.lods[0])?.parts[n]) this.stock.soon(m, 0, m.lods[0], n);
    }
  }

  pack(f: Drawn) {
    let O: Own | undefined = f.w.own.debris;
    if (!O) { if (!lostOf(f.w) || !sheds(f.w.car)) return; O = this.of(f.w); }
    O.l = f.l;
    this.follow(f.w, O);
    this.refit(f, O);
    if (O.beams || O.gone & 3) {
      O.beams = this.beamsFor(f, O);
      const at = SLOT.debris * 4 + 3;
      f.w.data[at] = (f.w.data[at] % BEAM_AT) + BEAM_AT * O.beams;
    }
  }

  private beamOf(f: Drawn, i: number) {
    const L = f.w.car.model.lods, n = TEARABLE[i];
    return (this.stock.known(L[f.l], n) ?? this.stock.known(L[1 - f.l], n))?.beam;
  }

  private beamsFor(f: Drawn, O: Own) {
    if (!(O.gone & 3) || f.l > 1 || (!f.mine && (f.dist > BEAM_FAR || this.beamed >= BEAM_CARS))) return 0;
    let bits = 0;
    for (let i = 0; i < 2; i++) {
      if (!(O.gone & (1 << i)) || !O.bands[i] || (O.fit && authoredOf(f.parts)?.parts[TEARABLE[i]])) continue;
      if (this.beamOf(f, i)) bits |= 1 << i;
      else if (this.stock.known(f.w.car.model.lods[f.l], TEARABLE[i]) === undefined) this.stock.soon(f.w.car.model, f.l, f.w.car.model.lods[f.l], TEARABLE[i]);
    }
    if (bits) this.beamed++;
    return bits;
  }
  private beamed = 0;

  private refit(f: Drawn, O: Own) {
    if (!O.fit && !(O.gone && realOf(O.model))) return;
    const was = f.w.dents.bare;
    this.fitTo(f.w, O, f.l, f.parts);
    const b = f.w.dents.bare;
    if (b !== was) { f.d[17] += 2 * ((b % 256) - (was % 256)); f.d[19] += 2 * (Math.floor(b / 256) - Math.floor(was / 256)); }
  }

  draw(f: Drawn): boolean {
    const O: Own | undefined = f.w.own.debris;
    if (O?.beams && f.d[20] >= 2) for (let i = 0; i < 2; i++) {
      const q = O.beams & (1 << i) ? this.beamOf(f, i) : undefined;
      if (q) for (const b of this.stage.batches(q, f.l)) { b.mesh.userData.noOcclude = true; b.add(f.base, f.d); }
    }
    if (O?.fit) {
      this.refit(f, O);
      const real = O.gone & realMask(f.parts);
      if (real) return this.drawReal(f, O, real);
    }
    if (!O || !(O.gone & 0b111100100)) return false;
    const v = f.w.car, m = v.model, from = f.parts;
    if (!this.stock.carves(m, f.l) || (!f.mine && (f.dist > this.caps.seen || this.opened >= this.caps.cars))) return false;
    let mask = 0;
    for (let i = 2; i < TRUNK; i++) {
      if (!(O.gone & (1 << i)) || i === 3 || i === 4) continue;
      if (O.fit && authoredOf(from)?.parts[TEARABLE[i]]) continue;
      const q = this.stock.known(from, TEARABLE[i]);
      if (q === undefined) this.stock.soon(m, f.l, from, TEARABLE[i], true);
      else if (q) mask |= 1 << q.hole;
    }
    if (!mask) return false;

    let open = 0;
    const leaves = v.leaves?.active ? v.leaves.leaves : null;
    if (leaves || v.flap > 0.001) {
      const L = layoutFor(m, v.kind);
      for (let i = 0; i < L.doors.length; i++) {
        const k = this.openness(v, i, L.doors[i].id);
        if (k <= 0.001 || mask & (1 << i)) continue;
        const j = SLOTS.indexOf(L.doors[i].id);
        if (j < 0) continue;
        const name = TEARABLE[5 + j];
        const q = this.stock.known(from, name);
        if (q === undefined) this.stock.soon(m, f.l, from, name, true);
        else if (q?.swing) open |= 1 << q.hole;
      }
    }
    let body = this.stock.body(from, mask | open);
    if (!body && open) { open = 0; body = this.stock.body(from, mask); }
    if (!body) return false;
    this.opened++;
    const d = f.d;
    d[10] = 0;
    this.stage.put(body, f.l, f.base, d);
    if (open) {
      const pitch = d[12], roll = d[13], L = layoutFor(m, v.kind);
      own.set(d); own[12] = own[13] = own[14] = 0;
      lift.set(1, -roll, 0, roll * PIVOT, roll, 1, -pitch, d[14], 0, pitch, 1, -pitch * PIVOT, 0, 0, 0, 1).premultiply(f.base);
      for (let i = 0; open >> i; i++) {
        if (!(open & (1 << i))) continue;
        const id = L.doors[i].id, sw = this.stock.known(from, TEARABLE[5 + SLOTS.indexOf(id)])!.swing!;
        this.stage.put(sw.parts, f.l, m4.multiplyMatrices(lift, pose(sw, this.openness(v, i, id), t4)), own);
      }
    }
    return true;
  }

  private drawReal(f: Drawn, O: Own, real: number): boolean {
    const v = f.w.car, m = v.model, from = f.parts, A = authoredOf(from)!, d = f.d;
    let mask = 0, open = 0, swing = 0;
    const cut = O.gone & ~real & (DOORS | 4);
    if (cut && this.stock.carves(m, f.l)) for (let i = 2; i < TRUNK; i++) {
      if (!(cut & (1 << i)) || A.parts[TEARABLE[i]]) continue;
      const q = this.stock.known(from, TEARABLE[i]);
      if (q === undefined) this.stock.soon(m, f.l, from, TEARABLE[i], true);
      else if (q && q.hole >= 0) mask |= 1 << q.hole;
    }
    const L = (v.leaves?.active || v.flap > 0.001) && this.stock.carves(m, f.l) ? layoutFor(m, v.kind) : null;
    for (let i = 0; L && i < L.doors.length; i++) {
      const id = L.doors[i].id, j = SLOTS.indexOf(id);
      if (j < 0 || O.gone & (1 << (5 + j)) || this.openness(v, i, id) <= 0.001) continue;
      if (A.parts[TEARABLE[5 + j]]) { swing |= 1 << (5 + j); continue; }
      const q = this.stock.known(from, TEARABLE[5 + j]);
      if (q === undefined) this.stock.soon(m, f.l, from, TEARABLE[5 + j], true);
      else if (q?.swing) open |= 1 << q.hole;
    }
    const S = splitOff(from, real | swing);
    let body = S.body;
    if (mask | open) {
      let carved = this.stock.body(from, mask | open);
      if (!carved && open) { open = 0; carved = mask ? this.stock.body(from, mask) : null; }
      if (carved) body = carveAndSplit(from, carved, real | swing);
    }
    d[10] = 0;
    this.stage.put(body, f.l, f.base, d);
    if ((swing | open) && L) {
      const pitch = d[12], roll = d[13];
      own.set(d); own[12] = own[13] = own[14] = 0;
      lift.set(1, -roll, 0, roll * PIVOT, roll, 1, -pitch, d[14], 0, pitch, 1, -pitch * PIVOT, 0, 0, 0, 1).premultiply(f.base);
      for (let i = 0; i < L.doors.length; i++) {
        const id = L.doors[i].id, j = SLOTS.indexOf(id);
        if (j < 0) continue;
        const name = TEARABLE[5 + j], k = this.openness(v, i, id);
        if (swing & (1 << (5 + j))) {
          const leaf = S.pieces[name];
          if (leaf?.length) this.stage.put(leaf, f.l, m4.multiplyMatrices(lift, openMatrix(A.parts[name]!, k, t4)), own);
        } else if (open & (1 << i)) {
          const sw = this.stock.known(from, name)!.swing!;
          this.stage.put(sw.parts, f.l, m4.multiplyMatrices(lift, pose(sw, k, t4)), own);
        }
      }
    }
    return true;
  }

  private openness(v: Car, i: number, id: string) {
    const k = v.leaves?.active ? v.leaves.leaves[i]?.open ?? 0 : 0;
    return id === 'fl' ? Math.max(k, v.flap || 0) : k;
  }

  release(parts: Part[]) {
    this.stock.release(parts);
    forgetSplits(parts);
    if (this.warming.length) this.warming = this.warming.filter((q) => q.from !== parts);
    for (let i = this.pieces.length - 1; i >= 0; i--) if (this.pieces[i].cut.from === parts) this.pieces.splice(i, 1);
  }
}
