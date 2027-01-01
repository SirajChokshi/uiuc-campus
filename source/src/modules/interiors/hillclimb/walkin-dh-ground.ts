
import type * as THREE from 'three/webgpu';
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { EVERYTHING } from '../../../core/intrusion.ts';
import type { Ctx } from '../../../core/types.ts';
import { openTerrain } from '../../player/body.ts';
import { carving, type Carve, type Prism } from '../carve.ts';
import { clearingOf, clearGround, groundElsewhere, prepared } from '../clearing.ts';
import { inPoly, inRect, rCenter } from '../geom.ts';
import { someOpen } from '../hero-open.ts';
import { fittingOf, shapeOf, type Fitting } from '../hero-site.ts';
import type { HeroLevel, HeroRoom, HeroSpec } from '../hero-spec.ts';
import { flightVoid, flightsOf } from '../hollows.ts';
import { airyLevel, hostOf, keeps, obj } from '../intrusion-rules.ts';
import { normKind } from '../kinds.ts';
import { declared } from '../patio.ts';
import { goBelow } from './walkin-dh-ground-body.ts';
import { kept, keptFor, type Keep } from './walkin-dh-ground-hook.ts';
import { join, refill, reweave, unweave, widen } from './walkin-dh-ground-layers.ts';
import { lower, type Wide } from './walkin-dh-ground-slot.ts';
import { alone, exact, groundOver, joined, spaceOf, stopAt, UNDER, volumes, Within, type Height, type Sill, type Space } from './walkin-dh-ground-space.ts';
import { sheet, sheetOf, type Bed, type Solid } from './walkin-dh-ground-under.ts';
import { solidOf } from './walkin-cross-parts.ts';
import type { Load } from '../hero.ts';

const WALL = 0.2;
const LEAST = 2, MOST = 6;

export interface Dug {
  spec: HeroSpec;
  C: Wide;
  out: Wide | null;
  within: Within;
  rooms: number;
  beds: () => Bed[];
}

const BARE: Fitting = { added: [], taken: [], doors: [], joined: [], name: '', only: false, links: [], wells: [], clear: [], hollows: [], dips: [] };

let game: Ctx | null = null;
const known = new WeakMap<HeroSpec, { key: string; at: number; dug: Dug | null; v: number }>();
const byCarve = new WeakMap<Carve, Dug>();
export const stats = { made: 0, ms: 0, worst: 0, swaps: 0, swapMs: 0 };

export function heightOf(ctx: Ctx): Height {
  const W = ctx.services?.world;
  return (x, z) => { const g = ctx.geo.height(x, z), w = W?.groundY?.(x, z) ?? g; return w > g + 1.5 || !Number.isFinite(w) ? g : Math.max(g, w); };
}

const asked = (spec: HeroSpec): Keep[] => (kept.any && spec?.id ? keptFor(spec, spec.id) : []);

export function dig(spec: HeroSpec, F: Fitting, asks: readonly Keep[], ground: Height, raw: unknown, own: (F: Fitting) => Carve | null): Dug | null {
  const whole = asks.some((k) => !k.only), deep = Math.max(0, ...asks.map((k) => (Number.isFinite(k.deep) ? k.deep! : 0)));
  const s = obj(raw), list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);
  const said = declared(raw), levels = new Map(list(s.levels).map((l) => [l.level, l])), rooms = new Map(list(s.rooms).map((r) => [String(r.id), r]));
  const host = hostOf(spec.b, spec.layout.kind);
  const mine: Prism[] = [], all: Space[] = [];
  let count = 0;
  const cutLevels = new Set<number>(), judged = new Set<HeroRoom>(), walk: Prism[] = [], laid: { l: HeroLevel; cut: Space[]; here: Space[] }[] = [];
  for (const l of spec.levels) {
    const airy = airyLevel(levels.get(l.level), l.name), here: Space[] = [], cut: Space[] = [];
    const use = whole && someOpen(l) && !F.clear.includes(l);
    const marks = use ? [...spec.exits.flatMap((x) => [x.at, x.inside]), spec.spawn].filter((p) => p.level === l.level) : [];
    for (const r of l.rooms) {
      let lo = Math.min(r.y, r.spot.y);
      for (const p of marks) if (p.y < lo && p.y > lo - 3 && inRect(r.box, ...p.at, 0.5) && (inPoly(r.room.polygon, ...p.at) || near(r, p.at))) lo = p.y;
      const S = spaceOf(r.room.polygon, lo - deep, r.y + Math.min(Math.max(r.h, LEAST), MOST));
      all.push(S);
      const q = rooms.get(r.room.id) ?? {};
      if (airy || said.get(r.room.id) === 'open' || q.openAir === true || q.outdoor === true || q.open_air === true || keeps(r.room, normKind(r.room.kind, spec.layout.kind), host) === EVERYTHING) continue;
      here.push(S);
      if (use) judged.add(r);
      if (use && groundOver(S, ground) > -Infinity) cut.push(S);
    }
    if (!cut.length) continue;
    count += cut.length; cutLevels.add(l.level);
    mine.push(...volumes(cut, here, WALL));
    laid.push({ l, cut, here });
    for (const q of here) walk.push(...exact(q.poly, q.lo - UNDER, q.hi));
  }
  if (mine.length) {
    const sills: Sill[] = spec.exits.map((x) => { const [nx, nz] = yawForward(x.at.yaw); return { x: x.at.at[0], z: x.at.at[1], nx, nz, half: Math.max(0.5, x.width / 2), y: x.at.y }; });
    const stopped = stopAt(mine, sills, 0.6);
    mine.length = 0; mine.push(...stopped);
    for (const k of flightsOf(spec)) {
      const a = k.at.y < k.to.y ? k.at : k.to;
      if (cutLevels.has(a.level)) mine.push(...flightVoid(k, spec));
    }
  }
  const outer: Prism[] = [], sunk: Space[] = [];
  for (const k of asks) for (const h of k.more ?? []) {
    const poly: Polygon | null = shapeOf(h.outline);
    if (!poly || !Number.isFinite(h.y)) continue;
    const top = Number.isFinite(h.top) && h.top! > h.y ? h.top! : h.y + 3, P = exact(poly, h.y - UNDER, top);
    mine.push(...P);
    const S = spaceOf(poly, h.y, top), [cx, cz] = rCenter(S.box);
    sunk.push(S);
    if (!all.some((o) => h.y > o.lo - 2.5 && h.y < o.hi && inRect(o.box, cx, cz) && inPoly(o.poly, cx, cz))) outer.push(...P);
  }
  if (!mine.length) return null;
  const rest = own(whole ? { ...F, dips: F.dips.filter((r) => !judged.has(r)) } : F);
  const C = widen(joined(carving(mine), rest))!;
  C.authored = true;
  const beds = () => laid.flatMap(({ l, cut, here }) => {
    const beneath = [...sunk, ...spec.levels.filter((q) => q.y < l.y - 1).flatMap((q) => q.rooms.map((r) => ({ poly: r.room.polygon, box: r.box, lo: r.y, hi: r.y + r.h })))];
    return cut.map((room) => ({ room, cut: alone(room, here, WALL), beneath }));
  });
  return { spec, C, out: widen(carving(outer)), within: new Within([...C.prisms, ...walk]), rooms: count, beds };
}
const near = (r: HeroRoom, [x, z]: XZ) => [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, b]) => inPoly(r.room.polygon, x + a, z + b));

const stamp = (spec: HeroSpec) => { let k = spec.origin[1]; for (const l of spec.levels) k += l.y * 3 + l.low; return k; };
const keyOf = (spec: HeroSpec, asks: readonly Keep[]) => `${stamp(spec)}|${JSON.stringify(asks)}`;

let ownOf: ((spec: HeroSpec, F: Fitting) => Carve | null) | null = null;

function resolve(spec: HeroSpec, F: Fitting, own: (spec: HeroSpec, F: Fitting) => Carve | null): Dug | null {
  ownOf = own;
  const asks = asked(spec);
  if (!asks.length || !game) return null;
  const had = known.get(spec);
  if (had && had.v === kept.version && had.at === stamp(spec)) return had.dug;
  const key = keyOf(spec, asks);
  if (had?.key === key) { had.v = kept.version; return had.dug; }
  const t0 = performance.now();
  let dug: Dug | null = null;
  try { dug = dig(spec, F, asks, heightOf(game), game.assets?.get?.(spec.id)?.extra?.interior, (f) => own(spec, f)); } catch (e) { console.warn(`[interiors] could not clear the ground in ${spec.id}`, e); }
  const ms = performance.now() - t0;
  stats.made++; stats.ms += ms; stats.worst = Math.max(stats.worst, ms);
  known.set(spec, { key, at: stamp(spec), dug, v: kept.version });
  if (dug) byCarve.set(dug.C, dug);
  return dug;
}

export function dugOf(spec: HeroSpec): Dug | null {
  if (!asked(spec).length) return null;
  const F = fittingOf(spec) ?? BARE;
  if (ownOf) return resolve(spec, F, ownOf);
  const C = clearingOf(spec, F);
  return (C && byCarve.get(C)) ?? null;
}

type Lend = (C: Carve, f: () => void) => void;
interface Hold { dug: Dug; lend: Lend | null; shown: Carve | null; end: (() => void) | null; inside: boolean; eye: boolean | null }
let hold: Hold | null = null;

function show(h: Hold) {
  const want = (h.eye ?? h.inside) ? h.dug.C : h.eye === null ? null : h.dug.out;
  if (want === h.shown) return;
  const t0 = performance.now();
  h.end?.(); h.end = null; h.shown = want;
  if (want) { const on = () => { h.end = join(game!, want, drawWith!); }; if (h.lend) h.lend(want, on); else on(); }
  if (want === h.dug.C) { const end = h.end as (() => void) | null, off = line(h.dug); h.end = () => { end?.(); off(); }; }
  stats.swaps++; stats.swapMs = Math.max(stats.swapMs, performance.now() - t0);
}
const sheets = new WeakMap<Dug, { of: Solid | null; mesh: THREE.Mesh | null }>();
interface Held { spec: HeroSpec; got?: Load | null }
function loadOf(spec: HeroSpec): Load | null {
  const I = game?.services?.interiors as unknown as { hero?: Held | null; heroes?: { of?(id: string): readonly Held[] } } | undefined;
  return (I?.hero?.spec === spec ? I.hero : I?.heroes?.of?.(spec.b.id)?.find((q) => q.spec === spec))?.got ?? null;
}
function line(dug: Dug): () => void {
  const scene = game?.scene;
  if (!scene || !dug.rooms) return () => {};
  try {
    const load = loadOf(dug.spec), S = load?.v && load.i ? solidOf(load) : null;
    let s = sheets.get(dug);
    if (!s || (S && s.of !== S)) {
      s?.mesh?.removeFromParent(); s?.mesh?.geometry.dispose();
      sheets.set(dug, (s = { of: S, mesh: sheet(sheetOf(dug.beds(), S)) }));
    }
    const m = s.mesh;
    if (!m) return () => {};
    scene.add(m);
    return () => { m.removeFromParent(); };
  } catch (e) { console.warn('[interiors] could not line the cleared ground', e); return () => {}; }
}

function drop() { if (hold) { hold.end?.(); hold.end = null; hold.shown = null; } hold = null; }

let drawWith: ((ctx: Ctx, C: Carve) => () => void) | null = null;

export const apart = () => !!groundElsewhere.clear || !!(globalThis as { __doorgen?: unknown }).__doorgen;

export function seen(spec: HeroSpec, eye: boolean | null, lend: Lend | null = null) {
  if (!game || apart()) return;
  if (hold?.dug.spec !== spec) {
    if (eye === null || hold?.inside) return;
    const dug = dugOf(spec);
    if (!dug) return;
    drop();
    hold = { dug, lend, shown: null, end: null, inside: false, eye };
  }
  const h = hold!;
  if (lend) h.lend = lend;
  h.eye = eye;
  show(h);
  if (!h.inside && eye === null) hold = null;
}
export const holding = () => hold && { id: hold.dug.spec.id, inside: hold.inside, eye: hold.eye, shown: hold.shown };

let visit: { spec: HeroSpec; at: number; had: Dug | null; now: Dug | null; end: () => void } | null = null;

function under(c: Ctx, dug: { within: Within }): () => void {
  const ph = c.physics;
  if (!ph) return () => {};
  const off = goBelow(ph, (x, y, z) => dug.within.has(x, y, z)), fresh = !openTerrain.has(ph);
  if (fresh) openTerrain.add(ph);
  return () => { off(); if (fresh) openTerrain.delete(ph); };
}

export function refresh() {
  const v = visit;
  if (!v || v.at === kept.version || !game) return;
  v.at = kept.version;
  const dug = dugOf(v.spec);
  if (dug === v.now) return;
  v.end(); v.end = () => {}; v.now = dug;
  if (!dug || dug === v.had) return;
  const old = new Set(v.had?.C.prisms.map((q) => `${q.box.x0},${q.box.z0},${q.lo}`));
  const C = widen(carving(dug.C.prisms.filter((q) => !old.has(`${q.box.x0},${q.box.z0},${q.lo}`))));
  if (C) C.authored = true;
  const a = under(game, dug), b = C ? clearGround(game, C) : () => {};
  v.end = () => { a(); b(); };
}

export function startGround(ctx: Ctx) {
  if (ctx.config?.capture) return;
  drop(); visit = null;
  game = ctx; drawWith = prepared.draw;
  lower.of = (spec, F, own) => resolve(spec, F, own)?.C ?? own(spec, F);
  lower.bare = (spec) => (asked(spec).length ? BARE : undefined);
  lower.join = (c, C, draw) => {
    const dug = byCarve.get(C);
    if (!dug) return join(c, C, draw);
    if (hold?.dug !== dug) { const eye = hold?.dug.spec === dug.spec ? hold.eye : null; drop(); hold = { dug, lend: null, shown: null, end: null, inside: true, eye }; }
    const h = hold!;
    h.inside = true;
    show(h);
    return () => {
      if (hold !== h) return;
      h.inside = false;
      show(h);
      if (h.eye === null) hold = null;
    };
  };
  lower.occupy = (c, C) => { const dug = byCarve.get(C); return dug ? under(c, dug) : null; };
  lower.visit = (spec, C) => {
    const dug = (C && byCarve.get(C)) || null, v = (visit = { spec, at: kept.version, had: dug, now: dug, end: () => {} });
    const F = !dug && C ? fittingOf(spec) : undefined, offs: (() => void)[] = [];
    if (F?.dips.length) {
      const on = new Set(F.dips.map((r) => r.level));
      offs.push(under(ctx, { within: new Within([...C!.prisms, ...spec.levels.filter((l) => on.has(l.level)).flatMap((l) => l.rooms.flatMap((r) => exact(r.room.polygon, Math.min(r.y, r.spot.y) - UNDER, r.y + Math.max(r.h, LEAST))))]) }));
    }
    if (dug && apart()) offs.push(line(dug));
    return () => { v.end(); for (const f of offs) f(); if (visit === v) visit = null; };
  };
  lower.unweave = unweave; lower.refill = refill; lower.reweave = reweave;
}
