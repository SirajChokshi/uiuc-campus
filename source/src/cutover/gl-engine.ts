import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../core/types.ts';
import { cullLikeGame } from '../modules/render/slim.ts';
import { cut, type Any } from './api.ts';
import { extensions, FLAG, glState, SLOT_NAMES, type GlConfig, type GlCore, type GlDraw, type GlEngine, type GlLight, type GlShade, type GlSubmit, type GlView, type N } from './gl-api.ts';
import { defaultSubmit, makeKit } from './gl-draw.ts';
import { cullJoined, prepareJoined } from './gl-join.ts';
import { familyOf, Materials } from './gl-mat.ts';
import { Groups } from './gl-pack.ts';
import { buildMaterial, groupsOf, inputsOf, plainShade } from './gl-shade.ts';
import { carveOf, Store } from './gl-store.ts';
import { codecFor, planArrays, Textures, type Encoder, type Wanted } from './gl-tex.ts';
import { watchPrograms } from './gl-units.ts';
import { thin, type Handover, type Thin } from './gl-thin.ts';
import { joinHiding, sideTable } from './hide.ts';
import { passingView } from './stall-view.ts';

const T: N = TSL;
const PATIENCE = 50000;

type Preset = Pick<GlConfig, 'lod' | 'minPx' | 'far' | 'geoMB' | 'texMB' | 'texEdge' | 'aniso'>;
export const PRESETS: Record<string, Preset> = {
  low: { lod: 3.5, minPx: 4, far: 0, geoMB: 170, texMB: 80, texEdge: 256, aniso: 2 },
  medium: { lod: 2.75, minPx: 3, far: 0, geoMB: 220, texMB: 140, texEdge: 512, aniso: 4 },
  high: { lod: 2.25, minPx: 2, far: 0, geoMB: 260, texMB: 220, texEdge: 1024, aniso: 8 },
  ultra: { lod: 1.5, minPx: 1.5, far: 0, geoMB: 340, texMB: 300, texEdge: 1024, aniso: 8 },
};
const THIN: Record<string, Thin> = {
  low: { models: 1000, heroes: 0.6, facades: true },
  medium: { models: 4000, heroes: 0.7, facades: false },
  high: { models: 20000, heroes: 0.8, facades: false },
  ultra: { models: 0, heroes: 1, facades: false },
};
const PACKING = 1.25;

export function configFor(ctx: Ctx, Q: URLSearchParams): GlConfig {
  const tier = ctx.config.quality;
  const cfg: GlConfig = { tier, ...(PRESETS[tier] ?? PRESETS.high), texTop: tier === 'low' ? 512 : 1024, slots: [true, false, false, true], shadows: !!ctx.renderer.shadowMap?.enabled, drop: [], loader: {}, more: { thin: { ...(THIN[tier] ?? THIN.high) } } };
  for (const e of extensions) e.config?.(cfg, ctx);
  for (const k of ['lod', 'minPx', 'far', 'geoMB', 'texMB', 'texEdge', 'texTop', 'aniso'] as const) if (Q.has(`gl.${k}`)) cfg[k] = +Q.get(`gl.${k}`)!;
  if (Q.has('gl.shadows')) cfg.shadows = Q.get('gl.shadows') !== '0';
  if (Q.get('gl.thin') === '0') cfg.more.thin = { ...THIN.ultra };
  if (Q.has('gl.bake')) cfg.more.bakeTris = +Q.get('gl.bake')!;
  return cfg;
}

const names = (s: string | null) => (s ?? '').split(/[+.,\s]/).filter(Boolean);

export function reachAt(L: Any, c: Any, lod: number): number {
  const r = c.reach ?? 400;
  if (!(lod > 1) || r >= 6000) return r;
  const slack = L.ground && c.tier !== 'detail' ? Math.min(r * 0.4, 1.5 * (c.size ?? 128)) : 0;
  return Math.min(r, slack + ((r - slack) / lod) * 1.1 + 8);
}

function trim(layers: Any[], cfg: GlConfig, shade: GlShade, planned: boolean) {
  const counts: Wanted[] = [], seen = new Set<string>();
  for (const L of layers) {
    const used = new Map<number, boolean>(), keep = new Map<number, number>();
    for (const [local, m] of ((L.materials ?? []) as Any[]).entries()) {
      if (!m.tex) continue;
      let want = 0;
      if (shade.classify) {
        const kind: Any = { variant: 0, casts: !((m.flags ?? 0) & FLAG.noCast), pad: 0 };
        shade.classify({ id: -1, layer: L.name, local, src: m, family: familyOf(m.family), flags: m.flags ?? 0, param: (m.param ?? 0) >>> 0, color: m.color ?? [1, 1, 1, 1], rough: m.rough ?? 0.8, metal: m.metal ?? 0, cutoff: m.cutoff ?? 0.5, emissive: m.emissive ?? [0, 0, 0], uv: m.uv ?? [1, 1], tex: [-1, -1, -1, -1], wants: [false, false, false, false], kind }, kind);
        want = Math.min(cfg.texTop, kind.texEdge ?? 0);
      }
      m.tex = { ...m.tex };
      SLOT_NAMES.forEach((k, i) => {
        const t = m.tex[k];
        if (t === undefined || t === null || t < 0) return;
        if (!(shade.wants ? shade.wants(m, i, L) : cfg.slots[i])) { delete m.tex[k]; return; }
        const T0 = L.textures?.[t];
        if (!T0) return;
        if (!used.has(t)) used.set(t, /^(normal|orm|data|linear)$/.test(T0.kind) ? false : /^(colou?r|srgb|albedo|basecolor|emissive)$/.test(T0.kind) || i === 0 || i === 3);
        if (want > cfg.texEdge) keep.set(t, Math.max(keep.get(t) ?? 0, want));
      });
    }
    ((L.textures ?? []) as Any[]).forEach((t, i) => {
      const cap = keep.get(i) ?? cfg.texEdge;
      if (t.w > cap || t.h > cap) { const s = cap / Math.max(t.w, t.h); t.w = Math.round(t.w * s); t.h = Math.round(t.h * s); }
    });
    for (const [t, srgb] of used) {
      const T0 = L.textures[t], k = T0.lib ? `lib:${T0.lib.join(':')}:${T0.len}` : `${T0.src?.startsWith('/') ? '' : L.name}/${T0.src}:${T0.off}`;
      if (!seen.has(k)) { seen.add(k); counts.push({ edge: Math.max(T0.w ?? 256, T0.h ?? 256), srgb, keep: keep.has(t) }); }
    }
    for (const c of (L.cells ?? []) as Any[]) {
      if (c.tex) c.tex = c.tex.filter((t: number) => used.has(t));
      if (!cfg.shadows && c.tier === 'shadow') c.len = 0;
      if (cfg.lod > 1 && !planned) c.reach = reachAt(L, c, cfg.lod);
    }
  }
  return counts;
}

export async function openGl(ctx: Ctx, at: { x: number; z: number }): Promise<GlEngine> {
  const undo: (() => void)[] = [];
  try { return await open(ctx, at, undo); } catch (e) {
    for (const f of undo.reverse()) try { f(); } catch {   }
    throw e;
  }
}

async function open(ctx: Ctx, at: { x: number; z: number }, undo: (() => void)[]): Promise<GlEngine> {
  const t0 = performance.now();
  const errors: string[] = (cut.notes.errors ??= []);
  const fail = (e: unknown) => { if (errors.length < 100) errors.push(`gl: ${(e as Error)?.message ?? e}`); console.error('[gl]', e); };
  const url = (p: string) => new URL(ctx.asset(`slate/${p}`), location.href).href;
  const base = url('data/');
  const get = async (p: string) => { const r = await fetch(new URL(p, base)); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; };
  const module = (p: string) => import(  url(`rt/${p}`));
  const Q = new URLSearchParams(ctx.config.params.get('eng') ?? '');
  const cfg = configFor(ctx, Q);
  for (const [k, v] of Object.entries(cfg.loader)) if (!Q.has(k)) Q.set(k, v);
  Q.set('tex', 'rgba'); Q.set('geopack', '0'); Q.set('enc', 'cpu'); Q.set('halftex', '0');
  const askedGeo = Q.has('roamgeo');
  if (!askedGeo) Q.set('roamgeo', String(cfg.geoMB));
  const asked = Q.has('roamtex');
  if (!asked) Q.set('roamtex', String(cfg.texMB));

  const [world, load, roam, H] = await Promise.all([(await get('world.json')).json(), module('load.js'), module('roam.js'), module('hide.js')]);
  const drop = new Set<string>([...(world.ultra?.drop ?? []), ...cfg.drop, ...names(Q.get('drop'))]);
  world.layers = [...new Set<string>([...(world.layers ?? []), ...(world.ultra?.layers ?? []), ...names(Q.get('add'))])].filter((n) => !drop.has(n));
  if (world.ultra?.sun) world.sun = world.ultra.sun;
  if (world.ultra?.env) world.env = { ...world.env, ...world.ultra.env };
  const district = roam.districtOf(world);
  if (district) world.district = district;
  const layers: Any[] = await Promise.all(world.layers.map(async (n: string) => ({ ...(await (await get(`${n}/layer.json`)).json()), name: n, dir: new URL(`${n}/`, base).href })));
  if (!district && !layers.some((L) => L.cells?.some((c: Any) => c.objects || c.iobjects))) {
    const side = await sideTable(ctx);
    for (const L of layers) { const S = side?.[L.name]; if (S && S.cells === L.cells?.length) for (const [i, t] of Object.entries(S.table)) Object.assign(L.cells[+i], t); }
  }

  const canvas = ctx.canvas, cam = ctx.camera as THREE.PerspectiveCamera;
  const y0 = ctx.geo?.height?.(at.x, at.z) ?? district?.ground ?? 0, yaw = district?.start?.[2] ?? 0;
  const F: Any = { t: 0, dt: 0, n: 0, width: canvas.width || 1280, height: canvas.height || 720, fov: ((world.fov ?? 60) * Math.PI) / 180, near: 0.1, far: 6000,
    eye: Float32Array.of(at.x, y0 + 2.5, at.z), car: Float32Array.of(at.x, y0, at.z, yaw), view: new Float32Array(16), proj: new Float32Array(16), viewProj: new Float32Array(16),
    sun: Float32Array.from(world.sun ?? [0.4, 0.7, 0.5]), u: { eye: T.uniform(new THREE.Vector3(at.x, y0 + 2.5, at.z)).setGroup(T.renderGroup), time: T.uniform(0).setGroup(T.renderGroup) } };
  const M4 = new THREE.Matrix4(), fr = new THREE.Frustum();
  {
    const c0 = new THREE.PerspectiveCamera(world.fov ?? 60, F.width / F.height, 0.1, 6000);
    c0.position.set(F.eye[0], F.eye[1], F.eye[2]); c0.rotation.y = yaw; c0.updateMatrixWorld();
    F.view.set(c0.matrixWorldInverse.elements); F.proj.set(c0.projectionMatrix.elements);
  }
  const off = new Set(names(Q.get('off')));
  const app: Any = { world, layers, base, get, Q, off, frame: F, errors, fail, embedded: true, services: {}, timing: { load: 0, draw: 0 }, on: (k: string) => !off.has(k), lib: (globalThis as Any).__slateLib };
  if (world.moved) app.moved = { url: new URL(world.moved.file, base).href, at: world.moved.at };
  H.hiding(app);

  const root = new THREE.Group(); root.name = 'gl.scenery'; root.matrixAutoUpdate = false;
  const inner = new THREE.Group(); inner.name = 'gl.meshes'; inner.matrixAutoUpdate = false; root.add(inner);
  const renderer = ctx.renderer as THREE.WebGPURenderer;
  const gl = { ctx, config: cfg, query: Q, renderer, gl: (renderer as Any).backend.gl, root, meshes: inner, world, layers, app, get, module, frame: F, shared: {}, fail } as unknown as GlCore;
  undo.push(() => { for (const e of extensions) e.dispose?.(gl); });
  const roaming = Q.get('roam') !== '0' && (!!district || Q.has('roam'));
  const planned = roaming && !!load.GL_LOAD;
  for (const e of extensions) await prepareJoined(e, gl, planned);

  let shade: GlShade | null = null, light: GlLight = {};
  for (const e of extensions) { if (e.shade) shade = await e.shade(gl); if (e.light) light = await e.light(gl); }
  shade ??= plainShade(gl);
  shade.layers?.(layers);
  const before = layers.flatMap((L) => ((L.materials ?? []) as Any[]).map((m) => m.tex));
  const codec = planned ? codecFor(gl.gl, Q.get('gl.codec') ?? cfg.more.codec) : 'rgba';
  let encode: Encoder | null = null;
  if (codec === 'bc7') { const X = await module('load-tex.js'); if (X.canEncode()) encode = (d, s, srgb) => X.encodeBC7(d, s, s, !srgb); }
  else if (codec !== 'rgba') { const X = await module('gl-blocks.js'); encode = (d, s) => X.encodeBlocks(codec, d, s, new Uint8Array(Math.max(1, s >> 2) ** 2 * 16)); }
  const opened = planned && cfg.more.thin ? thin(layers, { ...THIN.ultra, ...cfg.more.thin }, cfg.lod) : new Map<Any, Handover>();
  const counts = trim(layers, cfg, shade, planned);
  const openCells = new Map<number, Handover>(), openModels = new Set<number>();
  { let ci = 0, mi = 0; for (const L of layers) { for (const c of L.cells ?? []) if (c.len > 0) { const h = opened.get(c); if (h) openCells.set(ci, h); ci++; } for (const m of L.models ?? []) { if (m.levels?.[0]?.thin) openModels.add(mi); mi++; } } }
  const tex = new Textures(renderer, cfg.more.arrays ?? planArrays(counts, cfg.texMB * 1e6, cfg.texEdge, Math.min(2048, gl.gl.getParameter(gl.gl.MAX_ARRAY_TEXTURE_LAYERS)), !!encode), cfg.aniso, cfg.more.ownTextures ?? 16, encode ? codec : 'rgba', encode);
  undo.push(() => tex.dispose());
  gl.textures = tex;
  const mats = new Materials(layers, shade, before, gl.gl.getParameter(gl.gl.MAX_TEXTURE_SIZE), { shade: shade.side ?? 0, light: light.side ?? 0 }, renderer);
  undo.push(() => mats.texture.dispose());
  gl.materials = mats.list; gl.table = mats;
  gl.bases = Object.fromEntries(layers.map((L, i) => [L.name, mats.bases[i]]));
  shade.open?.(); mats.flush();

  const layerAt = (b: number) => { let i = mats.bases.length - 1; while (i > 0 && mats.bases[i] > b) i--; return layers[i]?.name ?? ''; };
  const store = new Store(mats.list, layerAt, shade, { lod: cfg.lod, shadows: cfg.shadows });
  gl.store = store;
  const cascades = () => (ctx.services.env as Any)?.sun?.cascades;
  let stale = false, streamed = false, fresh = 0;
  const redraw = (lo: number[], hi: number[]) => { if (light.changed) light.changed(lo, hi); else stale = true; };
  const hide = Q.get('hide') === '0' ? null : store.hiding(H, app, { eye: () => F.eye, redraw });

  const programs = watchPrograms(renderer, fail);
  undo.push(programs.stop);
  const made = new Map<string, THREE.Material>();
  gl.material = (d: GlDraw) => {
    const k = `${d.pass}|${d.variant}|${d.instanced}|${!!d.packed}`;
    let m = made.get(k);
    if (!m) made.set(k, (m = buildMaterial(gl, d, shade!, light)));
    return m;
  };
  gl.rebuild = () => {
    const old = [...made.values()]; made.clear();
    for (const o of inner.children as THREE.Mesh[]) if (o.userData.glDraw) o.material = gl.material(o.userData.glDraw);
    old.forEach((m) => m.dispose());
  };
  gl.inputs = (d) => inputsOf(gl, d);
  if (Q.get('gl.pack') !== '0' && (!shade.material || shade.packed)) {
    const G = new Groups(renderer, (cfg.geoMB * 1e6) / 800);
    groupsOf.set(gl, G); undo.push(() => G.dispose());
  }
  gl.kit = makeKit(gl, inner);
  let submit: GlSubmit | null = null, plain = false;
  for (const e of extensions) if (e.cull) submit = cullJoined(e, gl, () => { plain = true; return defaultSubmit(gl); });
  gl.submit = store.submit = submit ?? defaultSubmit(gl);
  undo.push(() => { gl.submit.dispose(); for (const m of made.values()) m.dispose(); });

  const tune = { lod: cfg.lod, mipBias: 0 };
  let dead = false;
  const stats = () => {
    const s = gl.submit.stats();
    return { ...s, ...programs.stats, mainTris: s.tris, shadowTris: s.shadowTris ?? 0, tris: s.tris + (s.shadowTris ?? 0), geoMB: s.geoMB ?? Math.round(store.bytes / 1e6), geoUsedMB: Math.round(store.bytes / 1e6),
      texMB: Math.round(tex.bytes / 1e6), codec: tex.codec, texUsedMB: Math.round(tex.used / 1e6), textures: tex.count, texRefused: tex.refused, texSlots: 64, pieces: store.pieces.size, materials: made.size };
  };
  roam.openRoam(app);
  if (app.roam) {
    if (roam.BASE) app.roam.base = cfg.lod;
    if (planned) {
      app.preset = { name: cfg.tier, lod: cfg.lod, load: { tex: 3, atlas: 3, most: cfg.lod * 1.8 } };
      app.glLoad = { codec: encode && codec !== 'bc7' ? codec : '' };
    }
    if (encode) Q.set('tex', 'bc7');
    if (!askedGeo && groupsOf.has(gl)) app.roam.geo *= cfg.more.packing ?? (submit && !plain && !gl.shared.glCullKit ? 1 : PACKING);
    app.roam.arenas[3] = Math.max(app.roam.arenas[3], 1 << 20);
    if (!asked) app.roam.tex = tex.planned;
    app.roam.pool = tex.pool(app.roam.tex);
  }
  app.renderer = {
    shade: { engine: { tune, config: {} } }, hide, blocks: !!encode,
    addPiece: (p: Any, o: Any) => { if (dead) return -1; streamed = true; o.open = openCells.get(o.cell) ?? null; return store.addPiece(p, o); },
    addModel: (p: Any, o: Any) => { if (dead) return -1; if (openModels.has(o.model) && !(o.near > 0)) o.open = true; return store.addModel(p, o); },
    dropPiece: (id: number) => { if (dead) return; streamed = true; store.drop(id); },
    setMaterials: (row: number, b: Uint8Array) => { if (!dead) mats.update(row, b, (t) => tex.ref(t)); },
    textureSlot: (cls: number) => (dead ? -1 : tex.slot(cls)),
    uploadTexture: (cls: number, s: number, d: Any) => !dead && tex.upload(cls, s, d),
    dropTexture: (cls: number, s: number) => { if (!dead) tex.drop(cls, s); },
    stats,
  };
  app.loader = await load.createLoader(app);
  const stop = () => { dead = true; if (app.loader.close) app.loader.close(); else app.loader.switches?.stream?.(false); };
  undo.push(stop);
  await app.loader.ready(F);
  app.loadMs = performance.now() - t0;

  const pose = () => {
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    F.eye[0] = e[12]; F.eye[1] = e[13]; F.eye[2] = e[14];
    F.view.set(cam.matrixWorldInverse.elements); F.proj.set(cam.projectionMatrix.elements);
    F.viewProj.set(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements);
    F.fov = (cam.getEffectiveFOV() * Math.PI) / 180; F.near = cam.near; F.far = cam.far;
    const p: Any = ctx.services.player;
    if (p?.position) F.car.set([p.position.x, p.position.y, p.position.z, p.vehicle?.yaw ?? p.yaw ?? 0]);
    if (app.roam) app.roam.anchored = !!p?.position;
  };

  const view: GlView = { kind: 'main', index: -1, camera: cam, planes: new Float32Array(24), eye: F.eye, lod: 1, minK: 0, minRadius: 0, far: 0, carve: null };
  let own: { minRadius?: number; lod?: number } | null = null;
  const prepare = (c: THREE.Camera, shadow: boolean) => {
    if (c === cam && !shadow) { const m = cam.matrixWorld.elements; F.eye[0] = m[12]; F.eye[1] = m[13]; F.eye[2] = m[14]; }
    fr.setFromProjectionMatrix(M4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, (c as Any).reversedDepth);
    fr.planes.forEach((p, i) => { view.planes[i * 4] = p.normal.x; view.planes[i * 4 + 1] = p.normal.y; view.planes[i * 4 + 2] = p.normal.z; view.planes[i * 4 + 3] = p.constant; });
    view.kind = shadow ? 'shadow' : c === cam ? 'main' : 'other'; view.camera = c;
    view.index = shadow ? cascades()?.cams?.indexOf(c) ?? -1 : -1;
    view.lod = tune.lod; view.far = cfg.far; view.minRadius = 0;
    view.minK = cfg.minPx > 0 ? cfg.minPx / (F.proj[5] * F.height) : 0;
    view.carve = shadow ? null : store.carved;
    if (own) { view.minRadius = own.minRadius ?? 0; view.lod = own.lod ?? tune.lod; inner.visible = true; gl.submit.prepare(view); return; }
    if (shadow) {
      const o = c as THREE.OrthographicCamera;
      if (o.isOrthographicCamera) view.minRadius = ((o.right - o.left) / (cascades()?.mapSize?.x || 2048)) * 1.5;
      if (!cfg.shadows || light.gameShadows === false || light.shadowView?.(view) === false) { inner.visible = false; return; }
    }
    inner.visible = true;
    mats.flush();
    gl.submit.prepare(view);
  };
  gl.casters = (c, draw, o = {}) => {
    if (dead) return;
    own = o;
    try {
      c.updateMatrixWorld(); mats.flush(); prepare(c, true);
      draw();
    } finally { own = null; if (root.visible) prepare(cam, false); }
  };
  gl.carve = (v) => { store.carved = v ? carveOf(v) : null; store.version++; };
  app.carve = { get on() { return !!store.carved; }, ready: true, error: '', prepare() {}, set: gl.carve };

  let broken = 0, owed = 0, settling: Promise<void> | null = null, posed = false;
  const guard = (f: () => void) => {
    try { f(); } catch (e) {
      if (broken++ >= 3) return;
      fail(e);
      let up = false; for (const x of extensions) if (x.failed?.(ctx, e, 'frame')) up = true;
      if (up) throw e;
    }
  };
  const scene: Any = ctx.scene, was = scene.onBeforeRender;
  const hook = function (this: Any, r: Any, s: Any, c: THREE.Camera, ...rest: Any[]) {
    was.call(this, r, s, c, ...rest);
    if (!dead && c) if (root.visible) guard(() => prepare(c, !!own || !!scene.overrideMaterial?.isShadowPassMaterial));
  };
  scene.onBeforeRender = hook;
  ctx.scene.add(root);
  const pipe = (renderer as Any).drawingPipeline;
  if (pipe && !pipe.gllight) { cullLikeGame(renderer, ctx.scene); pipe.gllight = true; }

  const passing = passingView();
  let joined: ReturnType<typeof joinHiding> | null = null;
  const engine: GlEngine = {
    app, gl,
    follow(dt) {
      if (dead) return;
      guard(() => {
        const a = performance.now();
        pose(); app.loader.passing?.(passing(ctx.services.player, ctx.time));
        if (dt > 0) { F.t += dt; owed += dt; }
        if (!settling) app.loader.update(F);
        app.timing.load = performance.now() - a;
      });
    },
    async settle(x, z) {
      if (dead) return;
      if (posed) guard(pose);
      const f = { ...F, eye: F.eye.slice(), car: F.car.slice() };
      const ref = app.roam?.anchored ? f.car : f.eye;
      if (Math.hypot(ref[0] - x, ref[2] - z) > 20) {
        f.car[0] = f.eye[0] = x; f.car[2] = f.eye[2] = z;
        f.car[1] = ctx.geo?.height?.(x, z) ?? f.car[1]; f.eye[1] = f.car[1] + 2.5;
        if (app.roam) app.roam.cut = true;
      }
      let t = 0;
      const own = app.loader.ready(f), mine = app.loader.settleId;
      const job: Promise<void> = (settling = Promise.race([own, new Promise<void>((ok) => { t = window.setTimeout(() => { console.warn('[gl] settling timed out'); app.loader?.leave?.(mine); ok(); }, PATIENCE); })])
        .catch(fail).finally(() => { clearTimeout(t); if (settling === job) settling = null; }));
      await job;
      stale = true;
    },
    pending: () => (dead ? 0 : app.loader.pending()),
    resize(w, h) { F.width = Math.max(1, w); F.height = Math.max(1, h); },
    draw() {
      if (dead) return;
      guard(() => {
        const a = performance.now();
        pose(); posed = true;
        joined?.frame();
        F.dt = owed; owed = 0; F.n++;
        F.u.eye.value.set(F.eye[0], F.eye[1], F.eye[2]); F.u.time.value = F.t;
        for (const e of extensions) e.frame?.(gl);
        mats.flush();
        if (stale || (streamed && a - fresh > 500)) { stale = streamed = false; fresh = a; const c = cascades(); if (c) c.dirty = true; }
        if (root.visible) prepare(cam, false);
        app.timing.draw = performance.now() - a;
      });
    },
    hiding: hide,
    hide: (k, on = true) => hide?.hide(k, on) ?? false,
    carry: (k, from) => joined?.carriers.take(k, from) ?? null,
    hideBox: (id, box) => guard(() => hide?.box(id, box)),
    move: (k, m) => hide?.move(k, m) ?? false,
    stats() {
      const R = stats(), L = app.loader.stats();
      return { backend: 'webgl2', draws: R.draws, tris: R.tris, mainTris: R.mainTris, shadowTris: R.shadowTris, gpuMs: 0, width: F.width, height: F.height,
        cpuMs: app.timing.draw + app.timing.load, loadMs: Math.round(app.loadMs), lateCells: L.lateCells, residentCells: L.residentCells, pending: engine.pending(),
        workerBytes: Math.round(L.fetchedMB * 1e6), workerRequests: L.requests, gpuMB: R.geoMB + R.texMB, texMB: R.texMB, geoMB: R.geoMB, targetMB: 0, errors: errors.length, render: R, load: L };
    },
    dispose() {
      if (dead) return;
      dead = true;
      for (const e of extensions) e.dispose?.(gl);
      if (scene.onBeforeRender === hook) scene.onBeforeRender = was;
      programs.stop();
      gl.submit.dispose(); root.removeFromParent();
      for (const m of made.values()) m.dispose();
      tex.dispose(); mats.texture.dispose();
      groupsOf.get(gl)?.dispose();
      stop();
      if (glState.engine === engine) { glState.engine = null; delete (globalThis as Any).__gl; }
    },
  };
  if (hide) { joined = joinHiding(ctx, engine); }
  glState.engine = engine;
  (globalThis as Any).__gl = engine;
  undo.length = 0; undo.push(() => engine.dispose());
  for (const e of extensions) await e.ready?.(gl, engine);
  return engine;
}
