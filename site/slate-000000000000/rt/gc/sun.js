// gc-sun: sun shadows of static scenery from prefiltered cascades.
// Each redrawn cascade of the three contact-hardened ones is filtered once into a pyramid of two-layer coverage.
// A pixel reads its widest level; most stop there. Inside a penumbra one more read takes the level that matches
// the gap to the casters, and at contact a few compare taps of the depth itself. Cascades hold only static casters,
// so they are kept, with some slack, until the view leaves them or scenery changes.
// Switches: gc-sun, gc-sun-filter, gc-sun-hold, gc-sun-leaf. ?gclive=1 compiles both paths for live toggling.
import { NC } from '../shade-csm.js';
import { FILTER } from '../ultra/r-shadow-filter.js';
import { LAYOUT } from '../ultra/r-shadow-csm.js';
import { inspect, link, intoLean } from './sun-link.js';
import { adopt } from './sun-mover.js';
import { others, watch } from './sun-watch.js';
import { LEVELS, BLOCK, reach, buildWGSL, surfaceWGSL, leafWGSL } from './sun-wgsl.js';

const SOFT = FILTER.soft;
/** Slack around held cascades, as a share of their half width. */
const SLACK = [0.12, 0.1, 0.08, 0.08, 0.1];
/** Frames a held cascade may age after scenery changed, and regardless. */
const STALE = [8, 15, 45, 90, 180], AGE = [120, 180, 300, 450, 600], SWAY = [6, 12];
/** Share of the spare room put ahead of a moving eye. */
const LEAD = 0.6;
/** Radians a drifting sun may turn before each held cascade is redrawn. At 0.125 degrees a second the nearest is redrawn every 0.37 s. */
const DRIFT = [0.0008, 0.0012, 0.0025, 0.005, 0.01];
/** A turn this large in one frame is a jump: every cascade is redrawn at once. */
const JUMP = 0.01;
const PARTS = ['filter', 'hold', 'leaf'];

/** Adds gc-sun to the composed plugins. Whatever goes wrong leaves the original path. */
export async function install(app, ctx, plugs) {
  const state = { on: false, why: '' };
  app.gc = { ...app.gc, sun: state };
  try { return await setup(app, ctx, plugs, state); } catch (e) { state.on = false; state.why = String(e?.message ?? e).slice(0, 200); return null; }
}

async function setup(app, ctx, plugs, state) {
  const Q = ctx.Q, d = ctx.device;
  const live = Q.has('gclive') && Q.get('gclive') !== '0';
  const sw = { all: app.switch?.('gc-sun', () => sync()) ?? { on: true } };
  for (const p of PARTS) sw[p] = app.switch?.(`gc-sun-${p}`, () => sync()) ?? { on: true };
  let sync = () => {};
  const is = (p) => sw.all.on && sw[p].on;
  const no = (why) => { state.why = why; return null; };
  if (!live && !sw.all.on) return no('off');
  if (!app.embedded) return no('only inside the game, where cascades hold static casters alone');
  if (ctx.shared.rShadow?.version !== 2) return no('r-shadow v2 is not loaded');
  // The low tier's fixed kernel stays; its cascades are still held.
  const low = (Q.get('tier.r-shadow') ?? Q.get('q.r-shadow') ?? Q.get('tier') ?? Q.get('q')) === 'low';
  const tod = ctx.shared.rTod?.shadow ?? null;
  let Mover = null;
  if (tod) {
    Mover = (await import('../ultra/r-tod-shadow-csm.js').catch(() => null))?.Mover;
    if (!Mover || !['update', 'holds', 'place', 'tailRows', 'reachOf', 'reset'].every((k) => typeof Mover.prototype[k] === 'function')) return no('unknown moving cascades');
  }
  const size = +(Q.get('shadowsize') ?? 2048);
  if (size < 256 || size & (size - 1)) return no(`cascade size ${size}`);

  // Live switches ride in a uniform of their own: gc-lean compiles the shared cost switches into its shaders.
  const flag = live ? d.createBuffer({ label: 'gc-sun.live', size: 16, usage: 0x48 }) : null, bits = new Uint32Array(4);
  const builds = !low && (live || is('filter') || is('leaf'));

  const N = size / 2, NB = size / BLOCK, FMT = 'rgba16float';
  const module = builds && d.createShaderModule({ label: 'gc-sun', code: buildWGSL(size) });
  const C = 4, E = (binding, e) => ({ binding, visibility: C, ...e });
  const U_ = E(0, { buffer: {} }), SRC = E(1, { texture: { sampleType: 'depth' } }), NEAR = E(2, { sampler: { type: 'non-filtering' } });
  const SPAN = E(3, { buffer: { type: 'storage' } }), CUT = E(4, { buffer: { type: 'storage' } }), DST = E(5, { storageTexture: { format: FMT } });
  const PREV = E(6, { texture: {} }), LIN = E(7, { sampler: {} });
  const defs = { blocks: [U_, SRC, NEAR, SPAN], cuts: [U_, SPAN, CUT], split: [U_, SRC, NEAR, CUT, DST], down: [DST, PREV, LIN] };
  const P = {};
  try {
    if (builds) await Promise.all(Object.entries(defs).map(async ([k, entries]) => {
      const layout = d.createBindGroupLayout({ label: 'gc-sun.' + k, entries });
      P[k] = { layout, pipe: await d.createComputePipelineAsync({ label: 'gc-sun.' + k, layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint: k } }) };
    }));
  } catch (e) { return no(`build failed: ${e.message ?? e}`); }

  const map = !builds ? null : d.createTexture({ label: 'gc-sun.map', size: [N, N, SOFT], format: FMT, mipLevelCount: LEVELS, usage: 4 | 8 });
  // An explicit level count keeps the binding packer from freezing this map into its buffer.
  const view = map?.createView({ dimension: '2d-array', mipLevelCount: LEVELS });
  const span = builds && d.createBuffer({ label: 'gc-sun.span', size: NB * NB * 8, usage: 0x80 }), cut = builds && d.createBuffer({ label: 'gc-sun.cut', size: NB * NB * 4, usage: 0x80 });
  const near = d.createSampler(), lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  let bytes = builds ? NB * NB * 12 : 0; for (let l = 0; builds && l < LEVELS; l++) bytes += (N >> l) ** 2 * 8 * SOFT;

  const stats = { builds: 0, frames: 0, redraws: 0, mb: +(bytes / 1e6).toFixed(1) };
  let patched = false;
  const when = (p) => (live ? `((gcsLive.x & ${p === 'filter' ? 1 : 2}u) != 0u)` : is(p) ? '' : null);
  const surface = surfaceWGSL({ size, F: FILTER });
  const bindings = !builds ? [] : [['var gcsMap: texture_2d_array<f32>', { texture: { viewDimension: '2d-array' } }, view]];
  if (builds && live) bindings.push(['var<uniform> gcsLive: vec4u', { buffer: {} }, flag]);
  let decls = [];

  function join(src) {
    const I = inspect(src);
    if (I.why) { if (!patched) { state.why = I.why; state.on = false; } return src; }
    if (!patched) decls = [...src.matchAll(/@group\(2\) @binding\(\d+\) var(?:<uniform>)? (gcs\w+):[^;]*;/g)].map((m) => [m[1], m[0] + '\n']);
    patched = true;
    if (builds && !I.leaf && when('leaf') !== null) { state.leaf = 'unknown leaf kernel'; return link(src, I, (p) => (p === 'leaf' ? null : when(p)), surface); }
    return builds ? link(src, I, when, surface + leafWGSL({ F: FILTER, angle: I.angle, K: I.leaf ?? undefined })) : src;
  }

  // gc-lean builds shaders with a filter of its own from the composed one.
  if (builds && when('filter') !== null) {
    const make = d.createShaderModule;
    d.createShaderModule = function (desc) {
      if (patched && typeof desc?.label === 'string' && typeof desc.code === 'string' && (desc.label.startsWith('lean ') || (desc.label.startsWith('ufast ') && desc.code.includes('fn lnSun(')))) {
        const code = intoLean(desc.code, when('filter'), surface, decls);
        if (code === null) state.lean = 'kept its own filter';
        else if (code !== desc.code) { state.lean ??= 'joined'; return make.call(this, { ...desc, code }); }
      }
      return make.call(this, desc);
    };
  }

  let jobs = null, held = false, reads = false, tick = 0, arrive = () => {};
  const watched = app.switch?.('gc-sun-watch') ?? { on: true };
  const took = watch(app, (b) => arrive(b));
  const todo = [];
  const age = new Float64Array(NC), stale = new Uint8Array(NC), B = new Float64Array(6);
  const desc = { label: 'gc-sun' };

  function prepare() {
    const { csm } = ctx;
    const g = (k, list) => d.createBindGroup({ layout: P[k].layout, entries: list.map(([binding, resource]) => ({ binding, resource })) });
    jobs = [];
    for (let c = 0; builds && c < SOFT; c++) {
      const ub = d.createBuffer({ label: 'gc-sun.u', size: 16, usage: 0x48 }), u = [0, { buffer: ub }];
      const src = [1, csm.slots[c].out.view];
      const lv = (l) => map.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: c, arrayLayerCount: 1 });
      const steps = [[P.blocks.pipe, g('blocks', [u, src, [2, near], [3, { buffer: span }]]), NB / 8], [P.cuts.pipe, g('cuts', [u, [3, { buffer: span }], [4, { buffer: cut }]]), NB / 8],
        [P.split.pipe, g('split', [u, src, [2, near], [4, { buffer: cut }], [5, lv(0)]]), N / 8]];
      for (let l = 1; l < LEVELS; l++) steps.push([P.down.pipe, g('down', [[5, lv(l)], [6, lv(l - 1)], [7, lin]]), Math.ceil((N >> l) / 8)]);
      jobs.push({ ub, u: new Float32Array(4), steps });
    }
    sync = () => {
      state.on = patched && sw.all.on;
      if (live && builds) { bits[0] = (is('filter') ? 1 : 0) | (is('leaf') ? 2 : 0); d.queue.writeBuffer(flag, 0, bits); }
      const h = patched && is('hold'), r = builds && patched && (is('filter') || is('leaf'));
      if (h !== held || (r && !reads)) csm.dirty = true;
      held = h; reads = r;
    };
    hold(csm);
    sync();
    ctx.shade.gcSunBuild = run;
    // Any other change the renderer reports, such as hidden objects.
    const moved = others(app, ctx.shade);
    ctx.shade.gcSunMoved = () => { const other = moved(); if (!took() || other || !watched.on) stale.fill(1); };
  }

  function hold(csm) {
    const orig = csm.update, { rows, at } = csm, S = csm.rsh, { U, AT } = ctx;
    let spare = true;
    const H = { slack: SLACK, mover: null, on: () => kept, forced: () => { tick = 0; },
      due(i, must, lag) {
        age[i]++;
        const off = lag / DRIFT[i];
        must ||= off > 2 || (stale[i] && tick < 4);
        // One unforced redraw a frame.
        const slow = csm.instreet?.age ?? 1;
        const may = !must && spare && (off > 1 || (stale[i] && age[i] >= STALE[i] * (stale[i] === 2 ? 4 : 1) * slow) || age[i] >= (windy && i < 2 ? SWAY[i] : AGE[i] * slow));
        if (!must && !may) return false;
        if (may) spare = false;
        age[i] = 0; stale[i] = 0;
        return true;
      } };
    if (Mover) adopt(Mover, H);
    const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
    const LOG = Math.log(LAYOUT.step), quant = (r) => LAYOUT.step ** Math.ceil(Math.log(r) / LOG);
    // Where a world sways all foliage, casters included, the near cascades keep moving at a bounded rate.
    const windy = !!ctx.engine?.config?.wind?.all;
    const seen = new Float64Array(9), last = [0, 0, 0], vel = [0, 0, 0];
    let moved = false, kept = false, known = false;
    // Per cascade, the light direction it was drawn with.
    const drawn = new Float64Array(NC * 3), anchor = [0, 0, 0];
    let anchored = false;

    // envlink's setSun asks for a full redraw by default. While cascades are held, that request follows the drift.
    const link = app.envlink;
    if (link?.setSun) {
      const set = link.setSun;
      link.setSun = function (dir, redraw = true) {
        return set.call(this, dir, kept && !link.snap && !link.fast ? false : redraw);
      };
    }

    /** How far the light turned since the last frame: in the cascades' basis, the frame's sun or the lit sun. */
    function turn(f) {
      let m = 0;
      for (let i = 0; i < 3; i++) {
        const z = csm.Z[i], s = f.sun ? f.sun[i] : 0, u = U[AT.sun + i];
        m = Math.max(m, Math.abs(z - seen[i]), Math.abs(s - seen[3 + i]), Math.abs(u - seen[6 + i]));
        seen[i] = z; seen[3 + i] = s; seen[6 + i] = u;
      }
      if (!known) { known = true; return 0; }
      return m;
    }
    const lag = (i) => Math.hypot(csm.Z[0] - drawn[i * 3], csm.Z[1] - drawn[i * 3 + 1], csm.Z[2] - drawn[i * 3 + 2]);

    function place(f) {
      const list = csm.list, { X, Y, Z } = csm;
      list.length = 0; csm.tick++;
      const e = f.proj, v = f.view, eye = f.eye, tx = 1 / e[0], ty = 1 / e[5];
      const rx = dot(X, v[0], v[4], v[8]) * tx, ry = dot(Y, v[0], v[4], v[8]) * tx, rz = dot(Z, v[0], v[4], v[8]) * tx;
      const ux = dot(X, v[1], v[5], v[9]) * ty, uy = dot(Y, v[1], v[5], v[9]) * ty, uz = dot(Z, v[1], v[5], v[9]) * ty;
      const fx = -dot(X, v[2], v[6], v[10]), fy = -dot(Y, v[2], v[6], v[10]), fz = -dot(Z, v[2], v[6], v[10]);
      const ex = Math.abs(rx) + Math.abs(ux), ey = Math.abs(ry) + Math.abs(uy), ez = Math.abs(rz) + Math.abs(uz);
      const ox = dot(X, eye[0], eye[1], eye[2]), oy = dot(Y, eye[0], eye[1], eye[2]), oz = dot(Z, eye[0], eye[1], eye[2]);
      const t = turn(f), all = csm.dirty || t > JUMP;
      if (t > 0 && !anchored) { anchored = true; for (let j = 0; j < 3; j++) anchor[j] = Math.round(eye[j]); }
      if (anchored && csm.dirty) for (let j = 0; j < 3; j++) anchor[j] = Math.round(eye[j]);
      // Once the sun moves, texels snap about a point nearby, so that turning shifts the grid there as little as it can.
      const ax = anchored ? dot(X, anchor[0], anchor[1], anchor[2]) : 0, ay = anchored ? dot(Y, anchor[0], anchor[1], anchor[2]) : 0;
      if (csm.dirty) tick = 0;
      if (all) { vel[0] = vel[1] = vel[2] = 0; moved = false; }
      else if (f.dt > 0 || eye[0] !== last[0] || eye[2] !== last[2]) {
        for (let j = 0; j < 3; j++) vel[j] += (eye[j] - last[j] - vel[j]) * 0.2;
        moved = true;
      }
      last[0] = eye[0]; last[1] = eye[1]; last[2] = eye[2];
      const vx = dot(X, vel[0], vel[1], vel[2]), vy = dot(Y, vel[0], vel[1], vel[2]);
      const sp = Math.hypot(vx, vy), go = moved && sp > 0.01 ? LEAD / sp : 0;
      for (let i = 0; i < NC; i++) {
        const s = csm.slots[i], q = S[i];
        const n = i === 0 ? 0 : s.near, fr = s.far;
        B[0] = ox + Math.min(fx * n - ex * n, fx * fr - ex * fr); B[1] = ox + Math.max(fx * n + ex * n, fx * fr + ex * fr);
        B[2] = oy + Math.min(fy * n - ey * n, fy * fr - ey * fr); B[3] = oy + Math.max(fy * n + ey * n, fy * fr + ey * fr);
        B[4] = oz + Math.min(fz * n - ez * n, fz * fr - ez * fr); B[5] = oz + Math.max(fz * n + ez * n, fz * fr + ez * fr);
        const mx = (q.rx * 2 * LAYOUT.border) / size, my = (q.ry * 2 * LAYOUT.border) / size;
        const inside = B[0] >= q.x - q.rx + mx && B[1] <= q.x + q.rx - mx && B[2] >= q.y - q.ry + my && B[3] <= q.y + q.ry - my && B[4] >= q.z0 && B[5] <= q.z1;
        if (!H.due(i, all || !s.valid || !inside, all ? 0 : lag(i))) continue;
        s.valid = true;
        csm.instreet?.fit(i, B, f, X, Y, Z);
        const grow = (1 + SLACK[i]) / (1 - (4 * (LAYOUT.border + 2)) / size);
        const bx = (B[1] - B[0]) / 2, by = (B[3] - B[2]) / 2;
        let hx = bx * grow, hy = by * grow;
        hx = Math.max(hx, hy / LAYOUT.stretch); hy = Math.max(hy, hx / LAYOUT.stretch);
        if (hx > q.rx || hx < q.rx / (LAYOUT.step * LAYOUT.step)) q.rx = quant(hx);
        if (hy > q.ry || hy < q.ry / (LAYOUT.step * LAYOUT.step)) q.ry = quant(hy);
        const dx = (4 * q.rx) / size, dy = (4 * q.ry) / size;
        // Spare room goes ahead along the way the eye travels.
        const lx = Math.max(0, q.rx - bx - (q.rx * 2 * LAYOUT.border) / size - dx) * vx * go;
        const ly = Math.max(0, q.ry - by - (q.ry * 2 * LAYOUT.border) / size - dy) * vy * go;
        q.x = ax + Math.round(((B[0] + B[1]) / 2 + lx - ax) / dx) * dx; q.y = ay + Math.round(((B[2] + B[3]) / 2 + ly - ay) / dy) * dy;
        const R = Math.max(q.rx, q.ry), pad = R * 0.25 + 2;
        const top = Math.ceil((B[5] + pad + LAYOUT.reach[i]) / 8) * 8, range = Math.ceil((top - B[4] + pad) / 8) * 8;
        q.z0 = top - range + 0.5; q.z1 = top - LAYOUT.reach[i] * 0.5;
        s.r = R;
        const m = s.out.viewProj, texel = (2 * R) / size;
        for (let a = 0; a < 3; a++) { m[a * 4] = X[a] / q.rx; m[a * 4 + 1] = Y[a] / q.ry; m[a * 4 + 2] = -Z[a] / range; m[a * 4 + 3] = 0; }
        m[12] = -q.x / q.rx; m[13] = -q.y / q.ry; m[14] = top / range; m[15] = 1;
        s.out.texel = texel;
        const k = at + i * 16, sx = 0.5 / q.rx, sy = 0.5 / q.ry;
        for (let a = 0; a < 3; a++) { rows[k + a] = X[a] * sx; rows[k + 4 + a] = -Y[a] * sy; rows[k + 8 + a] = -Z[a]; }
        rows[k + 3] = 0.5 - q.x * sx; rows[k + 7] = 0.5 + q.y * sy; rows[k + 11] = top;
        rows[k + 12] = s.far; rows[k + 13] = s.fade; rows[k + 14] = texel; rows[k + 15] = range;
        for (let j = 0; j < 3; j++) drawn[i * 3 + j] = Z[j];
        list.push(s.out);
      }
      csm.dirty = false; csm.drawn += list.length;
      return list;
    }

    arrive = (b) => {
      if (!b) { stale.fill(1); return; }
      const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, cz = (b[2] + b[5]) / 2, hx = b[3] - cx, hy = b[4] - cy, hz = b[5] - cz;
      const ext = (A) => Math.abs(A[0]) * hx + Math.abs(A[1]) * hy + Math.abs(A[2]) * hz;
      const M = H.mover?.gcHeld && H.mover.q[0].live ? H.mover : null;
      for (let i = 0; i < NC; i++) {
        const q = M ? M.q[i] : S[i], { X, Y, Z } = M ? q : csm;
        if (M && !q.live) continue;
        if (Math.abs(dot(X, cx, cy, cz) - q.x) < q.rx + ext(X) && Math.abs(dot(Y, cx, cy, cz) - q.y) < q.ry + ext(Y)) {
          const z = dot(Z, cx, cy, cz), ez = ext(Z);
          if (z + ez > q.z0 && z - ez < rows[at + i * 16 + 11]) stale[i] = 1;
        }
      }
    };

    csm.update = function (f) { return kept ? place(f) : orig.call(csm, f); };
    // Outside every wrapper of csm.update, r-tod's among them.
    const begin = ctx.shade.begin;
    ctx.shade.begin = (enc, f) => {
      const keep = held && !app.hooks?.has('shadow');
      // Casters an embedder draws into the cascades may move every frame.
      if (keep !== kept) { kept = keep; csm.dirty = true; known = false; }
      took.follow();
      spare = true; tick++; todo.length = 0;
      const list = begin(enc, f);
      stats.frames++;
      if (!list) return list;
      stats.redraws += list.length;
      if (!reads) return list;
      for (let i = 0; i < list.length; i++) {
        const c = list[i].index;
        if (!(c < SOFT) || list[i] !== csm.slots[c].out) continue;
        const J = jobs[c], k = at + c * 16, texel = rows[k + 14], hi = reach(c, texel, FILTER, tod?.soft ?? 1);
        J.u[0] = texel; J.u[1] = rows[k + 15]; J.u[2] = Math.min(4, Math.max(1, Math.ceil((hi / texel) * 1.25 / BLOCK))); J.u[3] = Math.max(0.5, hi * 4);
        d.queue.writeBuffer(J.ub, 0, J.u);
        todo.push(J);
      }
      return list;
    };
  }

  function run(enc) {
    if (!todo.length) return;
    const p = enc.beginComputePass(desc);
    for (const J of todo) for (const [pipe, group, n] of J.steps) { p.setPipeline(pipe); p.setBindGroup(0, group); p.dispatchWorkgroups(n, n); }
    p.end();
    stats.builds += todo.length; todo.length = 0;
  }

  plugs.push({
    name: 'gc-sun', sw: { on: true }, gcLink: join,
    bindings,
    resize() { if (jobs) return; if (ctx.csm.rsh) prepare(); else { state.on = false; state.why ||= 'cascades are not placed by r-shadow'; } },
    stats: () => ({ ...stats, ...state }),
  });
  state.on = sw.all.on;
  return state;
}
