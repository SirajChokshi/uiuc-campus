import { coverFade, coverFadeEarly, coverFadeSetup } from './steady-cover-fade.js';
//
// All geometry lives in shared growable buffers. Compute passes cull clusters and expand instances for every view,
// then write the surviving indices into one list per pass, drawn with a single indexed indirect draw.
// Occlusion is two-phase: clusters seen last frame draw first, a depth pyramid is built from them, and the rest
// are tested against it and drawn in the same frame.
//
// Switches: ?off=occ (occlusion), cull (frustum and occlusion), shadow. ?occ=1 tests against last frame only.
// ?texmb=N caps texture memory, ?texslots=N caps texture arrays, ?aniso=N, ?notime.
import { createShade, FRAME_WGSL, SHADE_WGSL } from './shade.js';
import { createCarve } from './inlight.js';
import { createShatter } from './shatter.js';
import { readPiece, CLASSES } from './format.js';
import { earlyBanks } from './ultra/curb-bank.js';
import { estimate as roamEstimate, shareArenas } from './roam.js';
import { roamBanks, roamPool } from './roam-pool.js';
import { planSignals, createSignals } from './signals.js';
import { createGeopack } from './geopack.js';
import { ileaf } from './gc/ileaf.js';
import { steadyTreesBush } from './steady-trees-bush.js';
import { Arena, Ranges, bounds } from './render-alloc.js';
import { Textures, arrayCap } from './render-tex.js';
import { latefadeTex } from './steady-latefade-tex.js';
import { wcrown } from './gc/wcrown.js';
import { createGlazing } from './doorview.js';
import { Banks } from './render-banks.js';
import { cullWGSL, MAXV, SHADOW0, NB, CHUNK, G, NG, counters, MODE, SORTN, CU_HEAD, CU_VIEW, CU_N, pyrSize } from './render-cull.js';
import { drawWGSL } from './render-wgsl.js';
import { steadyDepth } from './bringup-depth.js';
import { applyPlan, planned } from './mips.js';

import { hitchRoom } from './hitch-room.js';
import { createInmask } from './inmask.js';
import { createHide, hiding, origins, cullPatch as hideCull } from './hide.js';
import { listRoom } from './preset.js';
import { coverOn, steadyCover } from './steady-cover.js';
import { steadyBare } from './steady-cover-bare.js';
import { presetHalf } from './preset-mem.js';
import { wallPipes } from './steady-latefade-walls-pipes.js';
import { steadyFade } from './steady-nprops-fade.js';

const NONE = 0xffffffff;
const TARGETS = { color: 'rgba16float', depth: 'depth32float', shadow: 'depth32float' };
const MB = 1e6;

/** Peak resident geometry along the path, from layer metadata. */
function estimate(app) {
  const tot = { verts: 0, idx: 0, clusters: 0, insts: 0, mats: 0, models: 0, levels: 0, tex: [0, 0, 0, 0], texRes: [0, 0, 0, 0], texKnown: true };
  const layers = app.layers ?? [], path = app.roam ? [] : app.world?.path ?? [];
  const step = Math.max(1, Math.floor(path.length / 48));
  const pts = app.roam ? [...app.roam.pts] : [];
  for (let i = 0; i < path.length; i += step) pts.push([path[i][1], path[i][3]]);
  if (!pts.length) pts.push([0, 0]);
  const acc = pts.map(() => [0, 0, 0, 0]);
  const add = (p, a) => { a[0] += p.verts ?? 0; a[1] += (p.tris ?? 0) * 3; a[2] += p.clusters ?? 0; a[3] += p.insts ?? 0; };
  const fixed = [0, 0, 0, 0], seenTex = pts.map(() => new Set()), texAcc = pts.map(() => [0, 0, 0, 0]);
  const classAt = (t) => { const e = Math.max(t.w ?? 0, t.h ?? 0); if (!e) return -1; const c = CLASSES.findIndex((x) => x >= e); return c < 0 ? 3 : c; };
  for (const L of layers) {
    tot.mats += L.materials?.length ?? 0;
    const T = (L.textures ?? []).map((t) => { const c = planned(t, classAt(t)); if (c < 0) { tot.texKnown = false; return null; } tot.tex[c]++; return { c, key: `${t.src?.startsWith('/') ? '' : L.name}/${t.src}:${t.off ?? 0}:${t.kind}` }; });
    for (const m of L.models ?? []) { tot.models++; for (const l of m.levels ?? []) { tot.levels++; add(l, fixed); } }
    for (const c of L.cells ?? []) {
      const h = (c.size ?? 128) / 2, reach = (c.reach ?? 400) + 32;
      for (let i = 0; i < pts.length; i++) {
        const dx = Math.max(0, Math.abs(pts[i][0] - c.x) - h), dz = Math.max(0, Math.abs(pts[i][1] - (c.cz ?? c.z)) - h);
        if (dx * dx + dz * dz >= reach * reach) continue;
        add(c, acc[i]);
        for (const k of c.tex ?? []) { const t = T[k]; if (t && !seenTex[i].has(t.key)) { seenTex[i].add(t.key); texAcc[i][t.c]++; } }
      }
    }
  }
  const peak = [0, 1, 2, 3].map((k) => fixed[k] + Math.max(...acc.map((a) => a[k])));
  [tot.verts, tot.idx, tot.clusters, tot.insts] = peak;
  tot.texRes = tot.texRes.map((_, c) => Math.max(...texAcc.map((a) => a[c])));
  return tot;
}

function planes(m, o, at) {
  for (let i = 0; i < 6; i++) {
    const r = i >> 1, s = i & 1 ? -1 : 1;
    let a, b, c, d;
    if (i === 4) { a = m[2]; b = m[6]; c = m[10]; d = m[14]; }
    else { a = m[3] + s * m[r]; b = m[7] + s * m[r + 4]; c = m[11] + s * m[r + 8]; d = m[15] + s * m[r + 12]; }
    const l = Math.sqrt(a * a + b * b + c * c) || 1, k = at + i * 4;
    o[k] = a / l; o[k + 1] = b / l; o[k + 2] = c / l; o[k + 3] = d / l;
  }
}

export async function createRenderer(app) {
  const d = app.device, Q = app.Q ?? new URLSearchParams();
  await app.first2?.survey?.ready;
  let lapAt = performance.now();
  const lamps = (app.lamps = planSignals(app));
  // Plugins may subscribe while they load.
  const covOff = !coverOn() || app.Q?.get?.('steadycover') === '0';
  if (!covOff) coverFadeEarly(app);
  const shared = app.hideable ? hiding(app) : null;
  const lfTex = latefadeTex(app);
  const S = await createShade(app);
  lapAt = app.lap?.('shade', lapAt);
  const X = S.engine ?? null; // ultra extras, absent in the baseline
  if (X) wcrown(app, X);
  if (X) ileaf(app, X);
  if (X) steadyTreesBush(app, X);
  if (X) steadyFade(app, X);
  const lim = d.limits;
  const maxBuf = Math.floor(Math.min(lim.maxStorageBufferBindingSize, lim.maxBufferSize, 2 ** 31 - 4096) / 4096) * 4096;
  applyPlan(app, X);
  const est = app.roam ? roamEstimate(app, estimate(app)) : estimate(app);
  const U = GPUBufferUsage;

  const cap = (n, min, stride) => [Math.min(Math.floor(maxBuf / stride), Math.max(min, Math.ceil(n * 1.1))), Math.floor(maxBuf / stride)];
  const gp = createGeopack(app), fixed = app.roam && { verts: gp ? gp.first(app.roam.first[0]) : app.roam.first[0], idx: app.roam.first[1], clusters: app.roam.first[2] };
  // Roaming arenas start at the district's busiest viewpoint and may grow up to the budget.
  const gpRoom = (k, c) => (fixed ? [Math.min(fixed[k], c[1]), c[1]] : gp ? gp.size(k, c) : c);
  const verts = new Arena(d, 'verts', 32, ...gpRoom('verts', cap(est.verts, 1 << 16, 32)));
  const idx = new Arena(d, 'index', 4, ...gpRoom('idx', cap(est.idx / 2, 1 << 16, 4))); // two u16 per word, or four bytes when packed
  const cls = new Arena(d, 'clusters', 64, ...gpRoom('clusters', cap(est.clusters, 4096, 64)));
  if (fixed) shareArenas(app, [verts, idx, cls]);

  // Frame and view uniforms.
  // Frame, culling and view uniforms share one buffer, written once per frame.
  const CU_AT = 1024, VIEW_AT = CU_AT + Math.ceil((CU_N * 4) / 256) * 256;
  const uni = new Float32Array((VIEW_AT + 256 * MAXV) / 4);
  const uniBuf = d.createBuffer({ label: 'uniforms', size: uni.byteLength, usage: U.UNIFORM | U.COPY_DST });
  const frameData = uni.subarray(0, 60), viewData = uni.subarray(VIEW_AT / 4);
  const viewOff = new Uint32Array(MAXV).map((_, i) => i * 256);
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const g0 = d.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VF | GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
    { binding: 1, visibility: VF | GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } },
  ] });
  const g0b = d.createBindGroup({ layout: g0, entries: [{ binding: 0, resource: { buffer: uniBuf, size: 1024 } }, { binding: 1, resource: { buffer: uniBuf, offset: VIEW_AT, size: 256 } }] });

  const ro = (binding, visibility) => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
  const layout1 = (n) => {
    const e = [ro(0, GPUShaderStage.VERTEX), ro(1, GPUShaderStage.VERTEX), ro(2, VF),
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: {} }, { binding: 4, visibility: GPUShaderStage.FRAGMENT, sampler: {} }];
    for (let i = 0; i < n; i++) e.push({ binding: 8 + i, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } });
    return d.createBindGroupLayout({ entries: e });
  };
  // As many texture arrays as fit beside shade's own bindings.
  const shadeTex = (SHADE_WGSL.match(/\bvar\s+\w+\s*:\s*texture_(?!storage)/g) ?? []).length;
  let slots = Math.max(1, Math.min(+(Q.get('texslots') ?? 24), lim.maxSampledTexturesPerShaderStage - shadeTex));
  let g1, mainLayout;
  for (;;) {
    d.pushErrorScope('validation');
    g1 = layout1(slots); mainLayout = d.createPipelineLayout({ bindGroupLayouts: X ? [g0, g1, S.layout, X.layout] : [g0, g1, S.layout] });
    const err = await d.popErrorScope();
    if (!err || slots === 1) break;
    slots = Math.max(1, slots > 8 ? slots - 4 : slots - 1);
  }
  const texMode = Q.get('tex') || (Q.get('bc') === 'off' || Q.get('bc') === '0' ? 'bitmap' : 'auto');
  const soft = !!(app.adapter?.info?.isFallbackAdapter || app.adapter?.isFallbackAdapter || /swiftshader/i.test(app.adapter?.info?.architecture ?? ''));
  const packs = /^(auto|bc7?|1)$/.test(texMode) && d.features.has('texture-compression-bc');
  const hint = packs ? 'bc7-rgba-unorm' : 'rgba8unorm', maxLayers = Math.min(2048, lim.maxTextureArrayLayers, Q.has('texlayers') ? +Q.get('texlayers') : 2048);
  // When the resident textures need more arrays than one draw can bind, split them over banks drawn in turn.
  const known = est.texKnown && est.tex.some((n) => n > 0);
  const guess = est.texRes.map((n, c) => (app.roam ? n : Math.max(n, Math.ceil(est.tex[c] * 0.5))));
  const need = guess.reduce((s, n, c) => s + (n ? Math.ceil(n / arrayCap(CLASSES[c], hint, maxLayers, soft)) : 0), 0) + (packs && texMode === 'auto' ? 2 : 0);
  const most = X && slots < 8 ? 16 : 8;
  const banks = Q.has('texbanks') ? Math.max(1, Math.min(most, +Q.get('texbanks'))) : need > slots ? Math.min(most, Math.max(3, Math.ceil((need * 1.5) / Math.max(1, slots - 3)) + 1)) : 1;

  // Fixed regions of the shared table, in 16-byte rows.
  const perClass = Math.min(65536, Math.max(4096, ...est.tex.map((n) => n + 64)));
  const nMat = Math.max(16384, est.mats + 4096);
  const nInst = app.roam ? app.roam.arenas[3] : Math.max(65536, Math.ceil(est.insts * 2));
  const nModel = Math.max(8192, est.models + 2048);
  const nLevel = Math.max(16384, est.levels + 4096);
  const L = { perClass, models: nModel, banks, mat: perClass * 4 * banks };
  L.inst = L.mat + nMat * 4; L.model = L.inst + nInst * 4; L.level = L.model + nModel * 2; L.geopack = gp?.draw;
  const tab = d.createBuffer({ label: 'table', size: (L.level + nLevel) * 16, usage: U.STORAGE | U.COPY_DST });
  const instR = new Ranges(nInst);
  const sig = createSignals(lamps, nMat, (row, w) => d.queue.writeBuffer(tab, row * 16, w), L);
  if (sig) L.signals = sig.draw;
  // Unwritten materials read as plain grey; unwritten slots as absent.
  {
    const init = new Uint32Array(Math.max(L.mat * 4, nMat * 16, nInst * 16)).fill(NONE);
    d.queue.writeBuffer(tab, 0, init, 0, L.mat * 4);
    d.queue.writeBuffer(tab, L.inst * 16, init, 0, nInst * 16);
    const f = new Float32Array(init.buffer);
    for (let i = 0; i < nMat * 16; i += 16) { f.set([0.6, 0.6, 0.6, 1, 0.8, 0, 0.5], i); init[i + 7] = 0; init.fill(NONE, i + 8, i + 12); f[i + 12] = f[i + 13] = 1; init[i + 14] = init[i + 15] = 0; }
    d.queue.writeBuffer(tab, L.mat * 16, init, 0, nMat * 16);
  }

  const topts = {
    slots, perClass, budget: Q.has('texmb') ? +Q.get('texmb') * MB : Infinity, hint, maxLayers, soft,
    half: !!X && (presetHalf(app) || Q.has('halftex')),
    expect: est.texRes, total: known ? est.tex : null, mixed: texMode === 'auto',
    write: (i, row) => d.queue.writeBuffer(tab, i * 16, row),
  };
  const room = app.roam ? null : hitchRoom(app, est, Textures);
  const tex = banks > 1 ? new Banks(d, topts, banks, nMat) : new Textures(d, topts);
  const multi = banks > 1;
  lfTex?.attach(tex);
  if (X && multi) tex.casters = true;
  if (!multi) room?.pool(tex);
  if (app.roam) app.roam.pool = multi ? roamBanks(tex, app.roam.tex) : roamPool(tex, app.roam.tex, app.roam.most);
  const { g: C_G, size: C_SIZE } = counters(banks);
  const UF = X?.fast ?? null, ufWords = UF ? UF.words(C_SIZE, banks) : 0;

  const aniso = +(Q.get('aniso') ?? X?.config.aniso ?? 8);
  const filt = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: aniso };
  const sRep = d.createSampler({ ...filt, addressModeU: 'repeat', addressModeV: 'repeat' });
  const sClamp = d.createSampler(filt);

  const steady = steadyDepth(app), src = steady.draw(drawWGSL(L, slots));
  const cvr = coverFadeSetup(app, covOff ? null : X);
  const mod = d.createShaderModule({ label: 'slate-draw', code: `diagnostic(off, derivative_uniformity);\n${steady.head(FRAME_WGSL)}\n${X ? X.draw(SHADE_WGSL, src, L) : `${SHADE_WGSL}\n${(gp?.draw ?? String)(src)}`}` });
  const depthLayout = d.createPipelineLayout({ bindGroupLayouts: X ? [g0, g1, X.empty, X.layout] : [g0, g1] });
  const bias = S.shadowBias ?? { depthBias: 2, depthBiasSlopeScale: 1.5 };
  const mainPipe = (fs, cull, blend) => d.createRenderPipelineAsync({
    label: fs, layout: mainLayout, vertex: { module: mod, entryPoint: 'slVs' },
    fragment: { module: mod, entryPoint: fs, targets: [{ format: TARGETS.color, ...(blend ? { blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } } : {}) }] },
    primitive: { cullMode: cull, frontFace: 'ccw' },
    depthStencil: { format: TARGETS.depth, depthWriteEnabled: !blend, depthCompare: 'less', ...(blend ? { depthBias: -4, depthBiasSlopeScale: -1 } : {}) },
  });
  const depthPipe = (cut) => d.createRenderPipelineAsync({
    label: cut ? 'shadow-cut' : 'shadow', layout: depthLayout, vertex: { module: mod, entryPoint: cut ? 'slVsDepthCut' : 'slVsDepth' },
    ...(cut ? { fragment: { module: mod, entryPoint: 'slDepthCut', targets: [] } } : {}),
    primitive: { cullMode: X && !cut ? X.config.shadowCull : 'none' },
    depthStencil: { format: TARGETS.shadow, depthWriteEnabled: true, depthCompare: 'less', ...bias },
  });

  // Culling.
  const cullSrc = cvr.cull(X ? X.cull((gp?.cull ?? String)(cullWGSL(L))) : (gp?.cull ?? String)(cullWGSL(L))), castsSrc = app.hideable && X ? hideCull(cullSrc) : null;
  const cmod = d.createShaderModule({ label: 'slate-cull', code: castsSrc ?? cullSrc });
  const CS = GPUShaderStage.COMPUTE;
  const rw = (binding) => ({ binding, visibility: CS, buffer: { type: 'storage' } });
  const cl0 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: CS, buffer: { type: 'uniform' } }, ro(1, CS), ro(2, CS), ro(3, CS), rw(4), rw(5), rw(6), rw(7)] });
  const cLayout = d.createPipelineLayout({ bindGroupLayouts: [cl0] });
  const dl = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: CS, texture: { sampleType: 'depth' } }] });
  const dLayout = d.createPipelineLayout({ bindGroupLayouts: [cl0, dl] });
  const names = ['clear', 'cullStatic', 'cullInst', 'expand', 'finish', 'fill', 'pyr0', 'pyr1', 'cullLate', 'finishLate', 'fillLate', 'sortBlend', 'mark'];
  let pOpaque, pCut, pBlend, pDepth, pDepthCut, cp, pFade = null, capPipes = null;
  const C = {};
  const all = Promise.all([
    mainPipe('slOpaque', 'back'), mainPipe('slCut', 'none'), mainPipe('slBlend', 'none', true), depthPipe(false), depthPipe(true),
    ...names.map((entryPoint) => d.createComputePipelineAsync({ label: entryPoint, layout: entryPoint === 'pyr0' ? dLayout : cLayout, compute: { module: cmod, entryPoint } })),
  ]);
  const plain = (fs, cull) => X.plain(() => mainPipe(fs, cull));
  const more = X ? Promise.all([X.config.fade ? mainPipe('slFade', 'back') : null, ...(X.config.views ? [plain('slOpaque', 'back'), plain('slCut', 'none')] : [])]) : [];
  const compiled = Promise.all([all, more]).then(([a, m]) => {
    [pOpaque, pCut, pBlend, pDepth, pDepthCut, ...cp] = a; names.forEach((n, i) => (C[n] = cp[i]));
    if (X) [pFade, ...capPipes] = m;
    app.lap?.('renderPipes', lapAt);
  });
  // Under ultra, loading and the other parts start while pipelines compile.
  if (X && app.overlap) compiled.catch(() => {}); else await compiled;
  const settled = app.first3 ? app.first3.join(compiled) : compiled;

  const cu = uni.subarray(CU_AT / 4, CU_AT / 4 + CU_N), cui = new Uint32Array(uni.buffer, CU_AT, CU_N);
  const ctr = d.createBuffer({ label: 'counters', size: (C_SIZE + ufWords) * 4, usage: U.STORAGE | U.COPY_SRC });
  X?.wgeo?.attach({ frame: FRAME_WGSL, g0, g1, frameGroup: g0b, main: mainLayout, shade: S, ctr, banks });
  const args = d.createBuffer({ label: 'args', size: NB * 32 * banks + ufWords * 4, usage: U.INDIRECT | U.COPY_DST });

  // Per-frame output, grown from readback.
  const out = { entries: 0, indices: 0, chunks: 0, cand: 0, ent: null, idx: null, job: null };
  const maxEntries = Math.min(1 << 22, Math.floor(maxBuf / 32)), maxIdx = Math.floor(Math.min(maxBuf, 512e6) / 4);
  let pyr = pyrSize(app.frame.width, app.frame.height), pyrValid = false, depthGroup = null, depthFor = null;
  const g1b = [];
  let dirty = true, clb = null, texV = -1, gen = 0;
  function sizeOut(e, i, c) {
    out.ent?.destroy(); out.idx?.destroy(); out.job?.destroy();
    out.entries = Math.min(maxEntries, Math.ceil(e)); out.indices = Math.min(maxIdx, Math.ceil(i)); out.chunks = Math.ceil(c);
    out.cand = Math.max(4096, Math.min(out.entries, 1 << 20));
    out.ent = d.createBuffer({ label: 'visible', size: out.entries * 32, usage: U.STORAGE });
    out.idx = d.createBuffer({ label: 'outIndex', size: out.indices * 4, usage: U.STORAGE | U.INDEX });
    // work: chunks, candidates, pyramid
    out.job = d.createBuffer({ label: 'work', size: (out.chunks * 4 + out.cand * 2 + pyr.n + SORTN * 4 * banks) * 4, usage: U.STORAGE });
    dirty = true; pyrValid = false; gen++;
  }
  sizeOut(Math.min(262144, Math.max(16384, est.clusters + est.insts)), Math.min(12e6, listRoom(app), Math.max(1e6, est.idx * 0.75)), Math.max(4096, est.insts));

  function bind() {
    const b = (binding, buffer) => ({ binding, resource: { buffer } });
    for (let k = 0; k < (multi ? tex.count : 1); k++) {
      const e = [b(0, verts.buf), b(1, out.ent), b(2, tab), { binding: 3, resource: sRep }, { binding: 4, resource: sClamp }];
      for (let i = 0; i < slots; i++) e.push({ binding: 8 + i, resource: multi ? tex.view(k, i) : tex.view(i) });
      g1b[k] = d.createBindGroup({ layout: g1, entries: e });
    }
    clb = d.createBindGroup({ layout: cl0, entries: [{ binding: 0, resource: { buffer: uniBuf, offset: CU_AT, size: CU_N * 4 } }, b(1, cls.buf), b(2, tab), b(3, idx.buf), b(4, out.ent), b(5, out.idx), b(6, ctr), b(7, out.job)] });
    dirty = false; texV = tex.version;
  }

  // ---- residency
  const handles = new Map();
  const WATCHED = 2; // value of `changed` while only scenery arrived or left, which gc-sun follows
  let reuse = 0, nextH = 1, dropped = 0, resTris = 0, resInst = 0, resExpand = 0, resShown = 0, resBlend = 0;
  const bb = new Float64Array(6);
  const models = new Map();
  let modelsDirty = false, changed = false, gapOn = false, covOn = false;
  /** Pieces whose model levels may arrive later keep their instances, to count what those show. */
  const late = new Set();
  function recount() {
    for (const h of late) {
      if (!handles.has(h.id)) { late.delete(h); continue; }
      const u = h.late, f = new Float32Array(u.buffer);
      let shown = 0;
      for (let i = 0; i < u.length; i += 16) {
        const M = models.get(u[i + 12]), dd = Math.hypot(f[i + 3] - app.frame.eye[0], f[i + 11] - app.frame.eye[2]);
        if (M && dd >= f[i + 14] && dd < f[i + 15]) for (const l of M.levels) if (dd >= l.near && dd < l.far) shown += l.nC;
      }
      resShown += shown - h.shown; h.shown = shown;
    }
  }
  let scratch = new ArrayBuffer(1 << 16), zero = new Uint8Array(1 << 16);
  const scr = (n) => { if (scratch.byteLength < n) scratch = new ArrayBuffer(Math.max(n, scratch.byteLength * 2)); return scratch; };
  const clearRange = (buf, off, n) => {
    if (zero.length < n) zero = new Uint8Array(n);
    if (n > 0) d.queue.writeBuffer(buf, off, zero, 0, n);
  };
  const dead = new Uint32Array(nInst * 16 > 1 << 20 ? 1 << 20 : nInst * 16).fill(NONE);

  function upload(piece, matBase, isModel, near, far, group = null) { if (app.xgasPiece && !isModel) piece = app.xgasPiece(piece, matBase);
    if (piece instanceof ArrayBuffer) piece = readPiece(piece);
    const pre = piece.geopack, src = piece;
    if (UF) piece = UF.piece(piece, matBase);
    let bankOf = null, used = null;
    if (multi) ({ piece, bank: bankOf, used } = tex.split(piece, matBase));
    const { buf } = piece, V = piece.vert, I = piece.index, K = piece.cluster;
    const si = new Uint32Array(buf, I.off, I.count), su = new Uint32Array(buf, K.off, K.count * 12), sf = new Float32Array(buf, K.off, K.count * 12);
    const sv = new Uint32Array(buf, V.off, V.count * 8), vf = new Float32Array(buf, V.off, V.count * 8);

    // Repack clusters whose local indices exceed 10 bits or 384 indices.
    let extraV = 0, nC = 0;
    const odd = [];
    for (let c = 0; c < K.count; c++) {
      const f = su[c * 12 + 4], n = su[c * 12 + 5] - (su[c * 12 + 5] % 3);
      if (!n) continue;
      let big = n > 384;
      if (!big) for (let i = f; i < f + n; i++) if (si[i] > 1023) { big = true; break; }
      if (big) { odd.push(c); extraV += n; nC += Math.ceil(n / 384); } else nC++;
    }
    const G = gp?.plan(piece, pre), nV = G ? G.nV : V.count + extraV, nW = G ? G.nW : (I.count + 1) >> 1;
    const va = verts.alloc(nV), ia = va < 0 ? -1 : idx.alloc(nW), ca = ia < 0 ? -1 : cls.alloc(nC);
    if (ca < 0) {
      if (va >= 0) verts.release(va, nV);
      if (ia >= 0) idx.release(ia, nW);
      if (used) tex.unpin(used);
      dropped++; return null;
    }
    if (verts.version + idx.version + cls.version !== seen) { seen = verts.version + idx.version + cls.version; dirty = true; }
    if (!G) verts.write(va, buf, V.off, V.bytes);

    const h = { id: reuse || nextH++, used, va, nV, ia, nW, ca, nC, inst: 0, nI: 0, tris: 0, model: -1, expand: 0, shown: 0, blend: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
    const packed = new Uint16Array(G ? 0 : nW * 2);
    if (!G) for (let i = 0; i < I.count; i++) packed[i] = si[i];
    const cb = scr(nC * 64), cu32 = new Uint32Array(cb, 0, nC * 16), cf = new Float32Array(cb, 0, nC * 16), cmix = new Uint8Array(nC);
    cu32.fill(0);
    let o = 0, ev = V.count, oi = 0;
    const xv = extraV ? new Uint32Array(extraV * 8) : null;
    const from = (H || gapOn) && !isModel ? new Uint32Array(nC) : null, orig = from && piece !== src ? origins(src, piece) : null;
    const put = (c, first, n, base, src0) => {
      if (from) from[o] = orig ? orig[c] : c;
      const s = c * 12, t = o++ * 16, pass = su[s + 7] & 3;
      bounds(vf, si, first, n, src0, bb);
      const r = bb[3];
      cf[t] = bb[0]; cf[t + 1] = bb[1]; cf[t + 2] = bb[2]; cf[t + 3] = r;
      cu32[t + 4] = ia * 2 + first; cu32[t + 5] = n; cu32[t + 6] = va + base;
      cu32[t + 7] = Math.min(nMat - 1, matBase + (sv[(src0 + si[first]) * 8 + 7] & 0xffff));
      cu32[t + 14] = bb[4];
      cmix[o - 1] = cvr.mixed(pass, cu32[t + 7], si, sv, first, n, src0, matBase);
      if (pass === 2) h.blend++;
      const wg = pass === 2 && !isModel && X?.wgeo ? X.wgeo.mark(sv, vf, si, first, n, src0, matBase) : 0;
      let a = sf[s + 8], b = sf[s + 9];
      if (!(b > 0)) b = 1e30;
      if (isModel) {
        if (covOn) { if (a <= near + 0.5) a = 0; if (b >= far - 0.5) b = 1e30; }
        else { a = Math.max(a, near); b = Math.min(b, far); }
        for (let k = 0; k < 3; k++) { h.lo[k] = Math.min(h.lo[k], bb[k] - r); h.hi[k] = Math.max(h.hi[k], bb[k] + r); }
        if (H) { const t = (h.tight ??= [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let k = 0; k < 3; k++) { const e = (((bb[4] >> (k * 8)) & 255) / 255) * r; t[k] = Math.min(t[k], bb[k] - e); t[k + 3] = Math.max(t[k + 3], bb[k] + e); } }
      }
      cf[t + 8] = a; cf[t + 9] = b; cf[t + 10] = group ? group[0] : sf[s + 10]; cf[t + 11] = group ? group[1] : sf[s + 11];
      cu32[t + 12] = matBase;       cu32[t + 13] = pass | (isModel ? 4 : 0) | (bankOf ? bankOf[c] << 8 : 0);
      if (X) { const x = X.cluster(su[s + 7], cu32[t + 7], bb); if (x & 8) cu32[t + 13] |= 3; cu32[t + 13] |= x | wg; cf[t + 15] = bb[0]; }
      h.tris += n;
    };
    for (let c = 0; c < K.count; c++) {
      const f = su[c * 12 + 4], n = su[c * 12 + 5] - (su[c * 12 + 5] % 3), base = su[c * 12 + 6];
      if (!n) continue;
      if (odd[oi] !== c) { put(c, f, n, base, base); continue; }
      oi++;
      for (let k = 0; k < n; k += 384) {
        const m = Math.min(384, n - k), nb = ev, map = new Map();
        for (let i = f + k; i < f + k + m; i++) {
          let l = map.get(si[i]);
          if (l === undefined) { l = ev++ - nb; map.set(si[i], l); const s = (base + si[i]) * 8; xv.set(sv.subarray(s, s + 8), (nb + l - V.count) * 8); }
          packed[i] = l;
        }
        put(c, f + k, m, nb, base);
      }
    }
    cvr.clusters(h, cu32, cmix, !isModel && !H);
    if (G) G.write(verts, va, idx, ia, cu32);
    else if (xv && ev > V.count) verts.write(va + V.count, xv, 0, (ev - V.count) * 32);
    if (!G) idx.write(ia, packed);
    cls.write(ca, cu32);
    if (from) { h.rec = cu32.slice(); h.from = from; }
    if (gapOn) h.gap = { rec: h.rec, from };
    if (isModel && covOn) h.cov = { rec: cu32.slice(), lists: null };
    resTris += h.tris; resBlend += h.blend;
    handles.set(h.id, h); changed ||= WATCHED;
    if (!isModel) app.peek?.cut?.added?.(h.id, matBase, sv, vf, si, su, cu32);
    return h;
  }
  S.gcSunOther = () => changed === true;
  let seen = 0;

  const H = app.hideable ? createHide(app.layers, {
    casts: !!castsSrc,
    // Static clusters on the move are drawn as one instance of a model made of copies of their records.
    eye: () => app.frame.eye,
    lift(rec) {
      const n = rec.length / 16;
      let id = nModel - 1;
      while (id >= est.models && models.has(id)) id--;
      if (id < est.models || !n) return null;
      const at = instR.alloc(1);
      if (at < 0) return null;
      const ca = cls.alloc(n);
      if (ca < 0) { instR.release(at, 1); return null; }
      if (verts.version + idx.version + cls.version !== seen) { seen = verts.version + idx.version + cls.version; dirty = true; }
      const f = new Float32Array(rec.buffer, rec.byteOffset, rec.length), h = { ca, nC: n, near: 0, far: 1e30, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
      for (let t = 0; t < n * 16; t += 16) {
        rec[t + 13] |= 4; f[t + 8] = 0; f[t + 9] = 1e30;
        for (let k = 0; k < 3; k++) { h.lo[k] = Math.min(h.lo[k], f[t + k] - f[t + 3]); h.hi[k] = Math.max(h.hi[k], f[t + k] + f[t + 3]); }
      }
      cls.write(ca, rec);
      models.set(id, { levels: [h], most: n }); modelsDirty = true;
      resInst++; resExpand += n; resShown += n; changed = true;
      const u = new Uint32Array(16), g = new Float32Array(u.buffer);
      u[12] = id; u[13] = 0xffffffff; g[15] = 1e30; u[15] &= ~1;
      return {
        at,
        place(m, off) { g.set(m); u[12] = off ? NONE : id; d.queue.writeBuffer(tab, (L.inst + at * 4) * 16, u); },
        free() {
          d.queue.writeBuffer(tab, (L.inst + at * 4) * 16, dead, 0, 16); instR.release(at, 1);
          clearRange(cls.buf, ca * 64, n * 64); cls.release(ca, n);
          models.delete(id); clearRange(tab, (L.model + id * 2) * 16, 32); modelsDirty = true;
          resInst--; resExpand -= n; resShown -= n; changed = true;
        },
      };
    },
    clusters: (at, w, k, n) => d.queue.writeBuffer(cls.buf, (at + k) * 64, w, k * 16, n * 16),
    instances: (at, w, k, n) => d.queue.writeBuffer(tab, (L.inst + (at + k) * 4) * 16, w, k * 16, n * 16),
    levels: (id) => models.get(id)?.levels ?? bare?.level(id),
    model(id) {
      const m = models.get(id);
      if (!m) return null;
      if (m.of !== m.levels.length) {
        const L1 = m.levels.filter((l) => l.tight);
        m.of = m.levels.length; m.box = L1.length ? { lo: [0, 1, 2].map((a) => Math.min(...L1.map((l) => l.tight[a]))), hi: [0, 1, 2].map((a) => Math.max(...L1.map((l) => l.tight[a + 3]))) } : null;
      }
      return m.box;
    },
    // Cascades that may hold the changed region's shadow are drawn again.
    redraw(lo, hi) {
      changed = true;
      const csm = S.ultra?.csm, e = app.frame.eye;
      if (!csm) return;
      const far = Math.hypot(Math.max(Math.abs(lo[0] - e[0]), Math.abs(hi[0] - e[0])), Math.max(Math.abs(lo[2] - e[2]), Math.abs(hi[2] - e[2])));
      const near = Math.hypot(Math.max(lo[0] - e[0], 0, e[0] - hi[0]), Math.max(lo[2] - e[2], 0, e[2] - hi[2]));
      for (const s of csm.slots) if (near <= s.far + 60 && far + 60 >= s.near) s.valid = false;
    },
  }, shared) : null;
  const shatter = H ? (app.shatter = createShatter(app, {
    device: d, packed: !!gp, verts, idx, cls, instR, handles, models, lowest: Math.min(nModel, est.models + 1024), top: nModel,
    instances: (at, w) => d.queue.writeBuffer(tab, (L.inst + at * 4) * 16, w),
    dropModel(id) { models.delete(id); clearRange(tab, (L.model + id * 2) * 16, 32); },
    changed(i, c, b) {
      if (verts.version + idx.version + cls.version !== seen) { seen = verts.version + idx.version + cls.version; dirty = true; }
      resInst += i; resExpand += c; resShown += c; resBlend += b; modelsDirty = changed = true;
    },
    stir() { changed = true; },
  }, H.records)) : null;

  const gapRec = (id) => H?.kept(id)?.rec ?? handles.get(id).gapRec;
  const gapPipes = UF ? wallPipes(app, X, banks) : null;
  const gap = steadyCover(app, {
    stir() { changed = true; },
    lent: (m) => !!bare?.has(m),
    listOf: gapPipes?.listOf,
    write(id, k, near, far) { const r = gapRec(id), f = new Float32Array(r.buffer, r.byteOffset, r.length); f[k * 16 + 8] = near; f[k * 16 + 9] = far; },
    send(id, k, n) { const r = gapRec(id), ca = handles.get(id).ca; d.queue.writeBuffer(cls.buf, (ca + k) * 64, r, k * 16, n * 16); },
    inst(id, k, near, far) {
      const P = H?.kept(id), u = P?.iout ?? handles.get(id).gapInst, f = new Float32Array(u.buffer, u.byteOffset, u.length), t = k * 16;
      const bit = u[t + 15] & 1;
      f[t + 14] = near; f[t + 15] = far;
      if (castsSrc) u[t + 15] = (u[t + 15] & ~1) | bit;
      if (P) { P.if_[t + 14] = near; P.if_[t + 15] = far; if (castsSrc) P.iu[t + 15] &= ~1; }
    },
    sendInst(id, k, n) { const u = H?.kept(id)?.iout ?? handles.get(id).gapInst; d.queue.writeBuffer(tab, (L.inst + (handles.get(id).inst + k) * 4) * 16, u, k * 16, n * 16); },
    model(id, near, far) {
      const h = handles.get(id);
      if (!h) return;
      const f = new Float32Array(h.cov.rec.buffer);
      for (let k = 0; k < h.nC; k++) {
        const t = k * 16, a = h.cov.n[k] <= 0.5 ? near : Math.max(near, h.cov.n[k]), b = h.cov.f[k] >= 1e29 ? far : Math.min(far, h.cov.f[k]);
        if (f[t + 8] === a && f[t + 9] === b) continue;
        f[t + 8] = a; f[t + 9] = b;
        d.queue.writeBuffer(cls.buf, (h.ca + k) * 64 + 32, h.cov.rec, t + 8, 2);
      }
      h.near = near; h.far = far;
      modelsDirty = changed = true;
    },
    modelLists(id) {
      const h = handles.get(id);
      if (!h?.cov || !gapPipes) return [];
      const out = new Set();
      for (let k = 0; k < h.nC; k++) { const l = gapPipes.listOf(h.cov.rec[k * 16 + 13], h.cov.rec[k * 16 + 7]); if (l >= 0) out.add(l); }
      return out;
    },
  });
  app.coverInner = gap;
  const bare = gap ? steadyBare(app, {
    lend(h) {
      const ca = cls.alloc(h.nC);
      if (ca < 0) return null;
      if (verts.version + idx.version + cls.version !== seen) { seen = verts.version + idx.version + cls.version; dirty = true; }
      const rec = h.cov.rec.slice(), f = new Float32Array(rec.buffer);
      for (let k = 0; k < h.nC; k++) { f[k * 16 + 8] = h.cov.n[k]; f[k * 16 + 9] = h.cov.f[k]; }
      cls.write(ca, rec);
      return { ca, nC: h.nC, near: 0, far: 1e30, lo: h.lo, hi: h.hi, tight: h.tight, shared: h.shared };
    },
    free(h) { clearRange(cls.buf, h.ca * 64, h.nC * 64); cls.release(h.ca, h.nC); modelsDirty = true; },
    moved(m) { gap.modelMoved(m); modelsDirty = true; },
  }) : null;
  const curbBanks = earlyBanks(app, (id, piece, o, was) => {
    if (!handles.has(id)) return false;
    const hook = app.xgasPiece;
    app.xgasPiece = null;
    try {
      dropPiece(id);
      reuse = id;
      if (addPiece(piece, o) != null) return true;
      addPiece(was, o);
      return false;
    } finally { reuse = 0; app.xgasPiece = hook; changed = true; }
  });
  function addPiece(piece, o = {}) {
    if (!reuse && app.banksEarly) {
      if (piece instanceof ArrayBuffer) piece = readPiece(piece);
      const kept = curbBanks.before(piece, o.matBase ?? 0), id = addOne(piece, o);
      if (kept && id != null) curbBanks.added(id, kept, o);
      return id;
    }
    return addOne(piece, o);
  }
  function addOne(piece, { matBase = 0, modelBase = 0, tagged = null, first = 0, cell, stand = false, fine, coarse } = {}) {
    if (piece instanceof ArrayBuffer) piece = readPiece(piece);
    const nI = piece.inst.count;
    const at = instR.alloc(nI);
    if (at < 0) { dropped++; return null; }
    gapOn = !!gap?.follows(cell, matBase, stand);
    const h = upload(piece, matBase, false, 0, 1e30);
    gapOn = false;
    if (!h) { instR.release(at, nI); return null; }
    let inst = null;
    if (nI) {
      const u = new Uint32Array(scr(nI * 64), 0, nI * 16);
      u.set(new Uint32Array(piece.buf, piece.inst.off, nI * 16));
      X?.trunks?.add(h.id, u, modelBase);
      const f = new Float32Array(u.buffer, 0, nI * 16);
      if (app.lateModels) { h.late = u.slice(); for (let i = 12; i < nI * 16; i += 16) { h.late[i] += modelBase; if (!(f[i + 3] > 0)) new Float32Array(h.late.buffer)[i + 3] = 1e30; } late.add(h); }
      for (let i = 0; i < nI * 16; i += 16) {
        const m = u[i + 12] + modelBase;
        u[i + 12] = m < nModel ? m : NONE;
        if (!(f[i + 15] > 0)) f[i + 15] = 1e30;
        if (castsSrc) u[i + 15] &= ~1;
        const M = models.get(m);
        if (!M) continue;
        h.expand += M.most;
        // Clusters this instance shows from where the eye is now, to size the output ahead.
        const dd = Math.hypot(f[i + 3] - app.frame.eye[0], f[i + 11] - app.frame.eye[2]);
        if (dd >= f[i + 14] && dd < f[i + 15]) for (const l of M.levels) if (dd >= l.near && dd < l.far) h.shown += l.nC;
      }
      d.queue.writeBuffer(tab, (L.inst + at * 4) * 16, u);
      if (H) inst = u.slice();
      if (gapOn) bare?.add(h.id, u.subarray(0, nI * 16));
      h.inst = at; h.nI = nI; resInst += nI; resExpand += h.expand; resShown += h.shown;
    }
    if (h.gap) { const u = nI ? new Uint32Array(scr(nI * 64), 0, nI * 16) : null; gap.added(h.id, { cell, tagged, first, matBase, stand, fine, coarse }, h.gap.rec, h.gap.from, piece.cluster.count, u, piece.cover); if (!H) { h.gapRec = h.gap.rec; h.gapInst = u?.slice(); } h.gap = null; if (!H) h.rec = h.from = null; }
    if (H) { H.add(h.id, { tagged, first, ca: h.ca, rec: h.rec, from: h.from, ia: at, inst }); h.rec = h.from = null; }
    return h.id;
  }

  function addModel(piece, { matBase = 0, model = 0, near = 0, far = 1e9, group = null, of } = {}) {
    if (model >= nModel || model < 0) { dropped++; return null; }
    near ??= 0; if (!(far > 0)) far = 1e30;
    covOn = !!gap && (gap.opens(model) || of !== undefined);
    const h = upload(piece, matBase, true, near, far, group);
    covOn = false;
    if (!h) return null;
    h.model = model; h.near = near; h.far = far;
    if (h.cov) {
      const f = new Float32Array(h.cov.rec.buffer);
      h.cov.n = new Float32Array(h.nC); h.cov.f = new Float32Array(h.nC);
      for (let k = 0; k < h.nC; k++) {
        h.cov.n[k] = f[k * 16 + 8]; h.cov.f[k] = f[k * 16 + 9];
      }
    }
    if (piece.wcBox) { h.lo = piece.wcBox.slice(0, 3); h.hi = piece.wcBox.slice(3); }
    let m = models.get(model);
    if (!m) models.set(model, (m = { levels: [], most: 0 }));
    m.levels.push(h); m.most = Math.max(m.most, h.nC);
    if (group) m.shared = h.shared = group[2] + (group[3] ? 10000 : 0);
    if (h.cov) { h.baked = near; gap.modelAdded(h.id, model, near, far, of); bare?.model(model); }
    modelsDirty = true;
    return h.id;
  }

  function dropPiece(id) {
    const h = handles.get(id);
    if (!h) return;
    handles.delete(id); changed ||= WATCHED;
    curbBanks.dropped(id);
    if (h.late) late.delete(h);
    gap?.dropped(id);
    shatter?.drop(h);
    if (h.cov) { gap.modelDropped(id, h.model); bare?.gone(h.model, id); } else bare?.drop(id);
    H?.drop(id);
    if (h.used) tex.unpin(h.used);
    verts.release(h.va, h.nV); idx.release(h.ia, h.nW);
    clearRange(cls.buf, h.ca * 64, h.nC * 64); cls.release(h.ca, h.nC);
    app.peek?.cut?.dropped?.(id);
    cvr.dropped(id);
    for (let i = 0; i < h.nI * 16; i += dead.length) d.queue.writeBuffer(tab, (L.inst + h.inst * 4) * 16 + i * 4, dead, 0, Math.min(dead.length, h.nI * 16 - i));
    instR.release(h.inst, h.nI);
    X?.trunks?.drop(id);
    resTris -= h.tris; resBlend -= h.blend; resInst -= h.nI; resExpand -= h.expand; resShown -= h.shown;
    if (h.model >= 0) {
      const m = models.get(h.model);
      m.levels.splice(m.levels.indexOf(h), 1);
      m.most = Math.max(0, ...m.levels.map((l) => l.nC));
      if (!m.levels.length) { models.delete(h.model); clearRange(tab, (L.model + h.model * 2) * 16, 32); }
      modelsDirty = true;
    }
  }

  function syncModels() {
    const lent = (bare?.stands() ?? []).filter(([id]) => !models.has(id));
    if (!lent.length) { syncOwn(); return; }
    const add = () => { for (const [id, h] of lent) models.set(id, { levels: [h], shared: h.shared }); }, drop = () => { for (const [id] of lent) models.delete(id); }, own = recount;
    recount = () => { drop(); own(); add(); };
    add();
    try { syncOwn(); } finally { recount = own; drop(); }
  }
  function syncOwn() {
    modelsDirty = false;
    if (late.size) { recount(); if (!app.lateModels) { for (const h of late) h.late = null; late.clear(); } }
    let top = 0, nl = 0;
    for (const [id, m] of models) { top = Math.max(top, id + 1); nl += m.levels.length; }
    if (!top) return;
    const hb = new ArrayBuffer(top * 32), hu = new Uint32Array(hb), hf = new Float32Array(hb);
    const lb = new ArrayBuffer(Math.max(1, nl) * 16), lu = new Uint32Array(lb), lf = new Float32Array(lb);
    let k = 0;
    for (const [id, m] of models) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], first = k;
      let n0 = Infinity, f0 = 0;
      for (const l of m.levels) {
        if (!l.nC || k >= nLevel) continue;
        for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], l.lo[a]); hi[a] = Math.max(hi[a], l.hi[a]); }
        lu[k * 4] = l.ca; lu[k * 4 + 1] = l.nC; lf[k * 4 + 2] = l.near; lf[k * 4 + 3] = l.far; k++;
        n0 = Math.min(n0, l.near); f0 = Math.max(f0, l.far);
      }
      if (k === first) continue;
      const o = id * 8;
      for (let a = 0; a < 3; a++) hf[o + a] = (lo[a] + hi[a]) / 2;
      hf[o + 3] = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
      hu[o + 4] = first; hu[o + 5] = k - first; hf[o + 6] = m.shared && n0 <= 0 ? -m.shared : n0; hf[o + 7] = f0;
    }
    d.queue.writeBuffer(tab, L.model * 16, hb);
    if (k) d.queue.writeBuffer(tab, L.level * 16, lb, 0, k * 16);
  }

  function setMaterials(row, bytes) {
    const b = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
    const n = Math.min(b.byteLength >> 6, nMat - row);
    if (n < b.byteLength >> 6) dropped++;
    if (n <= 0) return;
    d.queue.writeBuffer(tab, (L.mat + row * 4) * 16, b, 0, n * 64);
    if (X) X.materials(row, b, n);
    H?.materials(row, b, n);
    if (multi || tex.later.length) {
      const u = b.byteOffset & 3 ? new Uint32Array(b.slice(0, n * 64).buffer) : new Uint32Array(b.buffer, b.byteOffset, n * 16);
      if (multi) { tex.materials(row, u); return; }
      for (let i = 0; i < n * 16; i += 16) for (let k = 0; k < 4; k++) if (u[i + 8 + k] !== NONE) tex.use(u[i + 8 + k], k);
    }
  }

  // ---- readback and timing
  const timed = d.features.has('timestamp-query') && !Q.has('notime');
  const NQ = 2 * (MAXV + 6);
  const qset = timed ? d.createQuerySet({ type: 'timestamp', count: NQ }) : null;
  const qres = timed ? d.createBuffer({ size: NQ * 8, usage: U.QUERY_RESOLVE | U.COPY_SRC }) : null;
  const RB = Math.ceil(((C_G + NG) * 4) / 256) * 256; // counters then timestamps
  const st = { draws: 0, tris: 0, clusters: 0, geoMB: 0, texMB: 0, targetMB: 0, mainTris: 0, shadowTris: 0, mainClusters: 0, shadowClusters: 0, shadowViews: 0,
    residentTris: 0, residentClusters: 0, residentInsts: 0, geoUsedMB: 0, texUsedMB: 0, textures: 0, texArrays: 0, texSlots: multi ? (slots >= 8 ? slots * banks : slots) : Math.max(1, slots - tex.extra), texBanks: 1, occluded: 0, occludedTris: 0, overflow: 0, refused: 0 };
  if (timed) { st.gpuMs = 0; st.gpu = { cull: 0, shadow: 0, main: 0, blend: 0, other: 0 }; }
  const kinds = ['cull', 'shadow', 'main', 'blend'];
  const tw = [];
  for (let i = 0; i < NQ / 2; i++) tw.push({ querySet: qset, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 });
  let nq = 0;
  const qk = new Uint8Array(NQ / 2);
  let rb = null;
  const stamp = (desc, k) => { if (timed) { if (rb) { desc.timestampWrites = tw[nq]; qk[nq++] = k; } else desc.timestampWrites = undefined; } return desc; };
  const ring = [0, 1, 2].map(() => {
    const r = { buf: d.createBuffer({ size: RB + NQ * 8, usage: U.MAP_READ | U.COPY_DST }), busy: false, nq: 0, k: new Uint8Array(NQ / 2), views: 0, gen: 0 };
    r.done = () => { read(r); r.buf.unmap(); r.busy = false; };
    r.fail = () => { r.busy = false; };
    r.map = () => { r.buf.mapAsync(GPUMapMode.READ).then(r.done, r.fail); };
    return r;
  });
  let growE = 0, growI = 0, growC = 0, lastCand = 0, lastEnt = 0;
  const acc = new Float64Array(5);
  function read(r) {
    const m = r.buf.getMappedRange(), u = new Uint32Array(m, 0, C_G + NG);
    let draws = 0, mt = 0, stt = 0, mc = 0, sc = 0;
    const nb = SHADOW0 + (r.views - 1) * 2;
    for (let q = 0; q < nb * banks; q++) {
      const b = q % nb, o = (Math.floor(q / nb) * NB + b) * 8;
      const n = u[o], c = u[o + 5];
      if (!n) continue;
      draws++;
      if (b < SHADOW0) { mt += n / 3; mc += c; } else { stt += n / 3; sc += c; }
    }
    st.occluded = u[C_G + G.culled]; st.occludedTris = u[C_G + G.culledIdx] / 3;
    inmask?.read(u, C_G);
    lastCand = u[C_G + G.cand]; lastEnt = u[C_G + G.entries];
    st.draws = draws; st.mainTris = mt; st.shadowTris = stt; st.tris = mt + stt;
    st.mainClusters = mc; st.shadowClusters = sc; st.clusters = mc + sc; st.shadowViews = r.views - 1;
    const e = u[C_G + G.entries], c = u[C_G + G.chunks], i = u[C_G + G.idx];
    st.overflow = u[C_G + G.overflow];
    if (r.gen === gen) {
      const we = Math.max(e, lastCand);
      if ((we > out.entries * 0.8 && out.entries < maxEntries) || (i > out.indices * 0.8 && out.indices < maxIdx) || c > out.chunks * 0.8) {
        growE = Math.max(out.entries, we * 1.4); growI = Math.max(out.indices, i * 1.4); growC = Math.max(out.chunks, c * 1.5);
      }
    }
    if (timed && r.nq) {
      const t = new BigUint64Array(m, RB, r.nq * 2);
      acc.fill(0);
      let sum = 0, start = 0n, end = 0n, last = 0n;
      for (let q = 0; q < r.nq; q++) {
        const a = t[q * 2], b = t[q * 2 + 1];
        if (b < a || a === 0n) continue;
        const ms = Number(b - a) / 1e6;
        if (ms > 5000) continue;
        if (start === 0n || a < start) start = a;
        if (b > last) last = b;
        if (r.k[q] === 4) continue;
        acc[r.k[q]] += ms;
        // Passes may overlap on tiled GPUs; count shared time once.
        const from = a > end ? a : end;
        if (b > from) { sum += Number(b - from) / 1e6; end = b; }
      }
      // The whole frame, from culling to the end of post-processing.
      const span = last > start ? Number(last - start) / 1e6 : 0;
      st.gpuMs = span < 10000 ? Math.max(span, sum) : sum;
      for (let k = 0; k < 4; k++) st.gpu[kinds[k]] = acc[k];
      st.gpu.other = Math.max(0, st.gpuMs - sum);
    }
  }

  // ---- frame
  const cdesc = { label: 'cull' }, ldesc = { label: 'cull-late' }, zdesc = { label: 'pyramid' }, edesc = { label: 'frame-end' };
  const sdesc = [];
  for (let i = 0; i < MAXV; i++) sdesc.push({ label: 'shadow', colorAttachments: [], depthStencilAttachment: { view: null, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
  const mdesc = { label: 'main', colorAttachments: [{ view: null, loadOp: 'clear', storeOp: 'store', clearValue: S.clear }], depthStencilAttachment: { view: null, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } };
  const m2desc = { label: 'main-late', colorAttachments: [{ view: null, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: null, depthLoadOp: 'load', depthStoreOp: 'store' } };
  const bdesc = { label: 'blend', colorAttachments: [{ view: null, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: null, depthLoadOp: 'load', depthStoreOp: 'store' } };
  const sw = (k) => app.switch?.(k) ?? { on: app.on ? app.on(k) : true };
  const shadows = sw('shadow'), occ = sw('occ'), cull = sw('cull');
  let twoPhase = Q.get('occ') !== '1';
  let canOcc = true, probed = false;
  // Occlusion needs a sampleable depth view; fall back quietly if shade's is not.
  function bindDepth() {
    depthFor = S.depthView; pyrValid = false;
    if (!probed) d.pushErrorScope('validation');
    depthGroup = d.createBindGroup({ layout: dl, entries: [{ binding: 0, resource: S.depthView }] });
    if (!probed) { probed = true; d.popErrorScope().then((e) => { if (e) { canOcc = false; console.warn('render: depth view cannot be sampled; occlusion culling is off'); } }); }
  }
  const queue = d.queue, hasActors = !!app.world?.actors;
  let tick = 0, lcg = 1, eager = 8, lastNv = 0, lastMode = -1;
  let sized = 0;
  const EMPTY = [];

  function dispatch(p, n) {
    const g = Math.ceil(n / 64);
    if (g <= 0) return;
    const x = Math.min(g, 32768);
    p.dispatchWorkgroups(x, Math.ceil(g / x));
  }
  function setView(v, m, eye) {
    const o = v * 64;
    viewData.set(m, o);
    viewData[o + 16] = eye[0]; viewData[o + 17] = eye[1]; viewData[o + 18] = eye[2]; viewData[o + 19] = v;
    planes(m, cu, CU_HEAD + v * CU_VIEW);
  }
  function open(enc, desc, v, k, group2) {
    const p = enc.beginRenderPass(stamp(desc, k));
    p.setBindGroup(0, g0b, viewOff, v, 1);
    if (group2) p.setBindGroup(2, group2);
    p.setBindGroup(1, g1b[0]); bound = 0;
    if (X) p.setBindGroup(3, X.group);
    p.setIndexBuffer(out.idx, 'uint32');
    if (desc === mdesc && X?.wturf) X.wturfPass = p;
    return p;
  }
  const groups = (n) => Math.max(1, Math.min(2048, Math.ceil(n)));
  function pyramid(p) {
    p.setBindGroup(0, clb); p.setBindGroup(1, depthGroup);
    p.setPipeline(C.pyr0); p.dispatchWorkgroups(pyr.w / 8, pyr.h / 8);
    p.setPipeline(C.pyr1); p.dispatchWorkgroups(1);
  }
  let bound = 0;
  let issued = 0;
  const inmask = app.embedded ? createInmask(app, L, !!gp, { src: castsSrc ?? cullSrc, layout: cl0, config: X?.config, now: () => ({ verts: verts.buf, tab, ent: out.ent, idx: out.idx, ctr }) }) : null;
  if (inmask) app.inmask = inmask.api;
  const draw = (p, pipe, b, k = 0) => {
    issued++;
    if (k !== bound) { p.setBindGroup(1, g1b[k]); bound = k; }
    p.setPipeline(pipe); p.drawIndexedIndirect(args, (k * NB + b) * 32);
  };
  const solid = (p, b) => { for (let k = 0; k < g1b.length; k++) {
    if (UF?.on) { UF.draw(b, k, (pipe, x, off) => { if (off === undefined) draw(p, pipe, x, k); else { if (k !== bound) { p.setBindGroup(1, g1b[k]); bound = k; } p.setPipeline(pipe); issued++; p.drawIndexedIndirect(args, NB * 32 * banks + off); } }, pOpaque, pCut, pFade); continue; }
    draw(p, pOpaque, b, k); if (pFade) draw(p, pFade, b ? 6 : 5, k); draw(p, pCut, b + 1, k); } }; X?.wturf?.renderer({ g0, g0b, viewOff, ctr, args, argsAt: NB * 32 * banks, pass: () => X.wturfPass, now: () => ({ verts: verts.buf, tab, ent: out.ent, idx: out.idx }), restore: (p) => { p.setBindGroup(0, g0b, viewOff, 0, 1); p.setBindGroup(1, g1b[0]); bound = 0; issued++; } });

  const carve = app.embedded ? (app.carve = createCarve(app, L, !!gp, () => ({ verts: verts.buf, tab, ent: out.ent, idx: out.idx, ctr, entries: out.entries, indices: out.indices }))) : null;

  const glaze = app.embedded ? (app.doorview = createGlazing(app, TARGETS.color)) : null;
  // A stood-in survey may replace the blended pipeline or share its families over several.
  const blended = (p, k) => { const l = UF?.blend?.(); if (l) for (const x of l) draw(p, x, 2, k); else draw(p, pBlend, 2, k); };
  const glazeOpen = (enc, desc) => open(enc, desc, 0, 3, S.group), glazeFill = (p) => { for (let k = 0; k < g1b.length; k++) blended(p, k); };

  function frame(enc, f, target, actors) {
    tex.flush();
    lfTex?.frame(f);
    issued = 0;
    if (bare?.flush(models)) modelsDirty = true;
    if (modelsDirty) syncModels();
    if (X) { X.frame(f); X.run(f); if (!Q.has('occ')) twoPhase = X.tune.occ !== 1; }
    if (gap && gapPipes) { const m = gapPipes.look([pOpaque, pCut, pFade], f.dt || 0); if (gapPipes.changed) gap.unbuilt(m); }
    if (gap?.frame(f)) changed = true;
    if (gap) { gap.tell?.(); if (modelsDirty) syncModels(); }
    if (changed) { changed = false; eager = Math.max(eager, 2); S.gcSunMoved?.(); }
    app.tag = 'shade';
    let sv = S.begin(enc, f) ?? EMPTY;
    if (!shadows.on) sv = EMPTY;
    const nv = 1 + Math.min(sv.length, MAXV - 1);
    // Make room ahead of readback, above all for frames that redraw every shadow cascade.
    const k = nv > 2 ? 1.3 : 0.75, want = (resTris + resShown * 300) * k;
    if (want > sized * 1.25) {
      sized = want;
      const e = Math.min((cls.r.used + resShown) * k, 1 << 20), i = Math.min(want, 24e6, listRoom(app)), c = resInst / 2 + resShown / CHUNK;
      if (e > out.entries || i > out.indices || c > out.chunks) { growE = Math.max(growE, out.entries, e); growI = Math.max(growI, out.indices, i); growC = Math.max(growC, out.chunks, c); }
    }
    cvr.frame(f); cvr.send();
    if (f.width !== cui[48] || f.height !== cui[49]) {
      if (cui[48]) { pyr = pyrSize(f.width, f.height); if (!growE) { growE = out.entries; growI = out.indices; growC = out.chunks; } }
      cui[48] = f.width; cui[49] = f.height;
    }
    if (growE) { sizeOut(growE, growI, growC); growE = 0; eager = 4; }
    if (dirty || texV !== tex.version) bind();
    if (depthFor !== S.depthView) bindDepth();
    // Counts and timings come back every few frames, unevenly spaced so they don't lock onto shadow cascade
    // cycles, and at once after a change.
    nq = 0; rb = null;
    if (nv > 3 && nv > lastNv) eager = Math.max(eager, 1);
    lastNv = nv;
    if (eager > 0 || --tick <= 0) {
      for (let i = 0; i < ring.length; i++) if (!ring[i].busy) { rb = ring[i]; break; }
      if (rb) { if (eager > 0) eager--; lcg = (lcg * 1103515245 + 12345) & 0x7fffffff; tick = 3 + ((lcg >> 8) % 5); }
    }

    const F = frameData;
    F.set(f.viewProj, 0); F.set(f.invViewProj, 16); F.set(f.view, 32);
    F[48] = f.eye[0]; F[49] = f.eye[1]; F[50] = f.eye[2]; F[51] = f.t;
    const sx = f.sun[0], sy = f.sun[1], sz = f.sun[2], sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
    F[52] = sx / sl; F[53] = sy / sl; F[54] = sz / sl; F[55] = f.dt;
    F[56] = f.width; F[57] = f.height; F[58] = 1 / f.width; F[59] = 1 / f.height;

    setView(0, f.viewProj, f.eye); steady.set(f, viewData, 0);
    for (let v = 1; v < nv; v++) { const w = sv[v - 1]; setView(v, w.viewProj, f.eye); cu[CU_HEAD + v * CU_VIEW + 24] = cull.on ? (w.minCaster ?? 0) * (X ? X.tune.shadowMin : 1) : 0; }
    if (X) X.knobs(cu, CU_HEAD + 24, f);
    X?.trunks?.send(tab);
    cu[0] = f.eye[0]; cu[1] = f.eye[1]; cu[2] = f.eye[2];
    const useOcc = canOcc && occ.on && cull.on && (!X || X.tune.occ !== 0);
    let mode = cull.on ? 0 : MODE.nocull;
    if (useOcc) mode |= (twoPhase ? MODE.two : 0) | (pyrValid ? MODE.prev : 0);
    const two = useOcc && twoPhase;
    if ((mode & ~MODE.prev) !== lastMode) { lastMode = mode & ~MODE.prev; eager = Math.max(eager, 4); }
    cui[4] = cls.r.top; cui[5] = instR.top; cui[6] = nv; cui[7] = mode;
    cui[8] = out.entries; cui[9] = out.indices; cui[10] = out.chunks; cui[11] = out.cand;
    cu.copyWithin(28, 12, 28); cu.set(f.viewProj, 12);
    cui[44] = pyr.w; cui[45] = pyr.h; cui[46] = pyr.levels; cui[47] = out.chunks * 4 + out.cand * 2; cui[50] = out.chunks * 4; cui[51] = cui[47] + pyr.n;
    queue.writeBuffer(uniBuf, 0, uni, 0, VIEW_AT / 4 + nv * 64);

    app.tag = 'cull';
    const most = cui[4] + resShown;
    let p = enc.beginComputePass(stamp(cdesc, 0));
    const K = inmask ? inmask.kernels(p, C, f) : C;
    p.setBindGroup(0, clb);
    p.setPipeline(C.clear); dispatch(p, C_SIZE);
    p.setPipeline(K.cullStatic); dispatch(p, cui[4]);
    if (cui[5]) {
      p.setPipeline(C.cullInst); dispatch(p, cui[5]);
      p.setPipeline(K.expand); p.dispatchWorkgroups(groups((resShown + resInst * CHUNK * 0.5) / 64));
    }
    p.setPipeline(C.finish); p.dispatchWorkgroups(1);
    if (resBlend && !two) { p.setPipeline(C.sortBlend); p.dispatchWorkgroups(g1b.length); }
    p.setPipeline(C.fill); p.dispatchWorkgroups(groups((lastEnt ? lastEnt * 1.5 + 256 : most) / 4));
    if (carve?.on) carve.run(p, false);
    inmask?.tris(p, false, groups((lastEnt ? lastEnt * 1.5 + 256 : most) / 4));
    p.end();
    enc.copyBufferToBuffer(ctr, 0, args, 0, multi ? g1b.length * NB * 32 : (SHADOW0 + (nv - 1) * 2) * 32);
    if (UF?.on) enc.copyBufferToBuffer(ctr, C_SIZE * 4, args, NB * 32 * banks, ufWords * 4);
    if (actors) { app.tag = 'actors'; actors.prepare(enc, f); }

    app.tag = 'shadow';
    const sg = S.shadowGroup !== undefined ? S.shadowGroup : S.group;
    for (let v = 1; v < nv; v++) {
      const view = sv[v - 1], b = SHADOW0 + (v - 1) * 2;
      sdesc[v].depthStencilAttachment.view = view.view;
      p = open(enc, sdesc[v], v, 1, sg);
      draw(p, pDepth, b); for (let k = 0; k < g1b.length; k++) draw(p, pDepthCut, b + 1, k);
      if (actors) actors.draw(p, 'shadow', view);
      p.end();
      app.hooks?.run('shadow', enc, f, null, view);
    }
    S.gcSunBuild?.(enc);
    app.tag = 'main'; if (UF?.on) X.wturf?.before(enc);
    mdesc.colorAttachments[0].view = S.colorView; mdesc.colorAttachments[0].clearValue = S.clear; mdesc.depthStencilAttachment.view = S.depthView;
    // An embedder drawing indoors may have filled the depth already.
    mdesc.depthStencilAttachment.depthLoadOp = app.solo?.covered?.() ? 'load' : 'clear';
    p = open(enc, mdesc, 0, 2, S.group);
    solid(p, 0);
    if (two) {
      p.end();
      app.tag = 'cull';
      p = enc.beginComputePass(stamp(ldesc, 0));
      pyramid(p);
      p.setPipeline((inmask ? inmask.later(p, C) : C).cullLate); p.dispatchWorkgroups(groups((lastCand * 1.5 + 1024) / 64));
      p.setPipeline(C.finishLate); p.dispatchWorkgroups(1);
      if (resBlend) { p.setPipeline(C.sortBlend); p.dispatchWorkgroups(g1b.length); }
      p.setPipeline(C.fillLate); p.dispatchWorkgroups(groups((lastCand * 1.5 + 256) / 4));
      if (carve?.on) carve.run(p, true);
      inmask?.tris(p, true, groups((lastCand * 1.5 + 256) / 4));
      p.end();
      if (multi) enc.copyBufferToBuffer(ctr, 0, args, 0, g1b.length * NB * 32); else enc.copyBufferToBuffer(ctr, 64, args, 64, X ? 160 : 96);
      if (UF?.on) enc.copyBufferToBuffer(ctr, C_SIZE * 4, args, NB * 32 * banks, ufWords * 4);
      app.tag = 'main';
      m2desc.colorAttachments[0].view = S.colorView; m2desc.depthStencilAttachment.view = S.depthView;
      p = open(enc, m2desc, 0, 2, S.group);
      solid(p, 3);
    }
    if (actors) actors.draw(p, 'main');
    p.end();
    if (useOcc && !two) {
      app.tag = 'cull';
      p = enc.beginComputePass(stamp(zdesc, 0));
      pyramid(p); p.end();
    }
    pyrValid = useOcc;
    inmask?.end();
    if (S.middle) { app.tag = 'middle'; S.middle(enc, f); }
    const late = hasActors && actors;
    if (resBlend || late) {
      app.tag = 'blend';
      const wg = resBlend && X?.wgeo?.prepare(enc, f, g1b, out.idx);
      bdesc.colorAttachments[0].view = S.colorView; bdesc.depthStencilAttachment.view = S.depthView;
      p = open(enc, bdesc, 0, 3, S.group);
      const bl = resBlend && UF?.blend?.();
      if (wg) issued += X.wgeo.draw(p, g1b, bl ? bl[0] : pBlend, bl);
      else if (resBlend) for (let k = 0; k < g1b.length; k++) blended(p, k);
      if (late) actors.draw(p, 'blend');
      p.end();
    }
    if (glaze?.on) glaze.draw(enc, f, S.depthView, glazeOpen, resBlend ? glazeFill : null);
    st.issued = issued;
    app.tag = 'post';
    S.end(app.solo ? app.hooks.tail(enc) : enc, f, target);
    app.tag = null;

    if (rb) {
      const r = rb;
      if (timed) { p = enc.beginComputePass(stamp(edesc, 4)); p.setBindGroup(0, clb); p.setPipeline(C.mark); p.dispatchWorkgroups(1); p.end(); }
      r.busy = true; r.views = nv; r.nq = nq; r.gen = gen; r.k.set(qk);
      enc.copyBufferToBuffer(ctr, 0, r.buf, 0, (C_G + NG) * 4);
      if (timed) { enc.resolveQuerySet(qset, 0, nq * 2, qres, 0); enc.copyBufferToBuffer(qres, 0, r.buf, RB, nq * 16); }
      queueMicrotask(r.map);
    }
  }

  if (X) X.attach({
    /** One extra view, culled and drawn in a submission of its own. */
    capture(f, v) {
      if (gap?.flush()) { changed = true; if (modelsDirty) syncModels(); }
      if (dirty || texV !== tex.version) bind();
      const keep = cu.slice(12, 28), F = frameData;
      F.set(f.viewProj, 0); F.set(f.invViewProj, 16); F.set(f.view, 32);
      F[48] = f.eye[0]; F[49] = f.eye[1]; F[50] = f.eye[2]; F[51] = f.t;
      const sl = Math.hypot(f.sun[0], f.sun[1], f.sun[2]) || 1;
      F[52] = f.sun[0] / sl; F[53] = f.sun[1] / sl; F[54] = f.sun[2] / sl; F[55] = f.dt;
      F[56] = f.width; F[57] = f.height; F[58] = 1 / f.width; F[59] = 1 / f.height;
      setView(0, f.viewProj, f.eye); steady.set(f, viewData, 0); X.knobs(cu, CU_HEAD + 24, f, v);
      cu[0] = f.eye[0]; cu[1] = f.eye[1]; cu[2] = f.eye[2];
      cui[4] = cls.r.top; cui[5] = instR.top; cui[6] = 1; cui[7] = 0;
      cui[8] = out.entries; cui[9] = out.indices; cui[10] = out.chunks; cui[11] = out.cand;
      cu.set(f.viewProj, 12);
      cui[44] = pyr.w; cui[45] = pyr.h; cui[46] = pyr.levels; cui[47] = out.chunks * 4 + out.cand * 2; cui[50] = out.chunks * 4; cui[51] = cui[47] + pyr.n;
      queue.writeBuffer(uniBuf, 0, uni, 0, VIEW_AT / 4 + 64);
      cu.set(keep, 12);
      const T = X.target(f, v), enc = d.createCommandEncoder();
      let p = enc.beginComputePass();
      p.setBindGroup(0, clb);
      p.setPipeline(C.clear); dispatch(p, C_SIZE);
      p.setPipeline(C.cullStatic); dispatch(p, cui[4]);
      if (cui[5]) { p.setPipeline(C.cullInst); dispatch(p, cui[5]); p.setPipeline(C.expand); p.dispatchWorkgroups(groups((resShown + resInst * CHUNK * 0.5) / 64)); }
      p.setPipeline(C.finish); p.dispatchWorkgroups(1);
      if (resBlend) { p.setPipeline(C.sortBlend); p.dispatchWorkgroups(g1b.length); }
      p.setPipeline(C.fill); p.dispatchWorkgroups(groups((cui[4] + resShown) / 4));
      p.end();
      enc.copyBufferToBuffer(ctr, 0, args, 0, g1b.length * NB * 32);
      rb = null;
      p = open(enc, T.desc, 0, 2, S.group);
      for (let k = 0; k < g1b.length; k++) { draw(p, capPipes[0], 0, k); draw(p, capPipes[1], 1, k); }
      if (resBlend && v.blend !== false) for (let k = 0; k < g1b.length; k++) draw(p, pBlend, 2, k);
      p.end();
      v.done?.(enc, T.depth);
      queue.submit([enc.finish()]);
    },
  });

  const r1 = (x) => Math.round(x / 1e5) / 10;
  function stats() {
    st.geoMB = r1(verts.bytes + idx.bytes + cls.bytes + tab.size + out.ent.size + out.idx.size + out.job.size);
    st.geoUsedMB = r1(verts.r.used * 32 + idx.r.used * 4 + cls.r.used * 64 + instR.used * 64);
    st.texMB = r1(tex.bytes); st.texUsedMB = r1(tex.usedBytes);
    st.targetMB = S.targetMB ?? 0;
    if (room) st.room = room.info;
    st.residentTris = resTris / 3; st.residentClusters = cls.r.used; st.residentInsts = resInst;
    let n = 0, a = 0;
    for (let i = 0; i < tex.cls.length; i++) n += tex.cls[i].live;
    tex.room2Stats?.(st);
    if (multi) { a = tex.arrays; st.texBanks = tex.count; } else for (let i = 0; i < slots; i++) if (tex.arrays[i]) a++;
    st.textures = n; st.texArrays = a; st.refused = dropped + tex.failed;
    return st;
  }

  cvr.attach({ models, kept: (id) => H?.kept(id), version: () => H?.version ?? 0, write: (row, w, n) => d.queue.writeBuffer(tab, row * 16, w, 0, n * 4), pipes: () => [pOpaque, pCut, pFade, pBlend], stir: () => { changed = true; } });
  const R = {
    targets: TARGETS, shade: S, frameLayout: g0, frameGroup: g0b, actorsBlend: true,
    addPiece, addModel, dropPiece, setMaterials, hide: H,
    textureSlot: (c, format) => tex.slot(c, format),
    uploadTexture: (c, l, data) => tex.upload(c, l, data),
    dropTexture: (c, l) => { lfTex?.forget(c, l); tex.drop(c, l); },
    frame, stats, compiled: X?.wgeo?.ready ? Promise.all([settled, X.wgeo.ready]).then(([c]) => c) : settled, counts: st,
  };
  sig?.attach(R, (m) => models.has(m));
  if (typeof S.resize === 'function') R.resize = (w, h) => S.resize(w, h);
  R.texMulti = multi;
  if (typeof S.setTime === 'function') R.setTime = (h) => S.setTime(h);
  H?.wrap(R, app);
  return R;
}
