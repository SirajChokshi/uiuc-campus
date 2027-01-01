import type * as THREE from 'three';
import type { VehicleKind } from '../../api.ts';
import { cuttingBumper, type Band } from '../../bugdrive/bumper.ts';
import type { Lender } from '../../bugdrive/shed.ts';
import { gather, type Carving } from '../../dooranim/clip.ts';
import { layoutFor, type Layout } from '../../dooranim/layout.ts';
import { SLOTS } from '../../dooranim/mark.ts';
import { Carver, type Swing } from '../../dooranim/split.ts';
import { advance, finish, type Steps } from '../../dooranim/steps.ts';
import { Room } from '../../drive-pileup/cuts.ts';
import type { Model, Part } from '../../model.ts';
import { packLater, restoreAhead } from '../../packed.ts';
import { bufOf, leafAt, measure, readable, unhinge, type Cut } from './cut.ts';
import { crashBeam } from './beam.ts';
import { packBay } from './bits.ts';
import { shedsBumper } from './fit.ts';
import { cutHood } from './hood.ts';
import { cutMirror, findMirrors, type Mount } from './mirror.ts';
import { realOf, unjoin } from './real.ts';
import { kindOf, TEARABLE, type Places, type Tearable } from './wear.ts';

const LEVELS = 8, BODIES = 6;
const HOOD = 8;

export interface Made {
  cut: Cut;
  band?: Band;
  beam?: Part[];
  bay?: number;
  hole: number; fill: Part[];
  swing?: Swing;
  leaf: number;
}
interface Body { parts: Part[]; made: Part[]; used: number }
interface Level {
  m: Model; l: number; from: Part[]; whole: Part[];
  L: Layout; carver: Carver | null;
  made: Map<Tearable, Made | null>;
  bodies: Map<number, Body>;
  used: number;
}
interface Job { level: Level; key: string; run: Steps; urgent: boolean }

export const opens = (n: Tearable) => { const k = kindOf(n); return k === 'door' || k === 'hood'; };

export class Stock {
  private lent: Lender;
  private levels = new Map<Part[], Level>();
  private mounts = new WeakMap<Model, Mount | null>();
  private places = new WeakMap<Model, Places>();
  private fitted = new WeakMap<object, Places>();
  private jobs: Job[] = [];
  private clock = 0;
  readonly room = new Room<Part[], Level>();
  gone: (from: Part[]) => void = () => {};

  constructor(lent: Lender) { this.lent = lent; }

  placesOf(m: Model, kind?: VehicleKind): Places {
    const A = realOf(m);
    if (A) {
      let R = this.fitted.get(A);
      if (!R) {
        const P = this.plainPlaces(m, kind), q = (n: Tearable) => (A.parts[n]?.separable ? A.parts[n]!.bounds : null);
        const mir = q('mirrorL') ?? q('mirrorR');
        R = { ...P, mirror: mir ? (mir.min.z + mir.max.z) / 2 : P.mirror, trunk: !!q('trunk'),
          doors: P.doors.map((s, i) => { const b = q(TEARABLE[5 + i]); return b ? [b.min.z, b.max.z] : s; }) };
        this.fitted.set(A, R);
      }
      return R;
    }
    return this.plainPlaces(m, kind);
  }

  private plainPlaces(m: Model, kind?: VehicleKind): Places {
    let P = this.places.get(m);
    if (!P) {
      const L = layoutFor(m, kind), hl = m.spec.l / 2;
      const front = L.doors.find((d) => !d.row);
      P = {
        hw: m.spec.w / 2, hl, mirror: (front?.z0 ?? m.seat[2] - 0.8) + 0.3,
        doors: SLOTS.map((id) => { const d = L.doors.find((q) => q.id === id); return d ? [d.z0, d.z1] : null; }),
      };
      this.places.set(m, P);
    }
    return P;
  }

  mountOf(m: Model): Mount | null { return this.mounts.get(m) ?? null; }

  private *seek(m: Model): Steps<Mount | null> {
    let k = this.mounts.get(m);
    if (k === undefined) {
      const front = layoutFor(m).doors.find((d) => !d.row);
      k = front && m.lods[1] ? yield* findMirrors(m, m.lods[1], front.z0) : null;
      this.mounts.set(m, k);
    }
    return k;
  }

  carves(m: Model, l: number) { return l < 2 && m.lods[l] !== m.lods[2] && !(m.doorNotes?.still && l === 1); }

  private level(m: Model, l: number, from: Part[]): Level {
    let v = this.levels.get(from);
    if (!v) {
      if (this.levels.size >= LEVELS) { const old = this.room.spare(this.levels, this.jobs); if (old) this.release(old); }
      v = { m, l, from, whole: m.lods[l], L: layoutFor(m), carver: null, made: new Map(), bodies: new Map(), used: 0 };
      this.levels.set(from, v);
    }
    v.used = ++this.clock;
    return v;
  }

  known(from: Part[], n: Tearable): Made | null | undefined {
    const v = this.levels.get(from);
    if (!v) return undefined;
    v.used = ++this.clock;
    return v.made.get(n);
  }

  now(m: Model, l: number, from: Part[], n: Tearable): Made | null {
    const v = this.level(m, l, from);
    if (v.made.has(n)) return v.made.get(n)!;
    if (this.busy?.level === v) this.end(this.busy);
    const j = this.jobs.find((q) => q.level === v && q.key === n);
    if (j) this.end(j);
    if (!v.made.has(n)) finish(this.make(v, n));
    return v.made.get(n) ?? null;
  }

  soon(m: Model, l: number, from: Part[], n: Tearable, urgent = false) {
    const v = this.level(m, l, from);
    if (!v.made.has(n)) this.queue(v, n, () => this.make(v, n), urgent);
  }

  body(from: Part[], mask: number): Part[] | null {
    const v = this.levels.get(from);
    if (!v?.carver) return null;
    v.used = ++this.clock;
    const b = v.bodies.get(mask);
    if (b) { b.used = this.clock; return b.parts; }
    this.queue(v, `#${mask}`, () => this.open(v, mask), true);
    return null;
  }
  soonBody(from: Part[], mask: number, urgent: boolean) {
    const v = this.levels.get(from);
    if (v?.carver && !v.bodies.has(mask)) this.queue(v, `#${mask}`, () => this.open(v, mask), urgent);
  }
  openNow(from: Part[], mask: number) {
    const v = this.levels.get(from);
    if (!v?.carver || v.bodies.has(mask)) return;
    if (this.busy?.level === v) this.end(this.busy);
    const j = this.jobs.find((q) => q.level === v && q.key === `#${mask}`);
    if (j) this.end(j); else if (!v.bodies.has(mask)) finish(this.open(v, mask));
  }
  hasBody(from: Part[], mask: number) { return !!this.levels.get(from)?.bodies.has(mask); }

  private busy: Job | null = null;
  private queue(level: Level, key: string, run: () => Steps, urgent: boolean) {
    for (const j of this.jobs) if (j.level === level && j.key === key) { j.urgent ||= urgent; return; }
    this.jobs.push({ level, key, run: run(), urgent });
  }
  private end(j: Job) {
    finish(j.run);
    this.jobs.splice(this.jobs.indexOf(j), 1);
    if (this.busy === j) this.busy = null;
  }

  work(calm: number, hurry: number) {
    const idle = this.room.frame(this.levels, this.jobs, this.clock, LEVELS);
    if (idle) this.release(idle);
    if (!this.jobs.length) return;
    let j = this.busy;
    if (!j) {
      j = this.jobs[0];
      for (const q of this.jobs) if (q.urgent) { j = q; break; }
      this.busy = j;
    }
    let urgent = j.urgent;
    for (let i = 0; !urgent && i < this.jobs.length; i++) urgent = this.jobs[i].urgent;
    if (advance(j.run, urgent ? hurry : calm)) { this.jobs.splice(this.jobs.indexOf(j), 1); this.busy = null; }
  }

  private *make(v: Level, n: Tearable): Steps {
    const kind = kindOf(n), { m, from } = v;
    for (const { geo } of from) if ((geo.attributes.position as THREE.InterleavedBufferAttribute)?.data) yield* restoreAhead((geo.attributes.position as THREE.InterleavedBufferAttribute).data);
    let made: Made | null = null;
    if (kind === 'bumper') {
      const c = yield* cuttingBumper(m, from, n === 'bumperF' ? 1 : -1);
      yield;
      const cut = c && measure(c.parts, from);
      if (c && cut && shedsBumper(m, c)) { yield; made = { cut, band: c.band, beam: yield* crashBeam(c, v.l), hole: -1, fill: [], leaf: -1 }; }
    } else if (kind === 'mirror') {
      const M = yield* this.seek(m);
      yield;
      const cut = M && (yield* cutMirror(from, M, n === 'mirrorL' ? -1 : 1));
      if (cut) made = { cut, hole: -1, fill: [], leaf: -1 };
    } else if (kind !== 'trunk' && this.carves(m, v.l) && from.every(readable)) {
      const carver = (v.carver ??= new Carver(m, from, v.L, v.whole));
      if (kind === 'hood') {
        const h = yield* cutHood(m, carver.cut, v.l);
        if (h) { carver.cut.holes[HOOD] = h.holes; made = { cut: h.cut, hole: HOOD, fill: h.bay, leaf: -1, bay: packBay(h.lid) }; }
      } else made = yield* door(carver, v, SLOTS[TEARABLE.indexOf(n) - 5]);
    }
    if (made) {
      yield;
      this.lent.batches(from, v.l);
      for (const p of made.cut.parts) packLater(p.geo);
    }
    v.made.set(n, made);
  }

  private *open(v: Level, mask: number): Steps {
    const C: Carving = v.carver!.cut, open: number[] = [], extra: Part[] = [];
    for (const q of v.made.values()) if (q && q.hole >= 0 && mask & (1 << q.hole)) { open.push(q.hole); extra.push(...q.fill); }
    const b = yield* C.opening(open, extra);
    if (v.bodies.size >= BODIES) { const k = oldest(v.bodies), o = v.bodies.get(k)!; this.free(o.parts, o.made); v.bodies.delete(k); }
    for (const p of b.made) if (!p.geo.userData.lent) packLater(p.geo);
    v.bodies.set(mask, { ...b, used: ++this.clock });
  }

  private free(parts: Part[], made = parts) {
    unjoin(parts);
    if (parts.length) this.lent.drop(parts);
    for (const { geo } of made) {
      if (geo.userData.lent) for (const name in geo.attributes) geo.deleteAttribute(name);
      geo.dispose();
    }
  }

  release(from: Part[]) {
    const v = this.levels.get(from);
    if (!v) return;
    this.levels.delete(from);
    this.gone(from);
    this.jobs = this.jobs.filter((j) => j.level !== v);
    if (this.busy?.level === v) this.busy = null;
    for (const b of v.bodies.values()) this.free(b.parts, b.made);
    for (const q of v.made.values()) if (q) { this.free(q.cut.parts); if (!q.swing) this.free(q.fill); if (q.beam) this.free(q.beam); }
    for (const p of v.carver?.done ?? []) if (p) { for (const q of [...p.frame, ...p.swing.flatMap((s) => s.parts)]) q.geo.dispose(); }
  }
}

function oldest<K>(m: Map<K, { used: number }>) {
  let key = m.keys().next().value as K, t = Infinity;
  for (const [k, v] of m) if (v.used < t) { t = v.used; key = k; }
  return key;
}

function* door(carver: Carver, v: Level, id: string): Steps<Made | null> {
  const i = v.L.doors.findIndex((d) => d.id === id);
  if (i < 0 || i >= HOOD) return null;
  yield* carver.prepare(i);
  const p = carver.panel(i);
  if (p.made === 'stand-in' || p.swing.length !== 1 || p.area < 0.4) return null;
  const swing = p.swing[0];
  let leaf = -1;
  if (p.made === 'authored') {
    const solid = swing.parts.find((q) => !q.glass);
    if (solid) leaf = leafAt(bufOf(solid.geo), 0);
    if (swing.parts.some((q) => q.glass && leafAt(bufOf(q.geo), 0) < 0)) leaf = -1;
  }
  const parts = gather(swing.parts.filter((q) => !q.glass && !q.skin?.alphaTest));
  if (!parts.length) return null;
  for (const q of parts) unhinge(bufOf(q.geo));
  yield;
  const cut = measure(parts, v.from);
  if (!cut || cut.size[2] > 2.2 || cut.size[0] > 0.8) return null;
  return { cut, hole: i, fill: p.frame, swing: { ...swing, parts: [...parts, ...swing.parts.filter((q) => q.glass)] }, leaf };
}
