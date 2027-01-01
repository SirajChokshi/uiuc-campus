import { spawnGuard } from '../../core/spawn-guard.ts';
import * as THREE from 'three/webgpu';
import { offline } from '../../core/offline.ts';
import type { Entrance } from '../../core/data.ts';
import { RAPIER, refreshQueries } from '../../core/physics.ts';
import { touch } from '../../core/ranges.ts';
import { PATIENCE, atMost, backoff, contain } from '../../core/recovery.ts';
import { trackShadows } from '../../core/shadow-reach.ts';
import { streetFocus } from '../../core/seamless/leave-anchor.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import type { LandmarkInfo } from './api.ts';
import { Builder, cool } from './builder.ts';
import { makeCaster } from './casters.ts';
import { expectedCovers } from './int-landmarks/expected.ts';
import type { Kit } from './kit.ts';
import { trimBatch, weave } from './fartrim.ts';
import { Spare, type Piece } from './lmperf/landmarks-spare.ts';
import { namesakes, spells } from './lettering.ts';
import { BUDGET, QUALITY, choose, estimate, limits, type Budget, type Candidate } from './lod.ts';
import { findLandmarks, type Found } from './match.ts';
import { clearGeometry, makeMaterials, planTextures, signGeometry, toGeometry, type LandmarkMaterials } from './material.ts';
import { makeOccluder } from './occluders.ts';
import { merge, type Packed } from './pack.ts';
import { ALL } from './registry.ts';
import { fitEntrances, floorOver, place, usableEntrances, type Cast, type Placement } from './site.ts';

interface Level { obj: THREE.Group; mesh: THREE.Mesh | null; tris: number }

interface Live extends Candidate {
  info: LandmarkInfo;
  ids: string[];
  pl: Placement;
  group: THREE.Group;
  lods: (Level | undefined)[];
  loading: (Promise<void> | undefined)[];
  broken: boolean[];
  fails?: number[];
  batch: Batch | null;
  span: [number, number];
  farOn: boolean;
  caster: THREE.Mesh | null;
  collider: RAPIER.Collider | null;
  lamps: Kit['lamps'] | null;
  unlamp: (() => void)[];
  covered: boolean;
  lent: boolean;
  lending?: boolean;
}

const AHEAD = 70;
const REGION = 1024;
const URGENT = -1e6;

let live: Live[] = [];
let mats: LandmarkMaterials;
let builder: Builder;
let budget: Budget = BUDGET.high, shadows = true;
let inbox: (() => void)[] = [];
let last = { x: NaN, z: NaN }, dirty = true;
let retries: { l: Live; lod: number; at: number }[] = [];
const spare = new Spare<Live>();

function still<T extends THREE.Object3D>(o: T) { o.matrixAutoUpdate = false; return o; }

class Batch {
  readonly mesh: THREE.Mesh;
  private src: Uint32Array | Uint16Array;
  private on = 0;
  private mark: (a: number, on: boolean) => void;
  constructor(parts: Piece<Live>[]) {
    const [ax, ay, az] = parts[0].l.pl.origin;
    const m = merge(parts.map(({ l, p }) => ({ v: p, at: [l.x - ax, l.pl.origin[1] - ay, l.z - az] })));
    this.src = m.idx.slice();
    m.idx.fill(0);
    const g = toGeometry(m);
    this.mesh = still(new THREE.Mesh(g, mats.body));
    this.mesh.name = 'landmarks:far';
    this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.position.set(ax, ay, az); this.mesh.updateMatrix();
    this.mark = trimBatch(this.mesh, parts.map(({ l, p }, i) => ({ span: m.spans[i], box: p.box.map((v, k) => v + l.pl.origin[k % 3]) })));
    parts.forEach(({ l }, i) => { l.batch = this; l.span = m.spans[i]; });
  }
  show([a, b]: [number, number], on: boolean) {
    const idx = this.mesh.geometry.index!, out = idx.array as Uint32Array;
    if (on) out.set(this.src.subarray(a, b), a); else out.fill(0, a, b);
    if (b > a) touch(idx, a, b - a);
    this.on += on ? 1 : -1;
    this.mark(a, on);
    this.mesh.visible = this.on > 0;
  }
}

function syncLamps(ctx: Ctx, l: Live) {
  const env = ctx.services.env, on = (l.covered ? l.lent : l.cur === 0) && !l.info.hidden && !!env;
  if (on === l.unlamp.length > 0 || !l.lamps?.length) return;
  const [ox, oy, oz] = l.pl.origin;
  if (on) l.unlamp = l.lamps.map((p) => env.addLamp({ x: ox + p.p[0], y: oy + p.p[1], z: oz + p.p[2] }, p.c, p.i * 3, p.r));
  else { l.unlamp.forEach((f) => f()); l.unlamp = []; }
}

function syncFar(l: Live) {
  const on = l.cur === 2 && !l.info.hidden && !l.covered;
  if (on === l.farOn || (on && !l.batch && !recall(l))) return;
  l.farOn = on;
  l.batch?.show(l.span, on);
}

function recall(l: Live) {
  if (l.broken[2]) return false;
  try { spare.release(l); } catch (e) { fail(l, 2, e); return false; }
  if (l.fails) l.fails[2] = 0;
  return true;
}

function setHidden(ctx: Ctx, l: Live, h: boolean) {
  if (l.info.hidden === h) return;
  l.info.hidden = h;
  l.group.visible = !h && !l.covered;
  syncFar(l);
  syncLamps(ctx, l);
  if (!l.collider) return;
  l.collider.setEnabled(!h);
  refreshQueries(ctx.physics);
}

function attach(l: Live, lod: number, p: Packed) {
  l.loading[lod] = undefined;
  if (l.lods[lod]) return;
  const obj = still(new THREE.Group());
  try { assemble(l, lod, p, obj); } catch (e) {
    obj.removeFromParent();
    obj.traverse((c) => (c as THREE.Mesh).geometry?.dispose());
    throw e;
  }
}

function assemble(l: Live, lod: number, p: Packed, obj: THREE.Group) {
  let mesh: THREE.Mesh | null = null;
  if (lod < 2 && p.idx.length) {
    mesh = still(new THREE.Mesh(toGeometry(p), mats.body));
    mesh.castShadow = lod === 1 || (shadows && !!l.broken[1]); mesh.receiveShadow = true;
    obj.add(mesh);
    const walls = makeOccluder(mesh, p);
    if (walls) obj.add(walls);
  }
  if (lod < 2 && p.clear) {
    const g = still(new THREE.Mesh(clearGeometry(p.clear), mats.clear));
    g.name = 'clear-glass';
    obj.add(g);
  }
  if (mesh && lod === 1 && shadows && p.cast.length) {
    l.caster = makeCaster(mesh, mats.caster, p, l.pl.origin, () => l.cur === 0);
    mesh.castShadow = false;
    l.group.add(l.caster);
  }
  const signs = lod === 2 ? p.signs.filter((q) => Math.abs(q.p[2][1] - q.p[0][1]) > 1.8) : p.signs;
  if (signs.length) {
    const s = still(new THREE.Mesh(signGeometry(signs, mats.atlas), mats.sign));
    s.receiveShadow = true;
    obj.add(s);
  }
  obj.visible = false;
  if (obj.children.length) l.group.add(obj);
  if (lod === 0 && !l.lamps) l.lamps = p.lamps;
  const tris = p.idx.length / 3 + signs.length * 2;
  l.cost[lod] = tris;
  if (l.fails) l.fails[lod] = 0;
  l.lods[lod] = { obj, mesh, tris };
  dirty = true;
}

function fail(l: Live, lod: number, e: unknown) {
  l.loading[lod] = undefined;
  if (e === null) return;
  l.broken[lod] = true; dirty = true;
  const near = l.lods[0]?.mesh;
  if (lod === 1 && near) near.castShadow = true;
  const n = (l.fails ??= [])[lod] ?? 0;
  l.fails[lod] = n + 1;
  retries.push({ l, lod, at: performance.now() + backoff(n) });
  if (!n) contain(`[landmarks] ${l.info.key} LOD ${lod} failed`, e);
}

function retry() {
  const now = performance.now();
  const back: Live[] = [];
  retries = retries.filter(({ l, lod, at }) => {
    if (at > now) return true;
    l.broken[lod] = false; dirty = true;
    if (lod === 2) back.push(l);
    return false;
  });
  back.forEach(syncFar);
}

function deliver(l: Live, lod: number, p: Packed) {
  try { attach(l, lod, p); } catch (e) {
    if (lod === 1 && l.caster) { l.caster.removeFromParent(); l.caster.geometry.dispose(); l.caster.dispose(); l.caster = null; }
    fail(l, lod, e);
  }
}

function need(l: Live, lod: number, sync: boolean, pri: number) {
  if (l.lods[lod] || l.broken[lod]) return;
  if (sync) {
    builder.cancel(l.pl, lod);
    let p: Packed;
    try { p = builder.now(l.pl, lod); } catch (e) { fail(l, lod, e); return; }
    deliver(l, lod, p);
    return;
  }
  l.loading[lod] ??= builder.build(l.pl, lod, pri).then((p) => { inbox.push(() => deliver(l, lod, p)); }).catch((e) => fail(l, lod, e));
}

function drop(l: Live, lod: number) {
  builder.cancel(l.pl, lod);
  const o = l.lods[lod];
  if (!o) return;
  if (lod === 1 && l.caster) { l.caster.removeFromParent(); l.caster.geometry.dispose(); l.caster.dispose(); l.caster = null; }
  o.obj.removeFromParent();
  o.obj.traverse((c) => (c as THREE.Mesh).geometry?.dispose());
  l.lods[lod] = undefined;
}

function flush(max: number) { if (inbox.length) for (const f of inbox.splice(0, max)) f(); }

const needs = (lod: number) => (lod === 0 ? (shadows ? [1, 0] : [0]) : lod === 1 ? [1] : []);

function shown(l: Live) {
  if (l.want < 0 || l.want === 2) return l.want;
  const ok = (k: number) => needs(k).every((n) => l.lods[n] || (n !== k && l.broken[n]));
  if (ok(l.want)) return l.want;
  if (l.cur === 0 || l.cur === 1) return l.cur;
  return ok(1) ? 1 : 2;
}

function update(ctx: Ctx, x: number, z: number, sync: boolean, force = false) {
  if (!force && !dirty && Math.abs(x - last.x) + Math.abs(z - last.z) < 2) return;
  last = { x, z }; dirty = false;
  const order = choose(live.filter((l) => !l.covered), x, z, budget), ahead = !sync && !ctx.config.capture;
  if (order.length < live.length) for (const l of live) if (l.covered) { l.want = 2; l.d = Infinity; order.push(l); }
  for (const l of order) {
    for (const k of needs(l.want)) need(l, k, sync, l.d);
    const next = l.want - 1;
    if (ahead && next >= 0 && l.d > l.lim[next] - 1 && l.d < l.lim[next] + AHEAD) for (const k of needs(next)) need(l, k, false, 5000 + l.d);
    const now = shown(l);
    if (now !== l.cur) {
      if (l.cur >= 0) l.lods[l.cur]!.obj.visible = false;
      if (now >= 0) l.lods[now]!.obj.visible = true;
      l.cur = l.info.lod = now;
      l.info.triangles = now >= 0 ? l.lods[now]!.tris : 0;
      if (l.caster) l.caster.visible = now === 0 || now === 1;
      syncFar(l);
      syncLamps(ctx, l);
    }
    for (const k of [0, 1]) {
      if (!(l.lods[k] || l.loading[k]) || needs(l.want).includes(k) || needs(now).includes(k)) continue;
      const keep = ctx.config.capture ? 0 : l.d < l.lim[k] ? 0 : l.lim[k] * 1.2 + AHEAD * 1.3;
      if (l.d >= keep) drop(l, k);
    }
  }
}

async function settle(ctx: Ctx, x: number, z: number) {
  for (let pass = 0; pass < 3; pass++) {
    update(ctx, x, z, false, true);
    const jobs = live.flatMap((l) => needs(l.want).map((k) => (l.lods[k] ? undefined : l.loading[k]))).filter(Boolean);
    if (!jobs.length) return;
    await Promise.all(jobs);
    flush(Infinity);
  }
  update(ctx, x, z, false, true);
}

export default defineModule({
  name: 'landmarks',
  order: 35,
  async init(ctx) {
    live = []; inbox = []; retries = []; dirty = true;
    const bsvc = ctx.services.buildings, quality = QUALITY[ctx.config.quality] ?? 1;
    budget = BUDGET[ctx.config.quality] ?? BUDGET.high;
    shadows = ctx.renderer.shadowMap.enabled;
    if (shadows) trackShadows(ctx.scene, ctx.camera, ctx.data.terrain);
    const root = still(new THREE.Group());
    root.name = 'landmarks';
    ctx.scene.add(root);
    const terrain = (x: number, z: number) => ctx.geo.height(x, z);
    const found = findLandmarks(ALL, ctx.data);
    if (!found.length) cool();
    const at = ctx.config.params.get('at')?.split(',').map(Number) ?? ctx.data.manifest.spawn?.at ?? [0, 0];
    const staged: { f: Found; pl: Placement; given: Entrance[] | null; job: Promise<Packed | null>; spelt?: Promise<string[]> }[] = [];
    if (found.length) {
      const plan = planTextures(ctx.config.quality, ctx.services.materials);
      builder = new Builder(ctx.data.terrain, plan.scale);
      const props = (ctx.data.props ?? []).filter((q) => q.at && q.kind !== 'tree');
      for (const f of found) {
        const b = f.building, skip = (e: unknown) => { console.warn(`[landmarks] ${f.model.key} skipped`, e); return null; };
        try {
          const r = f.model.ref, on = !b && f.poly ? f.poly[0] : null;
          const c = f.at ?? (on ? [on.reduce((a, p) => a + p[0], 0) / on.length, on.reduce((a, p) => a + p[1], 0) / on.length] : [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]);
          let baseY = b?.baseY ?? 0;
          if (!b) { const g = terrain(c[0], c[1]), top = ctx.services.world?.groundY(c[0], c[1], g + 0.5) ?? g; baseY = Math.abs(top - g) < 1 ? Math.max(g, top) : g; }
          const fronted = !!b && !f.model.site;
          const mine = fronted && !b!.entrances?.length && !!f.model.doors?.length;
          const ents = fronted && !mine ? (bsvc?.entrances(b!) ?? b!.entrances ?? []) : [];
          const pl = place(f.model, f.poly, f.at, baseY, ents, terrain, b, props);
          const job = builder.build(pl, 2, URGENT - 1e5 + Math.hypot(pl.origin[0] - at[0], pl.origin[2] - at[1])).catch(skip);
          const twins = b && f.model.ownsStorefronts === undefined ? namesakes(b, ctx.data.businesses ?? []) : [];
          const spelt = twins.length ? builder.build(pl, 1, URGENT - 1).then((o) => twins.filter((s) => spells(o.signs.map((q) => q.spec.text), s)).map((s) => s.id), () => []) : undefined;
          staged.push({ f, pl, given: fronted ? ents : null, job, spelt });
        } catch (e) { skip(e); }
      }
      mats = makeMaterials(ctx.config.quality, plan, (j) => builder.bake(j, 600), ctx.renderer);
    }
    const own = new Map<string, Entrance[]>(), regions = new Map<string, { l: Live; p: Packed }[]>();
    const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    const raised: { e: ReturnType<typeof usableEntrances>[number]; c: RAPIER.Collider; cast: Cast }[] = [];

    if (found.length) void builder.rush(URGENT);
    for (const { f, pl, given, job, spelt } of staged) {
      const far = await job, b = f.building, named = (await spelt) ?? [];
      if (!far) continue;
      pl.strays = far.strays ?? [];
      const ids = b ? [b.id, ...(pl.site.surveyed ? f.extra.map((q) => q.id) : [])] : [];
      for (const id of ids) bsvc?.claim(id);
      const [ox, oy, oz] = pl.origin;
      const group = still(new THREE.Group());
      group.name = `landmark:${f.model.key}`;
      group.position.set(ox, oy, oz);
      group.updateMatrix();
      root.add(group);
      let collider: RAPIER.Collider | null = null;
      if (far.colIdx.length) {
        const c = (collider = ctx.physics.addTrimesh(far.colPos, far.colIdx, b ? { kind: 'building', id: b.id } : { kind: 'landmark', id: f.model.key }));
        if (b && given) {
          const cast: Cast = ([x, y, z], [dx, dy, dz], max) => {
            Object.assign(ray.origin, { x, y, z }); Object.assign(ray.dir, { x: dx, y: dy, z: dz });
            const t = c.castRay(ray, max, true);
            return t < 0 ? Infinity : t;
          };
          const list = usableEntrances(pl, given, cast, terrain);
          if (list.length) own.set(b.id, list);
          for (const e of list) if (e.doorY !== undefined) raised.push({ e: { ...e }, c, cast });
        }
      }
      const size = Math.max(pl.radius, (far.box[4] - Math.max(0, far.box[1])) * 1.2);
      const l: Live = {
        x: ox, z: oz, radius: pl.radius, lim: limits(quality, f.model.range, !!f.model.ids, size), cost: estimate(far.idx.length / 3), minor: !!f.model.ids, cur: -1, d: 0, want: -1,
        ids, pl, group, lods: [], loading: [], broken: [], batch: null, span: [0, 0], farOn: false, caster: null, collider, lamps: null, unlamp: [], covered: false, lent: false,
        info: { key: f.model.key, name: b?.name ?? f.model.name, buildingId: b?.id ?? null, at: [ox, oz], radius: pl.radius, lod: -1, triangles: 0, hidden: false, ownsStorefronts: f.model.ownsStorefronts ?? (named.length ? named : undefined) },
      };
      attach(l, 2, far);
      live.push(l);
      if (ids.length) spawnGuard(ctx).useModel(ids, () => l.collider);
      if (!far.idx.length) continue;
      const k = `${Math.floor(ox / REGION)}_${Math.floor(oz / REGION)}`;
      if (!regions.has(k)) regions.set(k, []);
      regions.get(k)!.push({ l, p: far });
    }

    const soon = expectedCovers(ctx.assets?.find('heroes') ?? [], new Set((ctx.data.homes ?? []).map((h) => h.buildingId)), ctx.config.params.get('skip') ?? '');
    const open = soon.size ? live.filter((l) => ![l.info.key, ...l.ids, ...(l.pl.site.model.alias ?? [])].some((k) => soon.has(k))) : live;
    const shownNow = new Set(open);
    spare.hold(regions, (l) => !shownNow.has(l), (parts) => { try { root.add(new Batch(parts).mesh); } catch (e) { for (const { l } of parts) l.batch = null; throw e; } });
    for (const parts of regions.values()) root.add(new Batch(parts.sort((a, b) => weave(a.l) - weave(b.l))).mesh);
    for (const l of choose(open, at[0], at[1], budget)) for (const k of needs(l.want)) need(l, k, false, l.d);

    if (offline.on) offline.plans.landmarks = live;
    const index = new Map<string, Live>(), names = new Map<string, LandmarkInfo>();
    for (const l of live.slice().reverse()) {
      for (const id of l.ids) index.set(id, l);
      for (const k of [l.info.key, ...l.ids, ...(l.pl.site.model.alias ?? [])]) names.set(k, l.info);
    }
    const castOn = (c: RAPIER.Collider): Cast => ([x, y, z], [dx, dy, dz], max) => {
      Object.assign(ray.origin, { x, y, z }); Object.assign(ray.dir, { x: dx, y: dy, z: dz });
      const t = c.castRay(ray, max, true);
      return t < 0 ? Infinity : t;
    };
    const find = (k: string) => index.get(k) ?? live.find((l) => l.info === names.get(k));
    ctx.services.landmarks = {
      list: live.map((l) => l.info), get: (k) => names.get(k), detail: live,
      buildings: (k) => find(k)?.ids ?? [],
      replaceCollider(k, c) {
        const l = find(k);
        if (!l) return;
        if (l.collider) {
          for (let i = raised.length - 1; i >= 0; i--) if (raised[i].c === l.collider) raised.splice(i, 1);
          ctx.physics.remove(l.collider);
        }
        l.collider = c;
        if (l.info.hidden) c.setEnabled(false);
        refreshQueries(ctx.physics);
      },
      lendLamps(k, on) {
        const l = find(k);
        if (!l || l.lent === on) return;
        l.lent = on;
        if (on && !l.lamps && !l.lending) {
          l.lending = true;
          builder.build(l.pl, 0, 4000).then((p) => { l.lamps ??= p.lamps; syncLamps(ctx, l); }).catch(() => { l.lending = false; });
        }
        syncLamps(ctx, l);
      },
      fitEntrances: (list, c, base) => fitEntrances(list, null, base, castOn(c), terrain),
      raiseOn(list, c) { const cast = castOn(c); for (const e of list as ReturnType<typeof fitEntrances>) if (e.doorY !== undefined) raised.push({ e: { ...e }, c, cast }); },
      origin: (k) => find(k)?.pl.origin as [number, number, number] | undefined,
      setCovered(k, on) {
        const l = find(k);
        if (!l || l.covered === on) return;
        l.covered = on; l.group.visible = !on && !l.info.hidden; dirty = true; syncFar(l); syncLamps(ctx, l);
      },
    };
    ctx.events.on('interior:enter', (s) => { const l = index.get(s.building.id); if (l) setHidden(ctx, l, true); });
    ctx.events.on('interior:exit', (s) => { const l = index.get(s.building.id); if (l) setHidden(ctx, l, false); });

    if (bsvc) {
      const hide = bsvc.setHidden.bind(bsvc), ents = bsvc.entrances.bind(bsvc);
      try {
        bsvc.setHidden = (id, h) => { hide(id, h); const l = index.get(id); if (l) setHidden(ctx, l, h); };
        if (own.size) bsvc.entrances = (b) => own.get(b.id) ?? ents(b);
      } catch {   }
    }
    ctx.events.on('player:teleport', (p) => {
      try { const f = streetFocus(ctx, p); update(ctx, f.x, f.z, ctx.config.capture, true); } catch (e) { contain('[landmarks] update', e); }
      const player = ctx.services.player;
      if (!player || player.mode !== 'foot' || ctx.services.interiors?.inside) return;
      for (const r of raised) {
        const y = r.c.isEnabled() ? floorOver(r.e, p, r.cast, terrain) : undefined;
        if (y !== undefined) { void player.teleport(p.x, p.z, player.yaw, y); return; }
      }
    });
    if (live.length) ctx.events.on('game:ready', () => builder.trim());
  },
  async start(ctx) {
    if (!live.length) return;
    const { x, z } = ctx.chunks.focus;
    const wait = (px: number, pz: number) => atMost(settle(ctx, px, pz).catch((e) => contain('[landmarks] settle', e)), ctx.config.capture ? Infinity : PATIENCE, '[landmarks] slow settle');
    await Promise.all([mats.ready, wait(x, z)]);
    ctx.chunks.addLayer({
      name: 'landmarks', radii: [0],
      build() {
        const f = ctx.chunks.focus;
        if (Math.hypot(f.x - last.x, f.z - last.z) >= 100) return wait(f.x, f.z);
      },
    });
  },
  lateUpdate(_dt, ctx) {
    if (!live.length) return;
    mats.night.value = ctx.services.env?.night ?? 0;
    try {
      flush(ctx.config.capture ? Infinity : 1);
      if (retries.length) retry();
      const p = streetFocus(ctx, ctx.services.player?.position ?? ctx.camera.position);
      update(ctx, p.x, p.z, ctx.config.capture);
    } catch (e) { contain('[landmarks] update', e); }
  },
});
