import { propsNear } from './hillclimb/mem-bheap-props.ts';
import { doorSill } from './gameplay/door-sill.ts';
import { spareAuthored } from './fixes/walk-doors.ts';
import { noteExits } from './fixes/meet-exits.ts';
import { NearSpill } from './fixes/night-spill-near.ts';
import { spend } from './spent.ts';
import { holdShade, markHosts } from './realism/fvl/bold-light/hosts.ts';
import { guard, report } from './recover.ts';
import { offline } from '../../core/offline.ts';
import * as THREE from 'three/webgpu';
import { CHUNK, type Chunk } from '../../core/chunks.ts';
import { startsForSettle } from '../../core/seamless/homedoor-settle.ts';
import { inPolygon } from '../../core/geo.ts';
import { lightGalleries, wakeGalleries } from './lead-facades/gallery-glow.ts';
import { insetsOf } from '../../core/insets.ts';
import { buildingCuts } from './storefronts/wall-cut.ts';
import { keepCutShade } from './storefronts/wall-cut-shade.ts';
import { cutCollision, cutSigns, cutsAt, insetCovers } from './inset.ts';
import { trackShadows } from '../../core/shadow-reach.ts';
import { drawsDoor } from './gameplay/draws-door.ts';
import { refreshQueries, type RAPIER } from '../../core/physics.ts';
import { usePavedFloors } from '../../core/paved-floors.ts';
import { pavedAt } from './gameplay/paved.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import './api.ts';
import { facadeLayers, facadeLikes, fillFacades, planFacades } from './realism/surfaces.ts';
import { uncalibrate } from './fixes/brick-albedo.ts';
import { wearTable } from './realism/weathering.ts';
import { calmSeams } from './realism/fvl/scan-tile/lines.ts';
import { prepare, takeReady } from './lead-facades/slice.ts';
import { buildCollision, buildSteps, type Clear, type Extras, type Kit, type SignSpot } from './build.ts';
import { keepMasonryTexels, prepareMasonry, relief } from './realism/brickwork-maps.ts';
import { makeMaterial, StyleTable, type BuildingMaterial } from './material.ts';
import { facadeGlazing, loadGlazing } from './realism/glazing.ts';
import { bakeLater, planTextures, wrapTexels, type ScopedLayer } from './textures.ts';
import { MeshBuf, SURF, type P3 } from './mesh.ts';
import { handTreads } from './ncol4/treads.ts';
import { styleCapacity } from './fixes/style-table.ts';
import { City, type Model } from './model.ts';
import { streamWalls, updateWalls } from './realism/walltex.ts';
import { followWashes } from './realism/mf-craft-lights2-shade.ts';
import { sendAway } from './realism/texels-away.ts';
import { markNamed, markTenants } from './named.ts';
import { drawn as railsDrawn } from './ncol4/handrails.ts';
import { noteMovedDoors } from './storefronts/stores.ts';
import { reside } from './resident.ts';
import { sendPackedAfter } from './slim/blocks.ts';
import { codeBuildings, codeChunk } from './slim/geometry.ts';
import { FarBatches, chunkMesh, followCuts, order, setSlice, type Owned, type Slice } from './scene.ts';
import { FACADE_ROWS, Facade, FacadeRows } from './realism/facades.ts';
import { NearFacades } from './realism/facades-near.ts';
import { matchModelledDepths } from './realism/mf-depth-shade.ts';
import { groundFloor } from './storey.ts';
import { hostGuards, showGuards } from './realism/fvl/balcony-kit/infill.ts';
import { signWall } from './sign-walls.ts';
import { attachWear, fitFacade, fitSteps, trackDrips, wearMasks, weatherBuildings } from './realism/weathering.ts';
import { linkWalls } from './hillclimb/bake-walls.ts';
import { linkDoors } from './hillclimb/walkin-rest-authored.ts';
import { groundWalls, wallFaces, warmGroundWalls } from './wallface.ts';
import { spareDriveDoors } from './lead-facades/drives.ts';
import { drawnLeaves } from './gameplay/leaves.ts';
import { garageFloors } from './drive-garages/floors.ts';
import { distToRing } from './poly.ts';
import { spawnGuard } from '../../core/spawn-guard.ts';
import { solidAt } from './volume.ts';
import { drawnDoor } from './portal-door.ts';
import { driveInHosts, driveIns } from './gameplay/drive-ins.ts';
import { Signs } from './signs.ts';
import { insetVoids, keepCore } from './realism/shadow-core-cast.ts';
import { holdSiteLights, shineSiteLights } from './realism/mf-site-lights.ts';
import { NearLabels } from './blur/fronts-signs.ts';
import { roofwork, roofLog, type RoofLog } from './realism/roofwork.ts';
import { NearRoofs } from './realism/roofwork-near.ts';
import { dedicate, lookup, material as surfOf, surfacesIn, type Dedicated } from './style.ts';
import { Readiness } from './popin/cost-ready.ts';
import { Shells } from './shells.ts';
import { movedDoorstep } from './gameplay/doorsteps.ts';
import { hiddenParts, hiddenShape } from './rendering/hidden-shape.ts';
import { markReveals } from './popin/match-reveals.ts';
import { fadesFor } from '../../core/popfade.ts';
import { FacadeFades } from './popin/fade-facades.ts';

const PRESET: Record<Quality, { radii: number[]; tex: number; fine: boolean; collide: number }> = {
  low: { radii: [60, 350, 1400], tex: 1, fine: false, collide: 120 },
  medium: { radii: [100, 500, 2200], tex: 1, fine: true, collide: 150 },
  high: { radii: [110, 650, 3000], tex: 2, fine: true, collide: 180 },
  ultra: { radii: [180, 900, 4000], tex: 2, fine: true, collide: 220 },
};

const pendingLamps = new Set<string>();
let city: City, material: BuildingMaterial;
let texels: ReturnType<typeof bakeLater>;
let owned: { id: string; list: { asset: string; d: Dedicated; like: number; rough: number }[] }[] = [];
interface Job { steps: Generator<void>; urgent: boolean; lod: number; dead: boolean; done(): void; wait?: () => boolean }
let pump = (_budget: number) => {};
let far: FarBatches, roofs: NearRoofs | undefined, facades: NearFacades | undefined, facadeRows: FacadeRows, lettering: Signs | undefined, labels: NearLabels | undefined;
let hurry = false;
let readiness: Readiness | undefined;
let spill: NearSpill | undefined;
let facadeFades: FacadeFades | undefined;
const drain = (s: Generator<void>) => { while (!s.next().done); };

export default defineModule({
  name: 'buildings',
  order: 30,
  init(ctx) {
    const claimed = new Set<string>(), hidden = new Set<string>(), covered = new Set<string>();
    const slices = new Map<string, Set<Slice>>();
    const cols = new Map<string, { c: RAPIER.Collider; refs: number }>();
    const lamps = new Map<string, { p: P3; off?: () => void }>();
    const lib = ctx.services.materials;
    lookup.fn = (k) => { const key = lib?.resolve?.(k); return key ? { key, c: lib.info(k).color.getHex() } : undefined; };
    const special = (lib?.buildingMaterials?.() ?? []).filter((o) => !o.indoor && o.buildings.length);
    const made = dedicate(special.map((o) => ({ ...o, color: o.color.getHex() })));
    const used = surfacesIn(ctx.data.buildings, new Set([SURF.solar]));
    const byOwner = new Map<string, (typeof owned)[number]>();
    owned = [];
    made.forEach((d, i) => {
      if (!used.has(d.surf.s)) return;
      const o = special[i], id = o.buildings[0];
      let g = byOwner.get(id);
      if (!g) { byOwner.set(id, (g = { id, list: [] })); owned.push(g); }
      const like = Math.min(surfOf(o.key, undefined, { s: SURF.concrete, c: 0 }).s, SURF.block);
      g.list.push({ asset: o.asset, d, like, rough: o.roughness });
    });
    const Q = PRESET[ctx.config.quality] ?? PRESET.high;
    planFacades(ctx, Math.max(0, ...made.map((d) => d.surf.s + 1)), (id) => city?.models.get(id));
    texels = (async () => {
      const scopes = lib?.forBuilding ? await Promise.all(owned.map((g) => lib.forBuilding(g.id))) : [], scoped: ScopedLayer[] = [];
      scopes.forEach((sc, i) => { for (const x of owned[i].list) if (sc?.find(x.asset)) scoped.push({ s: x.d.surf.s, asset: x.asset, lib: sc, like: x.like, rough: x.rough }); });
      scoped.push(...(await facadeLayers()));
      const baked = await bakeLater(fillFacades(planTextures(Q.tex >= 2 ? 512 : 256, lib, used, scoped)), Q.tex >= 2);
      for (const sc of scopes) sc?.release();
      return baked;
    })();
    texels.catch(() => {   });
    const table = new StyleTable(styleCapacity(ctx.data.buildings) + FACADE_ROWS, FACADE_ROWS);
    city = new City(ctx.data.buildings, ctx.data.businesses, ctx.geo);
    markNamed(city, ctx.assets?.entries?.values() ?? []);
    spareAuthored(city, ctx.data.homes, ctx.assets?.entries?.values() ?? []);
    noteMovedDoors(city, ctx.assets?.entries?.values() ?? []);
    if (!ctx.config.capture) noteExits(city, ctx.assets?.entries?.values() ?? []);
    facadeRows = new FacadeRows((w) => table.lend(w), { size: FACADE_ROWS, overwrite: (i, w) => { uncalibrate(table, i); state.shells.forget(i); table.set(i, w); } });
    if (Q.tex >= 2) matchModelledDepths();
    city.addStyle = (w) => facadeRows.note(table.add(w), w);
    city.groundY = (x, z) => { const t = ctx.geo.height(x, z), y = ctx.services.world?.groundY(x, z, t); return y !== undefined && Math.abs(y - t) < 1 ? y : t; };
    const shells = new Shells(table.data, new Map(owned.flatMap((g) => g.list.map((x) => [x.d.surf.s, x.like] as [number, number]))));
    state = { covered, claimed, hidden, slices, cols, lamps, table, shells };
    if (offline.on) offline.plans.buildings = { city, claimed };
    spareDriveDoors(city, ctx.assets?.entries?.values() ?? []);
    streamWalls(ctx, table.data);
    usePavedFloors(ctx.services, (x, y, z) => pavedAt(city, claimed, x, y, z));
    spawnGuard(ctx).useGenerated((x, y, z) => solidAt(city, claimed, x, y, z)?.b ?? null);

    linkWalls(ctx, city, claimed, covered);
    linkDoors(ctx.services, city, claimed, covered);
    ctx.services.buildings = {
      claim(id) {
        if (claimed.has(id)) return;
        claimed.add(id); facadeFades?.finish(id);
        slices.get(id)?.forEach((s) => setSlice(s, true));
        const e = cols.get(id);
        if (e) { ctx.physics.remove(e.c); cols.delete(id); refreshQueries(ctx.physics); }
        const l = lamps.get(id); l?.off?.(); lamps.delete(id); pendingLamps.delete(id);
      },
      setHidden(id, h) {
        if (h) hidden.add(id); else hidden.delete(id);
        facadeFades?.finish(id);
        if (claimed.has(id)) return;
        slices.get(id)?.forEach((s) => setSlice(s, h || covered.has(id)));
        const e = cols.get(id);
        if (e && e.c.isEnabled() === h) { e.c.setEnabled(!h); refreshQueries(ctx.physics); }
      },
      setCovered(id, on) {
        if (on) covered.add(id); else covered.delete(id);
        facadeFades?.finish(id);
        if (!claimed.has(id)) slices.get(id)?.forEach((s) => setSlice(s, on || hidden.has(id)));
      },
      entrances: (b) => city.entrances(b),
      drawsDoor: (id, e) => (claimed.has(id) || covered.has(id) ? true : drawsDoor(city, id, e)),
      drawnLeaves: (id, at, from) => (claimed.has(id) || covered.has(id) ? undefined : drawnLeaves(city, id, at, from)),
      garageFloors: (x, z, r) => garageFloors(city, (id) => claimed.has(id) || covered.has(id), x, z, r),
      isHidden: (id) => hidden.has(id),
      hiddenParts: (id) => (hidden.has(id) && !claimed.has(id) && !covered.has(id) ? hiddenParts(ctx.scene, slices.get(id)) : []),
      hiddenShape: (id) => (hidden.has(id) && !claimed.has(id) && !covered.has(id) ? hiddenShape(ctx.scene, slices.get(id)) : undefined),
      doorSill: (id, e) => (claimed.has(id) || covered.has(id) ? null : doorSill(city, id, e)),
      shell: (id) => shells.find(ctx.scene, slices.get(id)),
      groundFloor: (id, at, fronts, reach) => (claimed.has(id) ? undefined : groundFloor(city, id, at, fronts, reach)),
      signWall: (id, at, fronts, lo, hi) => (claimed.has(id) ? undefined : signWall(city, id, at, fronts, lo, hi)),
      groundWalls: (id) => (claimed.has(id) || covered.has(id) ? undefined : groundWalls(city, id)),
      warmGroundWalls: (id) => claimed.has(id) || covered.has(id) || warmGroundWalls(city, id),
      drawnDoor: (id, at, from) => (claimed.has(id) || covered.has(id) ? null : drawnDoor(city, id, at, from)),
      driveInHosts: () => driveInHosts(city).filter((h) => !claimed.has(h.building.id)),
      driveIns: (id) => (claimed.has(id) || covered.has(id) ? [] : driveIns(city, id)),
      roofHeight(x, z) {
        let best: number | undefined;
        for (const m of city.near(x, z, 0)) {
          if (claimed.has(m.id)) continue;
          m.masses.forEach((q, i) => {
            if (x < q.box.minX || x > q.box.maxX || z < q.box.minZ || z > q.box.maxZ || !inPolygon(q.poly, x, z)) return;
            const y = city.detail(m)[i].roof.heightAt(x, z);
            if (best === undefined || y > best) best = y;
          });
        }
        return best;
      },
      movedDoorstep: (id, e, now) => (claimed.has(id) || covered.has(id) ? null : movedDoorstep(city, id, e, now)),
    };
  },

  async start(ctx) {
    const { covered, claimed, hidden, slices, cols, lamps, table, shells } = state;
    const insets = buildingCuts(ctx, insetsOf(ctx), spawnGuard(ctx), (x, y, z) => solidAt(city, claimed, x, y, z)?.b ?? null);
    for (const [s, v] of facadeLikes()) shells.vary(s, v.like);
    const Q = PRESET[ctx.config.quality] ?? PRESET.high;
    const env = ctx.services.env;
    const glazing = loadGlazing(env, ctx.config.quality);
    const baked = await texels;
    weatherBuildings(ctx.services.materials?.weathering, baked, city.groundY, new Map(owned.flatMap((g) => g.list.map((x) => [x.d.surf.s, x.like] as [number, number]))));
    const masonryReady = prepareMasonry(ctx.config.quality, baked, ctx.services.materials, ctx.assets, surfacesIn(ctx.data.buildings), owned.flatMap((g) => g.list), ctx.renderer, wearMasks());
    calmSeams(wearTable());
    if (ctx.config.capture) await masonryReady;
    await glazing;
    const textures = wrapTexels(baked, Q.tex >= 2 ? 8 : 4, facadeGlazing(env).noise, relief()?.pool);
    material = makeMaterial(table, env, Q.tex, textures);
    const signage = ctx.services.signage as typeof ctx.services.signage | undefined;
    if (signage?.forBuilding) city.fronts = (id) => (signage.forBuilding(id) ?? []).filter((s) => (s.mode === 'full' || s.mode === 'office') && s.center && s.width > 0);
    if (insets.any) markTenants(city, [...(signage?.all ?? []), ...insetCovers(insets, ctx.data.businesses ?? [])]);
    else if (signage?.all) markTenants(city, signage.all);
    const clear: Clear = (x, z) => {
      for (const h of ctx.geo.roadsNear(x, z, 14)) if (h.dist < h.road.width / 2 + 1.2) return false;
      for (const o of city.near(x, z, 3)) if (inPolygon(o.poly, x, z) || distToRing(o.poly[0], x, z) < 2) return false;
      if (nearProp(x, z)) return false;
      const kind = ctx.services.world?.surfaceAt?.(x, z) ?? '';
      return !/water|asphalt|road/.test(kind) && Math.abs(ctx.geo.height(x, z) - city.groundY(x, z)) < 0.5;
    };
    holdShade(ctx, city, insets.list, Q.tex >= 2);
    wallFaces.clear = clear;
    railsDrawn.ramps = Q.fine;
    const nearProp = propsNear(ctx.data.props ?? []);
    material.update();
    const signs = (lettering = new Signs(material.night, ctx.renderer));
    labels = NearLabels.make(ctx, signs);
    const kitIds = new Map<string, number>();
    const kit: Kit = { id: (k, w) => { let i = kitIds.get(k); if (i === undefined) kitIds.set(k, (i = table.add(w))); return i; }, facade: (m) => (Q.fine ? Facade.afar(facadeRows, m) : null) };

    const B = ctx.data.manifest.bounds;
    const ci = (v: number, lo: number, hi: number) => Math.floor(Math.min(Math.max(v, lo), hi - 1) / CHUNK);
    const byChunk = new Map<string, Model[]>(), colChunk = new Map<string, Model[]>();
    const push = (map: Map<string, Model[]>, k: string, m: Model) => { const l = map.get(k); if (l) l.push(m); else map.set(k, [m]); };
    for (const m of city.models.values()) {
      if (claimed.has(m.id)) continue;
      push(byChunk, `${ci(m.c[0], B.minX, B.maxX)}_${ci(m.c[1], B.minZ, B.maxZ)}`, m);
      for (let i = ci(m.box.minX - 8, B.minX, B.maxX); i <= ci(m.box.maxX + 8, B.minX, B.maxX); i++)
        for (let j = ci(m.box.minZ - 8, B.minZ, B.maxZ); j <= ci(m.box.maxZ + 8, B.minZ, B.maxZ); j++) push(colChunk, `${i}_${j}`, m);
    }

    for (const l of byChunk.values()) l.sort((a, b) => order(a.c[0], a.c[1]) - order(b.c[0], b.c[1]));

    let booted = false, settling = 0;
    ctx.events.on('game:ready', () => { booted = true; });
    const sync = () => !booted || ctx.config.capture || settling > 0 || startsForSettle();
    const jobs: Job[] = [];
    const enqueue = (ch: Chunk, steps: Generator<void>, urgent: boolean, wait?: () => boolean) => new Promise<void>((resolve) => {
      const job: Job = { steps, urgent, lod: ch.lod, dead: false, done: resolve, wait };
      ch.onDispose(() => { job.dead = true; resolve(); });
      jobs.push(job); jobs.sort((a, b) => +b.urgent - +a.urgent || a.lod - b.lod);
    });
    pump = (budget) => {
      const t = performance.now();
      let worked = false;
      while (jobs.length && (budget === Infinity || !worked || performance.now() - t < budget)) {
        const j = jobs[0];
        if (j.dead) { jobs.shift(); continue; }
        if (j.wait?.()) { if (budget === Infinity) hurry = true; else break; }
        worked = true;
        let over = true;
        try { over = !!j.steps.next().done; } catch (err) { console.error('buildings:', err); }
        hurry = false;
        if (over) { jobs.shift(); j.done(); }
      }
    };
    const settle = ctx.chunks.settle.bind(ctx.chunks);
    ctx.chunks.settle = async (x, z, onProgress) => {
      pump(Infinity); settling++; readiness?.hold(true);
      let all: Promise<void>;
      try { all = settle(x, z, onProgress); } finally { settling--; }
      await all.finally(() => readiness?.hold(false)); pump(Infinity); far.flush(true); if (ctx.config.capture) { facades?.update(ctx.chunks.focus.x, ctx.chunks.focus.z, Infinity); spill?.update(ctx.chunks.focus.x, ctx.chunks.focus.z, env?.night ?? 0, Infinity); }
    };

    let flushing = false;
    const flushQueries = () => {
      if (flushing) return;
      flushing = true;
      queueMicrotask(() => { flushing = false; refreshQueries(ctx.physics); });
    };
    ctx.chunks.addLayer({
      name: 'buildings-collision', radii: [Q.collide],
      build(ch) {
        const list = colChunk.get(ch.key);
        if (!list) return;
        const mine: string[] = [];
        ch.onDispose(() => { for (const id of mine) { const e = cols.get(id); if (e && --e.refs === 0) { ctx.physics.remove(e.c); cols.delete(id); } } });
        function* steps() {
          let fresh = false;
          for (const m of list!) {
            if (claimed.has(m.id)) continue;
            let e = cols.get(m.id);
            if (!e) {
              let b: MeshBuf;
              try {
                if (!m.detail || m.finish) { city.detail(m); yield; }
                b = buildCollision(m, kit, clear);
              } catch (err) { console.warn(`buildings: collision for ${m.id} failed`, err); continue; }
              yield;
              if (!b.ni || claimed.has(m.id)) continue;
              e = cols.get(m.id);
              if (!e) {
                const v = new Float32Array(b.nv * 3);
                for (let i = 0; i < b.nv; i++) { v[i * 3] = b.f[i * 10]; v[i * 3 + 1] = b.f[i * 10 + 1]; v[i * 3 + 2] = b.f[i * 10 + 2]; }
                try {
                  const solid = cutCollision({ pos: v, idx: b.idx.slice(0, b.ni) }, insets, m);
                  if (!solid.idx.length) continue;
                  const c = ctx.physics.addTrimesh(solid.pos, solid.idx, { kind: 'building', id: m.id });
                  if (hidden.has(m.id)) c.setEnabled(false);
                  handTreads(b, ctx.physics.tagOf(c));
                  cols.set(m.id, (e = { c, refs: 0 })); fresh = true;
                } catch (err) { console.warn(`buildings: collision for ${m.id} failed`, err); continue; }
                e.refs++; mine.push(m.id);
                yield;
                continue;
              }
            }
            e.refs++; mine.push(m.id);
          }
          if (fresh) flushQueries();
        }
        const s = steps();
        if (sync()) drain(s); else return enqueue(ch, s, true);
      },
    });


    const track = (list: Owned) => {
      for (const [id, s] of list) {
        let set = slices.get(id); if (!set) slices.set(id, (set = new Set()));
        set.add(s);
        if (hidden.has(id) || claimed.has(id) || covered.has(id)) setSlice(s, true);
      }
      return () => { for (const [id, s] of list) { const set = slices.get(id); set?.delete(s); if (!set?.size) slices.delete(id); } };
    };
    const casts = ctx.renderer.shadowMap.enabled;
    if (casts) trackShadows(ctx.scene, ctx.camera, ctx.data.terrain);
    if (Q.fine) hostGuards(ctx, track, insets, baked);
    codeBuildings(ctx.renderer);
    far = new FarBatches(ctx.scene, material.mat, 4, track, (g) => reside(ctx.renderer, g, ['position', 'aTint', 'aWear']));
    roofs = NearRoofs.make(ctx, material.mat, baked, track);
    void sendPackedAfter(masonryReady, () => keepMasonryTexels(baked), baked, textures, () => sendAway(ctx.renderer, baked, textures));
    roofwork.lite = !roofs;
    spill = table.spill && new NearSpill(table.spill);
    const modelOf = (id: string) => city.models.get(id);
    const ff = (facadeFades = new FacadeFades(fadesFor(ctx), ctx.camera, (id) => hidden.has(id) || claimed.has(id) || covered.has(id)));
    facades = NearFacades.make(ctx.config.quality, {
      fade: ff, rows: facadeRows, track: (o) => ff.track(o, track), flush: () => table.flush(),
      *build(m, buf, facade, slice) {
        yield* buildSteps(m, trackDrips(buf), 0, { ...kit, facade: () => facade }, { signs: [], lamps: [], roof: roofs && roofLog() }, true, clear, slice);
        yield;
        yield* fitFacade(m, buf);
        yield;
        if (casts && m.site) yield* keepCore(m, buf, 0, buf.ni, insetVoids(m, cutsAt(insets, m)));
        if (casts) keepCutShade(m, buf, insets);
        if (slice !== Infinity) yield* prepare(buf, [[m.id, 0, buf.ni]], cutsAt(insets, m), table, 0, casts);
      },
      mesh(m, buf) {
        const { packed, ready, wear } = takeReady(buf, [[m.id, 0, buf.ni]], () => cutsAt(insets, m), table);
        markReveals(packed.f, table.data);
        const k = chunkMesh(packed, material.mat, 0, true, casts, ready);
        attachWear(k.mesh.geometry, buf, packed.clipped, wear);
        markHosts(k.mesh.geometry, buf.idx, [[m.id, 0, buf.ni]], packed.clipped);
        spend(buf);
        reside(ctx.renderer, k.mesh.geometry, ['aWear']);
        spill?.offer(k.mesh.geometry, k.slices, modelOf);
        codeChunk(k.mesh.geometry);
        ff.arrive(m.id, k.mesh);
        return k;
      },
      refresh: (id, s) => { setSlice(s, hidden.has(id) || claimed.has(id) || covered.has(id)); ff.changed(id, s); },
    });
    readiness = ctx.config.capture ? undefined : new Readiness(ctx.renderer, ctx.camera);
    kit.close = (m) => !facades?.models(m);
    const laying: Kit = { ...kit, ground: city.groundY };
    ctx.events.on('game:ready', () => far.flush(true));

    const shown = new Map<string, number>();
    ctx.services.buildings.detail = () => {
      const { x, z } = ctx.chunks.focus, out = [...(facades?.survey(x, z, 40) ?? []), ...(roofs?.survey() ?? [])], have = facades?.offered();
      for (const m of city.near(x, z, 40)) {
        if (claimed.has(m.id) || hidden.has(m.id) || covered.has(m.id) || have?.has(m.id)) continue;
        const dist = distToRing(m.poly[0], x, z), lod = shown.get(`${ci(m.c[0], B.minX, B.maxX)}_${ci(m.c[1], B.minZ, B.maxZ)}`);
        if (dist <= 40 && lod !== 0) out.push({ id: m.id, dist, level: lod === undefined ? 'none' : `lod${lod}`, want: 'lod0', why: 'chunk not at nearest level' });
      }
      return out;
    };
    ctx.chunks.addLayer({
      name: 'buildings', radii: Q.radii,
      build(ch) {
        const list = byChunk.get(ch.key);
        if (!list) return;
        const buf = ch.lod < 2 ? trackDrips(new MeshBuf()) : new MeshBuf(), spans: [string, number, number][] = [], spots: SignSpot[] = [], owners: string[] = [];
        const now = sync();
        let warming: ReturnType<Signs['warm']> | undefined;
        function* one(m: Model) {
          const v0 = buf.nv, i0 = buf.ni, roof: RoofLog | undefined = roofs && ch.lod === 0 ? roofLog() : undefined, ex: Extras = { signs: [], lamps: [], roof };
          try {
            resolve(m);
            yield* buildSteps(m, buf, ch.lod, covered.has(m.id) ? kit : laying, ex, Q.fine, clear, now ? Infinity : undefined);
          } catch (err) { console.warn(`buildings: ${m.id} failed`, err); buf.nv = v0; buf.ni = i0; buf.cuts = null; buf.coarse = false; buf.facade = null; return; }
          if (ch.lod < 2) yield* fitSteps(m, buf, v0, i0, ch.lod);
          if (m.site && env) holdSiteLights(m.id, ex.signs, lamps, pendingLamps);
          spans.push([m.id, i0, buf.ni]);
          if (casts && ch.lod === 0 && m.site) yield* keepCore(m, buf, i0, buf.ni, insetVoids(m, cutsAt(insets, m)));
          if (casts && ch.lod < 2) keepCutShade(m, buf, insets);
          if (roof) ch.onDispose(roofs!.add(m, roof));
          const glow = ch.lod === 0 && Q.fine && !covered.has(m.id) ? lightGalleries(m) : undefined;
          if (glow) ch.onDispose(glow);
          for (const s of ex.signs) { spots.push(s); owners.push(m.id); }
          const lamp = insets.any ? ex.lamps.find((p) => !insets.cuts(p[0], p[1], p[2], 0.3)) : ex.lamps[0];
          if (lamp && env && !lamps.has(m.id) && (m.b.name || m.seed % 4 === 0)) { lamps.set(m.id, { p: lamp }); pendingLamps.add(m.id); }
        };
        const resolve = (m: Model) => (ch.lod >= 2 ? city.shell(m) : city.detail(m));
        function* steps() {
          for (const m of list!) {
            if (claimed.has(m.id)) continue;
            if (!m.detail || (m.finish && ch.lod < 2)) { try { resolve(m); } catch {   } yield; }
            if (claimed.has(m.id)) continue;
            yield* one(m); yield;
          }
          if (!now) yield* prepare(buf, spans, cutsOf(spans), table, ch.lod, casts);
          if (!now && spots.length) {
            const w = (warming = signs.warm(spots, () => hurry));
            ch.onDispose(w.release);
            try { yield* w.steps; assemble(ch, buf, spans, spots, owners); } finally { w.release(); }
            return;
          }
          assemble(ch, buf, spans, spots, owners);
        }
        const s = steps();
        if (now) drain(s); else { const built = enqueue(ch, s, false, () => !!warming && signs.paced); return readiness && ch.lod < 2 ? readiness.chunk(built, ch.group, ctx.scene, ch.onDispose) : built; }
      },
    });

    const cutsOf = (spans: [string, number, number][]) => (insets.any ? [...new Set(spans.flatMap(([id]) => cutsAt(insets, city.models.get(id)!)))] : []);
    function assemble(ch: Chunk, buf: MeshBuf, spans: [string, number, number][], spots: SignSpot[], owners: string[]) {
      if (!buf.ni) return;
      const { packed, ready, wear } = takeReady(buf, spans, () => cutsOf(spans), table);
      let out: Owned = [];
      shown.set(ch.key, ch.lod);
      ch.onDispose(() => { if (shown.get(ch.key) === ch.lod) shown.delete(ch.key); });
      if (ch.lod >= 2) {
        ch.onDispose(far.add(ch.i, ch.j, packed));
        if (sync() && !settling && !startsForSettle()) far.flush(true);
      } else {
        const k = chunkMesh(packed, material.mat, ch.lod, false, casts, ready);
        showGuards(ch, buf, spans);
        attachWear(k.mesh.geometry, buf, packed.clipped, wear);
        markHosts(k.mesh.geometry, buf.idx, spans, packed.clipped);
        reside(ctx.renderer, k.mesh.geometry, ['aWear']);
        codeChunk(k.mesh.geometry);
        ch.group.add(k.mesh); out = k.slices;
        if (ch.lod === 0) spill?.offer(k.mesh.geometry, out, modelOf);
        if (ch.lod === 0 && facades) for (const [id, s] of out) ch.onDispose(facades.offer(city.models.get(id)!, ch.group, s, spots.filter((_, i) => owners[i] === id)));
      }
      if (spots.length) {
        const sm = cutSigns(signs.mesh(spots), insets), from = out.length;
        sm.mesh.name = 'building-signs';
        ch.group.add(sm.mesh); ch.onDispose(sm.release);
        spots.forEach((_, i) => out.push([owners[i], { attr: sm.mesh.geometry.index!, start: sm.ranges[i], end: sm.ranges[i + 1] ?? sm.total }]));
        followCuts(sm.mesh.geometry, out.slice(from), sm.runs);
        if (labels && ch.lod === 0) ch.onDispose(labels.add(sm.mesh, sm.strips));
      }
      if (out.length) ch.onDispose(track(out));
      spend(buf);
      table.flush(); signs.flush();
    }
  },

  lateUpdate(_dt: number, ctx: Ctx) {
    guard('signs', () => { lettering?.tick(); labels?.update(_dt); });
    guard('chunks', () => pump(4));
    guard('far batches', () => far?.flush(false));
    if (facades) facades.ahead.way.clock += _dt;
    guard('facades', () => facades?.update(ctx.chunks.focus.x, ctx.chunks.focus.z, ctx.config.capture ? Infinity : 3));
    guard('balcony light', () => spill?.update(ctx.chunks.focus.x, ctx.chunks.focus.z, ctx.services.env?.night ?? 0, ctx.config.capture ? Infinity : 1));
    guard('light washes', () => followWashes(ctx.camera.position, ctx.services.env?.night ?? 0, (id) => state.hidden.has(id) || state.claimed.has(id) || state.covered.has(id)));
    guard('material', () => material?.update());
    guard('roofs', () => roofs?.update());
    const env = ctx.services.env;
    if (pendingLamps.size && env && !env.indoors) {
      for (const id of pendingLamps) { const l = state.lamps.get(id); if (l) try { l.off = shineSiteLights(l, env) ?? env.addLamp({ x: l.p[0], y: l.p[1], z: l.p[2] }, 0xffc890, 0.8, 9); } catch (err) { report('lamps', err); } }
      pendingLamps.clear();
    }
    guard('gallery light', () => wakeGalleries(_dt, ctx.chunks.focus.x, ctx.chunks.focus.z, env?.night ?? 0));
    guard('wall textures', () => updateWalls(_dt));
  },
});

let state: {
  covered: Set<string>;
  claimed: Set<string>; hidden: Set<string>; slices: Map<string, Set<Slice>>;
  cols: Map<string, { c: RAPIER.Collider; refs: number }>; lamps: Map<string, { p: P3; off?: () => void }>; table: StyleTable; shells: Shells;
};
