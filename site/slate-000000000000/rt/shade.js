//
// Switches (live through app.setOff): shadow, post, ao, ssr, gi, heavy.
// ?heavy=N evaluates lighting N times per fragment; with ?heavy given, app.shade.heavy changes N while running.
import { invert } from './math.js';
import { K } from './shade-calib.js';
import { Gpu } from './shade-gpu.js';
import { AT, BLOCK } from './shade-common.js';
import { Cascades } from './shade-csm.js';
import { buildEnv, streetMap } from './shade-env.js';
import { lightWGSL, BINDINGS } from './shade-light.js';
import { qfarFacade } from './shade-facade.js';
import { buildScreen } from './shade-screen.js';
import { buildPost } from './shade-post.js';
import { buildSMAA } from './shade-smaa.js';

export const FRAME_WGSL = /* wgsl */`
struct Frame { viewProj: mat4x4f, invViewProj: mat4x4f, view: mat4x4f, eye: vec4f, sun: vec4f, size: vec4f };
struct Mat { color: vec4f, pbr: vec3f, kind: u32, tex: vec4u, uv: vec2f, emis: u32, param: u32 };
struct Surf { pos: vec3f, n: vec3f, albedo: vec3f, alpha: f32, rough: f32, metal: f32, ao: f32, emis: vec3f, family: u32, param: u32, extra: u32, uv: vec2f };
struct View { viewProj: mat4x4f, eye: vec4f };
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<uniform> V: View;
`;

const HEAVY = typeof location !== 'undefined' && new URLSearchParams(location.search).has('heavy');
/** WGSL appended after FRAME_WGSL. Defines fn surface(s: Surf) -> Surf and fn light(s: Surf, px: vec2f) -> vec3f. */
export let SHADE_WGSL = lightWGSL(HEAVY);

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

async function inflate(res) {
  const b = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const n = b.length >> 1, o = new Uint16Array(n);
  for (let i = 0; i < n; i++) o[i] = (b[i] << 8) | b[n + i];
  return o;
}

/** Optional baked inputs: shade/shade.json beside the layers, and the style rows of a building layer. */
async function loadData(app) {
  const out = { meta: null, gi: null, sky: null, styles: null, street: null };
  const quiet = async (f) => { try { return await f(); } catch { return null; } };
  const file = app.world.shade ?? 'shade/shade.json', dir = file.slice(0, file.lastIndexOf('/') + 1);
  const L = (app.layers ?? []).find((l) => l.bldg?.styles && (l.bldg.styleRow ?? 32) === 32);
  await Promise.all([
    quiet(async () => {
      const m = (out.meta = await (await app.get(file)).json());
      [out.gi, out.sky, out.street] = await Promise.all([...[m.gi, m.sky].map((e) => (e ? quiet(async () => e.index ? (await import('./ultra/gi-wshade.js')).open(app, e) : inflate(await app.get(dir + e.file))) : null)),
        m.street ? quiet(async () => {
          const b = await createImageBitmap(await (await app.get(dir + m.street.file)).blob());
          const g = new OffscreenCanvas(1536, 768).getContext('2d', { willReadFrequently: true });
          g.drawImage(b, 0, 0, 1536, 768); b.close();
          return g.getImageData(0, 0, 1536, 768).data;
        }) : null]);
    }),
    L && quiet(async () => { out.styles = new Float32Array(await (await app.get(new URL(L.bldg.styles, L.dir).href)).arrayBuffer()); }),
  ]);
  return out;
}

export async function createShade(app) {
  if (globalThis.__engine?.includes('shade') && app.Q?.get('look') !== 'ultra') return (await import('./rs/shade.js')).createShade(app);
  const d = app.device, Q = app.Q ?? new URLSearchParams(), G = new Gpu(d);
  const early = Q.get('look') === 'ultra' ? loadData(app) : null;
  let lapAt = performance.now();
  const host = Q.get('look') === 'ultra' ? Promise.all([import('./ultra/host.js'), import('./ultra/yimport-apply.js')]) : null;
  const X = host ? await host.then(async ([H, Y]) => H.compose(app, FRAME_WGSL, await Y.apply(app, new Set(String(Q.get('off') ?? '').split(/[+.,\s]/)), app.on?.('qfar') === false ? lightWGSL(false) : qfarFacade(lightWGSL(false))), BINDINGS)) : null;
  if (X) {
    SHADE_WGSL = X.wgsl;
    X.targets?.watch(G);
    const pass = G.pass.bind(G), comp = G.compute.bind(G), ed = (l, c) => (X.passes[l] ? X.passes[l](c) : c);
    G.pass = (l, c, ...a) => pass(l, ed(l, c), ...a); G.compute = (l, c) => comp(l, ed(l, c));
  }
  app.instreet?.inner(G);
  X?.ctx.install?.(G, () => T, (l, c) => (X.passes[l] ? X.passes[l](c) : c));
  const sw = (k) => app.switch?.(k) ?? { on: app.on ? app.on(k) : true };
  const S = { shadow: sw('shadow'), post: sw('post'), ao: sw('ao'), ssr: sw('ssr'), gi: sw('gi'), heavy: HEAVY ? sw('heavy') : null };

  // Light levels. world.env carries what the game solved; the baked tables follow it.
  const E = app.world.env ?? {};
  let sun = Array.from(app.frame.sun ?? K.sun); const sl = Math.hypot(...sun) || 1; sun = sun.map((v) => v / sl);
  if (sun[1] < 0.12) { sun[1] = 0.12; const l = Math.hypot(...sun); sun = sun.map((v) => v / l); }
  const light = E.light ?? K.light, amb = E.ambient ?? K.ambient, fog = E.fog ?? K.fog;
  const ratio = (a, b) => a.map((v, i) => v / b[i]);
  const lightK = ratio(light, K.light), fogK = ratio(fog, K.fog);
  const L = {
    sun, fog, fogSun: K.fogSun.map((v, i) => v * fogK[i]), ambK: ratio(amb, K.ambient),
    disc: K.sunDisc.map((v, i) => v * lightK[i]), aureole: K.aureole.map((v, i) => v * lightK[i]),
    rayLen: 1.0 + 0.9 * smooth(0.6, 0.15, sun[1]),
  };
  // env.exposure is the game's legacy factor (about 0.9-1); the metered exposure of the grade is used instead.
  // A value well away from 1 is taken as a deliberate scale.
  const evScale = E.exposure > 0 && Math.abs(E.exposure - 1) > 0.15 ? E.exposure : 1;

  if (X) lapAt = app.lap?.('compose', lapAt);
  const data = await (early ?? loadData(app));
  if (X) lapAt = app.lap?.('shadeData', lapAt);
  const env = buildEnv(G, L);
  const U = new Float32Array(BLOCK), ubuf = G.uniform(BLOCK * 4);
  const set = (k, a, w = 0) => { U.set(a, AT[k]); U[AT[k] + 3] = w; };
  set('light', light, 1); set('amb', amb, 1);
  env.sh.forEach((c, i) => U.set(c, AT.sh + i * 4));

  let gi;
  if (data.gi?.attach) gi = data.gi.attach(G, U, AT);
  else if (data.gi) {
    const m = data.meta.gi;
    gi = G.upload('gi', m.w, m.h, 'rgba16float', data.gi, 5);
    U.set([m.x0, m.z0, 1 / (m.w * m.cell), 1 / (m.h * m.cell)], AT.gi); U.set([m.w, m.h, 1], AT.giSize);
  } else {
    gi = G.upload('gi', 1, 1, 'rgba16float', new Uint16Array(20), 5);
    U.set([0, 0, 1, 1], AT.gi); U.set([1, 1, 0], AT.giSize);
  }
  const pano = data.sky ? G.upload('pano', data.meta.sky.w, data.meta.sky.h, 'rgba16float', data.sky) : null;
  const rows = data.styles ? data.styles.length >> 5 : 0, lines = Math.max(1, Math.ceil(rows / 128));
  const table = new Float32Array(lines * 128 * 32); if (rows) table.set(data.styles.subarray(0, rows * 32));
  const styles = G.upload('styles', 1024, lines, 'rgba32float', table);
  U[AT.giSize + 3] = rows;

  if (X) for (const p of X.plugs) p.setup?.({ G, L, U, AT, env, light, amb });
  const csm = new Cascades(G, +(Q.get('shadowsize') ?? 2048), sun, U, AT.csm);
  const cmp = d.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
  const res = { shU: { buffer: ubuf }, shCsm: csm.tex.view, shCmp: cmp, shLin: G.lin, shRep: G.rep, shWrap: G.wrapU, shEnv: env.cube.view, shDfgT: env.dfg.view, shGi: gi.view, shAirT: env.air.view, shNoiseT: env.noise.view, shStreetT: streetMap(G, data.street).view, shStyleT: styles.view };
  const M = X?.pack?.(BINDINGS, res, SHADE_WGSL);
  if (M) SHADE_WGSL = M.wgsl;
  const kept = (l, more, V = M) => (V ? [...l, ...more].filter((e) => V.keep(e.binding)) : l);
  const shape = (V) => d.createBindGroupLayout({ label: 'shade', entries: kept([...BINDINGS.map(([, , e], binding) => ({ binding, visibility: 2, ...e })), ...(X?.extra ?? []).map((e) => ({ binding: e.at, visibility: 2, ...e.entry }))], M?.entry, V) });
  const layout = shape(M);
  const group = (over = {}, V = M, lay = layout) => d.createBindGroup({ layout: lay, entries: kept([...BINDINGS.map(([k], binding) => ({ binding, resource: over[k] ?? (X?.overrides[k] ?? res[k]) })), ...(X?.extra ?? []).map((e) => ({ binding: e.at, resource: e.resource instanceof GPUBuffer ? { buffer: e.resource } : e.resource }))], M?.res, V) });
  const none = G.tex('no-shadow', 1, 1, 'depth32float', { layers: 2, keep: true });

  const exposure = d.createBuffer({ size: 16, usage: 0x80 | 4 | 8 });
  const screen = buildScreen(G, L, { ubuf, env, csm: csm.tex, cmp, gi, pano, skyMeta: data.meta?.sky });
  const post = buildPost(G, ubuf, app.format, exposure);
  const smaa = buildSMAA(G, app.format);
  if (X) lapAt = app.lap?.('shadeBuild', lapAt);
  await G.ready();
  if (X) app.lap?.('shadePipes', lapAt);
  env.bake();
  M?.fill();

  let T = null, tick = 0, settle = 0, mid = false, cur = 0, wasShadow = false;
  const prev = new Float32Array(3), toWorld = new Float32Array(16), NONE = [];
  
  function resize(w, h) {
    G.release();
    const color = G.tex('color', w, h, 'rgba16float'), out = G.tex('lit', w, h, 'rgba16float'), depth = G.tex('depth', w, h, 'depth32float');
    const t = T = { color, out, depth, S: screen(w, h, color, depth, out), P: null, A: null };
    const make = () => { t.P = post(w, h, depth, [color, out]); t.A = smaa(w, h, t.P.ldr); };
    if (X?.targets) X.targets.post(t, make); else make();
    U.set([w, h, 1 / w, 1 / h], AT.size);
    api.colorView = color.view; api.depthView = depth.view; api.targetMB = G.total / 1e6;
  }

  function middle(enc, f) {
    mid = true;
    const tag = app.tag;
    if (cur === 0) { app.tag = 'sky'; G.run(enc, T.S.skyOnly); app.tag = tag; return; }
    if (U[AT.misc + 2]) { app.tag = 'ao'; for (const p of T.S.ao) G.run(enc, p); }
    if (U[AT.misc + 3]) { app.tag = 'ssr'; for (const p of T.S.ssr) G.run(enc, p); }
    app.tag = 'composite'; G.run(enc, T.S.mix); app.tag = tag;
    api.colorView = T.out.view;
  }

  const api = {
    layout, group: group(), shadowGroup: group({ shCsm: none.view }), targetMB: 0,
    // Receiver-side bias is in the filter; keep the raster bias small.
    shadowBias: { depthBias: 2, depthBiasSlopeScale: 1.0, depthBiasClamp: 0.0005 },
    colorView: null, depthView: null, clear: [...fog, 1],
    /** Lighting evaluations per fragment. Live when the page was opened with ?heavy. */
    heavy: Math.max(1, Math.round(+(Q.get('heavy') ?? 1)) || 1),
    /** 1 shows occlusion, 2 the surface tags, 3 reflections alone. */
    debug: +(Q.get('shadedebug') ?? 0),
    resize, middle,

    /** Shadow views to draw this frame: [{ index, viewProj, view, size, near, far, minCaster, texel }]. */
    begin(enc, f) {
      api.colorView = T.color.view; mid = false; tick++;
      const e = f.eye, jump = tick === 1 || Math.hypot(e[0] - prev[0], e[1] - prev[1], e[2] - prev[2]) > 20;
      prev.set(e);
      if (jump) settle = 0.3; else settle -= f.dt;
      const shadow = S.shadow.on, ao = S.ao.on || !!X, ssr = ao && S.ssr.on && !X?.drop.has('ssr');
      if (shadow && (!wasShadow || jump)) csm.dirty = true;
      wasShadow = shadow;
      const views = shadow ? csm.update(f) : NONE;
      cur = ao ? 1 : 0;
      U.set(f.view, AT.view); U.set(invert(f.view, toWorld), AT.toWorld);
      const P = f.proj;
      set('eye', e, 2 / (P[5] * f.height));
      set('sun', sun, f.car ? f.car[1] : 0);
      U.set([P[0], P[5], P[10], P[14]], AT.proj);
      U[AT.light + 3] = shadow ? 1 : 0; U[AT.amb + 3] = ao ? 1 : 0;
      U[AT.giSize + 2] = data.gi && S.gi.on && (data.gi.follow?.(e[0], e[2]) ?? true) ? 1 : 0;
      U.set([S.heavy?.on ? Math.max(1, api.heavy | 0) : 1, tick % 1024, ao ? 1 : 0, ssr ? 1 : 0], AT.misc);
      U.set([f.dt, settle > 0 || jump ? 1 : 0, Math.log2(evScale), api.debug], AT.post);
      d.queue.writeBuffer(ubuf, 0, U);
      return views;
    },

    end(enc, f, target) {
      if (!mid) middle(enc, f);
      const P = T.P.per[cur];
      app.tag = 'post';
      if (!S.post.on) { P.plain.desc.colorAttachments[0].view = target; G.run(enc, P.plain); return; }
      const c = enc.beginComputePass(cdesc);
      c.setPipeline(P.meterPipe); c.setBindGroup(0, P.meter); c.dispatchWorkgroups(1); c.end();
      for (const p of P.passes) G.run(enc, p);
      for (const p of T.A.pre) G.run(enc, p);
      T.A.last.desc.colorAttachments[0].view = target;
      G.run(enc, T.A.last);
    },

    stats: () => ({ cascades: csm.drawn / Math.max(1, tick), gi: !!data.gi, sky: !!pano, styles: rows, heavy: U[AT.misc], targetMB: api.targetMB }),
    /** [exposure in stops, metered level, correction] of the last frame. */
    async exposure() {
      const b = d.createBuffer({ size: 16, usage: 9 }), enc = d.createCommandEncoder();
      enc.copyBufferToBuffer(exposure, 0, b, 0, 16); d.queue.submit([enc.finish()]);
      await b.mapAsync(1); const r = Array.from(new Float32Array(b.getMappedRange())); b.destroy(); return r;
    },
  };
  const cdesc = { label: 'shade.meter' };
  if (M?.side) { const lay = shape(M.side); api.actors = { wgsl: M.side.wgsl, layout: lay, group: group({}, M.side, lay) }; }
  if (X) await X.attach(api, { G: G, ubuf, U, AT, env, csm, cmp, exposure, L, light, amb, targets: () => T }); else resize(app.frame.width, app.frame.height);
  app.shade = api;
  return api;
}
