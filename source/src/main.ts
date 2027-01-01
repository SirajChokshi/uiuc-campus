import { startBlackBox } from './core/blackbox/index.ts';
import { prepareSpans } from './modules/world/terrainfix/rail/stream-spans.ts';
import * as THREE from 'three/webgpu';
import { compressStats } from './core/slim/compress.ts';
import { attachEarly as attachCompression, earlyStats } from './core/hillclimb/start/stpeak-early.ts';
import { atlasStats, settleAtlases } from './core/hillclimb/load/ldrevisit-atlas.ts';
import { trimShaderModules } from './core/shader-modules.ts';
import { directMipmaps } from './core/hillclimb/mem/mipb.ts';
import { packShaderSources } from './core/hillclimb/sweep/sweep-heap-shaders.ts';
import { Assets } from './core/assets.ts';
import { initModules, PLAN } from './core/boot.ts';
import { adoptHomes } from './modules/homes/adopt.ts';
import { prepareGoneShops } from './modules/world/sites-biz-gone.ts';
import { applyGrounds } from './core/building-grounds.ts';
import { attachSheets } from './core/hillclimb/mem/tlabel.ts';
import { prepareShopPaving } from './modules/world/sites-biz-paving.ts';
import { prepareHeroWalks } from './modules/world/hero-walks.ts';
import { applyOverrides, type DistrictOverrides } from './core/overrides.ts';
import { Chunks } from './core/chunks.ts';
import { StillCuller as Culler } from './core/hillclimb/frame/cull-table.ts';
import { Events } from './core/events.ts';
import { quickBounds } from './core/hillclimb/scale/scflow-bounds.ts';
import { Geo } from './core/geo.ts';
import { GpuGuard, gpuError, wantsWebGPU } from './core/gpu.ts';
import type { FloorView } from './core/indoors.ts';
import { prepareCurbs } from './modules/world/sites-biz-curbs.ts';
import { prepareFills } from './modules/world/terrainfix/water/fills-prepare.ts';
import { spanCreekFragments } from './modules/world/creek/fix-deck-span.ts';
import { preparePipes } from './core/hillclimb/load/ldflow-pipes.ts';
import { Input } from './core/input.ts';
import { Interactions } from './core/interactions.ts';
import { paveBreezeways } from './modules/world/terrainfix/basefit/breezeways.ts';
import { Reach } from './core/reach.ts';
import { installDataCache } from './core/data-cache.ts';
import { assetUrl, loadWorld, makeRng } from './core/load.ts';
import { Loading, moduleLabel } from './core/loading.ts';
import { landCreekLamps } from './modules/world/creek/fix-wetlamps.ts';
import { prepareKams } from './modules/world/sites-biz-kams.ts';
import { prepareFuel } from './modules/world/fuel/prepare.ts';
import { prepareAprons } from './modules/world/terrainfix/ugrad/aprons-prepare.ts';
import { trackMatrices } from './core/matrices.ts';
import { lockClock } from './core/seamless/lock.ts';
import { guardInput } from './core/seamless/lock-input.ts';
import { padOnlyChanges } from './core/padded-uploads.ts';
import { attachTmaps } from './core/hillclimb/mem/tmaps.ts';
import { fitWaterSites } from './modules/world/terrainfix/water/sites.ts';
import { seatLevelled } from './modules/world/terrainfix/water/footing.ts';
import { clearDoorTree } from './modules/world/sites-door-tree.ts';
import { preparePlanters } from './modules/world/planters.ts';
import { clearCreekMouths } from './modules/world/creek/fix-deck-lamp.ts';
import { Perf } from './core/perf.ts';
import { Pipelines } from './core/pipelines.ts';
import { extendRailSpan } from './modules/world/creek/fix-railspan.ts';
import { Reclaim } from './core/reclaim.ts';
import { attachMemcap, watchMemory } from './core/memcap/attach.ts';
import { Recovery } from './core/module-recovery.ts';
import { HookRecovery } from './core/hook-recovery.ts';
import { attempt, Steps, Vitals } from './core/step-recovery.ts';
import { attachOutlook, veilOutdoors } from './core/outlook.ts';
import { ONCE_PER_FRAME, OncePerFrame } from './core/once-per-frame.ts';
import { advanceFrame, Physics } from './core/physics.ts';
import { chooseQuality, chosenQuality, learnedQuality, parseQuality, pixelRatio, probeDevice, rememberLower, resolutionFor } from './core/quality.ts';
import { withoutPeaceful } from './core/peaceful.ts';
import { reloadUrl, thisRelease, watchRelease, type ReleaseWatch } from './core/release.ts';
import { Resume } from './core/resume.ts';
import { placing } from './core/spawn-guard.ts';
import { createState, recordPosition, savedPosition } from './core/state.ts';
import { attachStartup } from './core/startup.ts';
import { playerWaitsWhen } from './core/signin.ts';
import { attachStream } from './core/stream.ts';
import { attachUltra, fillOf } from './core/ultra.ts';
import { prepareReturn } from './core/seamless/leave-ahead.ts';
import { attachStreetAnchor } from './core/seamless/leave-anchor.ts';
import { Submission } from './core/submission.ts';
import { attachFades, hookFades } from './core/popfade.ts';
import { covered, drawLoop } from './core/warmup.ts';
import type { Ctx, GameModule, Quality, Services } from './core/types.ts';
import { prepareUpwells } from './modules/world/terrainfix/water/upwells.ts';
import { prepareSites } from './modules/sitecampus/apply.ts';
import { settleSites } from './modules/world/terrainfix/ugrad/settled.ts';
import { fillHollows } from './modules/world/terrainfix/grade/hollows.ts';
import { seatGround } from './modules/world/terrainfix/grade/seat.ts';

const overrides = import.meta.glob<DistrictOverrides>('./districts/*/overrides.json', { eager: true, import: 'default' });
const found = import.meta.glob<{ default: GameModule }>('./modules/*/index.ts', { eager: true });

const OUTDOOR = new Set(['world', 'buildings', 'landmarks', 'heroes', 'nature', 'signage', 'vehicles', 'transit', 'streetlife']);

const params = new URLSearchParams(location.search);
const loading = new Loading();
const box = startBlackBox(params);
const gpu = new GpuGuard(params);
gpu.told = box;

function describe(e: unknown) {
  const stack = (e as Error)?.stack ?? '';
  return stack.includes((e as Error)?.message ?? '') && stack ? stack : `${e}\n${stack}`.trim();
}

async function boot() {
  const canvas = document.getElementById('viewport') as HTMLCanvasElement;
  withoutPeaceful(params);
  const capture = params.has('capture');
  if (!capture) watchMemory();
  const manual = params.get('perf') === 'manual';
  const perf = params.has('perf') ? new Perf() : null;

  installDataCache();
  const world = loadWorld(params.get('data') ?? 'data');
  world.catch(() => {});
  const physics = world.then((d) => Physics.create(d.terrain));
  physics.catch(() => {});
  await gpu.ready();
  const asked = parseQuality(params.get('q')) ?? (capture ? undefined : chosenQuality());
  const auto = !asked && !capture;
  const quality: Quality = gpu.quality(asked ?? (auto ? learnedQuality(chooseQuality(await probeDevice(wantsWebGPU(params)))) : 'high'));
  box?.quality(quality);
  const assets = new Assets(assetUrl('world/resources'), quality);
  const release = thisRelease(), attended = !capture && !perf;
  const library = params.has('noassets') ? null : assets.init({
    expected: !!release?.library,
    again: !attended ? undefined : async (e, round) => {
      if (!e.refused && !round) return loading.retry("Couldn't load campus", 'The buildings and places of campus did not download. Check your connection and try again.', 'Try again');
      await loading.retry("Couldn't load campus", 'The buildings and places of campus are unavailable right now. Reload the page to try again.', 'Reload');
      location.reload();
      await new Promise(() => {});
    },
  });
  library?.catch(() => {});

  const renderer = await gpu.create(canvas, quality !== 'low');
  box?.graphics(renderer, canvas);
  trimShaderModules(renderer);
  directMipmaps(renderer);
  const memcap = capture ? null : attachMemcap({ renderer, config: { quality, params } }, { covered, stepped: manual });
  packShaderSources(renderer);
  const early = library && !capture && !manual ? preparePipes(renderer, quality, assetUrl) : null;
  perf?.mark('renderer');
  const dyn = resolutionFor(quality, params, !capture && !manual);
  const resize = () => {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    renderer.setPixelRatio(pixelRatio(quality, w, h, devicePixelRatio, dyn?.apply()));
    renderer.setSize(w, h, false);
  };
  resize();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / Math.max(1, innerHeight), 0.1, 6000);
  addEventListener('resize', () => {
    resize();
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
  });
  trackMatrices(scene);
  quickBounds();

  await loading.set(0.04, 'Reading the map', true);
  const data = await world;
  if (!data.manifest.fixture && !params.has('raw')) applyOverrides(data, Object.values(overrides));
  await library;
  adoptHomes(data, (params.get('skip') ?? '').split(',').some((m) => m === 'homes' || m === 'buildings') ? null : assets.entries.values());
  settleSites(data, assets.entries.values(), params);
  fillHollows(data, assets.entries?.values(), params);
  prepareSites(data, assets.entries.values(), params);
  perf?.mark('data');
  spanCreekFragments(data, assets.entries?.values(), params);
  prepareGoneShops(data, assets.entries?.values(), params);
  preparePlanters(data, assets.entries?.values(), params);
  prepareShopPaving(data, assets.entries?.values(), params);
  paveBreezeways(data, assets.entries?.values(), params);
  extendRailSpan(data, assets.entries?.values(), params);
  prepareHeroWalks(data, assets.entries?.values(), params);
  const seed = Number(params.get('seed') ?? 1);
  fitWaterSites(data, assets.entries?.values(), params);
  prepareKams(data, assets.entries?.values(), params);
  prepareSpans(data, assets.entries?.values(), params);
  prepareFuel(data, assets.entries?.values(), params);
  landCreekLamps(data, assets.entries?.values(), params);
  prepareAprons(data, assets.entries?.values(), params);
  prepareUpwells(data, assets.entries?.values(), params);
  const state = createState(!capture && !params.has('fresh'));
  gpu.seed(state);
  state.position = savedPosition(state.position, data.manifest.bounds);
  clearDoorTree(data, assets.entries.values(), params);
  prepareFills(data, assets.entries?.values(), params);
  applyGrounds(data);
  clearCreekMouths(data, assets.entries?.values(), params);
  const errors: string[] = [];
  const report = (name: string, e: unknown) => { box?.fail('game', e, `${name}:`); errors.push(`${name}: ${describe(e)}`); console.error(`[${name}]`, e); };
  const ctx: Ctx = {
    scene, camera, renderer, canvas,
    ui: document.getElementById('ui')!,
    config: { quality, autoQuality: auto, params, capture, seed },
    data,
    assets,
    geo: new Geo(data),
    chunks: new Chunks(scene, data.manifest.bounds),
    physics: seatGround(await physics, data.terrain),
    input: new Input(canvas),
    events: new Events(capture ? undefined : report),
    interactions: new Interactions(),
    state,
    services: {} as Services,
    time: 0,
    render: () => renderer.render(scene, camera),
    asset: assetUrl,
    rng: (n) => makeRng(seed, n),
  };
  seatLevelled(ctx.physics, data.terrain);
  ctx.interactions.reach = new Reach(ctx.physics);
  guardInput(ctx);
  const startup = attachStartup(ctx);
  let booting = true;
  playerWaitsWhen(() => booting || covered() || !!ctx.services.homes?.busy);
  const compression = capture ? null : attachCompression(renderer, startup.done);
  padOnlyChanges(renderer);
  if (compression) attachSheets(renderer, startup.done);
  prepareCurbs(data, assets.entries?.values(), params);
  const stream = attachStream(ctx);
  if (compression) attachTmaps(renderer);
  const ultra = attachUltra(ctx), fill = () => fillOf(ctx);
  if (ultra) for (const e of ['player:teleport', 'interior:floor', 'interior:exit'] as const) ctx.events.on(e, () => ultra.governor.pause());
  attachStreetAnchor(ctx, stream);
  const culler = new Culler(scene, camera);
  renderer.drawingPipeline = culler;
  const submission = new Submission(renderer, scene);
  const fades = attachFades(ctx);
  ctx.chunks.onLive = (c) => culler.markOutdoor(c.group);
  culler.ground = (x, z) => ctx.geo.height(x, z);
  const rooms = () => (ctx.services as { interiors?: { inside: { room?: { id: string } | null } | null; floor?: FloorView | null } }).interiors;
  culler.floor = () => (rooms()?.inside ? rooms()!.floor : null);
  culler.room = () => rooms()?.inside?.room?.id;
  if (perf) { perf.mark('services'); perf.attach(ctx); ctx.chunks.perf = perf; }

  const list = (k: string) => new Set((params.get(k) ?? '').split(',').filter(Boolean)), use = list('with'), skip = list('skip');
  const modules = Object.values(found).map((m) => m.default).filter((m) => !skip.has(m.name) && (!m.optIn || use.has(m.name))).sort((a, b) => a.order - b.order);
  let loadingModule = '';
  scene.addEventListener('childadded', ({ child }) => { if (OUTDOOR.has(loadingModule || child.name.split(/[.:]/)[0])) culler.markOutdoor(child); });
  const recovery = new Recovery(report, !capture);

  let inited = 0;
  const shown = () => 0.08 + (0.62 * inited) / modules.length;
  await initModules(modules, async (m, waitFor) => {
    await loading.set(shown(), moduleLabel(m.name));
    const init = () => { loadingModule = m.name; try { return m.init(ctx, waitFor); } finally { loadingModule = ''; } };
    if (perf) {
      await perf.phase(m.name, `${m.name}.init`, init);
      if (m.update) m.update = perf.wrap(m.name, `${m.name}.update`, m.update.bind(m));
      if (m.lateUpdate) m.lateUpdate = perf.wrap(m.name, `${m.name}.lateUpdate`, m.lateUpdate.bind(m));
    } else await init();
    inited++;
    void loading.set(shown());
  }, PLAN);
  const at = params.get('at')?.split(',').map(Number), back = at ? null : state.position;
  const [sx, sz] = at ?? (back ? [back.x, back.z] : data.manifest.spawn.at);
  ctx.chunks.focus = { x: sx, z: sz };
  await loading.set(0.7, 'Waking up campus', true);
  for (const m of modules) if (m.start) { loadingModule = m.name; await (perf ? perf.phase(m.name, `${m.name}.start`, () => m.start!(ctx)) : m.start(ctx)); }
  loadingModule = '';
  await loading.set(0.75, 'Sprucing up the neighborhood', true);
  const s0 = performance.now();
  ctx.chunks.onProgress = (f) => loading.set(0.75 + 0.18 * f);
  if (!capture) ctx.chunks.opening = { headings: () => [ctx.services.player.yaw], half: Math.atan(Math.tan(Math.PI / 6) * camera.aspect) + 0.15 };
  if (at) await ctx.services.player.teleport(sx, sz, at[2], at[3]);
  else if (back && !state.interior) await placing(ctx, 'resume', sx, sz, () => ctx.services.player.teleport(sx, sz, back.yaw, back.y));
  const resume = new Resume(ctx, back);
  let tracked = 0;
  recordPosition(state, () => resume.now());
  await resume.restore();
  await ctx.chunks.settle(ctx.services.player.position.x, ctx.services.player.position.z);
  await gpu.attach(ctx);
  ctx.chunks.opening = null; ctx.chunks.onProgress = undefined;
  perf?.boot.set('core.settle', { calls: 1, total: 0, max: 0, wall: performance.now() - s0 });

  attachOutlook(ctx, modules); veilOutdoors(culler, scene, camera);
  const updates = modules.filter((m) => m.update), lates = modules.filter((m) => m.lateUpdate);
  const once = new OncePerFrame(), onceEarly = updates.map((m) => ONCE_PER_FRAME.update.has(m.name)), onceLate = lates.map((m) => ONCE_PER_FRAME.lateUpdate.has(m.name));

  let steps: Steps | null = null, vitals: Vitals | null = null;
  const run = (list: GameModule[], late: boolean, d: number, whole: number | null) => {
    const perFrame = late ? onceLate : onceEarly;
    for (let i = 0; i < list.length; i++) {
      const m = list[i], step = perFrame[i] ? whole : d;
      if (step === null || (recovery.resting && recovery.rests(m.name))) continue;
      try { if (late) m.lateUpdate!(step, ctx); else m.update!(step, ctx); vitals?.ok(m.name, late); } catch (e) { recovery.fail(m.name, e); vitals?.fail(m.name, late, e); }
      box?.lap.end(m.name, late ? '.lateUpdate' : '.update');
    }
  };

  const reclaim = new Reclaim(renderer, scene);
  const ageLock = lockClock(ctx, capture || manual);
  let now = 0, span = 0, here = ctx.services.player.position;
  const age = () => ageLock(now), reclaimTick = () => reclaim.tick(span), capFrame = () => memcap?.frame(now);
  const track = () => resume.track(), fadeStep = () => fades.step(span);
  const offer = () => { if (perf) perf.time('core', 'core.interactions', () => ctx.interactions.update(here, ctx.input)); else ctx.interactions.update(here, ctx.input); };
  const streamChunks = () => { if (perf) perf.time('core', 'core.chunks', () => ctx.chunks.update(here.x, here.z)); else ctx.chunks.update(here.x, here.z); };
  const beginInput = () => ctx.input.beginFrame?.(ctx.state.paused ? 0 : span);
  const tick = (dt: number, again = false) => {
    const t0 = perf ? performance.now() : 0;
    try { advance(dt, again); } finally { ctx.input.endFrame(); }
    box?.lap.end('core');
    perf?.endTick(performance.now() - t0);
  };
  const advance = (dt: number, again: boolean) => {
    box?.lap.mark();
    now = dt; span = Math.min(Math.max(dt, 0), 0.05);
    steps?.pass(span);
    attempt(steps, 'lock', age);
    attempt(steps, 'reclaim', reclaimTick);
    if (!again) attempt(steps, 'memcap', capFrame);
    recovery.pass(span);
    box?.lap.end('core');
    const d = ctx.state.paused ? 0 : span;
    vitals?.pass(d);
    const whole = once.slice(d, again);
    here = ctx.services.player.position;
    if (!ctx.state.paused) {
      ctx.time += d;
      if ((tracked -= d) <= 0) { tracked = 0.5; attempt(steps, 'resume', track); }
      attempt(steps, 'controls', beginInput);
      if (!attempt(steps, 'interactions', offer)) ctx.interactions.active = [];
      box?.lap.end('interactions');
      run(updates, false, d, whole);
      if (perf) perf.time('core', 'core.physics', () => ctx.physics.update(d));
      else ctx.physics.update(d);
      box?.lap.end('physics');
    }
    if (!again) {
      attempt(steps, 'chunks', streamChunks, vitals);
      box?.lap.end('chunks');
    }
    run(lates, true, d, whole);
    attempt(steps, 'fades', fadeStep);
    if (vitals?.lost) throw vitals.lost;
  };

  let frames = 0, calls = 0, triangles = 0;
  const unpaced = (renderer as unknown as { _renderObjectDirect?: unknown })._renderObjectDirect;
  const pipes = capture ? null : new Pipelines(renderer, scene, camera);
  prepareReturn(ctx, pipes);
  const render = pipes ? drawLoop(ctx.events, pipes, () => ctx.render()) : () => ctx.render();
  const openFades = hookFades(ctx, fades, unpaced);
  const sweep = () => reclaim.sweep();
  const frame = () => { attempt(steps, 'sweep', sweep); renderer.info.reset(); if (perf) perf.draw(render); else render(); fades.drawn(); frames++; calls = renderer.info.render.drawCalls; triangles = renderer.info.render.triangles; };
  const draw = () => gpu.draw(frame);
  dyn?.link(ctx.services.env, resize);
  renderer.info.autoReset = false;
  const game = {
    ctx, errors, perf, stream, ...(ultra && { ultra }), culler, submission, pipes, fades, reclaim, memcap, compression: compression && { stats: compressStats, early: earlyStats, settle: () => compression.settle(), atlases: { stats: atlasStats, settle: settleAtlases } }, dynres: dyn, release: null as ReleaseWatch | null, blackbox: box && { pending: () => box.pending(), markSent: (id: string) => box.markSent(id), incidents: () => box.incidents(), current: () => box.current() }, ready: true, fellBack: gpu.recovered,
    get frames() { return frames; },
    step(n = 1, dt = 1 / 30, render = true) { for (let i = 0; i < n; i++) advanceFrame(dt, tick, ctx.physics.live && !ctx.state.paused); if (render) draw(); },
    stats: () => ({ calls, triangles, backend: gpu.watching ? 'webgpu' : 'webgl2', quality, resolution: [canvas.width, canvas.height] }),
  };
  await loading.set(0.95, 'Turning on the lights', true);
  if (gpu.leaving) return;
  gpu.beforeReload = (url) => {
    ctx.state.save();
    const p = ctx.services.player;
    const kept = !capture && !params.has('fresh');
    if (kept) url.searchParams.delete('at');
    if (!kept && !capture && !manual && frames > 1) url.searchParams.set('at', `${p.position.x.toFixed(1)},${p.position.z.toFixed(1)},${p.yaw.toFixed(2)}`);
  };
  box?.attach({ ctx, memcap, pipes, calls: () => calls });
  ctx.events.emit('game:ready', {});

  if (capture) ctx.chunks.budgetMs = 1e9;
  if (manual) renderer.frameAutoUpdate = false;
  early?.stop();
  if (pipes) { tick(1 / 30); await pipes.warm(draw); } else game.step();
  perf?.ready();
  early?.finish();
  openFades();
  if (!gpu.leaving) (window as unknown as { game: typeof game }).game = game;
  loading.done(!capture && !manual);
  if (release && attended) game.release = watchRelease(release, () => {
    let kept = !params.has('fresh');
    try { ctx.state.save(); } catch { kept = false; }
    return reloadUrl(location.href, kept, ctx.state.position);
  });
  booting = false;
  memcap?.ready();
  setTimeout(() => startup.finish(), 250);
  if (capture || manual || gpu.leaving) return;

  perf?.overlay();
  ctx.physics.live = true;
  ctx.physics.recovery = new HookRecovery(report);
  let last = performance.now(), learned = !auto || gpu.fallen;
  box?.live();
  const live = gpu.guard(tick, report);
  if (live !== tick) { steps = new Steps(report); vitals = new Vitals(); }
  renderer.setAnimationLoop((now: number) => {
    const ms = now - last, t = performance.now();
    box?.begin(t);
    advanceFrame(ms / 1000, live, !ctx.state.paused);
    last = now;
    box?.lap.mark();
    draw();
    box?.lap.end('draw');
    if (dyn && !ctx.state.paused && dyn.frame(ms, performance.now() - t)) resize();
    if (ultra && !ctx.state.paused) ultra.frame(ms, fill, ctx.services.player.position, ctx.chunks.settling);
    if (dyn && !learned && dyn.starved > 20) { learned = true; rememberLower(quality); }
    box?.lap.end('core');
    box?.end();
  });
}

boot().catch((e) => {
  box?.fail('game', e, 'boot:');
  console.error(e);
  if (gpu.leaving || (gpuError(e) && gpu.fallback(`startup failed: ${e}`))) return;
  (window as unknown as { game: unknown }).game = { ready: false, errors: [describe(e)] };
  loading.fail(`Failed to start: ${e?.message ?? e}`);
  gpu.explain();
});
