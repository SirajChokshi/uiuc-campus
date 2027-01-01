import { skinValues } from '../lanes/draw/skinread.ts';
import { Vector3, type Object3D } from 'three/webgpu';
import type { Model, Piece } from '../authored.ts';
import type { Body } from '../body.ts';
import { bit, type Look } from '../looks.ts';
import { Rig } from '../rig.ts';
import { shapeKey } from './bodies.ts';
import { mannerFor, stature, type Seated } from './fit.ts';
import { cabinPieces } from '../kit/outline.ts';
import type { Skin } from './hull.ts';
import { STAND_INS, choose, lend, type Build, type Shared } from './lend.ts';
import { Slices, openLine, type Line } from './line.ts';
import type { Batch, Make, Message } from './shop.ts';
import type { CabinSpace, SeatSoon } from './types.ts';

export interface Sitter { model: Model | null; look: Look; scale: number }

interface Shelf { id: number; seat: Seat; shared: Shared[]; before?: Shared[]; way: number;
  stocked: number }
interface Slot { fit: Seated | null; missed?: boolean; now: number; sent: boolean; ask: () => void; lent?: Seated | null; like: string }
interface Seat { c: CabinSpace; id: number; slots: Map<string, Slot>; shelves: Map<number, Shelf>; known: boolean; waits: number;
  last: Map<string, Seated> }
interface Worn { id: string; levels: number[]; sending: number[]; then: (() => void)[] }

const TALL = bit('hairAfro') | bit('hairBun') | bit('hairCurly'), PACK = bit('backpack');
const SPACES = 64;
const size = (scale: number) => Math.round(stature(scale) * 50) / 50;
const make = (l: Look): Make => ({ parts: l.parts, fem: l.fem, weight: l.weight, muscle: l.muscle, loose: l.loose, face: l.face, faceW: l.faceW });
const vec = (v: Vector3) => new Vector3(v.x, v.y, v.z);
export const varietyOf = (o: Object3D | null) => ((o?.id ?? 0) >> 1) % 4;
const SLICE = 6000;
type Raw = { pos: Float32Array; bone: Float32Array; w: Float32Array };

function revive(s: Seated) {
  s.root = vec(s.root); s.eye = vec(s.eye);
  if (s.wheel) { s.wheel.at = vec(s.wheel.at); s.wheel.axis = vec(s.wheel.axis); }
  return s;
}

export class Ahead {
  private line: Line<Message, Batch>;
  private hero: () => Sitter | null;
  private rig: Rig;
  private fist: Vector3[] = [];
  private made: Build[] = [];
  private n = 0;
  private seats = new WeakMap<CabinSpace, Seat>();
  private held = new Map<number, Seat>();
  private shelves = new Map<number, Shelf>();
  private asked = new Map<number, (fit: Seated | null, b?: Build) => void>();
  private worn = new Map<string, Worn>();
  private builds = new Map<string, Build>();
  readonly slices: Slices;
  readonly stats = { fits: 0, ms: 0, worst: 0, lent: 0, hidden: 0, here: 0 };
  lost = false;

  static start(body: Body, models: readonly Model[], hero: () => Sitter | null) {
    const line = openLine<Message, Batch>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    return line && new Ahead(line, body, models, hero);
  }

  constructor(line: Line<Message, Batch>, body: Body, models: readonly Model[], hero: () => Sitter | null, every = 8) {
    this.line = line; this.hero = hero; this.rig = new Rig(body.meta.joints); this.slices = new Slices(every);
    line.listen((b) => { const t = performance.now(); this.hear(b); this.stats.here += performance.now() - t; }, () => this.lose());
    line.send({ body });
    this.line.send({ warm: true });
    for (const m of models) this.learn(m, true);
    if (models.length) this.line.send({ warm: true });
  }
  get ready() { return this.made.length > 0; }
  private lose() { this.lost = true; this.line.close(); this.slices.clear(); }

  private hear(b: Batch) {
    if (b.failed) { this.lose(); return; }
    const S = this.stats;
    S.ms += b.ms; S.worst = Math.max(S.worst, b.worst); S.fits += (b.made?.length ?? 0) + (b.shared?.length ?? 0);
    if (b.warm) {
      this.fist = b.warm.fist.map((v) => new Vector3(...v)); this.made = b.warm.made;
      for (const [id, q] of b.warm.cast) this.builds.set('@' + id, q);
    }
    for (const m of b.made ?? []) { const f = this.asked.get(m.id); this.asked.delete(m.id); f?.(m.fit, m.build); }
    for (const id of b.missed ?? []) { const f = this.asked.get(id); this.asked.delete(id); f?.(null); }
    for (const { shelf, s } of b.shared ?? []) {
      const sh = this.shelves.get(shelf);
      if (sh) { revive(s.fit); sh.shared.push(s); sh.before = undefined; }
    }
  }

   
  private learn(m: Model, all = false) {
    let w = this.worn.get(m.id);
    if (!w) this.worn.set(m.id, (w = { id: m.id, levels: [], sending: [], then: [] }));
    const W = w;
    for (const [level, pieces] of m.lods) {
      if (W.levels.includes(level) || W.sending.includes(level)) continue;
      if (!pieces.length) continue;
      W.sending.push(level);
      const chore = sendSkin(pieces, all, (n, part) => {
        this.line.send({ model: m.id, level, part, n: Math.abs(n), last: n >= 0, scale: m.scale, kit: !!m.kit });
        if (n < 0) return;
        W.sending.splice(W.sending.indexOf(level), 1); W.levels.push(level);
        if (!W.sending.length) for (const go of W.then.splice(0)) go();
      });
      if (chore) this.slices.add(chore);
    }
    return W;
  }
  private seat(c: CabinSpace) {
    let s = this.seats.get(c);
    if (!s) this.seats.set(c, (s = { c, id: this.n++, slots: new Map(), shelves: new Map(), known: false, waits: 0, last: new Map() }));
    return s;
  }
  private use(s: Seat) {
    this.held.delete(s.id); this.held.set(s.id, s);
    if (s.known) return;
    s.known = true; this.line.send({ space: s.id, c: s.c });
    if (this.held.size <= SPACES) return;
    for (const old of this.held.values()) {
      if (old.waits || old === s) continue;
      this.held.delete(old.id); old.known = false; this.line.send({ forget: old.id });
      for (const sh of old.shelves.values()) { this.shelves.delete(sh.id); sh.stocked = 0; sh.id = this.n++; }
      return;
    }
  }
  private shelf(s: Seat, way: number) {
    let sh = s.shelves.get(0);
    if (!sh) s.shelves.set(0, (sh = { id: this.n++, seat: s, shared: [], way: s.c.driver ? 0 : way, stocked: 0 }));
    return sh;
  }
  private at(sh: Shelf) { this.use(sh.seat); this.shelves.set(sh.id, sh); return { space: sh.seat.id, shelf: sh.id, way: sh.way }; }
  private stock(sh: Shelf, want: number) {
    if (sh.stocked >= want) return;
    sh.stocked = want;
    this.line.send({ ...this.at(sh), stock: want });
  }

  private slot(sh: Shelf, p: Sitter, wait?: (lent: () => Seated | null) => number): Slot {
    const s = sh.seat, k = size(p.scale), W = p.model ? this.learn(p.model) : null, look = p.look, shape = W && !look.parts ? '' : shapeKey(look);
    const who = W ? '@' + W.id + shape : shape, like = `${who}|${k}|${sh.way}`, key = `${like}|${W ? W.levels.length + W.sending.length : 0}`;
    const o = s.slots.get(key);
    if (o) {
      const now = o.fit || o.now > 1 ? 0 : wait?.(() => (o.lent ??= s.last.get(like) ?? null)) ?? 0;
      if (now > o.now) { o.now = now; if (o.sent) o.ask(); }
      return o;
    }
    if (s.slots.size > 64) for (const [q, x] of s.slots) if (x.fit) { s.slots.delete(q); break; }
    const O: Slot = { fit: null, like, now: 0, sent: false, ask: () => {} }, id = this.n++, m = make(look);
    O.ask = () => this.line.send({ ...this.at(sh), id, who: { model: W?.id ?? null, levels: W ? [...W.levels] : [], look: m }, k, now: O.now });
    O.now = wait?.(() => (O.lent ??= s.last.get(like) ?? null)) ?? 0;
    s.slots.set(key, O);
    s.waits++;
    this.asked.set(id, (fit, b) => {
      s.waits--;
      if (fit) { if (s.last.size > 64) s.last.delete(s.last.keys().next().value!); s.last.set(O.like, fit); }
      if (!fit || !b) { O.missed = true; return; }
      O.fit = revive(fit);
      if (this.builds.size > 400) for (const q of [...this.builds.keys()]) if (q[0] !== '@') this.builds.delete(q);
      this.builds.set(who, b);
    });
    const go = () => { O.sent = true; O.ask(); };
    if (W?.sending.length) W.then.push(go); else go();
    return O;
  }

  prepare(soon: SeatSoon) {
    if (this.lost) return;
    const c = soon.space, s = this.seat(c), way = mannerFor(c.index, varietyOf(soon.holder)), sh = this.shelf(s, way), hero = soon.hero ? this.hero() : null;
    const was = soon.was && this.seats.get(soon.was), old = was?.shelves.values().next().value;
    if (old) { sh.before = old.shared.length ? old.shared : old.before; for (const [k, f] of was!.last) if (!s.last.has(k)) s.last.set(k, f); }
    if (hero) this.slot(sh, hero);
    this.stock(sh, !soon.close ? 1 : soon.rough ? 2 : 3);
  }

  get(c: CabinSpace, p: Sitter, borrow: boolean, close: boolean, way: number): { fit: Seated; final: boolean } | null {
    const sh = this.shelf(this.seat(c), way);
    if (close) this.stock(sh, 3);
    const o = this.slot(sh, p, (had) => (had() || this.stockOf(sh).length ? 1 : 2));
    if (o.fit) return { fit: o.fit, final: true };
    if (o.missed) throw new Error(`no pose for seat ${c.index}`);
    if (!borrow) return null;
    o.lent ||= this.borrow(sh, p);
    if (o.lent) return { fit: o.lent, final: false };
    this.stats.hidden++; return null;
  }

  private stockOf(sh: Shelf) { return sh.shared.length || !sh.before ? sh.shared : sh.before; }
  private borrow(sh: Shelf, p: Sitter): Seated | null {
    const stock = this.stockOf(sh), k = size(p.scale);
    if (!this.ready || !stock.length) return null;
    if (p.model?.summons && sh.seat.c.backrest) return null;
    let id: string, b: Build;
    if (p.model) {
      id = p.model.id;
      b = (p.look.parts && this.builds.get('@' + id + shapeKey(p.look))) || this.builds.get('@' + id) || this.made[p.model.backpack || p.look.parts & PACK ? 2 : 0];
    } else {
      const own = this.builds.get(shapeKey(p.look)), i = (own ? own.pack : p.look.parts & PACK) ? 2 : p.look.parts & TALL ? 1 : 0;
      id = STAND_INS[i]; b = own ?? this.made[i];
    }
    const from = choose(stock, id, b, k)!;
    this.stats.lent++;
    return lend(this.rig, from.fit, from.k, k, this.fist);
}
}

const plain = (a: ArrayLike<number>, from: number, to: number) => (a as Float32Array).subarray(from, to) as Float32Array;
function sendSkin(pieces: Piece[], all: boolean, send: (n: number, part: Raw) => void) {
  const A = cabinPieces(pieces).map((p) => p.geometry.attributes);
  let i = 0, at = 0;
  const next = () => {
    let left = all ? Infinity : SLICE;
    while (i < A.length && left > 0) {
      const { position, aBones, aWeights } = A[i], end = Math.min(position.count, at + left), n = end - at;
      const part = { pos: plain(position.array, at * 3, end * 3), bone: skinValues(aBones, at, end), w: skinValues(aWeights, at, end) };
      left -= n; at = end;
      if (at >= position.count) { i++; at = 0; }
      send(i < A.length ? -n : n, part);
    }
    return i >= A.length;
  };
  return next() ? null : next;
}
