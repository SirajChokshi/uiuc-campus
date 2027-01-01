import { Matrix4, type InterleavedBufferAttribute } from 'three';
import type { Ctx } from '../../../core/types.ts';
import type { Swing } from '../dooranim/split.ts';
import { advance, finish, type Steps } from '../dooranim/steps.ts';
import type { Model, Part } from '../model.ts';
import { packLater, restoreAhead } from '../packed.ts';
import type { Car } from '../vehicle.ts';
import { glazed } from '../wipeout/pane.ts';
import type { RearDoors, RearWay } from './api.ts';
import { carveBack, type Carved } from './carve.ts';
import { jammed, watchHarm } from './harm.ts';

type Lists = (parts: Part[]) => void;
type Put = (parts: Part[], m: Matrix4, d: Float32Array) => void;
interface Host { sound(v: Car, shut: boolean): void }

const HOLD = 10, FAST = 5, OPENING = 0.4, SHUTTING = 0.45, HURRIED = 0.22;
const BUDGET = 1.5, KEEP = 3;
const MISSES = 8, VERDICT = 3;

interface Level { job: Steps | null; cut: Carved | null; over: Map<Part[], { body: Part[]; made: Part[] }> }
const levels = new Map<Part[], Level>();
const ways = new WeakMap<Model, RearWay | null>();
const live = new Set<Back>();
let host: Host = { sound() {} };
let forget: Lists = () => {};

export const keepRear = (h: Host, ctx?: Ctx) => { host = h; watchHarm(ctx ?? null); };

function levelOf(m: Model, parts: Part[]) {
  let l = levels.get(parts);
  if (l) return l;
  if (levels.size >= KEEP) releaseRear(levels.keys().next().value!);
  const made: Level = (l = { job: null, cut: null, over: new Map() });
  l.job = (function* (): Steps {
    for (const { geo } of parts) yield* restoreAhead((geo.attributes.position as InterleavedBufferAttribute).data);
    made.cut = yield* carveBack(m, parts);
    ways.set(m, made.cut?.way ?? null);
    if (made.cut) for (const { geo } of made.cut.made) if (!geo.userData.lent) packLater(geo);
  })();
  levels.set(parts, l);
  return l;
}

function work(l: Level, ms: number) {
  if (!l.job) return;
  if (ms === Infinity) finish(l.job); else if (!advance(l.job, ms)) return;
  l.job = null;
}

function free(parts: Part[]) {
  for (const { geo } of parts) {
    if (geo.userData.lent) for (const name in geo.attributes) geo.deleteAttribute(name);
    geo.dispose();
  }
}
function dropOver(l: Level) { for (const o of l.over.values()) { forget(o.body); free(o.made); } l.over.clear(); }

export function releaseRear(parts: Part[]) {
  const l = levels.get(parts);
  if (!l) return;
  levels.delete(parts);
  l.job = null;
  if (!l.cut) return;
  dropOver(l);
  forget(l.cut.body);
  for (const s of l.cut.swing) forget(s.parts);
  free(l.cut.made);
}

const loading = (v: Car) => !!v.waiting || (!!v.model.stream && v.model.stream.state !== 'ready' && v.model.stream.state !== 'failed');

class Back implements RearDoors {
  v: Car;
  open = 0; k = 0; want = false; left = 0; drawn = false; hurry = false;
  seen = false; missed = 0; hidden = 0;
  constructor(v: Car) { this.v = v; }
  private get level() { return levelOf(this.v.model, glazed(this.v, this.v.model.lods[0])); }
  get known() {
    if (loading(this.v)) return false;
    const l = this.level;
    if (l.job) live.add(this);
    return !l.job;
  }
  get way() {
    if (this.known) return this.level.cut?.way ?? null;
    return this.v.waiting ? null : ways.get(this.v.model) ?? null;
  }
  get shown() { return this.drawn && this.open > 0; }
  get usable() { return this.v.alive && this.hidden <= 0 && !!this.way && !jammed(this.v); }
  hold(open: boolean) {
    if (open && (!this.v.alive || Math.abs(this.v.speed || 0) >= FAST || this.hidden > 0 || (!this.k && jammed(this.v)))) return;
    this.want = open; this.left = HOLD;
    if (open) { this.hurry = false; live.add(this); }
  }
  slam() { this.want = false; this.hurry = true; }
  step(dt: number) {
    const v = this.v;
    if (!v.alive) { this.k = this.open = 0; this.want = false; return false; }
    if (this.hidden > 0) this.hidden -= dt;
    if (this.want && ((this.left -= dt) < 0 || Math.abs(v.speed || 0) >= FAST)) this.want = false;
    const l = loading(v) ? null : this.level;
    if (this.want && !this.k && (!l || l.job)) return true;
    if (this.want && !l?.cut && !this.k) this.want = false;
    const was = this.k;
    this.k = this.want ? Math.min(1, was + dt / OPENING) : Math.max(0, was - dt / (this.hurry || Math.abs(v.speed || 0) > 1 ? HURRIED : SHUTTING));
    this.open = this.k * this.k * (3 - 2 * this.k);
    if ((!was && this.k) || (was && !this.k)) host.sound(v, !this.k);
    if (!this.k) { this.drawn = this.hurry = false; this.missed = 0; if (was && l) dropOver(l); }
    return this.k > 0 || this.want || this.hidden > 0 || !!l?.job;
  }
}

const backs = new WeakMap<Car, Back>();

export function rearOf(v: Car): RearDoors | null {
  if (v.kind !== 'ambulance' || v.trailer || v.model.doorTime) return null;
  let b = backs.get(v);
  if (!b) {
    const made: Back = (b = new Back(v)), cab = v.doors;
    backs.set(v, b);
    let on = cab.active;
    Object.defineProperty(cab, 'active', { configurable: true, get: () => on || made.open > 0, set: (a: boolean) => { on = a; } });
    Object.defineProperty(cab, 'busy', { configurable: true, get: () => on });
  }
  return b;
}

export function stepRear(dt: number) { if (live.size) for (const b of live) if (!b.step(dt)) live.delete(b); }
export function shutRear() { for (const b of live) b.want = false; }

export function warmRear(drop: Lists, riding: Car | null = null) {
  if (!live.size) return;
  forget = drop;
  let busy = false;
  for (const b of live) {
    if (b.open > 0.001 && !b.seen && b.v === riding) {
      b.drawn = false;
      if (++b.missed >= MISSES) { b.hidden = VERDICT; b.want = false; b.k = b.open = 0; b.missed = 0; }
    } else if (b.seen) b.missed = 0;
    b.seen = false;
    if (busy || loading(b.v)) continue;
    const l = levelOf(b.v.model, glazed(b.v, b.v.model.lods[0]));
    if (l.job) { work(l, BUDGET); busy = true; }
  }
}

const turn = new Matrix4(), world = new Matrix4(), lift = new Matrix4(), own = new Float32Array(24);
function swingAt(s: Swing, k: number) {
  const a = s.angle * k, c = Math.cos(a), n = Math.sin(a);
  return turn.makeRotationY(a).setPosition(s.hx - c * s.hx - n * s.hz, 0, s.hz + n * s.hx - c * s.hz);
}

export const rearOpen = (v: Car) => live.size > 0 && (backs.get(v)?.open ?? 0) > 0.001;

export function drawRear(v: Car, parts: Part[], base: Matrix4, d: Float32Array, pivot: number, put: Put, drop: Lists, mayCut: boolean, whole: Part[], cab?: (put: Put) => boolean) {
  const b = live.size ? backs.get(v) : undefined;
  if (!b || !(b.open > 0.001)) return false;
  b.drawn = false;
  if (whole === v.model.lods[2]) return false;
  forget = drop;
  const l = mayCut ? levelOf(v.model, parts) : levels.get(parts);
  if (!l) return false;
  if (mayCut) work(l, Infinity);
  const cut = l.cut;
  if (!cut) return false;
  b.drawn = b.seen = true;
  const both = !!cab && (v.flap > 0 || !!v.leaves?.busy) && cab((list, m, q) => {
    if (m !== base) { put(list, m, q); return; }
    let o = l.over.get(list);
    if (!o) { if (l.over.size > 2) dropOver(l); l.over.set(list, (o = cut.over(list))); }
    put(o.body, m, q);
  });
  if (!both) put(cut.body, base, d);
  const pitch = d[12], roll = d[13];
  own.set(d); own[10] = own[12] = own[13] = own[14] = 0;
  lift.set(1, -roll, 0, roll * pivot, roll, 1, -pitch, d[14], 0, pitch, 1, -pitch * pivot, 0, 0, 0, 1).premultiply(base);
  for (const s of cut.swing) put(s.parts, world.multiplyMatrices(lift, swingAt(s, b.open)), own);
  return true;
}
