
import type { HeroSpec } from '../hero-spec.ts';
import { peers, shiftOn, stats, type Any, type Frame, type Reader } from './walkin-dh-cut2.ts';
import { fitting, type Asked, type Box, type Hole } from './walkin-portal-fit.ts';
import { Soup } from './walkin-portal-scan.ts';
import { classifyDoor } from './walkin-survey.ts';

export const SAME = 0.02;
const PORCH = 2.5;
const CARRY = 1.2;

type V3 = { x: number; y: number; z: number };
const up = <T extends V3>(p: T, dy: number): T => ({ ...p, y: p.y + dy });
const lift = <T extends Box>(b: T, dy: number): T => ({ ...b, y0: b.y0 + dy, y1: b.y1 + dy });
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
const run = <T>(g: Generator<void, T>): T => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

export interface Moved {
  dy: number;
  was: Any;
  refit: boolean;
  windows: boolean;
  asked?: [Win[], Win[]];
}

const heightOf = (q: Any): number => (q.from ?? q.axes).y;

export function moveSurvey(s: Any, dy: number, insideY = s.inside.y + dy): Any {
  let rise = insideY - s.outside.y;
  if (s.outside.guessed && rise > 0 && rise <= PORCH) rise = 0;
  return { ...s, inside: { ...s.inside, y: insideY }, facts: { ...s.facts, rise } };
}

export function moveWindow<T extends Hole & { parts?: (Box & { bars: number })[]; shape?: (Box & { bars: number })[] }>(h: T, dy: number, panes: readonly (Box & { a: number; clear: boolean })[], top = 5): T | null {
  const cut = (b: Box): Box | null => {
    const o = lift(b, -dy);
    let y0: number, y1: number;
    if (h.glass) {
      y0 = o.y0; y1 = o.y1;
      if (y0 < -0.1 || y1 > top + 0.1) return null;
      return { ...b, y0, y1 };
    }
    const glass = panes.filter((p) => p.clear && Math.abs(p.a - h.front) < 0.15 && p.s0 < b.s1 && p.s1 > b.s0 && p.y0 < o.y1 && p.y1 > o.y0);
    const g0 = glass.length ? Math.min(...glass.map((p) => p.y0)) : o.y0, g1 = glass.length ? Math.max(...glass.map((p) => p.y1)) : o.y1;
    y0 = Math.max(g0, b.y0, 0.05); y1 = Math.min(g1, b.y1);
    return y1 - y0 >= 0.25 ? { ...b, y0, y1 } : null;
  };
  const parts = (h.parts ?? [h]).map(cut).filter((p): p is Box => !!p);
  if (!parts.length) return null;
  const box = { s0: Math.min(...parts.map((p) => p.s0)), s1: Math.max(...parts.map((p) => p.s1)), y0: Math.min(...parts.map((p) => p.y0)), y1: Math.max(...parts.map((p) => p.y1)) };
  const shape = h.shape?.map((p) => { const o = lift(p, -dy); return { ...o, y0: Math.max(o.y0, box.y0), y1: Math.min(o.y1, box.y1) }; }).filter((p) => p.y1 > p.y0);
  return { ...h, ...box, ...(h.parts && { parts }), ...(shape && { shape }) };
}

function moveDoor(q: Any, dy: number): Any {
  const F = q.fit, H = F.door, W = F.way, flush = H.front - H.back <= 0.01;
  const out = { ...H, y0: Math.min(0, W.y0) - 0.02 };
  delete out.mask;
  const was = H.y1 - dy;
  if (H.held || H.top) {
    out.y1 = Math.max(1.95, Math.min(was, W.y1));
    if (was >= W.y1) delete out.held;
    if (H.top) out.top = H.top.map((t: number) => Math.max(1.95, t - dy));
  } else if (q.facade) out.y1 = Math.max(1.95, q.facade.y1 - dy);
  else if (!F.seen) out.y1 = H.y1;
  else if (flush && q.leaf) out.y1 = Math.abs(H.y1 - W.y1) < 0.01 ? H.y1 : Math.max(Math.min(was, W.y1 + 0.1), W.y1);
  else out.y1 = Math.max(1.95, Math.min(was, W.y1 + 0.35));
  return out;
}

export function moveRecord(q: Any, dy: number): Any {
  const axes: Frame = up(q.axes, dy), top = q.fit?.room ? q.fit.room.y1 - q.axes.y : 5;
  const panes = (q.panes ?? []).map((p: Box) => lift(p, -dy));
  const fronts = q.fronts?.map((f: Any) => ({ ...f, axes: up(f.axes, dy), region: lift(f.region, -dy), panes: f.panes.map((p: Box) => lift(p, -dy)) }));
  const m: Any = { ...q, axes, in: up(q.in, dy), panes, region: q.region && lift(q.region, -dy) };
  if (q.from) m.from = up(q.from, dy);
  if (fronts) m.fronts = fronts;
  if (q.facade) m.facade = lift(q.facade, -dy);
  if (q.leaf) { const L = q.leaf; m.leaf = { ...L, at: up(L.at, dy), floor: L.floor + dy, top: L.top + dy, leaves: L.leaves.map((l: Any) => ({ ...l, hinge: up(l.hinge, dy) })) }; }
  if (q.clear) m.clear = { ...q.clear, center: up(q.clear.center, dy) };
  if (q.engine) m.engine = { ...q.engine, was: lift(q.engine.was, -dy) };
  if (q.others) {
    m.others = q.others.flatMap((o: Any) => {
      const f = fronts?.find((p: Any) => p.axes.x === o.axes.x && p.axes.z === o.axes.z), hole = moveWindow(o.hole, dy, f?.panes ?? [], top);
      return hole ? [{ axes: up(o.axes, dy), hole }] : [];
    });
  }
  if (q.fit) {
    const F = q.fit, door = moveDoor(q, dy);
    m.fit = { ...F, door, way: { ...F.way }, windows: F.windows.map((h: Any) => moveWindow(h, dy, panes, top)).filter(Boolean) };
    delete m.fit.foot; delete m.fit.head; delete m.fit.meet; delete m.pre; delete m.flight;
    if (F.room) m.fit.room = { ...F.room, y0: axes.y, y1: Math.max(F.room.y1 + dy, axes.y + door.y1 + 0.2) };
  }
  m.moved = { dy, was: q, refit: false, windows: false } satisfies Moved;
  return m;
}

type Win = Asked['windows'][number];
export function windowsOn(spec: HeroSpec | undefined, level: number | undefined, f: Frame, dy = 0, reach = 9): Win[] {
  const o: Win[] = [];
  for (const w of spec?.windows ?? []) {
    if (w.level !== level || !w.n || -(w.n[0] * f.nx + w.n[1] * f.nz) < 0.97) continue;
    const dx = w.at[0] - f.x, dz = w.at[1] - f.z, a = dx * f.nx + dz * f.nz, s = dz * f.nx - dx * f.nz, y = w.y - dy - f.y;
    if (a < -2.5 || a > 2.5 || Math.abs(s) - w.w / 2 > reach || y - w.h / 2 > 3.5) continue;
    o.push({ a, s0: Math.max(-reach, s - w.w / 2), s1: Math.min(reach, s + w.w / 2), y0: Math.max(0, y - w.h / 2), y1: Math.min(4.8, y + w.h / 2) });
  }
  return o;
}

function extent(w: readonly Win[], panes: readonly Any[]): Win[] {
  let s0 = Infinity, s1 = -Infinity, y1 = 0;
  for (const q of w) { s0 = Math.min(s0, q.s0); s1 = Math.max(s1, q.s1); y1 = Math.max(y1, q.y1); }
  for (const p of panes) if (!p.clear && Math.abs(p.s0) < 12 && Math.abs(p.s1) < 12) { s0 = Math.min(s0, p.s0 + 0.25); s1 = Math.max(s1, p.s1 - 0.25); y1 = Math.max(y1, p.y1 - 0.25); }
  return s0 < Infinity ? [{ a: 0, s0, s1, y0: 0, y1 }] : [];
}

export function askOf(q: Any, windows: Win[] = []): Asked {
  const F = q.fit, W: Box = F.way, f: Frame = q.axes;
  const ask: Asked = { width: W.s1 - W.s0, height: W.y1 - W.y0, drawn: q.drawn, windows, led: q.how === 'lead', facade: q.facade };
  if (F.leaved) {
    ask.swung = { ...W, a: F.inner };
    const c = q.clear;
    if (c && c.nx * f.nx + c.nz * f.nz > 0.99) {
      const dx = c.center.x - f.x, dz = c.center.z - f.z, a = dx * f.nx + dz * f.nz, s = dz * f.nx - dx * f.nz, y = c.center.y - f.y;
      ask.swung.clear = { s0: s - c.half.x, s1: s + c.half.x, y0: y - c.half.y, y1: y + c.half.y, a0: a - c.half.z, a1: a + c.half.z };
    }
  }
  return ask;
}

export const refitDoor = (R: Reader, faces: readonly Any[], m: Any): boolean => run(refitting(R, faces, m));

const jobs = new WeakMap<Moved, Generator<void, boolean>>();
export function* refitting(R: Reader, faces: readonly Any[], m: Any): Generator<void, boolean> {
  const M: Moved | undefined = m.moved;
  if (!M || !M.was.fit || M.refit) return false;
  let g = jobs.get(M);
  if (!g) jobs.set(M, (g = work(R, faces, m, M)));
  for (;;) {
    let r: IteratorResult<void, boolean>;
    try { r = g.next(); } catch (e) { M.refit = true; throw e; }
    if (r.done) { M.refit = true; jobs.delete(M); return !!r.value; }
    yield;
  }
}

function* work(R: Reader, faces: readonly Any[], m: Any, M: Moved): Generator<void, boolean> {
  const q = M.was;
  if (q.geo === undefined || !q.fit.seen) return false;
  const G = { a0: -3, a1: 6, s0: -13, s1: 13, y0: -2, y1: 7 };
  let ms = 0;
  const at = function* (r: Any, w?: Win[]) {
    let t = performance.now();
    const s = new Soup();
    R.fillPortal(faces, q, r.axes, G, s);
    const g = fitting(askOf(r, extent(w ?? [], r.panes ?? [])), s, new Soup(), null, []);
    for (;;) {
      const k = g.next(), d = performance.now() - t;
      ms += d; stats.worstMs = Math.max(stats.worstMs, d);
      if (k.done) return k.value;
      yield;
      t = performance.now();
    }
  };
  const A = yield* at(q, M.asked?.[0]);
  yield;
  const B = yield* at(m, M.asked?.[1]);
  stats.refit++; stats.refitMs += ms;
  if (!A.seen || !B.seen) return false;
  const H = q.fit.door, D = { ...m.fit.door }, W = q.fit.way;
  if (!H.held && !H.top) {
    for (const k of ['s0', 's1'] as const) D[k] = H[k] + clamp(B.door[k] - A.door[k], 0.5);
    D.y1 = Math.max(1.95, H.y1 + clamp(B.door.y1 - A.door.y1, CARRY));
    if (D.s1 - D.s0 < 0.6) { D.s0 = W.s0; D.s1 = W.s1; }
  }
  const front = H.front + clamp(B.door.front - A.door.front, 0.5);
  D.front = front - H.back < 0.05 ? H.back : front;
  D.cut = Math.max(0.06, H.cut + clamp(B.door.cut - A.door.cut, 0.5));
  m.fit.door = D;
  if (m.fit.room) m.fit.room.y1 = Math.max(m.fit.room.y1, m.axes.y + D.y1 + 0.2);
  return true;
}

export interface Since {
  stale(id: string, exit: string): boolean;
  lapsed(spec: HeroSpec, exit: string): boolean;
  cut(spec: HeroSpec, exit: string): number | undefined;
}

export type SpecOf = (id: string) => HeroSpec | undefined;

export function adopt(D: Any, specOf: SpecOf, insideY?: (spec: HeroSpec, exit: string) => number | undefined, holds?: (spec: HeroSpec, exit: string, s: Any) => boolean, since?: Since) {
  if (!D || D.__moved) return;
  const exit0 = D.exit.bind(D), door0 = D.door.bind(D);
  const kept = new Map<string, { dy: number; e: Any }>(), sound = new Map<string, boolean>(), dugAt = new Map<string, boolean>(), bared = new Map<string, Any>();
  D.__moved = true;
  D.baked = { exit: exit0, door: door0 };

  const delta = (spec: HeroSpec, e: Any): number => {
    const x = spec.exits.find((q) => q.id === e.id);
    if (!x) return 0;
    if (e.doors.length) return x.at.y - heightOf(e.doors[0]);
    const b = D.building(spec.id);
    for (const o of b?.exits ?? []) {
      const y = o.doors.length && spec.exits.find((q) => q.id === o.id);
      if (y && y.at.level === x.at.level) return y.at.y - heightOf(o.doors[0]);
    }
    return shiftOn(spec, x.at.level) - (b?.levels?.[x.at.level] ?? b?.shift ?? 0);
  };

  const sills = new Map<string, number | undefined>();
  const sillOf = (id: string, e: Any) => {
    const s = e.survey, M = peers.stoop?.measuredY;
    if (!M || !s || (s.source !== 'storefront' && !s.outside.guessed) || D.building(id)?.measured) return undefined;
    const key = `${id}|${e.id}`;
    if (!sills.has(key)) sills.set(key, M(id, e.id, s.outside.at, s.outside.y, !!s.outside.guessed));
    return sills.get(key);
  };

  D.exit = (id: string, exit: string) => {
    const e = exit0(id, exit), spec = e && specOf(id);
    if (!spec) return e;
    const key = `${id}|${exit}`;
    if (since && e.survey) {
      let dug = dugAt.get(key);
      if (dug === undefined) { const y = since.cut(spec, exit); dugAt.set(key, (dug = y !== undefined && Math.abs(e.survey.outside.y - y) > 0.5)); }
      if (dug) return undefined;
      if (since.stale(id, exit)) {
        let q = bared.get(key);
        if (!q) {
          const off = delta(spec, e), dy = Math.abs(off) > SAME ? off : 0;
          q = { ...e, survey: undefined, also: undefined, verdict: undefined, doors: dy ? e.doors.map((r: Any) => moveRecord(r, dy)) : e.doors };
          bared.set(key, q);
        }
        return q;
      }
    }
    if (!D.index?.paired && !D.building(id)?.paired) {
      if (peers.fixes?.exitFix?.(id, exit)?.pair && !since?.lapsed(spec, exit)) return undefined;
      if (holds && e.survey) {
        let ok = sound.get(key);
        if (ok === undefined) { try { ok = holds(spec, exit, e.survey); } catch { ok = true; } sound.set(key, ok); }
        if (!ok) return undefined;
      }
    }
    const off = delta(spec, e), dy = Math.abs(off) > SAME ? off : 0, y = sillOf(id, e);
    if (!dy && y === undefined) return e;
    const had = kept.get(key);
    if (had && Math.abs(had.dy - dy) < 1e-4) return had.e;
    const now = dy ? insideY?.(spec, exit) : undefined;
    const level = spec.exits.find((x: Any) => x.id === exit)?.at.level;
    const n: Any = { ...e, doors: !dy ? e.doors : e.doors.map((q: Any) => { const m = moveRecord(q, dy); m.moved.asked = [windowsOn(spec, level, q.axes, dy), windowsOn(spec, level, m.axes)]; return m; }) };
    if (e.survey) {
      n.survey = moveSurvey(y === undefined ? e.survey : { ...e.survey, outside: { ...e.survey.outside, y } }, dy, now);
      if (e.also && dy) n.also = e.also.map((s: Any) => moveSurvey(s, dy, now));
      const v = classifyDoor(n.survey.facts);
      n.verdict = { how: v.how, why: v.why };
      if (dy) for (const q of n.doors) if (v.how !== 'loader' && (q.how === 'walk' || e.verdict?.why?.includes('rise'))) q.how = v.how === 'guided' ? 'lead' : 'walk';
    }
    if (dy) stats.moved++;
    kept.set(key, { dy, e: n });
    return n;
  };
}

export const surfaced = (q: Any): Any => q?.moved?.was ?? q;
