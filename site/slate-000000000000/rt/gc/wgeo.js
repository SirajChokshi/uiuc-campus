// gc-wgeo: matte decals lying on the ground are lit once per block of pixels.
// Their light is a fixed part plus a part in proportion to albedo. A coarse pass works both out with the composed
// lighting; the blended pass then reads each pixel's colour and opacity and applies them. Coverage, depth and
// texture stay at full resolution. Other blended surfaces keep the engine's pipeline.
// ?off=gc-wgeo at load leaves the engine untouched. The switch toggles live. ?wgeo=N sets the block edge in pixels.

import { FAMILY as FAMILIES } from '../format.js';
import { PAVING } from '../steady-paving.js';
import { measuring } from '../boot.js';
import { FAMILY, MARK, ROUGH, block, lighting, coarse, fine, frameFor, cull, SPLIT } from './wgeo-wgsl.js';

// As the renderer draws blended surfaces.
const BLEND = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
const DEPTH = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less', depthBias: -4 - PAVING, depthBiasSlopeScale: -1 };

const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILIES[f ?? 'standard'] ?? 0);
const has = (m, k) => (m.tex?.[k] ?? -1) >= 0;
const LEVEL = 0.95; // least upward share of every normal
const UP = 0.5;     // least upward share of every face that has an area

/** Whether a material is a plain matte decal. */
const takes = (m) => famOf(m.family) === FAMILY && !((m.flags ?? 0) & (1 | 4 | 16 | 32 | 64 | 128)) && !((m.metal ?? 0) > 0)
  && (m.rough ?? 0.8) >= ROUGH && !has(m, 'normal') && !has(m, 'orm') && !has(m, 'emissive') && !(m.emissive ?? []).some((v) => v > 0);

function upness(w) {
  const a = Math.max(-1, ((w << 16) >> 16) / 32767), b = Math.max(-1, (w >> 16) / 32767);
  let x = a, y = b; const z = 1 - Math.abs(a) - Math.abs(b), t = Math.max(-z, 0);
  x += x >= 0 ? -t : t; y += y >= 0 ? -t : t;
  return y / (Math.hypot(x, y, z) || 1);
}

/** Called around ufast's creation. Returns the function that installs gc-wgeo once ufast stands. */
export function wgeo(app, E) {
  const Q = app.Q ?? new URLSearchParams();
  if (!app.switch || !app.embedded) return null;
  const state = { on: false, why: '' };
  let ready = false;
  const sw = app.switch('gc-wgeo', (v) => { state.on = v && ready; });
  (app.gc ??= {}).wgeo = state;
  const live = Q.has('gclive') && Q.get('gclive') !== '0';
  if (!sw.on && !live) { state.why = 'off'; return null; }
  const stop = (why) => { ready = false; state.on = false; state.why = String(why?.message ?? why).slice(0, 200); return null; };
  const fail = (why) => { stop(why); console.warn(`gc-wgeo: ${state.why}`); return null; };
  if (E.config.views) return stop('extra views');
  if (measuring(Q) || Q.has('heavy') || Q.has('shadedebug')) return stop('measuring mode');
  if (E.config.fadeAll) return stop('every surface fades');

  // Materials by row, as the loader lays them out.
  let n = 0; for (const L of app.layers ?? []) n += L.materials?.length ?? 0;
  const ok = new Uint8Array(n), kinds = new Uint32Array(n), params = new Set();
  let r = 0, count = 0;
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) {
    kinds[r] = (famOf(m.family) | ((m.flags ?? 0) << 8)) >>> 0;
    if (takes(m)) { ok[r] = 1; count++; params.add((m.param ?? 0) >>> 0); }
    r++;
  }
  if (!count) return stop('no matte decals');
  const fixed = Math.max(0, Math.min(8, Math.round(+(Q.get('wgeo') ?? 0)) || 0));

  const d = app.device, mk = d.createShaderModule.bind(d), mkp = d.createRenderPipelineAsync.bind(d);
  let src = null, Lay = null, lit = null;
  const draw0 = E.draw;
  E.draw = (shade, s, L) => {
    const body = draw0(shade, s, L);
    src = s; Lay = L;
    try { lit = coarse(lighting(body, params.size <= 64 ? [...params] : null), fixed); state.size = lit.size; } catch (e) { fail(e); }
    return body;
  };

  return () => {
    let routed = false, bias = 1;
    // gc-up2 shifts the bias only while the engine's frame hook runs.
    const frame0 = E.frame;
    E.frame = (f) => { bias = 2 ** (E.tune.mipBias ?? 0); return frame0(f); };
    const cull0 = E.cull, mat0 = E.materials;
    E.cull = (s) => {
      const c = cull0(s);
      if (!lit) return c;
      try { const o = cull(c); routed = true; return o; } catch (e) { fail(e); return c; }
    };
    E.materials = (row, b, len) => { mat0(row, b, len); check(row, b, len); };
    // r-night marks its materials on the way to the renderer, the first rows after they were sent.
    const watch = () => {
      const Rn = app.renderer; if (!Rn?.setMaterials) return;
      const send = Rn.setMaterials;
      Rn.setMaterials = function (r, bytes) { const o = send.call(this, r, bytes); const v = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes); check(r, v, v.byteLength >> 6); return o; };
    };
    const check = (row, b, len) => {
      const v = new DataView(b.buffer, b.byteOffset, len * 64);
      for (let i = 0; i < len && row + i < n; i++) {
        if (!ok[row + i]) continue;
        const o = i * 64;
        if (v.getUint32(o + 28, true) === kinds[row + i] && v.getFloat32(o + 16, true) >= ROUGH && !(v.getFloat32(o + 20, true) > 0) && !v.getUint32(o + 56, true)) continue;
        // Clusters already marked may draw it.
        if (ok[row + i] === 2 && !state.why) fail('a decal material changed');
        ok[row + i] = 0;
      }
    };

    let done = null, seen = 0, P = null, T = null, R = null;
    const U = new Float32Array(12);
    let ubuf, args, split, splitGroup, layout2;

    /** Whether every triangle of a blended cluster is a level matte decal. */
    function mark(sv, vf, si, first, cnt, base, matBase) {
      if (!routed) return 0;
      let last = -1, lastN = -1;
      for (let i = first; i < first + cnt; i += 3) {
        const a = (base + si[i]) * 8, b = (base + si[i + 1]) * 8, c = (base + si[i + 2]) * 8;
        for (let j = 0; j < 3; j++) {
          const v = j === 0 ? a : j === 1 ? b : c, m = matBase + (sv[v + 7] & 0xffff);
          if (m !== last) { if (!ok[m]) return 0; last = m; ok[m] = 2; }
          if (sv[v + 6] >>> 24 !== 255) return 0;
          if (sv[v + 3] !== lastN) { if (upness(sv[v + 3]) < LEVEL) return 0; lastN = sv[v + 3]; }
        }
        const ux = vf[b] - vf[a], uy = vf[b + 1] - vf[a + 1], uz = vf[b + 2] - vf[a + 2], wx = vf[c] - vf[a], wy = vf[c + 1] - vf[a + 1], wz = vf[c + 2] - vf[a + 2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l > 1e-4 && ny < UP * l) return 0;
      }
      seen++;
      return MARK;
    }

    /** r: { frame, g0, g1, frameGroup, main, shade, ctr, banks } from the renderer. */
    function attach(r) {
      if (routed) watch();
      if (!routed || state.why || !r.shade.ultra?.U) return null;
      R = r;
      try {
        ubuf = d.createBuffer({ label: 'gc-wgeo', size: 48, usage: 0x48 });
        args = d.createBuffer({ label: 'gc-wgeo args', size: r.banks * 64, usage: 0x80 | 0x100 });
        layout2 = d.createBindGroupLayout({ label: 'gc-wgeo', entries: [{ binding: 0, visibility: 2, buffer: {} }, { binding: 1, visibility: 2, texture: {} }, { binding: 2, visibility: 2, texture: {} }] });
        const frame = frameFor(r.frame, src);
        const sm = mk({ label: 'gc-wgeo split', code: SPLIT });
        const cm = mk({ label: 'gc-wgeo coarse', code: `diagnostic(off, derivative_uniformity);\n${frame}\n${lit.src}` });
        const fm = mk({ label: 'gc-wgeo fine', code: fine(frame, (Lay.geopack ?? String)(src), app.xtrail ?? null) });
        const primitive = { cullMode: 'back', frontFace: 'ccw' };
        const jobs = Promise.all([
          d.createComputePipelineAsync({ label: 'gc-wgeo split', layout: 'auto', compute: { module: sm, entryPoint: 'main' } }),
          mkp({ label: 'gc-wgeo coarse', layout: r.main, vertex: { module: cm, entryPoint: 'wgVs' }, fragment: { module: cm, entryPoint: 'wgFs', targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] },
            primitive, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } }),
          mkp({ label: 'gc-wgeo fine', layout: d.createPipelineLayout({ bindGroupLayouts: [r.g0, r.g1, layout2] }), vertex: { module: fm, entryPoint: 'wgVs' },
            fragment: { module: fm, entryPoint: 'wgFs', targets: [{ format: 'rgba16float', blend: BLEND }] }, primitive, depthStencil: DEPTH }),
        ]).then(([s, c, f]) => {
          split = s; splitGroup = d.createBindGroup({ layout: s.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: r.ctr } }, { binding: 1, resource: { buffer: args } }] });
          P = { c, f }; if (!state.why) { ready = true; state.on = sw.on; }
        }, fail);
        lit = null;
        return (done = jobs);
      } catch (e) { return fail(e); }
    }

    function size(w, h) {
      if (T && T.W === w && T.H === h) return;
      if (T) for (const t of T.all) t.destroy();
      const k = block(h, fixed), cw = Math.ceil(w / k), ch = Math.ceil(h / k);
      const tex = (format, usage) => d.createTexture({ label: 'gc-wgeo', size: [cw, ch], format, usage });
      const all = [tex('rgba16float', 0x14), tex('rgba16float', 0x14), tex('depth32float', 0x10)], [a, b, z] = all.map((t) => t.createView());
      const att = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
      T = { W: w, H: h, all,
        desc: { label: 'gc-wgeo', colorAttachments: [att(a), att(b)], depthStencilAttachment: { view: z, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } },
        group: d.createBindGroup({ layout: layout2, entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: a }, { binding: 2, resource: b }] }) };
      U.set([1 / w, 1 / h, 1 / cw, 1 / ch]); state.block = k;
      state.mb = +((cw * ch * 20) / 1e6).toFixed(1);
    }

    /** Before the blended pass. Returns whether `draw` takes that pass over. */
    function prepare(enc, f, g1b, index) {
      if (!ready || !sw.on || !seen) return false;
      const S = R.shade, X = S.ultra;
      size(f.width, f.height);
      // Light for the rare sliver with no sample near it: open sky and half the sun.
      const V = X.U, A = X.AT, up = Math.max(0, V[A.sun + 1]) * 0.5 / Math.PI;
      for (let i = 0; i < 3; i++) { U[4 + i] = V[A.amb + i] + V[A.light + i] * up; U[8 + i] = V[A.amb + i] * 0.04; }
      U[7] = bias; U[11] = 0.5;
      d.queue.writeBuffer(ubuf, 0, U);
      let p = enc.beginComputePass({ label: 'gc-wgeo split' });
      p.setPipeline(split); p.setBindGroup(0, splitGroup); p.dispatchWorkgroups(1); p.end();
      p = enc.beginRenderPass(T.desc);
      p.setBindGroup(0, R.frameGroup, [0]); p.setBindGroup(2, S.group); p.setBindGroup(3, E.group);
      p.setIndexBuffer(index, 'uint32'); p.setPipeline(P.c);
      for (let i = 0; i < g1b.length; i++) { p.setBindGroup(1, g1b[i]); p.drawIndexedIndirect(args, i * 64); }
      p.end();
      return true;
    }

    /** Inside the blended pass, in place of the engine's draws. Returns the number issued. */
    function draw(p, g1b, pipe, more) {
      p.setBindGroup(2, T.group); p.setPipeline(P.f);
      for (let i = 0; i < g1b.length; i++) { p.setBindGroup(1, g1b[i]); p.drawIndexedIndirect(args, i * 64); }
      p.setBindGroup(2, R.shade.group); p.setPipeline(pipe);
      for (let i = 0; i < g1b.length; i++) { p.setBindGroup(1, g1b[i]); p.drawIndexedIndirect(args, i * 64 + 32); }
      for (let j = 1; j < (more?.length ?? 0); j++) { p.setPipeline(more[j]); for (let i = 0; i < g1b.length; i++) { p.setBindGroup(1, g1b[i]); p.drawIndexedIndirect(args, i * 64 + 32); } }
      return g1b.length * (1 + (more?.length || 1));
    }
    E.wgeo = { mark, attach, prepare, draw, get ready() { return done; } };
    return E.wgeo;
  };
}
