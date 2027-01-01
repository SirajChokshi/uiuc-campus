import type { Lender } from '../../bugdrive/shed.ts';
import { advance, finish, type Steps } from '../../dooranim/steps.ts';
import { stamp } from '../../drive-hitches/same.ts';
import { vehicleGeometry, type P3 } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import { refit } from '../../packed.ts';
import { authoredOf, type AuthoredPart } from '../authored/index.ts';
import { bufOf, idxOf, measure, readable, S, unhinge, type Cut } from '../debris/cut.ts';
import { BUMPER_F, COUNT, packBoxA, packBoxB, RACK, tagOf } from './code.ts';
import { survey, type Found } from './find.ts';
import type { Box, Island } from './islands.ts';
import { NAMES } from './rules.ts';

export interface Fitting extends Box {
  pivot: P3;
  real: AuthoredPart | null;
  shells: Island[];
  cut?: Cut | null;
}
export interface Level {
  from: Part[]; l: number;
  fit: (Fitting | null)[];
  boxA: number; boxB: number;
  real: boolean;
}
interface Entry { level?: Level | null; job: Steps | null }

function extract(from: Part[], shells: Island[]): Cut | null {
  const out: Part[] = [];
  from.forEach((p, k) => {
    const mine = shells.filter((s) => s.part === k);
    if (!mine.length) return;
    const b = bufOf(p.geo), I = idxOf(p.geo), map = new Map<number, number>(), idx: number[] = [];
    for (const s of mine) for (const t of s.tris) for (let v = 0; v < 3; v++) {
      const i = I[t + v];
      let j = map.get(i);
      if (j === undefined) map.set(i, (j = map.size));
      idx.push(j);
    }
    const buf = new Float32Array(map.size * S);
    for (const [i, j] of map) buf.set(b.subarray(i * S, i * S + S), j * S);
    unhinge(buf);
    out.push({ geo: vehicleGeometry(buf, map.size > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx)), skin: p.skin });
  });
  return measure(out, from);
}

export const tagged = { n: 0 };

function tag(from: Part[], found: (Found | null)[]) {
  from.forEach((p, k) => {
    let b: Float32Array | null = null;
    const I = idxOf(p.geo);
    found.forEach((f, i) => {
      if (!f || f.leaf >= 0) return;
      const [x, y, z] = (i === RACK ? found[BUMPER_F]! : f).pivot, code = tagOf(i, y);
      for (const s of f.shells) {
        if (s.part !== k) continue;
        b ??= bufOf(p.geo);
        for (const t of s.tris) for (let v = 0; v < 3; v++) {
          const o = I[t + v] * S;
          b[o + 15] = x; b[o + 16] = code; b[o + 17] = z;
        }
      }
    });
    if (b) { refit(p.geo); stamp(p); tagged.n++; }
  });
}

function* make(m: Model, from: Part[], l: number, bus: boolean, e: Entry, finer?: Level | null): Steps {
  if (!from.length || !from.every(readable) || !m.seat || !m.spec.axles?.length) { e.level = null; return; }
  const { found, door } = yield* survey(m, from, bus), A = authoredOf(from);
  let real = false;
  const fit: (Fitting | null)[] = new Array(COUNT).fill(null);
  NAMES.forEach((n, i) => {
    const a = A?.parts[n];
    if (!a) return;
    found[i] = null;
    if (i === BUMPER_F) found[RACK] = null;
    if (!a.separable) return;
    real = true;
    fit[i] = { lo: a.bounds.min.toArray() as P3, hi: a.bounds.max.toArray() as P3, pivot: [...a.pivot] as P3, real: a, shells: [] };
  });
  if (finer) for (let i = 0; i < COUNT; i++) if (!finer.fit[i]) found[i] = null;
  if (!found[BUMPER_F]) found[RACK] = null;
  tag(from, found);
  found.forEach((f, i) => { if (f) fit[i] = { lo: f.lo, hi: f.hi, pivot: f.pivot, real: null, shells: f.shells }; });
  e.level = { from, l, fit, boxA: door ? packBoxA(door) : 0, boxB: door ? packBoxB(door) : 0, real };
}

export class Stock {
  private levels = new Map<Part[], Entry>();
  private jobs: Entry[] = [];
  private lent: Lender;
  budget = 1.5;
  gone: (from: Part[]) => void = () => {};

  constructor(lent: Lender) { this.lent = lent; }

  private entry(m: Model, l: number, bus: boolean) {
    const from = m.lods[l];
    let e = this.levels.get(from);
    if (!e) {
      e = { job: null };
      e.job = make(m, from, l, bus, e, l > 0 ? this.levels.get(m.lods[0])?.level : null);
      this.levels.set(from, e); this.jobs.push(e);
    }
    return e;
  }
  soon(m: Model, l: number, bus: boolean) { return this.entry(m, l, bus).level; }
  now(m: Model, l: number, bus: boolean) {
    const e = this.entry(m, l, bus);
    if (e.job) { finish(e.job); e.job = null; this.jobs.splice(this.jobs.indexOf(e), 1); }
    return e.level ?? null;
  }
  work() {
    if (!this.jobs.length) return;
    const e = this.jobs[0];
    if (advance(e.job!, this.budget)) { e.job = null; this.jobs.shift(); }
  }

  cut(L: Level, i: number): Cut | null {
    const f = L.fit[i];
    if (!f || f.real) return null;
    if (f.cut === undefined) {
      f.cut = extract(L.from, f.shells);
      if (f.cut) { this.lent.batches(L.from, L.l); this.lent.batches(f.cut.parts, L.l); }
    }
    return f.cut;
  }

  release(from: Part[]) {
    const e = this.levels.get(from);
    if (!e) return;
    this.levels.delete(from);
    this.jobs = this.jobs.filter((j) => j !== e);
    this.gone(from);
    for (const f of e.level?.fit ?? []) if (f?.cut) { this.lent.drop(f.cut.parts); for (const p of f.cut.parts) p.geo.dispose(); }
  }
}
