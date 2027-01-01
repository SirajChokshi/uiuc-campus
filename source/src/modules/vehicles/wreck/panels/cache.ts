import type { Lender } from '../../bugdrive/shed.ts';
import { cuttingBumper, packBand, type Bumper } from '../../bugdrive/bumper.ts';
import { advance, type Steps } from '../../dooranim/steps.ts';
import type { Model, Part } from '../../model.ts';
import { shedsBumper } from '../debris/fit.ts';
import { ACROSS } from './crush.ts';
import { cutLid, type Lid } from './lid.ts';
import { meshOf, readable, S, survey, type Survey } from './survey.ts';

export interface Hang {
  cut: Bumper; code: number; l: number;
  low: [[number, number, number], [number, number, number]];
  top: number;
  face: Float32Array;
}

type Made<T> = { v?: T | null; asked?: boolean };
interface Level { survey: Made<Survey>; lids: [Made<Lid>, Made<Lid>]; hangs: [Made<Hang>, Made<Hang>]; used: number }

const KEEP = 10;

function* hang(m: Model, parts: Part[], end: number, l: number): Steps<Hang | null> {
  yield;
  const cut = yield* cuttingBumper(m, parts, end);
  if (!cut) return null;
  if (!shedsBumper(m, cut)) { for (const p of cut.parts) p.geo.dispose(); return null; }
  const half = cut.size[0] / 2, low: Hang['low'] = [[-half, 9, 0], [half, 9, 0]];
  const face = new Float32Array(ACROSS * 3), span = half * 0.85;
  for (let i = 0; i < ACROSS; i++) face.set([(i / (ACROSS - 1) * 2 - 1) * span, cut.mid[1], 9 * end], i * 3);
  for (const p of cut.parts) {
    const { b } = meshOf(p);
    for (let o = 0; o < b.length / 2; o += S) {
      const i = Math.round((b[o] / span + 1) / 2 * (ACROSS - 1));
      if (i >= 0 && i < ACROSS && b[o + 2] * end < face[i * 3 + 2] * end) face[i * 3 + 2] = b[o + 2];
      if (Math.abs(b[o]) < half * 0.7) continue;
      const q = low[b[o] < 0 ? 0 : 1];
      if (b[o + 1] < q[1]) { q[0] = b[o]; q[1] = b[o + 1]; q[2] = b[o + 2]; }
    }
  }
  if (low[0][1] > 8 || low[1][1] > 8) { for (const p of cut.parts) p.geo.dispose(); return null; }
  for (let i = 0; i < ACROSS; i++) if (Math.abs(face[i * 3 + 2]) > 8) face[i * 3 + 2] = cut.mid[2];
  return { cut, code: packBand(cut.band), l, low, top: cut.band.high, face };
}

export class Shelf {
  private levels = new Map<Part[], Level>();
  private jobs: { from: Part[]; job: Steps }[] = [];
  private lent: Lender;
  private clock = 0;
  private since = 0;
  budget = 1.5;

  constructor(lent: Lender) { this.lent = lent; }

  private level(from: Part[]) {
    let L = this.levels.get(from);
    if (!L) {
      if (this.levels.size >= KEEP) {
        let old: Part[] | null = null, t = Infinity;
        for (const [k, v] of this.levels) if (v.used < t && v.used < this.since) { t = v.used; old = k; }
        if (old) this.release(old);
      }
      this.levels.set(from, (L = { survey: {}, lids: [{}, {}], hangs: [{}, {}], used: 0 }));
    }
    L.used = ++this.clock;
    return L;
  }

  private get<T>(from: Part[], l: number, M: Made<T>, make: () => Steps<T | null>, parts?: (v: T) => Part[]): T | null | undefined {
    if (M.v !== undefined || M.asked) return M.v;
    M.asked = true;
    const lent = this.lent;
    this.jobs.push({ from, job: (function* () {
      const v = yield* make();
      if (v && parts) { lent.batches(from, l); lent.batches(parts(v), l); }
      M.v = v;
    })() });
    return undefined;
  }

  survey(m: Model, from: Part[], kind: Parameters<typeof survey>[2]) { return this.get(from, 0, this.level(from).survey, () => survey(m, from, kind)); }
  lid(m: Model, from: Part[], l: number, end: number) { return this.get(from, l, this.level(from).lids[end > 0 ? 0 : 1], () => cutLid(m, from, end), (v) => v.parts); }
  hang(m: Model, from: Part[], l: number, end: number) {
    return this.get(from, l, this.level(from).hangs[end > 0 ? 0 : 1], () => (from.every(readable) ? hang(m, from, end, l) : (function* () { return null; })()), (v) => v.cut.parts);
  }

  work() {
    this.since = this.clock;
    if (this.jobs.length && advance(this.jobs[0].job, this.budget)) this.jobs.shift();
  }

  get size() { return this.levels.size; }

  release(from: Part[]) {
    const L = this.levels.get(from);
    if (!L) return;
    this.levels.delete(from);
    this.jobs = this.jobs.filter((j) => j.from !== from);
    const free = (parts: Part[] | undefined) => { if (parts) { this.lent.drop(parts); for (const p of parts) p.geo.dispose(); } };
    for (const q of L.lids) free(q.v?.parts);
    for (const q of L.hangs) free(q.v?.cut.parts);
  }
}
