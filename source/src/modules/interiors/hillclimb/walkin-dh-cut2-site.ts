
import type * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Steps } from '../hero-pace.ts';
import type { Doorway } from './walkin-api.ts';
import { LEVEL } from './walkin-dh.ts';
import { floorUnder, host, isSteps, peers, recorded, riseAt, stampAt, stats, type Any, type Rise, type Under } from './walkin-dh-cut2.ts';
import { askOf, refitting, surfaced } from './walkin-dh-cut2-baked.ts';
import { fitFront, fitting, type Asked, type Fitted, type Hole } from './walkin-portal-fit.ts';
import { Lining } from './walkin-portal-line.ts';
import { surveyKit } from './walkin-portal-peers.ts';
import { Soup, alongOf, asideOf, gather, worldOf, type Axes, type Kind, type Region } from './walkin-portal-scan.ts';

type Fit = Fitted & { foot?: number; head?: number; meet?: number };
const full = () => (peers.open?.askRise && peers.open.underFor && peers.foot?.refit ? peers.open : null);
type WindowsOn = (g: Axes, reach: number) => Asked['windows'];
type RoomyOn = (g: Axes) => (a: number, s: number) => boolean;

const REACH = 9;

export const stepsMesh = isSteps;

export interface Seating { rise: Rise | null; sill?: number; under?: Under; stamp: string;   theirs?: Any; out?: Soup; ctx?: Ctx; d?: Doorway }

const stampOf = (d: Doorway) => full()?.stampRise?.(d) ?? stampAt(d);

export function* seating(ctx: Ctx, d: Doorway, load: object, f: Axes, ask: Asked, B: Any): Steps<Seating> {
  const O = host.on && full();
  if (!O) return seat(ctx, d, f, ask, B);
  const S: Seating = { rise: null, stamp: stampOf(d), ctx, d };
  const K = B?.fit;
  if (K && !ask.drawn && B.drawn) ask.drawn = B.drawn;
  S.theirs = O.askRise!(ctx, d, f, ask);
  if (S.theirs && ask.swung && O.askLift) yield* O.askLift(d, load, f, S.theirs);
  if (S.theirs) S.rise = { ...S.theirs, width: 0 };
  return S;
}

function outside(d: Doorway, f: Axes, B: Any): Soup {
  const out = new Soup(), R = host.on?.reader, D = R?.doors(), was = B && surfaced(B);
  const faces = was?.geo !== undefined && D?.facesNow(d.spec.id);
  if (!faces) return out;
  const G = { a0: -2.5, a1: 5, s0: -5, s1: 5, y0: -2, y1: 6 };
  R!.fillPortal(faces, was, f, G, out);
  R!.fillSill?.(faces, was, f, [G.s0, G.y0, G.a0, G.s1, 1, G.a1], { add(v: ArrayLike<number>, k: number) {
    if (k & 4) return;
    const t = [v[2], v[0], v[1], v[5], v[3], v[4], v[8], v[6], v[7]];
    const ua = t[3] - t[0], us = t[4] - t[1], uy = t[5] - t[2], va = t[6] - t[0], vs = t[7] - t[1], vy = t[8] - t[2], up = ua * vs - us * va;
    if (Math.abs(up) > 0.7 * Math.hypot(us * vy - uy * vs, uy * va - ua * vy, up)) out.add(t, 0, 1);
  } });
  return out;
}

export function over(ctx: Ctx, d: Doorway, f: Axes, ask: Asked, F: Fit, S: Seating, B: Any) {
  const O = full();
  if (!O || !host.on) { lower(ctx, d, f, ask, F, S, !!B); return; }
  const R = S.theirs;
  if (B && (R || F.door.front - F.door.back > 0.01)) S.out = outside(d, f, B);
  if (!R) return;
  if (B) {
    const D = F.door as Hole & { held?: boolean };
    if (B.pre && !B.moved) { const { held, ...was } = B.pre; Object.assign(D, was); if (held) D.held = true; else delete D.held; delete F.foot; delete F.head; delete F.meet; }
    if (F.foot === undefined && F.head === undefined && F.meet === undefined) {
      const out = S.out ?? new Soup();
      let face = D.front;
      if (D.front - D.back <= 0.01) face = faceOf(out, D, F.inner);
      Object.assign(F, peers.foot!.refit!(D, { face, lo: F.inner - 1.2, hi: Math.max(F.inner + 2.2, D.front + 1), seen: F.seen && out.n > 0, head: (ask as Any).head, known: (ask as Any).sill, way: F.way, leaved: F.leaved, drawn: ask.drawn }, out, R));
    }
  }
  S.under = O.underFor!(R, F, f);
  if (F.foot !== undefined) stats.lowered++;
  if (R.risers.length) stats.steps++;
}

function faceOf(out: Soup, D: Hole, inner: number): number {
  const T = out.t, mid = (D.s0 + D.s1) / 2, y = 1.2;
  let best = -Infinity;
  for (let o = 0; o < out.n * 9; o += 9) {
    const s0 = Math.min(T[o + 1], T[o + 4], T[o + 7]), s1 = Math.max(T[o + 1], T[o + 4], T[o + 7]), y0 = Math.min(T[o + 2], T[o + 5], T[o + 8]), y1 = Math.max(T[o + 2], T[o + 5], T[o + 8]);
    if (s0 <= mid && s1 >= mid && y0 <= y && y1 >= y && T[o] > inner - 1.2 && T[o] < inner + Math.max(0.6, D.cut)) best = Math.max(best, T[o]);
  }
  return best > -Infinity ? best : D.front;
}

export function seat(ctx: Ctx, d: Doorway, f: Axes, ask: Asked, B: Any): Seating {
  const S: Seating = { rise: null, stamp: stampAt(d) };
  if (!host.on) return S;
  let R = riseAt(d, f);
  if (!R || (!R.risers.length && !peers.open?.lowerBaked)) return S;
  const a = ask.swung?.a ?? B?.fit?.inner ?? 0, s = ask.swung ? (ask.swung.s0 + ask.swung.s1) / 2 : 0;
  if (!R.told) {
    const p = worldOf(f, Math.max(a, ask.drawn?.a ?? B?.fit?.door.front ?? a) + 0.4, s, 0);
    try { const g = ctx.services.world?.groundY?.(p.x, p.z, f.y + 0.5); if (typeof g === 'number' && Math.abs(g - d.out.y) < 0.5) R = { ...R, out: g - f.y }; } catch {   }
  }
  S.rise = R;
  (ask as Any).rise = R;
  try {
    const q = surveyKit?.surveyDoor(ctx, d.spec, d.exit, d.door) as Any;
    if (q && q.source !== 'record' && !q.outside.guessed && Number.isFinite(q.outside.y)) {
      const [nx, nz] = yawForward(q.outside.yaw), spots: number[][] = q.outside.ways?.length ? q.outside.ways : [q.outside.at];
      if (nx * f.nx + nz * f.nz > 0.8 && spots.some(([x, z]) => Math.abs(asideOf(f, x, z) - s) < 1 && Math.abs(alongOf(f, x, z) - a) < 2.5)) S.sill = (ask as Any).sill = q.outside.y - f.y;
    }
  } catch {   }
  return S;
}

export const lowest = (S: Seating, y: number) => (S.rise ? Math.min(y, S.rise.out - 0.3) : y);

export function span(B: Any, lo: number, hi: number, windows: boolean): [number, number] {
  if (!B?.moved || !windows || B.peeked || B.moved.windows) return [lo, hi];
  for (const p of B.panes ?? []) { lo = Math.min(lo, Math.max(-REACH - 0.5, p.s0 - 0.5)); hi = Math.max(hi, Math.min(REACH + 0.5, p.s1 + 0.5)); }
  return [lo, hi];
}

const keep = (h: Hole): Hole => ({ ...h });

export function* refit(d: Doorway, B: Any, F: Fit, ask: Asked, inn: Soup, leaves: Soup | null, inner: readonly THREE.Mesh[], kind: (m: THREE.Mesh) => Kind | null, windows: boolean, windowsOn: WindowsOn, roomyOn: RoomyOn, others: { axes: Axes; hole: Hole }[]): Steps {
  const R = host.on?.reader, D = R?.doors();
  if (!B?.moved || !R || !D) return;
  const faces: readonly Any[] | undefined = D.facesNow(d.spec.id);
  if (!faces) return;
  if (!B.moved.refit) yield* refitting(R, faces, B);
  Object.assign(F.door, B.fit.door);
  if (!windows || B.peeked || B.moved.windows) return;
  const was = surfaced(B), t0 = { ms: 0 };
  const timed = function* <T>(g: Generator<void, T>): Steps<T> { for (;;) { const t = performance.now(), r = g.next(); t0.ms += performance.now() - t; if (r.done) return r.value; yield; } };
  try {
    const panes = R.panesIn(B, B.axes);
    if (panes.length) {
      const out = new Soup(), G: Region = { ...B.region, y0: -0.3, y1: 5 };
      R.fillPortal(faces, was, B.axes, G, out);
      const q: Asked = { ...askOf(B), windows: windowsOn(B.axes, REACH), roomy: ask.roomy, ...(ask.swung && { swung: ask.swung }) };
      const got = yield* timed(fitting(q, out, inn, leaves, panes));
      B.fit.windows = got.windows.map(keep);
    }
    if (was.fronts?.length) {
      const more: { axes: Axes; hole: Hole }[] = [];
      for (const p of was.fronts) {
        const g: Axes = { ...p.axes, y: B.axes.y }, A: Asked = { width: 1, height: 2, windows: windowsOn(g, 7), roomy: roomyOn(g) };
        if (!A.windows.length) continue;
        const G: Region = { ...p.region, y0: -0.3, y1: 5 }, out = new Soup();
        R.fillPortal(faces, was, g, G, out);
        const i = yield* gather(inner, g, G, kind);
        for (const hole of yield* timed(fitFront(A, out, i, R.panesIn(B, g)))) more.push({ axes: g, hole });
      }
      B.others = more;
    }
    B.moved.windows = true;
    F.windows = B.fit.windows;
    others.length = 0; others.push(...(B.others ?? []));
  } catch (e) { console.warn('[walkin] refit windows', e); }
  stats.refitMs += t0.ms;
}

export function lower(ctx: Ctx, d: Doorway, f: Axes, ask: Asked, F: Fit, S: Seating, baked: boolean) {
  const R = S.rise;
  if (!R) return;
  const D = F.door, flush = D.front - D.back <= 0.01, L = ask.swung;
  if (baked && L && Math.abs(L.y0 - F.way.y0) > LEVEL && Math.abs(L.y0 - floorUnder(R, L.a)) < 0.15) {
    const over = Math.max(0, D.y1 - F.way.y1), held = !!(D as Any).held;
    F.way = { ...F.way, y0: L.y0, y1: L.y1 };
    D.y1 = held ? Math.max(Math.min(D.y1, L.y1), L.y0 + 1.95) : L.y1 + over;
    D.y0 = Math.min(0, L.y0) - 0.02;
    delete F.foot;
    if (L.y0 < -LEVEL) F.foot = L.y0;
  } else if (peers.open?.lowerBaked && (baked || F.foot === undefined)) {
    if (baked && F.foot !== undefined && R.risers.length) { D.y0 = Math.min(0, F.way.y0) - 0.02; delete F.foot; }
    S.under = peers.open.lowerBaked(ctx, d, f, ask, F);
  } else if (F.foot === undefined || R.risers.length) {
    if (F.foot !== undefined) { D.y0 = Math.min(0, F.way.y0) - 0.02; delete F.foot; }
    const top = D.y0 + 0.02, at = Math.max(D.front, F.inner);
    let foot = R.risers.length ? floorUnder(R, at) : S.sill !== undefined && Math.abs(S.sill - top) < 1.6 ? S.sill : R.out;
    if (!flush && R.risers.length) foot = Math.min(foot, floorUnder(R, D.back));
    if (top - foot > LEVEL) { D.y0 = foot - 0.02; F.foot = foot; }
  }
  if (!S.under) {
    const built = R.risers.some((r) => r.a < D.front - 0.06);
    if (!flush && R.risers.some((r) => r.a > D.back - 0.05 && r.a < D.front + 0.05)) S.under = { foot: Math.min(R.in, R.out, D.y0 + 0.02), built: true, flush };
    else if (F.foot !== undefined && !flush) S.under = { foot: F.foot, built, flush };
  }
  if (F.foot !== undefined) stats.lowered++;
  if (R.risers.length) stats.steps++;
}

export function groundFor(d: Doorway, f: Axes, ground: number, B: Any, S?: Seating, F?: Fit) {
  const O = full();
  const gap = S && F && gapOver(S, F);
  if (gap) return gap.foot;
  if (O?.groundBefore && S?.ctx && F) return S.under ? ground : O.groundBefore(F, S.out ?? new Soup(), ground, S.ctx, f);
  const { step, flight } = recorded(d), y = (flight ?? (B?.moved ? step : null))?.outY;
  return y !== undefined && Number.isFinite(y) ? y - f.y : ground;
}

export const lines = (S: Seating, F: Fit) => F.door.front - F.door.back > 0.01 || (!!S.under?.flush && !!peers.open?.lowerBaked) || !!gapOver(S, F);
const gapOver = (S: Seating, F: Fit): Under | undefined => (!S.under && S.d && peers.finish?.finishAt && F.leaved && F.foot !== undefined && F.head !== undefined && F.way.y1 - F.head >= 0.06 && F.door.front - F.door.back <= 0.01 ? { foot: F.foot, built: true, flush: true } : undefined);
export const underOf = (S: Seating, F?: Fit): Under | undefined => (peers.open?.lowerBaked ? S.under : undefined) ?? (F && gapOver(S, F));
export const finishOf = (S: Seating, F: Fit): Any => (S.ctx && S.d && F.leaved ? peers.finish?.finishAt?.(S.ctx, S.d) : undefined);

export function bare(S: Seating, F: Fit, L: Lining | null, f: Axes): Lining | null {
  const U = S.under;
  if (!L || !U || peers.open?.lowerBaked) return L;
  const parts = (L as Any).parts as { mesh: THREE.Mesh; src: THREE.Mesh }[] | undefined;
  if (!U.built || !parts) return L;
  const rest = parts.filter((p) => p.mesh.name !== 'walkin-line:floor');
  for (const p of parts) if (!rest.includes(p)) p.mesh.geometry.dispose();
  const low = Math.min(U.foot, F.door.y0) - 0.03;
  for (const p of rest) if (p.mesh.name === 'walkin-line:walls') drop(p, f.y + low);
  return rest.length ? new Lining(rest, U.foot) : null;
}

function drop(p: { mesh: THREE.Mesh; src: THREE.Mesh }, low: number) {
  const P = p.mesh.geometry.attributes.position as THREE.BufferAttribute, e = p.src.matrixWorld.elements;
  if (Math.abs(e[5] - 1) > 1e-3 || Math.abs(e[1]) > 1e-3 || Math.abs(e[9]) > 1e-3) return;
  let min = Infinity;
  for (let i = 0; i < P.count; i++) min = Math.min(min, P.getY(i));
  const to = low - e[13];
  if (!(to < min)) return;
  for (let i = 0; i < P.count; i++) if (P.getY(i) < min + 1e-3) P.setY(i, to);
  p.mesh.geometry.computeBoundingBox(); p.mesh.geometry.computeBoundingSphere();
}

export function settle(S: Seating, F: Fit, f: Axes, room: { y0: number }, B: Any) {
  if (F.foot !== undefined && F.foot < 0) room.y0 = Math.min(room.y0, f.y + F.foot);
  (F as Any).stamp = S.stamp;
  if (B) B.now = { door: { ...F.door }, way: { ...F.way } };
}

export const stale = (site: { fit: Any } | null | undefined, d: Doorway) => !!site && site.fit.stamp !== undefined && site.fit.stamp !== stampOf(d);

export function ahead(d: Doorway) {
  const q = host.on?.reader?.doors()?.door(d), K = q?.fit;
  return K ? { axes: q.axes, fit: { ...K, door: { ...K.door, ...(q.pre && !q.moved && { s0: q.pre.s0, s1: q.pre.s1, y1: q.pre.y1 }) } } } : null;
}
