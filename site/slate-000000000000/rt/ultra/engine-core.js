// Opt-in scenery features of the ultra path. The renderer calls into this only when shade.engine exists.
import { FAMILY } from '../format.js';
import { wscreenSway } from '../gc/wscreen-sway.js';
import { mul, invert } from '../math.js';
import { trunks } from './wtrunk.js';
import { xfarCut } from './xfar.js';
import { nearPlants } from '../steady-ngrass-near.js';
import { cullPatch } from './engine-cull.js';
import { drawPatch, stripStubs, MATERIAL_WGSL } from './engine-shade.js';
import { ufast } from './ufast.js';
import { core } from '../gc/core.js';
import { wgeo } from '../gc/wgeo.js';
import { ENGINE_BYTES } from './motion.js';

/** Material flags and the extra pass understood in the ultra path. */
export const EFLAG = { shadowCut: 16, fade: 32, wind: 64, displace: 128, allChannels: 256 };
export const SHADOW_CUT = 4;

const fam = (f) => (typeof f === 'number' ? f : FAMILY[f] ?? 0);

/** Merges world.ultra.engine, each plugin's `engine` and `vertex`, and query overrides. */
export function configure(app, plugs) {
  const Q = app.Q ?? new URLSearchParams();
  const c = { fade: 0, wind: null, lod: 1, minPx: 0, far: 0, occ: 2, shadowMin: 1, shadowCull: 'none', aniso: 8, mipBias: null, views: false, material: false };
  const take = (e) => {
    if (!e) return;
    for (const [k, v] of Object.entries(e)) {
      if (k === 'wind') c.wind = v ? { ...(c.wind ?? {}), ...(v === true ? { all: true } : v) } : null;
      else if (k === 'fade') c.fade = v === true ? 0.08 : +v || 0;
      else c[k] = v;
    }
  };
  for (const p of plugs) p.compose?.(plugs);
  take(app.world?.ultra?.engine);
  for (const p of plugs) take(p.engine);
  for (const k of ['fade', 'lod', 'minPx', 'far', 'occ', 'shadowMin', 'aniso', 'mipBias']) if (Q.has('e.' + k)) c[k] = +Q.get('e.' + k);
  if (Q.has('e.wind')) take({ wind: Q.get('e.wind') !== '0' && { all: true, strength: +Q.get('e.wind') || 1 } });
  if (Q.has('e.shadowCull')) c.shadowCull = Q.get('e.shadowCull');

  let used = 0;
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) used |= m.flags ?? 0;
  const vertex = plugs.filter((p) => p.vertex).map((p) => ({ ...p.vertex, families: (p.vertex.families ?? []).map(fam) }));
  const material = c.material || plugs.some((p) => p.material || /\bu(Mat|Tex|Raw|Lod|Has|Bump|Size|ToWorld|ToTex)\s*\(/.test((p.wgsl ?? '') + Object.values(p.hooks ?? {}).join('\n')));
  const wind = c.wind || used & EFLAG.wind ? { dir: [0.8, 0.6], strength: 1, speed: 1, flutter: 1, reach: 120, shadowReach: 40, all: false, ...(c.wind ?? {}) } : null;
  const fadeAll = c.fade > 0, fade = fadeAll || !!(used & EFLAG.fade);
  const reach = Math.max(wind ? 0.6 : 0, ...vertex.map((v) => v.reach ?? 0.5));
  return { ...c, fadeWidth: c.fade || 0.08, fadeAll, fade, wind, vertex, material, moves: !!wind || vertex.length > 0, reach };
}
export const materialWGSL = (o) => (o.material ? MATERIAL_WGSL : '');

export function createEngine(app, o, ctx) {
  const d = app.device;
  const U = new Float32Array(12), ubuf = d.createBuffer({ label: 'engine', size: o.motion && o.moves ? ENGINE_BYTES : 48, usage: 0x48 });
  const VF = 3;
  const entries = [{ binding: 0, visibility: VF, buffer: {} }], res = [{ binding: 0, resource: { buffer: ubuf } }];
  for (const v of o.vertex) for (const [, entry, r] of v.bindings ?? []) {
    const binding = entries.length;
    entries.push({ binding, visibility: 1, ...entry });
    res.push({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r });
  }
  const layout = d.createBindGroupLayout({ label: 'engine', entries });
  const group = d.createBindGroup({ layout, entries: res });
  let kinds = new Uint32Array(4096), tick = 0, R = null;
  const queue = [], depths = new Map();

  /** Live knobs. */
  const tune = { lod: o.lod, minPx: o.minPx, far: o.far, occ: o.occ, shadowMin: o.shadowMin, fade: o.fade ? o.fadeWidth : 0, wind: o.wind, time: null,
    // Temporal anti-aliasing softens textures; a negative bias wins some detail back.
    mipBias: o.mipBias ?? (ctx.shared.rTemporal ? -0.5 : 0) };

  const tk = nearPlants(app, o, trunks(app, o));
  const E = {
    config: o, tune, layout, group, trunks: tk,
    cull: (src) => tk.cull(cullPatch(src, o)),
    draw: (shade, src, L) => xfarCut(tk.draw(`${stripStubs(shade)}\n${(L.geopack ?? String)(drawPatch(src, o, L))}`, L)),
    materials(row, b, n) {
      if (row + n > kinds.length) { const k = new Uint32Array(Math.max(row + n, kinds.length * 2)); k.set(kinds); kinds = k; }
      const v = new DataView(b.buffer, b.byteOffset, n * 64);
      for (let i = 0; i < n; i++) kinds[row + i] = v.getUint32(i * 64 + 28, true);
    },
    /** Extra info bits of a cluster; `out[0]` receives its padding. */
    cluster(pass, mat, out) {
      const k = kinds[mat] ?? 0, f = k & 255, fl = k >>> 8;
      let bits = 0, pad = 0;
      if (pass === SHADOW_CUT || (pass === 3 && fl & EFLAG.shadowCut)) bits |= 8;
      if (o.fade && pass < 3 && (o.fadeAll || fl & EFLAG.fade)) bits |= 16;
      if (o.wind && (fl & EFLAG.wind || (o.wind.all && f === 3))) pad = 0.6;
      for (const v of o.vertex) if (v.families.length ? v.families.includes(f) : v.all || fl & EFLAG.displace) pad = Math.max(pad, v.reach ?? 0.5);
      out[0] = pad;
      return bits | (pad ? 32 : 0);
    },
    knobs(cu, at, f, cap) {
      cu[at] = cap?.lod ?? tune.lod;
      // Radius in metres per metre of distance that spans minPx pixels.
      const px = cap ? cap.minPx ?? 1 : tune.minPx;
      cu[at + 1] = px > 0 ? (px * 2) / (f.proj[5] * f.height) * 0.5 : 0;
      cu[at + 2] = cap ? 0 : tune.fade;
      cu[at + 3] = cap ? cap.far ?? 0 : tune.far;
      tk.knobs(cu, at, f, cap);
    },
    frame(f) {
      const w = tune.wind;
      if (w) {
        const l = Math.hypot(w.dir[0], w.dir[1]) || 1;
        U[0] = w.dir[0] / l; U[1] = w.dir[1] / l; U[2] = w.strength; U[3] = w.speed;
        U[4] = w.flutter; U[6] = w.reach; U[7] = Math.max(w.shadowReach, 0.01);
      }
      U[8] = tune.time ?? f.t;
      U[10] = 2 ** tune.mipBias;
      // Animate the dither only when a temporal resolve will blend it.
      U[9] = ctx.shared.rTemporal ? (tick++ % 64) : 0;
      d.queue.writeBuffer(ubuf, 0, U);
    },
    empty: d.createBindGroupLayout({ entries: [] }),
    attach(r) { R = r; },
    /** Builds a pipeline that writes colour alone. */
    plain(make) { E.bare = true; try { return make(); } finally { E.bare = false; } },
    /** Points the lighting at the capture camera and returns its pass. */
    target(f, v) {
      const { U: B, AT, ubuf: sb } = ctx, W = B.slice();
      W.set(f.view, AT.view); W.set(invert(f.view), AT.toWorld);
      W.set([f.eye[0], f.eye[1], f.eye[2], 2 / (f.proj[5] * f.height)], AT.eye);
      W.set([f.width, f.height, 1 / f.width, 1 / f.height], AT.size);
      W.set([f.proj[0], f.proj[5], f.proj[10], f.proj[14]], AT.proj);
      W[AT.amb + 3] = 0; W[AT.misc + 2] = 0; W[AT.misc + 3] = 0;
      d.queue.writeBuffer(sb, 0, W);
      const key = `${f.width}x${f.height}`;
      let depth = depths.get(key);
      if (!depth) depths.set(key, (depth = d.createTexture({ size: [f.width, f.height], format: 'depth32float', usage: 0x14 }).createView()));
      const clear = v.clear ?? [ctx.L.fog[0], ctx.L.fog[1], ctx.L.fog[2], 0];
      return { depth, desc: { label: 'capture', colorAttachments: [{ view: v.target, loadOp: 'clear', storeOp: 'store', clearValue: clear }], depthStencilAttachment: { view: depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } } };
    },
    /**
     * Queues one view of the static scenery from another camera, drawn before the next frame.
     * v: { eye, view, proj, target (rgba16float view), width, height, clear?, far?, lod?, minPx?, blend?, done?(enc) }
     */
    capture(v) {
      if (!o.views) throw new Error('engine: set engine.views = true to capture views');
      queue.push(v);
    },
    pending: () => queue.length,
    run(f) {
      if (!queue.length || !R) return;
      const list = queue.splice(0, o.viewsPerFrame ?? 6);
      for (const v of list) {
        const vp = mul(v.proj, v.view);
        const g = { ...f, eye: Float32Array.from(v.eye), view: v.view, proj: v.proj, viewProj: vp, invViewProj: invert(vp), width: v.width, height: v.height ?? v.width };
        R.capture(g, v);
      }
    },
  };
  E.wturfU = ubuf;
  o.motion?.scenery(E, ubuf);
  if (o.motion?.engine) wscreenSway(app, o.motion, ubuf, E);
  const WG = wgeo(app, E);
  core(app, E);
  E.motion = o.motion ?? null;
  ufast(app, E, ctx);
  WG?.();
  return E;
}
