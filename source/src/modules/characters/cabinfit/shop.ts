import type { Body } from '../body.ts';
import { bit, makeLook, type Look } from '../looks.ts';
import { Shape, buildMesh, type MeshData } from '../mesh.ts';
import { eyeOf, hullOf, shapeKey } from './bodies.ts';
import { Fitter, figure, stature, type Figure, type Seated } from './fit.ts';
import { bound, generatedHull, join, type Skin } from './hull.ts';
import { FIRST_RUNG, RUNGS, RUNG_ORDER, STAND_INS, buildOf, rungFor, type Build, type Shared } from './lend.ts';
import type { CabinSpace } from './types.ts';

export type Make = Pick<Look, 'parts' | 'fem' | 'weight' | 'muscle' | 'loose' | 'face' | 'faceW'>;
export interface Who { model: string | null; levels: number[]; look: Make }

type Seat = { space: number; shelf: number; way: number };
export type Message =
  | { body: Body }
  | { model: string; level: number; part: { pos: Float32Array; bone: Float32Array; w: Float32Array }; n: number; last: boolean; scale: number; kit?: boolean }
  | { space: number; c: CabinSpace }
  | { warm: true }
  | (Seat & { id: number; who: Who; k: number; now: number })
  | (Seat & { stock: number })
  | { forget: number };

export interface Batch {
  made?: { id: number; fit: Seated; build: Build }[];
  shared?: { shelf: number; s: Shared }[];
  warm?: { fist: [number, number, number][]; made: Build[]; cast: [string, Build][] };
  ms: number; worst: number;
  missed?: number[];
  failed?: boolean;
}

interface Member { id: string; f: Figure; b: Build; k?: number }
interface Stock { seat: Seat; asked: Set<string>; later: (() => void)[]; full: boolean; fine: boolean; fresh: boolean; n: number }
interface Job { s: Stock; rank: number; id?: number; run: () => void }

const BY_NEED = [0, -1, -2], FIRST = 1, REST = 3, FINE = 5;

function standIns(): Look[] {
  const base = makeLook({ outfit: 'casual', backpack: false }, 31);
  return [{ ...base, parts: bit('hairQuiff') | bit('hood'), weight: 0.5, muscle: 0.4, fem: 0.2 },
    { ...base, parts: bit('hairAfro'), weight: 0.3, muscle: 0.3, fem: 0.3 },
    { ...base, parts: bit('hairQuiff') | bit('backpack'), weight: 0.4, fem: 0 }];
}
const BARE: Make = { parts: 0, fem: 0, weight: 0, muscle: 0, loose: 0, face: 0, faceW: 0 };

export class Shop {
  private body!: Body; private mesh: MeshData | null = null; private F!: Fitter;
  private cast = new Map<string, { levels: Map<number, Skin>; scale: number; m?: Member }>();
  private kits = new Set<string>();
  private parts = new Map<string, Skin[]>();
  private figs = new Map<string, Figure>();
  private spaces = new Map<number, CabinSpace>();
  private made: Member[] | null = null;
  private groups = new Map<string, { list: Member[]; f: Figure }>();
  private stocks = new Map<number, Stock>();
  private queue: Job[] = [];
  private solved = new Set<number>();
  private n = 0;
  private out: Batch | null = null;
  urgent = false;
  private given?: () => MeshData;
  constructor(mesh?: () => MeshData) { this.given = mesh; }

  get idle() { return !this.queue.length; }
  flush() { const b = this.out; this.out = null; this.urgent = false; return b; }
  private batch() { return (this.out ??= { ms: 0, worst: 0 }); }

  hear(q: Message) {
    try { this.obey(q); } catch { this.batch().failed = true; this.urgent = true; }
  }
  private obey(q: Message) {
    if ('body' in q) { this.body = q.body; this.F = new Fitter(q.body.meta.joints); }
    else if ('part' in q) {
      const key = `${q.model}:${q.level}`, parts = this.parts.get(key) ?? [];
      parts.push({ n: q.n, pos: q.part.pos, bone: Uint8Array.from(q.part.bone), w: q.part.w });
      if (!q.last) { this.parts.set(key, parts); return; }
      this.parts.delete(key);
      let c = this.cast.get(q.model);
      if (!c) this.cast.set(q.model, (c = { levels: new Map(), scale: q.scale }));
      if (q.kit) this.kits.add(q.model);
      c.levels.set(q.level, hullOf(parts.length === 1 ? parts[0] : join(parts))); c.m = undefined; this.groups.clear();
    } else if ('c' in q) this.spaces.set(q.space, q.c);
    else if ('forget' in q) {
      this.spaces.delete(q.forget);
      for (const [id, s] of this.stocks) if (s.seat.space === q.forget) { this.stocks.delete(id); this.queue = this.queue.filter((j) => j.s !== s); }
    } else if ('warm' in q) {
      this.batch().warm = { fist: this.F.fist.map((v) => [v.x, v.y, v.z]), made: this.standIns().map((m) => m.b),
        cast: this.members().filter((m) => m.k !== undefined).map((m) => [m.id, m.b]) };
      this.urgent = true;
    } else if ('who' in q) {
      const s = this.stock(q), run = () => {
        try { const f = this.figure(q.who); (this.batch().made ??= []).push({ id: q.id, fit: this.solve(s.seat, f, q.k), build: buildOf(f) }); } catch { (this.batch().missed ??= []).push(q.id); this.urgent = true; }
      };
      const rank = BY_NEED[q.now], had = this.queue.find((j) => j.id === q.id);
      if (this.solved.has(q.id)) return;
      if (had) { had.rank = Math.min(had.rank, rank); return; }
      const j: Job = { s, rank, id: q.id, run: () => {
        if (this.solved.size > 256) this.solved.clear();
        this.solved.add(q.id); run();
        if (j.rank < 0) this.urgent = true;
      } };
      this.queue.push(j);
    } else {
      const s = this.stock(q);
      this.share(s, FIRST_RUNG, false, FIRST + (this.spaces.get(q.space)?.driver ? 0 : 1));
      this.fill(s, q.stock);
    }
  }

  step() {
    let b = -1;
    for (let i = 0; i < this.queue.length; i++) {
      const q = this.queue[i], o = this.queue[b];
      if (b < 0 || q.rank < o.rank || (q.rank === o.rank && q.s.n > o.s.n)) b = i;
    }
    if (b < 0) return;
    const j = this.queue[b];
    this.queue[b] = this.queue[this.queue.length - 1]; this.queue.pop();
    this.timed(j.run);
  }
  private timed(run: () => void) {
    const t = performance.now();
    try { run(); } catch {   }
    const o = this.batch(), dt = performance.now() - t;
    o.ms += dt; o.worst = Math.max(o.worst, dt);
  }

  private solve(q: Seat, f: Figure, k: number) {
    return this.F.fit(this.spaces.get(q.space)!, f, k, q.way);
  }

  private stock({ space, shelf, way }: Seat) {
    let s = this.stocks.get(shelf);
    if (!s) this.stocks.set(shelf, (s = { seat: { space, shelf, way }, asked: new Set(), later: [], full: false, fine: false, fresh: true, n: 0 }));
    s.n = this.n++;
    return s;
  }
  private fill(s: Stock, level: number) {
    if (level > 1 && !s.full) {
      s.full = true;
      RUNG_ORDER.forEach((r, i) => { if (this.wanted(r)) for (const pack of [false, true]) this.share(s, r, pack, REST + i * 0.2 + (pack ? 0.1 : 0)); });
    }
    if (level > 2 && !s.fine) { s.fine = true; for (const go of s.later.splice(0)) go(); }
  }
  private wanted(r: number) { return r < RUNGS.length - 1 || !this.cast.size || this.members().some((m) => m.k !== undefined && rungFor(m.k) === r); }

  private share(s: Stock, rung: number, pack: boolean, rank: number, one?: string) {
    const key = `${rung}${pack ? 'p' : ''}${one ?? ''}`;
    if (s.asked.has(key)) return;
    s.asked.add(key);
    this.queue.push({ s, rank, run: () => {
      let g = this.groups.get(key);
      if (!g) {
        const list = this.members().filter((m) => (one ? m.id === one : m.b.pack === pack && (m.k === undefined || rungFor(m.k) === rung)));
        const f = list.length === 1 ? list[0].f : figure(key, bound(join(list.flatMap((m) => m.f.parts))), list[0].f.eye);
        this.groups.set(key, (g = { list, f }));
      }
      const k = (one && g.list[0].k) || RUNGS[rung], fit = this.solve(s.seat, g.f, k);
      (this.batch().shared ??= []).push({ shelf: s.seat.shelf, s: { rung, pack, k, fit: fit, only: one ? [one] : undefined } });
      if (s.fresh) { s.fresh = false; this.urgent = true; }
      if (!one && g.list.length > 1 && (fit.tight || fit.spill > 0.004)) {
        const ids = g.list.map((m) => m.id), go = () => { for (const id of ids) this.share(s, rung, pack, FINE, id); };
        if (s.fine) go(); else s.later.push(go);
      }
    } });
  }

  private standIns(): Member[] {
    return (this.made ??= standIns().map((look, i) => { const f = this.figure({ model: null, levels: [], look }); return { id: STAND_INS[i], f, b: buildOf(f) }; }));
  }
  private members(): Member[] {
    const out = [...this.standIns()];
    for (const [id, c] of this.cast) {
      if (!c.m) { const f = this.figure({ model: id, levels: [...c.levels.keys()], look: BARE }); c.m = { id, f, b: buildOf(f), k: Math.round(stature(c.scale) * 50) / 50 }; }
      out.push(c.m);
    }
    return out;
  }
  private figure({ model, levels, look }: Who): Figure {
    const L = look as Look, key = model ? `${model}:${levels.join()}:${look.parts ? shapeKey(L) : ''}` : 'g' + shapeKey(L);
    let f = this.figs.get(key);
    if (f) return f;
    const worn = model ? levels.map((l) => this.cast.get(model)!.levels.get(l)!) : [];
    if (!model || look.parts) worn.push(generatedHull((this.mesh ??= this.given?.() ?? buildMesh(new Shape(this.body), 1)), L, this.body, !!model));
    if (this.figs.size > 300) this.figs.delete(this.figs.keys().next().value!);
    this.figs.set(key, (f = figure(key, worn.length === 1 ? worn[0] : join(worn), eyeOf(this.body.meta), !!model && !this.kits.has(model))));
    return f;
  }
}
