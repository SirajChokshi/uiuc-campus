import { spawnGuard } from '../../core/spawn-guard.ts';
import { ModelOccluders } from '../../core/hillclimb/frame/frvis-occluders.ts';
import { codeHeroes } from './hillclimb/mem-lmgeo.ts';
import { fetched, settleWork } from '../../core/progress.ts';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three/webgpu';
import { outdoorScenery } from '../../core/indoors-hop.ts';
import type { AssetEntry } from '../../core/assets.ts';
import type { Building, Entrance } from '../../core/data.ts';
import { boundsOf, centroid } from '../../core/geo.ts';
import { cutGeometry, isCut } from '../../core/inset-mesh.ts';
import { insetsOf, type InsetCut, type Insets } from '../../core/insets.ts';
import { refreshQueries, type RAPIER } from '../../core/physics.ts';
import { restImages } from '../../core/shared-images.ts';
import { ultraFor } from '../../core/ultra.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import '../buildings/api.ts';
import type { InteriorsEntrance } from '../interiors/api.ts';
import '../landmarks/api.ts';
import '../materials/api.ts';
import { ride } from './blur/heroplan.ts';
import '../render/api.ts';
import '../world/api.ts';
import { CLOSE, Retries, extraLoads, lift, within } from './blur/near.ts';
import { History, type Source } from './blur/history.ts';
import { awakeNow, awakeTimeout } from '../../core/awake.ts';
import { onRecovered } from '../../core/outage.ts';
import { onSignin, signedOut, signinLapses } from '../../core/signin.ts';
import { waitForever } from './blur/patience.ts';
import { Attempt, Holds, RECOVER, Watchdog, fault, faultsSeen, guard, ideal, lodOf, report, whyNot, type Mend } from './blur/recover.ts';
import { Arrival, drawingOf } from './arrival.ts';
import { Bound, boundOf } from './bound.ts';
import { fetchedNow, findCached } from './downloads.ts';
import { cutsOf, fence, reachable } from './areaway.ts';
import type { HeroDoor, HeroDiagnosis, HeroesDiagnosis, HeroInfo, HeroLamp, HeroStats } from './api.ts';
import { BUDGETS, COLLIDER_GUIDE, GUIDE, ceiling, choose, isDoor, levelsOf, readSpec, showcase, type Budget, type Candidate, type Level } from './budget.ts';
import { Clearance } from './clearance.ts';
import { fixedEntry, fixFor, type HeroFix } from './fix.ts';
import { FIXES } from './fixes.ts';
import { followGlass } from './int-landmarks/carry-glass.ts';
import { glassLight } from './glass-room.ts';
import { mergeDoors } from './doors.ts';
import { Handoff, watchDraws } from './handoff.ts';
import { addCollider, readCollider } from './int-landmarks/hedges.ts';
import { cutsNear, hostCollision, infoOf, insetDoors, spread, tenantNames } from './inset.ts';
import { evictKeeping } from './keep.ts';
import { mergeShadows, type MergedShadow } from './merged-shadow.ts';
import { Night, prepare, type Look, type Prepared } from './model.ts';
import { holdComing } from './popin/slotlend.ts';
import { sealed } from './sealer.ts';
import { caster } from './shadow.ts';
import { together } from '../../core/together.ts';
import { boxOf, readShape, type Shape, type Soup } from './shape.ts';
import { forgetSource } from './slim.ts';
import { Quick } from './slim/quick.ts';
import { seatSunken } from './sunken.ts';
import { expected, Steadiness } from './steady.ts';
import { aboard, Boarding } from './hillclimb/ppheroes-afoot.ts';
import { Textures, codecs } from './textures.ts';
import { Upgrades } from './upgrade.ts';
import { installMaps } from './seamless/variants-maps.ts';
import { litShare, seedOf } from './windows.ts';
import { asideForReturn } from '../../core/seamless/leave-ahead.ts';
import { streetFocus } from '../../core/seamless/leave-anchor.ts';
import { choosing, fetchInside, followOutlook, heldLevel, seenInside } from './outlook.ts';
import { chooseFinerShade, keepsFinerShade, keptFinerShade } from './rendering/awaited-shade.ts';

const HEAVY = 25000;
const NEAR_LAMPS = 250;

interface Slot { p: Prepared; idle: number;   merged?: MergedShadow | null }
interface Live extends Candidate, HeroInfo {
  entry: AssetEntry;
  fix?: HeroFix;
  ids: string[];
  levels: Level[];
  group: THREE.Group;
  slots: Map<number, Slot>;
  loading: Map<number, Promise<void>>;
  owned: boolean;
  ownsCollision: boolean;
  collider: RAPIER.Collider | null;
  plain: string[];
  hidden: boolean;
  on: boolean;
  applied: boolean;
  leaving: Handoff | null;
  proxy: THREE.Mesh | null;
  proxyBelow: number;
  proxyAsked: boolean;
  lamps: HeroLamp[] | null;
  unlamp: (() => void)[];
  share: number;
  inset?: InsetCut;
  carved: InsetCut[];
  say: (s: string) => void;
}

const PENDING = -2;
let live: Live[] = [];
let budget: Budget = BUDGETS.high;
let night: Night, textures: Textures;
let shadows = true, bootLeft = CLOSE.boot, retries = new Retries<Live>();
let dirty = true, planned = { x: NaN, z: NaN }, swept = 0;
interface Job { h: Live; k: number; rank: number; pinned?: boolean;   pass: number;   awaited?: boolean; go: () => void; drop: () => void }
let queue: Job[] = [];
let busy = 0, holding = 0, holds = new Holds(), booted = false, pass = 0, abandoned = 0, paused = 0;
let past = new History<Live>(), source: Source<Live> | null = null, landed = 0;
const keepPast = () => past.flush();
let dog = new Watchdog<Live>(), mending: Mend<Live> | null = null;
let exact = false;
const running = new Map<Live, Map<number, Attempt<Prepared>>>();
const secs = () => awakeNow() / 1000;
let steady = new Steadiness<Live>(budget), boarding = new Boarding();
let insets: Insets;
let quick = new Quick();
let occluders: ModelOccluders | null = null;
let ups: Upgrades<Live> | null = null;
let arrival = new Arrival<Live>();
let bound: Bound<Live> | null = null;
onSignin(() => { if (retries.unpark()) dirty = true; });
onRecovered(() => { if (retries.recovered(secs())) dirty = true; });

const reader = (ctx: Ctx) => async (path: string) => {
  const r = await ctx.assets.fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.arrayBuffer();
};
const coarsest = (h: Live) => { for (let k = h.levels.length - 1; k >= 0; k--) if (!h.broken.has(k)) return k; return -1; };
const cost = (p: Prepared) => { let m = p.mb; for (const v of p.images.values()) m += v; return m; };
function saved(s: Slot) {
  const others = new Set<object>();
  for (const h of live) for (const o of h.slots.values()) if (o !== s) for (const i of o.p.images.keys()) others.add(i);
  let m = s.p.mb;
  for (const [i, v] of s.p.images) if (!others.has(i)) m += v;
  return m;
}

function memory(only?: (h: Live, k: number) => boolean) {
  const seen = new Set<object>();
  let mb = 0;
  for (const h of live) for (const [k, s] of h.slots) {
    if (only && !only(h, k)) continue;
    mb += s.p.mb;
    for (const [i, v] of s.p.images) if (!seen.has(i)) { seen.add(i); mb += v; }
  }
  return mb;
}

function cover(ctx: Ctx, h: Live, on: boolean) {
  h.on = on;
  if (h.landmark) ctx.services.landmarks.setCovered?.(h.landmark, on);
  if (h.inset) { if (!on) insets.set(h.id, false); else if (!h.leaving) insets.set(h.id, true); }
  if (!h.owned) for (const id of h.plain) ctx.services.buildings?.setCovered?.(id, on);
}

function awaitDraw(ctx: Ctx, h: Live, now: THREE.Object3D) {
  if (h.inset && Handoff.possible && h.d < 600 && booted && !h.hidden) h.leaving = new Handoff(-1, new THREE.Group(), now, h.group, () => leave(ctx, h));
}


function leave(ctx: Ctx, h: Live) {
  if (!h.leaving) return;
  const s = h.slots.get(h.leaving.k);
  if (s) s.idle = ctx.time;
  h.leaving.end(); h.leaving = null;
  if (h.inset && h.on) insets.set(h.id, true);
}

function free(ctx: Ctx, h: Live, k: number) {
  const s = h.slots.get(k);
  if (!s) return;
  if (h.leaving?.k === k) leave(ctx, h);
  h.slots.delete(k);
  s.merged?.dispose();
  s.p.dispose();
  void ctx.assets.release(h.id, h.levels[k].level);
}

const shield = () => { if (bound) guard('shield', () => steady.shield(live)); };

function pump() {
  arrival.order(queue);
  if (queue.length) shield();
  queue.sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < queue.length && busy < budget.loads + Math.max(extraLoads(queue[i].rank), arrival.extra(queue[i].rank));) {
    const j = queue[i];
    if (bound && !guard('bound', () => bound!.admit(j.h, j.k, j.awaited), true)) { i++; continue; }
    busy++; queue.splice(i, 1); starting.push([j.h, j.k]); j.go();
  }
}

let starting: [Live, number][] = [];
const coming = () => {
  if (starting.length) starting = starting.filter(([h, k]) => h.loading.has(k) && !running.get(h)?.has(k));
  return [...running].flatMap(([h, m]) => [...m.keys()].map((k): [Live, number] => [h, k])).concat(starting);
};

function audit(h: Live, k: number, p: Prepared) {
  const l = h.levels[k], g = GUIDE[l.tier], most = ceiling(l.tier, h.radius, h.id, showcase(h.entry)), f = most / g.triangles;
  if (p.tris > most) h.say(`LOD ${l.level}: ${p.tris} triangles, guide ${most}`);
  if (p.calls > g.calls + 2) h.say(`LOD ${l.level}: ${p.calls} draw calls, guide ${g.calls}`);
  if (cost(p) > g.mb * f * 1.5) h.say(`LOD ${l.level}: ${Math.round(cost(p))} MB of GPU memory`);
  const c = p.box.getCenter(new THREE.Vector3());
  if (Math.hypot(h.x, h.z) > 300 && Math.hypot(c.x - h.x, c.z - h.z) < h.radius * 2) h.say('geometry looks to be in world coordinates although origin is set');
}

const needed = (h: Live, k: number) => (h.want >= 0 && (k === h.want || k === h.shown || k === heldLevel(h) || k === h.leaving?.k || k === coarsest(h))) || arrival.holds(h, k);
const inUse = (h: Live, k: number) => needed(h, k) || (h.want >= 0 && steady.holds(h, k));

function lookOf(ctx: Ctx, h: Live, k: number, g: GLTF): Look {
  return { spec: h.spec, night, share: h.share, seed: seedOf(h.id), sharp: h.levels[k].tier === 0 ? budget.sharp : Math.min(h.fix?.library ?? 0, budget.sharp), fix: h.fix && { ...h.fix, at: { id: h.id, level: h.levels[k].level, quality: ctx.config.quality, revision: h.entry.extra?.revision } }, wait: ctx.config.capture, quality: ctx.config.quality, lib: ctx.services.materials, building: h.ids[0] ?? h.inset?.building, cuts: h.carved, say: h.say,
    id: h.id, level: h.levels[k].level, revision: h.entry.extra?.revision, textures, far: k > 0 && h.levels[k - 1].reach >= 40, beyond: k > 0 ? h.levels[k - 1].reach : 0, source: (m) => g.parser?.associations.get(m)?.materials };
}

function fail(ctx: Ctx, h: Live, k: number, why: string, stalled = false, lapsed = false) {
  const level = h.levels[k];
  past.error(h, k, stalled ? 'stalled' : why);
  const excused = lapsed && !ctx.config.capture;
  if (!excused && (retries.state(h, k, 0)?.tries ?? 0) <= CLOSE.retry.length) h.say(`LOD ${level.level} ${stalled ? 'stalled' : `failed: ${why}`}`);
  void Promise.resolve(ctx.assets.release(h.id, level.level)).catch((e) => fault('release', e));
  if (excused) { if (signedOut()) { h.broken.add(k); retries.park(h, k, secs()); } }
  else {
    h.broken.add(k);
    if (!ctx.config.capture) retries.failed(h, k, secs(), stalled);
  }
  if (coarsest(h) < 0 && h.on) cover(ctx, h, false);
}

function load(ctx: Ctx, h: Live, k: number, rank: number, pinned = false): Promise<void> {
  if (k < 0 || h.slots.has(k) || h.broken.has(k)) return Promise.resolve();
  const have = h.loading.get(k);
  if (have) {
    const q = queue.find((j) => j.h === h && j.k === k);
    if (q) { q.rank = q.pass === pass || exact ? Math.min(q.rank, rank) : rank; q.pass = pass; q.pinned ||= pinned; }
    return have;
  }
  const level = h.levels[k];
  let start!: () => void, drop!: () => void;
  const job: Promise<void> = new Promise<boolean>((r) => { start = () => r(true); drop = () => r(false); }).then((go) => {
    if (!go) return;
    const gone = () => run?.gone ?? false;
    let run: Attempt<Prepared> | undefined, held = true;
    const done = () => { if (held) { held = false; busy = Math.max(0, busy - 1); } };
    const stall = ctx.config.capture ? undefined : awakeTimeout(() => { done(); pump(); }, CLOSE.stall);
    const stop = ctx.config.capture ? undefined : new AbortController();
    const work = (async () => {
      const g = await ctx.assets.gltf(h.id, level.level, stop?.signal, 'late');
      if (!g) throw new Error('did not load');
      if (gone()) throw new Error('given up');
      const look = lookOf(ctx, h, k, g), p = await prepare(g.scene, k === 0 && ups ? ups.watch(h, look) : look);
      if (gone()) return p;
      await restImages(g, p.images.keys()).catch((err) => { p.dispose(); throw err; });
      if (!gone() && !h.levels.some((o) => o !== level && o.path === level.path)) forgetSource(g, p.object);
      return p;
    })();
    const lapses = signinLapses(), out = signedOut(), lapsed = () => out || signinLapses() !== lapses;
    run = new Attempt<Prepared>(work, ctx.config.capture ? 0 : retries.patience(h, k), {
      done(p) {
        try {
          audit(h, k, p);
          level.tris = p.tris; level.calls = p.calls; level.mb = p.mb; level.images = p.images;
          if (!h.lamps && p.lamps.length) { h.lamps = p.lamps; lamps(ctx, h); }
          if (!h.proxy && p.shadow && (h.spec.shadow ?? 'auto') === 'auto' && !h.entry.maps?.shadow && shadows) { setProxy(h, p.shadow, -1, 0.25); }
        } catch (e) { guard('dispose', () => p.dispose()); throw e; }
        h.slots.set(k, { p, idle: ctx.time });
        retries.ok(h, k);
        if (budget.owed) fetchedNow(level);
      },
      failed: (e) => fail(ctx, h, k, String((e as Error)?.message ?? e), false, lapsed()),
      quit() { abandoned++; stop?.abort(); fail(ctx, h, k, '', true, lapsed()); },
      late: (p) => p.dispose(),
    }, secs());
    let mine = running.get(h);
    if (!mine) running.set(h, (mine = new Map()));
    mine.set(k, run);
    return run.end.then(() => {
      mine.delete(k);
      if (!mine.size && running.get(h) === mine) running.delete(h);
      stall?.(); done(); landed = secs();
      if (h.loading.get(k) === job) h.loading.delete(k);
      dirty = true;
      if (exact) show(ctx, h); else guard('show', () => show(ctx, h));
      if (bound) { shield(); guard('bound', () => bound!.trim()); }
      pump();
    });
  });
  h.loading.set(k, job);
  queue.push({ h, k, rank, pinned, pass, go: start, drop });
  return job;
}

function show(ctx: Ctx, h: Live, to = -1) {
  let pick = -1;
  const shown = heldLevel(h) ?? h.shown;
  if (h.want >= 0) {
    if (to >= 0) pick = to;
    else if (h.slots.has(h.want) && ready(h, h.want)) pick = h.want;
    else if (shown > h.want && h.slots.has(shown)) {
      pick = shown;
      for (const k of h.slots.keys()) if (k > h.want && k < pick) pick = k;
    } else if (shown >= 0 && h.slots.has(shown)) pick = shown;
    else for (const k of [...h.slots.keys()].sort((a, b) => a - b)) if (ready(h, k)) { pick = k; if (k >= h.want) break; }
  }
  const kept = keptFinerShade(h);
  pick = seenInside(h, pick);
  if (pick === h.shown && kept !== keepsFinerShade(h)) shade(h);
  if (pick !== h.shown) {
    const from = h.leaving?.k ?? h.shown, old = h.slots.get(h.shown), last = h.slots.get(from);
    leave(ctx, h);
    if (old) { old.p.object.removeFromParent(); old.idle = ctx.time; }
    const now = h.slots.get(pick)?.p;
    if (now) h.group.add(now.object);
    if (Handoff.possible && h.d < 600 && now && last && from !== pick && booted && !h.hidden) h.leaving = new Handoff(from, last.p.object, now.object, h.group, () => leave(ctx, h), { h, to: pick });
    if (now && !last) awaitDraw(ctx, h, now.object);
    h.shown = pick;
    h.object = now?.object ?? null;
    h.lod = now ? h.levels[pick].level : -1;
    h.triangles = now?.tris ?? 0; h.drawCalls = now?.calls ?? 0;
    shade(h);
  }
  if (!h.owned && (pick >= 0) !== h.on) cover(ctx, h, pick >= 0);
}

const ready = (h: Live, k: number) => !(h.proxyBelow === PENDING && k === 0);

function setProxy(h: Live, s: Soup, below: number, push: number) {
  if (h.proxy) { h.proxy.removeFromParent(); h.proxy.geometry.dispose(); }
  h.proxy = caster(s, push); h.proxyBelow = below < 0 ? Math.max(1, h.levels.length - 1) : below; h.proxyAsked = true;
  if (h.carved.length) carve(h, h.proxy);
  h.group.add(h.proxy);
  shade(h);
}

function carve(h: Live, m: THREE.Mesh) { cutGeometry(m.geometry, h.carved, { matrix: h.group.matrix, inPlace: true }); }

function mergeFor(h: Live, s: Slot) {
  if (s.merged !== undefined) return s.merged;
  s.merged = h.spec.shadow === 'self' ? null : mergeShadows(s.p.casters, h.carved.length ? (o) => isCut(o.geometry) : undefined);
  if (s.merged) h.group.add(s.merged.mesh);
  return s.merged;
}

function shade(h: Live) {
  const slot = h.slots.get(h.shown), p = slot?.p, kept = chooseFinerShade(h), via = !!h.proxy && h.shown >= 0 && (kept || h.shown < h.proxyBelow);
  if (h.proxy) h.proxy.visible = via;
  const on = !!p && shadows && !via && h.spec.shadow !== 'none' && (h.levels.length < 2 || h.shown < h.levels.length - 1 || kept);
  p?.outdoors?.only(h.hidden);
  h.group.visible = !h.hidden || !!p?.outdoors;
  const merged = on ? mergeFor(h, slot!) : null;
  for (const s of h.slots.values()) if (s.merged) s.merged.mesh.visible = s.merged === merged;
  if (p) for (const c of p.casters) c.castShadow = on && !merged?.of.has(c);
}

const proxies = new Map<Live, Promise<void>>();
function wantProxy(ctx: Ctx, h: Live) {
  const mode = h.spec.shadow ?? 'auto';
  if (h.proxyAsked || !shadows || h.want < 0 || mode === 'self' || mode === 'none') return;
  const file = mode === 'auto' ? h.entry.maps?.shadow : undefined, from = 1, n = h.levels.length;
  if (file ? n > 1 && h.want === n - 1 : h.want > 0 || n < 2 || (mode === 'auto' && h.levels[0].tris < HEAVY)) return;
  h.proxyAsked = true;
  h.proxyBelow = PENDING;
  let late = false;
  const stop = ctx.config.capture ? () => {} : awakeTimeout(() => { late = true; h.say('shadow proxy is late'); unpend(ctx, h); }, RECOVER.proxy);
  const job: Promise<void> = Promise.resolve().then(() => together(file ?? h.levels[from].path, reader(ctx), (at, get) => readShape(at, get, file ? 'solid' : 'cast'))).catch((e) => { h.say(`shadow proxy: ${e}`); return null; }).then((s) => {
    stop();
    if (proxies.get(h) === job) proxies.delete(h);
    if (!late) h.proxyBelow = -1;
    else if (h.proxy || !h.proxyAsked || h.proxyBelow === PENDING) return;
    const put = () => {
      if (s?.idx.length && (file || s.idx.length / 3 < h.levels[0].tris)) setProxy(h, s, file ? -1 : from, 0.3);
      else if (file) h.say('maps.shadow is unusable');
    };
    if (exact) { put(); show(ctx, h); return; }
    guard('shadow proxy', put);
    guard('show', () => show(ctx, h));
  });
  proxies.set(h, job);
}

function unpend(ctx: Ctx, h: Live) {
  proxies.delete(h);
  if (h.proxyBelow === PENDING) h.proxyBelow = -1;
  dirty = true;
  guard('show', () => show(ctx, h));
}

function ask(ctx: Ctx, h: Live) {
  const far = coarsest(h);
  const staged = !ctx.config.capture && h.shown < 0 && !h.slots.has(h.want) && h.levels[h.want].tris > 10000;
  if (h.want === far || staged) void load(ctx, h, far, h.d - 1e6);
  const up = ctx.config.capture ? -1 : lift(h, far, budget);
  if (up >= 0) void load(ctx, h, up, CLOSE.rank + h.d, true);
  if (!booted) { if (h.want !== far) void load(ctx, h, far, h.d - 1e6); return; }
  if (!ctx.config.capture && h.want + 1 < far && !h.slots.has(h.want) && ((heldLevel(h) ?? h.shown) < 0 || (heldLevel(h) ?? h.shown) === far) && h.levels[h.want].tris > 50000 && !h.broken.has(h.want + 1)) void load(ctx, h, h.want + 1, h.d - 5e5, true);
  if (h.want !== far) void load(ctx, h, h.want, h.d);
  void wantProxy(ctx, h);
}

function request(ctx: Ctx, order: Live[]) {
  pass++;
  for (const h of order) { try { ask(ctx, h); } catch (e) { slip('request', e); } }
  if (booted) for (const e of steady.early.slice(0, 2)) void load(ctx, e.h, e.k, 1e5 + e.h.d, true);
  queue = queue.filter((j) => {
    if (steady.holds(j.h, j.k) || arrival.holds(j.h, j.k) || j.h.want === j.k) return true;
    if (j.h.want >= 0 && (exact ? (j.pinned && j.k > j.h.want && !j.h.slots.has(j.h.want)) || (j.h.shown < 0 && j.k === coarsest(j.h))
      : j.pass === pass || (holds.held(holding) && j.pinned && j.k > j.h.want && !j.h.slots.has(j.h.want)))) return true;
    j.h.loading.delete(j.k); j.drop();
    return false;
  });
  pump();
}

function sweep(ctx: Ctx, all = false) {
  steady.keep([], 0, ctx.time);
  if (!all && !ctx.config.capture && !aboard(ctx.services.player)) {
    const idle = live.flatMap((h) => [...h.slots].filter(([k]) => !inUse(h, k)).map(([k, s]) => ({ key: [h, k] as const, get mb() { return saved(s); }, since: s.idle, d: h.d })));
    if (idle.length) steady.keep(idle, memory(), ctx.time);
  }
  const idle = live.flatMap((h) => [...h.slots].filter(([k]) => !inUse(h, k)).map(([k, s]) => ({ key: [h, k] as const, get mb() { return saved(s); }, since: s.idle, d: h.d })));
  if (idle.length) for (const i of evictKeeping(idle, memory(), budget.mb, ctx.time, all || ctx.config.capture)) free(ctx, i.key[0], i.key[1]);
  if (bound) { shield(); bound.trim(); if (queue.length) pump(); }
  if (budget.owed && findCached(live)) dirty = true;
  for (const h of live) if (h.d > 1200 && h.proxy && ![...h.slots.keys()].some((k) => k < h.proxyBelow)) { h.proxy.removeFromParent(); h.proxy.geometry.dispose(); h.proxy = null; h.proxyAsked = false; h.proxyBelow = -1; }
  codeHeroes(ctx.renderer, live);
}

function plan(ctx: Ctx, x: number, z: number, force: boolean): Live[] {
  if (exact) return chooseFor(ctx, x, z, force);
  try { return chooseFor(ctx, x, z, force); } catch (e) {
    fault('plan', e);
    return guard('plain plan', () => choosing(() => choose(live, x, z, budget), live)) ?? live.filter((h) => h.want >= 0).sort((p, q) => p.d - q.d);
  }
}

function chooseFor(ctx: Ctx, x: number, z: number, force: boolean) {
  const order = choosing(() => steady.plan(live, x, z, ctx.time, () => (booted && !force && ctx.services.player?.vehicle ? holdComing(live, () => choose(live, x, z, budget), (h, k) => queue.some((j) => j.h === h && j.k === k)) : choose(live, x, z, budget)), ctx.config.capture || aboard(ctx.services.player)), live);
  if (booted && !force && quick.active()) { const e = ctx.camera.matrixWorld.elements; quick.limit(order, x, z, (h, k) => h.loading.has(k) && !queue.some((j) => j.h === h && j.k === k), Math.atan2(e[8], e[10])); }
  return order;
}

function update(ctx: Ctx, x: number, z: number, force = false) {
  if (!force && !dirty && Math.abs(x - planned.x) + Math.abs(z - planned.z) < 3) return null;
  if (!force && paused && secs() < paused) return null;
  planned = { x, z }; dirty = false;
  if (exact) return apply(ctx, plan(ctx, x, z, force));
  try { const order = apply(ctx, plan(ctx, x, z, force)); paused = 0; return order; } catch (e) {
    if (force) throw e;
    fault('update', e); dirty = true; paused = secs() + RECOVER.pause;
    return null;
  }
}

function apply(ctx: Ctx, order: Live[]) {
  for (const h of live) { try { show(ctx, h); } catch (e) { slip('show', e); } }
  request(ctx, order);
  fetchInside<Live>((h, k) => { if (!booted || busy >= budget.loads) return false; void load(ctx, h, k, h.d); pump(); return true; });
  try { ups?.plan(); } catch (e) { slip('upgrades', e); }
  if (ctx.config.capture) sweep(ctx);
  return order;
}

function mender(ctx: Ctx): Mend<Live> {
  return {
    shown: (h) => heldLevel(h) ?? h.shown,
    replan() { dirty = true; paused = 0; pump(); },
    moving(h, now) {
      const run = running.get(h)?.get(h.want);
      if (run) return (now - run.began) * 1000 < retries.patience(h, h.want) + 10000;
      return busy > 0 && now - landed < RECOVER.short * 3 && queue.some((j) => j.h === h && j.k === h.want);
    },
    mend(h) {
      let now = 0;
      for (const m of running.values()) now += m.size;
      busy = Math.min(busy, now);
      if (h.proxyBelow === PENDING) unpend(ctx, h);
      for (const k of [...h.loading.keys()]) if (!running.get(h)?.has(k) && !queue.some((j) => j.h === h && j.k === k)) h.loading.delete(k);
      show(ctx, h);
      if (!h.slots.has(h.want)) void load(ctx, h, h.want, h.d);
      pump();
    },
  };
}

async function settle(ctx: Ctx, x: number, z: number) {
  const seen = settleWork();
  holding++;
  try {
    const full = ctx.config.capture;
    const goal = (h: Live) => {
      const far = coarsest(h);
      if (full) return h.want;
      if (!booted) return far;
      for (let k = h.want; k < far; k++) if (!h.broken.has(k) && h.levels[k].tris <= budget.wait) return k;
      return far;
    };
    for (let pass = 0; pass < (full ? 6 : 3); pass++) {
      if (pass && holding && !holds.held(holding)) break;
      const order = update(ctx, x, z, true)!;
      const jobs: Promise<void>[] = [];
      for (const h of order) {
        const k = goal(h);
        if (!h.slots.has(k) && !((heldLevel(h) ?? h.shown) >= 0 && (heldLevel(h) ?? h.shown) <= k)) { const j = load(ctx, h, k, (k === coarsest(h) ? -1e6 : -5e5) + h.d, true); const q = queue.find((o) => o.h === h && o.k === k); if (q) q.awaited = true; jobs.push(seen ? seen.track(j, 8, fetched(h.levels[k]?.path, 0.5)) : j); }
        const px = full ? proxies.get(h) : undefined;
        if (px) jobs.push(px);
      }
      pump();
      if (!full && !booted && bootLeft > 0) {
        const near = order.flatMap((h) => [...h.loading].filter(([k]) => k < coarsest(h)).map(([, j]) => j));
        if (near.length) {
          await Promise.all(jobs);
          const t = performance.now();
          await within(near, bootLeft);
          bootLeft -= performance.now() - t;
          for (const h of order) show(ctx, h);
        }
      }
      if (!jobs.length) break;
      await Promise.all(jobs);
      for (const h of order) show(ctx, h);
    }
    sweep(ctx);
    if (full) await ups?.settle();
  } catch (e) { console.warn('[heroes]', e); } finally { holding--; }
}


function lamps(ctx: Ctx, h: Live) {
  const env = ctx.services.env, on = !!env && !h.hidden && h.shown >= 0 && h.d < NEAR_LAMPS;
  if (h.landmark) ctx.services.landmarks.lendLamps?.(h.landmark, on && !h.lamps);
  if (on === h.unlamp.length > 0 || !h.lamps?.length) return;
  if (!on) { h.unlamp.forEach((f) => f()); h.unlamp = []; return; }
  if (env.indoors) return;
  const [ox, oy, oz] = h.spec.origin;
  h.unlamp = (h.carved.length ? h.lamps.filter((l) => !h.carved.some((c) => c.has(ox + l.at[0], oy + l.at[1], oz + l.at[2]))) : h.lamps).map((l) => env.addLamp({ x: ox + l.at[0], y: oy + l.at[1], z: oz + l.at[2] }, l.color, l.intensity, l.range));
}

function sync(ctx: Ctx, h: Live) {
  const S = ctx.services;
  const hidden = (h.landmark ? !!S.landmarks.get(h.landmark)?.hidden : false) || h.plain.some((id) => !!S.buildings?.isHidden?.(id)) || inside(ctx, h);
  if (hidden === h.hidden && h.applied) return;
  h.applied = true; h.hidden = hidden;
  if (h.slots.get(h.shown)?.p.outdoors) { if (hidden) leave(ctx, h); shade(h); }
  else h.group.visible = !hidden;
  if (h.collider && h.collider.isEnabled() === hidden) { h.collider.setEnabled(!hidden); refreshQueries(ctx.physics); }
}

const inside = (ctx: Ctx, { inset }: Live) => !!inset && (!!ctx.services.buildings?.isHidden?.(inset.building) || !!ctx.services.landmarks?.get(inset.building)?.hidden);

function walls(list: Building[]): Soup {
  const v: number[] = [], idx: number[] = [];
  for (const b of list) {
    for (const ring of b.polygon) {
      const base = v.length / 3, n = ring.length;
      for (let i = 0; i < n; i++) {
        const [x, z] = ring[i], a = base + i * 2, c = base + ((i + 1) % n) * 2;
        v.push(x, b.baseY - 3, z, x, b.baseY + b.height, z);
        idx.push(a, c, c + 1, a, c + 1, a + 1);
      }
    }
    const base = v.length / 3;
    const pts = b.polygon.map((r) => { const q = r.map(([x, z]) => new THREE.Vector2(x, z)); if (q.length > 3 && q[0].equals(q[q.length - 1])) q.pop(); return q; });
    for (const r of pts) for (const { x, y } of r) v.push(x, b.baseY + b.height, y);
    for (const t of THREE.ShapeUtils.triangulateShape(pts[0], pts.slice(1))) idx.push(base + t[0], base + t[2], base + t[1]);
  }
  return { pos: new Float32Array(v), idx: new Uint32Array(idx) };
}

function stats(): HeroStats {
  const s: HeroStats = { heroes: live.length, shown: 0, triangles: 0, drawCalls: 0, memory: Math.round(memory() * 10) / 10, loaded: 0, loading: 0, budget: { triangles: budget.triangles, drawCalls: budget.calls, memory: budget.mb } };
  for (const h of live) {
    if (h.shown >= 0) { s.shown++; s.triangles += h.triangles!; s.drawCalls += h.drawCalls!; }
    s.loaded += h.slots.size; s.loading += h.loading.size;
  }
  if (ups?.any) s.upgrades = ups.stats;
  return s;
}

const whyOf = (h: Live) => whyNot(h, { seen: heldLevel(h) ?? h.shown, loading: !!running.get(h)?.has(h.want), queued: h.loading.has(h.want), pending: !ready(h, h.want), held: holds.held(holding), booted, covered: !!h.leaving && h.leaving.k > h.shown });

function diagnose(id?: string): HeroesDiagnosis {
  const now = secs(), heroes: HeroDiagnosis[] = [];
  for (const h of live) {
    if (id !== undefined ? h.id !== id : h.want < 0 && !h.broken.size) continue;
    const runs = running.get(h);
    const loads = [...h.loading.keys()].map((k) => { const a = runs?.get(k); return { lod: lodOf(h, k), state: a ? 'loading' as const : 'queued' as const, age: a ? now - a.began : 0 }; });
    heroes.push({ id: h.id, d: Math.round(h.d), ideal: lodOf(h, ideal(h)), want: lodOf(h, h.want), shown: lodOf(h, h.shown), why: whyOf(h), loaded: [...h.slots.keys()].map((k) => lodOf(h, k)), loads,
      failed: [...h.broken].map((k) => ({ lod: lodOf(h, k), ...(retries.state(h, k, now) ?? { tries: 0, stalls: 0, wait: null }) })), short: dog.waited(h, now), repairs: dog.repairs(h) });
  }
  heroes.sort((p, q) => p.d - q.d);
  return { busy, queued: queue.length, holding: holds.count(holding), booted, abandoned, repairs: dog.acts, faults: faultsSeen(), heroes };
}

export default defineModule({
  name: 'heroes',
  order: 36,
  after: [],
  async init(ctx, waitFor) {
    occluders = null; live = []; queue = []; busy = 0; bootLeft = CLOSE.boot; retries = new Retries(); quick = new Quick(); holding = 0; holds = new Holds(); exact = ctx.config.capture; waitForever(exact); running.clear(); dog = new Watchdog(); mending = mender(ctx); past = new History(); landed = secs();
    source = { seen: mending.shown, why: whyOf, backend: () => `${(ctx.renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend ? 'webgpu' : 'webgl2'} ${ctx.config.quality}` };
    globalThis.addEventListener?.('pagehide', keepPast);
    abandoned = paused = 0; booted = ctx.config.capture; dirty = true; swept = 0; proxies.clear(); ups = null; arrival = new Arrival(); bound = null;
    const by = new Map<string, Live>(), problems: string[] = [];
    const entries = ctx.assets.find('heroes');
    const clearing = entries.length ? new Clearance() : undefined;
    ctx.services.heroes = { get list() { return live; }, get: (id) => by.get(id), stats, diagnose, history: () => past.all(), problems, ...(clearing && { clearance: clearing }) };
    insets = insetsOf(ctx);
    const filled = new Map<string, Live[]>(), tenants = insets.list.map(infoOf);
    Object.assign(ctx.services.heroes, { insets: tenants, cuts: (x: number, y: number, z: number) => insets.cuts(x, y, z) });
    if (!clearing) { await waitFor(); return; }
    budget = BUDGETS[ctx.config.quality] ?? BUDGETS.high;
    night = new Night();
    glassLight(night).off = (ctx.config.params?.get('fx') ?? '').split(',').includes('-rooms');
    glassLight(night).follow(ctx.services.env);
    textures = new Textures(ctx.config.quality, codecs(ctx.renderer), ctx.renderer);
    boarding = new Boarding();
    steady = new Steadiness<Live>(budget, (h, k) => expected(h.entry, h.levels[k], k > 0 && h.levels[k - 1].reach >= 40, (t, far) => textures.scale(t, far)));
    shadows = ctx.renderer.shadowMap.enabled;
    installMaps(ctx.renderer);

    const read = reader(ctx);
    const staged = entries.flatMap((e) => {
      const say = (s: string) => { const t = `${e.id}: ${s}`; if (!problems.includes(t)) { problems.push(t); console.warn(`[heroes] ${t}`); } };
      const spec = readSpec(e.extra?.hero, say);
      if (!spec) { insets.drop(e.id); return []; }
      const file = e.maps?.collider;
      const shape = spec.collision === 'own' && file ? together(file, read, (at, get) => get(at).then((buf) => readCollider(at, (p) => (p === at ? Promise.resolve(buf) : get(p))))).then((s) => {
        if (!s) say('maps.collider uses compressed geometry');
        else if (!s.idx.length) say('maps.collider is empty');
        return s?.idx.length ? s : null;
      }).catch((err): Shape | null => { say(`maps.collider failed: ${err}`); return null; }) : Promise.resolve(null);
      return [{ e, spec, say, shape }];
    });
    await waitFor();

    const S = ctx.services, marks = S.landmarks, bsvc = S.buildings;
    const all = new Map(ctx.data.buildings.map((b) => [b.id, b]));
    const homes = new Set<string>();
    for (const home of ctx.data.homes ?? []) homes.add(home.buildingId);
    for (const e of ctx.assets.find('homes')) if (typeof e.extra?.buildingId === 'string') homes.add(e.extra.buildingId);
    const root = new THREE.Group(); root.name = 'heroes'; root.matrixAutoUpdate = false; ctx.scene.add(root);
    const doors = new Map<string, Entrance[]>(), held = new Set<string>();
    const terrain = (x: number, z: number) => ctx.geo.height(x, z);
    const spared = new Set<InteriorsEntrance>(), later: (() => void)[] = [];
    for (const { e, shape } of staged) { const c = insets.of(e.id); if (c?.opens && !(await shape)) c.opens = false; }

    for (const { e, spec, say, shape } of staged) {
      let col = await shape;
      let ids = [...new Set(spec.buildings)].filter((id) => {
        if (!all.has(id)) { say(`unknown building ${id}`); return false; }
        if (by.has(id)) { say(`${id} already belongs to ${by.get(id)!.id}`); return false; }
        return true;
      });
      const cut = spec.inset && insets.of(e.id), host = cut && all.get(cut.building);
      if (spec.inset && !host) { say(`unknown building ${spec.inset.building}; inset left out`); continue; }
      const lm = marks?.get(spec.landmark ?? '') ?? ids.map((id) => marks?.get(id)).find(Boolean);
      if (spec.landmark && !lm) say(`unknown landmark ${spec.landmark}`);
      if (!ids.length && !lm && !spec.standalone) { say('replaces no building or landmark; left out'); continue; }
      if (lm && held.has(lm.key)) { say(`landmark ${lm.key} already has a hero; left out`); continue; }
      const own = lm ? [...(marks.buildings?.(lm.key) ?? (lm.buildingId ? [lm.buildingId] : []))] : [];
      const other = ids.find((id) => marks?.get(id) && marks.get(id) !== lm);
      if (other) { say(`${other} belongs to another landmark and is left alone`); ids = ids.filter((id) => !marks.get(id) || marks.get(id) === lm); }
      const plain = ids.filter((id) => !own.includes(id));
      ids = [...new Set([...ids, ...own])];
      const list = ids.map((id) => all.get(id)!).filter(Boolean);
      const [ox, oy, oz] = spec.origin, size = e.scale?.size_m;
      const fp = (list[0] ?? host)?.polygon?.[0], extent = cut && spread(cut);
      const fb = fp && boundsOf(fp);
      followGlass(e);
      const fix = fixFor(FIXES, e);
      const radius = fix?.radius ?? spec.radius ?? lm?.radius ?? extent?.r ?? (size && size[0] > 0 ? Math.hypot(size[0], size[2]) / 2 : fb ? Math.hypot(fb.maxX - fb.minX, fb.maxZ - fb.minZ) / 2 : 20);
      if (fp) { const c = centroid(fp); if (Math.hypot(c[0] - ox, c[1] - oz) > Math.max(150, radius * 3)) say(`origin is ${Math.round(Math.hypot(c[0] - ox, c[1] - oz))} m from ${(list[0] ?? host)!.id}`); }
      if (spec.collision === 'own' && ids.some((id) => homes.has(id))) { say('collision stays "keep" on a building with a player home'); spec.collision = 'keep'; col = null; }

      const levels = levelsOf(fixedEntry(e, fix), budget, radius, say, (t, far, shared) => textures.scale(t, far, shared));
      const group = new THREE.Group(); group.name = `hero:${e.id}`; group.position.set(ox, oy, oz); group.updateMatrix(); group.matrixAutoUpdate = false;
      const kind = (list[0] ?? host)?.kind, share = spec.windows ? spec.windows.lit ?? litShare(kind) : litShare(kind);
      const h: Live = {
        id: e.id, entry: e, fix, spec: { ...spec, buildings: ids }, ids, plain, lod: -1, object: null, triangles: 0, drawCalls: 0, landmark: lm?.key,
        x: extent?.x ?? ox, z: extent?.z ?? oz, radius, inset: cut || undefined, carved: cutsNear(insets, e.id, ox, oz, radius), priority: spec.priority ?? 1, levels, broken: new Set(), d: 0, want: -1, shown: -1,
        group, slots: new Map(), loading: new Map(), owned: false, ownsCollision: false, collider: null, hidden: false, on: false, applied: false,
        leaving: null, proxy: null, proxyBelow: -1, proxyAsked: false, lamps: spec.lamps ?? null, unlamp: [], share, say,
      };

      const cuts = cut || S.world?.cuts?.list.some((c) => c.owner === e.id) ? [] : cutsOf((e.extra?.hero as { ground?: unknown }).ground);
      if (spec.collision === 'own') {
        let soup: Soup | null = null;
        if (col) {
          const pos = col.pos.slice();
          for (let i = 0; i < pos.length; i += 3) { pos[i] += ox; pos[i + 1] += oy; pos[i + 2] += oz; }
          soup = { pos, idx: col.idx };
          if (col.idx.length / 3 > COLLIDER_GUIDE) say(`collider has ${col.idx.length / 3} triangles`);
          soup = fence(soup, cuts, spec.origin, terrain);
          const b = boxOf(pos), c = b.getCenter(new THREE.Vector3());
          if (fb && (c.x < fb.minX - radius - 50 || c.x > fb.maxX + radius + 50 || c.z < fb.minZ - radius - 50 || c.z > fb.maxZ + radius + 50)) { say('collider lies away from its building; ignored'); soup = col = null; }
        }
        if (!soup) {
          if (lm) say('no usable maps.collider; the landmark keeps its collision');
          else if (list.length) { say('no usable maps.collider; walls follow the footprint'); soup = walls(list); }
        }
        if (soup?.idx.length && (lm ? marks.replaceCollider : true)) {
          const main = lm?.buildingId ?? ids[0] ?? cut?.building;
          if (col) soup = sealed(e.id, e.extra?.revision, col, soup, spec.origin);
          const opening = h.carved.filter((c) => c.opens);
          if (opening.length) soup = hostCollision(soup, opening, list);
          try { h.collider = addCollider(ctx.physics, col, soup, main ? { kind: 'building', id: main } : { kind: 'landmark', id: lm?.key ?? e.id }); }
          catch (err) { say(`collider rejected: ${err}`); }
          if (h.collider) {
            h.owned = !cut;
            h.ownsCollision = !!col;
            for (const id of plain) bsvc?.claim(id);
            if (lm) marks.replaceCollider!(lm.key, h.collider);
            else if (!cut) spawnGuard(ctx).useModel(plain, () => h.collider);
            if (!cut) cover(ctx, h, true);
            const last = levels[levels.length - 1];
            last.reach = Math.max(last.reach, 1500);
            if (!lm && !cut) clearing.sites.push({ id: e.id, buildingId: main ?? null, at: [ox, oz], radius });
          }
        }
      }

      const asked: HeroDoor[] = reachable(spec.doors ?? (col?.anchors ?? []).filter((a) => a.name.startsWith('anchor_door')).map((a) => ({ yaw: a.yaw, ...a.extras, at: a.at }) as HeroDoor).filter(isDoor), cuts, (x, z) => terrain(ox + x, oz + z) - oy);
      const given = cut ? [] : asked;
      if (list.length && (given.length || (h.owned && col && marks?.fitEntrances))) {
        const c = col && h.collider;
        const fit = c && marks?.fitEntrances ? (l: InteriorsEntrance[]) => marks.fitEntrances!(l, c, list[0].baseY) as InteriorsEntrance[] : undefined;
        const merged = mergeDoors({ origin: spec.origin, buildings: list, old: (b) => bsvc?.entrances(b) ?? b.entrances ?? [], doors: given, replace: !!spec.replaceDoors, terrain: S.world?.cuts ? (x, z) => ctx.geo.grade(x, z) : terrain, fit, say });
        seatSunken(S.world?.cuts, e.id, spec.origin, given, merged);
        for (const [id, l] of merged) { doors.set(id, l); if (h.collider) marks?.raiseOn?.(l, h.collider); }
      }
      if (cut) {
        if (!h.collider) cut.opens = false;
        clearing.cut(cut, terrain);
        filled.set(host!.id, [...(filled.get(host!.id) ?? []), h]);
        if (asked.length) later.push(() => {
          const c = h.collider ?? by.get(host!.id)?.collider;
          const fit = c && marks?.fitEntrances ? (q: InteriorsEntrance[]) => marks.fitEntrances!(q, c, host!.baseY) as InteriorsEntrance[] : undefined;
          const old = (doors.get(host!.id) ?? bsvc?.entrances(host!) ?? host!.entrances ?? []) as InteriorsEntrance[];
          const now = insetDoors({ cut, origin: spec.origin, b: host!, old, doors: asked, names: tenantNames(cut, ctx.data.businesses ?? []), terrain, fit, spared, say });
          doors.set(host!.id, now);
          if (c) marks?.raiseOn?.(now.filter((d) => spared.has(d) && !old.includes(d)), c);
        });
      }
      if (lm && spec.ownsStorefronts) lm.ownsStorefronts = spec.ownsStorefronts;
      clearing.add(spec);
      if (lm) held.add(lm.key);
      for (const id of ids) by.set(id, h);
      root.add(group);
      live.push(h);
    }
    if (insets.any) {
      for (const c of [...insets.list]) if (!live.some((h) => h.inset === c)) insets.drop(c.id);
      tenants.splice(0, tenants.length, ...tenants.filter((t) => insets.of(t.id)));
    }
    if (!live.length) return;
    report();
    refreshQueries(ctx.physics);
    occluders = new ModelOccluders(live.filter((h) => !h.inset), terrain);
    for (const f of later) f();
    if (bsvc) {
      const hide = bsvc.setHidden.bind(bsvc), ents = bsvc.entrances.bind(bsvc);
      bsvc.setHidden = (id, on) => { hide(id, on); const h = by.get(id); if (h) sync(ctx, h); for (const t of filled.get(id) ?? []) sync(ctx, t); };
      if (doors.size) bsvc.entrances = (b) => doors.get(b.id) ?? ents(b);
    }
    ctx.events.on('interior:enter', (s) => { const h = by.get(s.building.id); if (h) sync(ctx, h); });
    ctx.events.on('interior:exit', (s) => { const h = by.get(s.building.id); if (h) sync(ctx, h); });
    ctx.events.on('game:ready', () => { booted = true; dirty = true; if (!ctx.config.capture) watchDraws(ctx.renderer, ctx.scene, ctx.camera); });
    if (ultraFor(ctx).enabled && ctx.assets.carriers.some((c) => live.some((h) => h.id === c.for))) ups = new Upgrades(ctx, { live, shadows, textures, calm: () => booted && (ctx.config.capture || (busy === 0 && !queue.length && !proxies.size)), scale: textures.scale(0, false), look: (h, g) => lookOf(ctx, h, 0, g), shade, leave: (h) => leave(ctx, h) });
    arrival = new Arrival<Live>({ live, budget, on: () => booted && !ctx.config.capture && budget.wait > 0, yaw: () => ctx.services.player?.yaw ?? 0, load: (h, k, rank) => load(ctx, h, k, rank), proxy: (h) => proxies.get(h), show: (h) => guard('show', () => show(ctx, h)), pump, drawing: drawingOf(ctx.renderer) });
    if (budget.owed && !ctx.config.capture) bound = new Bound<Live>(boundOf(budget), { live, coming, needed: (h, k) => needed(h, k) || steady.shields(h, k), free: (h, k) => free(ctx, h, k), leave: (h) => leave(ctx, h), lower: (h, k) => { show(ctx, h, k); leave(ctx, h); } }, secs);
    Object.assign(ctx.services.heroes, { arrival, bound });
    ctx.chunks.alongside.push(outdoorScenery(arrival.around((x, z) => holds.watch(settle(ctx, x, z)))));
    followOutlook(() => { try { for (const h of live) { try { sync(ctx, h); } catch (e) { slip('sync', e); } } if (Number.isFinite(planned.x)) update(ctx, planned.x, planned.z, true); } catch (e) { dirty = true; slip('update', e); } }, budget.mb, ctx.config.quality === 'ultra');
    asideForReturn((out) => { for (const h of live) { const k = heldLevel(h), s = k !== undefined && k !== h.shown && !h.hidden ? h.slots.get(k) : undefined; if (s) out.push({ root: s.p.object, parent: h.group }); } });
    const back = ctx.state?.position, f = ctx.config.params.get('at')?.split(',').map(Number) ?? (back ? [back.x, back.z] : ctx.data.manifest.spawn?.at) ?? [0, 0];
    if (!ctx.config.capture) { for (const h of choose(live, f[0], f[1], budget)) { const far = coarsest(h), up = lift(h, far, budget); void load(ctx, h, far, h.d - 1e6); if (up >= 0) void load(ctx, h, up, CLOSE.rank + h.d, true); } pump(); }
  },
  lateUpdate(dt, ctx) {
    try { tick(dt, ctx); } catch (e) { slip('lateUpdate', e); }
  },
});

function slip(what: string, e: unknown) { if (exact) throw e; fault(what, e); }

function tick(dt: number, ctx: Ctx) {
    if (!live.length) return;
    report();
    const env = ctx.services.env, p = streetFocus(ctx, ctx.services.player?.position ?? ctx.camera.position);
    try {
      if (ride(!!ctx.services.player?.vehicle)) dirty = true;
      night.set(env?.night ?? 0, env?.time ?? 21);
      glassLight(night).follow(env);
      if (!ctx.config.capture && quick.follow(ctx.services.player?.vehicle)) dirty = true;
    } catch (e) { slip('follow', e); }
    if (holding && !exact && holds.expire(awakeNow(), booted)) dirty = true;
    if (!holds.held(holding)) {
      if (retries.due(secs())) dirty = true;
      const moved = boarding.changed(ctx.services.player);
      if (moved) dirty = true;
      update(ctx, p.x, p.z); try { ups?.update(); } catch (e) { slip('upgrades', e); }
      if (moved && boarding.on) try { sweep(ctx); } catch (e) { slip('sweep', e); }
      if (mending && booted && !exact) try {
        const now = secs();
        dog.tick(live, now, mending);
        if (source) past.tick(live, now, source);
      } catch (e) { slip('watchdog', e); }
    }
    for (const h of live) {
      try { sync(ctx, h); if (h.leaving && (h.leaving.over() || h.hidden)) leave(ctx, h); if (h.shown >= 0 || h.unlamp.length || (h.landmark && h.on)) lamps(ctx, h); } catch (e) { slip('sync', e); }
    }
    try { occluders?.update(!!env?.indoors); } catch (e) { slip('occluders', e); }
    if ((swept += dt) > 2) { swept = 0; try { if (steady.due(ctx.time)) dirty = true; sweep(ctx); } catch (e) { slip('sweep', e); } }
}
