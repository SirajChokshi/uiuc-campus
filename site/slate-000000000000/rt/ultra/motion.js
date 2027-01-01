// Motion vectors in the G-buffer, for temporal resolves. Created only when a plugin asks for the `motion` slot
// or `?motion` forces it. `?motion=debug` (or `?motion=debug:N` for N times the gain) shows them.
//
// Value: prevUV - curUV without jitter. (8, 8): none, reproject from depth. (4, 4): no valid past.
import { REC, G } from '../actors-cull.js';

export const FORMAT = 'rg16float';
export const CLEAR = [8, 8, 0, 0];

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`motion: missing ${a}`); return s.replace(a, b); };
const ENTRY = /(@fragment\s+fn\s+\w+\s*\(\s*(\w+)\s*:\s*(\w+)(?:[^()]|\([^()]*\))*\)\s*->\s*)@location\(0\)\s*vec4f\s*\{/g;

/** Declarations shared by every shader that writes the G-buffer. */
export const SHARED = /* wgsl */`
var<private> uMotion: vec2f = vec2f(8.0, 8.0);
// a, b: clip x, y, w now and before. b.z <= 0: no past; b.z < -1e8: none.
fn uMotionOf(a: vec3f, b: vec3f) -> vec2f {
  if (b.z < -1e8) { return vec2f(8.0, 8.0); }
  if (b.z <= 1e-4 || a.z <= 1e-4) { return vec2f(4.0, 4.0); }
  return clamp((b.xy / b.z - a.xy / a.z) * vec2f(0.5, -0.5), vec2f(-2.0), vec2f(2.0));
}
`;

const VARY = (k) => `@location(${k}) uMvA: vec3f,\n  @location(${k + 1}) uMvB: vec3f,\n`;
const free = (src, name) => {
  const m = new RegExp(`struct ${name} \\{([^}]*)\\}`).exec(src);
  if (!m) throw new Error(`motion: no ${name}`);
  const k = 1 + Math.max(...[...m[1].matchAll(/@location\((\d+)\)/g)].map((x) => +x[1]));
  return src.replace(m[0], m[0].replace(/\}$/, `  ${VARY(k)}}`));
};

// ---- actors
// Tail of the actors' record buffer, in vec4 rows: header, link per record, two maps row -> record, last frame's records.
const HEAD = 12;
function tail(drawn, cap) {
  const h = drawn * REC, link = h + HEAD, map = link + drawn, old = map + 2 * cap;
  return { h, link, map, old, cap, drawn, end: old + drawn * REC };
}

function cullPatch(src, L) {
  let s = swap(src, 'dyn[o + 5u] = fade;', `dyn[o + 5u] = fade;
  dyn[${L.link}u + rec] = vec4f(f32(i), -1.0, 0.0, 0.0);
  dyn[${L.map}u + u32(dyn[${L.h + 8}u].x) * ${L.cap}u + i] = vec4f(f32(rec), dyn[${L.h + 8}u].y, f32(a.m.x), 0.0);`);
  return s + /* wgsl */`
// Finds each drawn actor's record of the frame before.
@compute @workgroup_size(64) fn uMvLink(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= min(cnt(${G.drawn}u), u.cap.x)) { return; }
  let hd = dyn[${L.h + 8}u];
  let k = dyn[${L.link}u + g.x]; let i = u32(k.x);
  let was = dyn[${L.map}u + (1u - u32(hd.x)) * ${L.cap}u + i];
  if (hd.w < 0.5 || was.y != hd.y - 1.0 || was.z != f32(actors[i].m.x)) { return; }
  let o = g.x * REC; let p = ${L.old}u + u32(was.x) * REC;
  let d = vec3f(dyn[o].w - dyn[p].w, dyn[o + 1u].w - dyn[p + 1u].w, dyn[o + 2u].w - dyn[p + 2u].w);
  // A row handed to someone else jumps or changes colour.
  if (dot(d, d) > hd.z * hd.z || any(abs(dyn[o + 3u] - dyn[p + 3u]) > vec4f(0.01))) { return; }
  dyn[${L.link}u + g.x].y = was.x;
}
`;
}

function drawPatch(src, L) {
  const mat = (o) => `mat4x4f(acD[${o}u], acD[${o + 1}u], acD[${o + 2}u], acD[${o + 3}u])`;
  let s = free(src, 'AcO');
  s = swap(s, 'o.id = vec3u(mat, rec, v.b.y);', `o.id = vec3u(mat, rec, v.b.y);
  o.uMvA = (${mat(L.h)} * vec4f(o.pos, 1.0)).xyw;
  o.uMvB = vec3f(0.0);
  let uWas = acD[${L.link}u + e.a.y].y;
  if (uWas >= 0.0) {
    let um = acSkin(v, ${L.old}u + u32(uWas) * ${REC}u);
    o.uMvB = (${mat(L.h + 4)} * vec4f(dot(um.a, p), dot(um.b, p), dot(um.c, p), 1.0)).xyw;
  }`);
  return s.replace(ENTRY, (m, _, v, t) => (t === 'AcO' ? `${m} uMotion = uMotionOf(${v}.uMvA, ${v}.uMvB);` : m));
}

// ---- scenery
/** Extends the patched scenery shader so that vertices moved by wind or hooks carry their motion. */
function sceneryPatch(src) {
  const call = 'let mv = uMove(e, v, m, p, n, col, false);';
  if (!src.includes(call)) return src;
  let s = swap(src, 'struct UEng { wind: vec4f, wind2: vec4f, misc: vec4f };', 'struct UEng { wind: vec4f, wind2: vec4f, misc: vec4f, now: mat4x4f, was: mat4x4f, mv: vec4f };');
  s = free(s, 'SlO');
  s = swap(s, 'r.time = uE.misc.x;', 'r.time = uE.misc.x + uMvShift;');
  s = swap(s, 'fn uMove(', 'var<private> uMvShift: f32;\nfn uMove(');
  s = swap(s, call, `${call}
  var uA = vec3f(0.0, 0.0, 1.0); var uB = vec3f(0.0, 0.0, -1e9);
  if (uE.mv.y > 0.5 && any(mv.pos != p)) {
    uMvShift = uE.mv.x - uE.misc.x;
    let uP = uMove(e, v, m, p, n, col, false).pos;
    uMvShift = 0.0;
    if (any(uP != mv.pos)) {
      uA = (uE.now * vec4f(mv.pos, 1.0)).xyw;
      uB = select(vec3f(0.0), (uE.was * vec4f(uP, 1.0)).xyw, uE.mv.z > 0.5);
    }
  }`);
  s = swap(s, 'o.pos = p; o.n = n; o.col = col;', 'o.pos = p; o.n = n; o.col = col; o.uMvA = uA; o.uMvB = uB;');
  return swap(s, 'slBank = o.id.z;\n  let m = slMat(o.id.x);', 'slBank = o.id.z;\n  uMotion = uMotionOf(o.uMvA, o.uMvB);\n  let m = slMat(o.id.x);');
}
export const ENGINE_BYTES = 48 + 144;

const DEBUG = (gain) => /* wgsl */`
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var mv: texture_2d<f32>;
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let size = vec2f(textureDimensions(mv));
  let c = textureLoad(t, px, 0).rgb; let m = textureLoad(mv, px, 0).xy;
  let g = dot(c, vec3f(0.3, 0.6, 0.1));
  if (m.x > 6.0) { return vec4f(vec3f(g * 0.25), 1.0); }
  if (m.x > 2.0) { return vec4f(4.0, 4.0, 4.0, 1.0); }
  // Hue is direction, strength is speed; full at 16 pixels of a 1000-pixel-wide frame.
  let v = m * size / size.x * ${gain * 60}.0;
  let a = atan2(v.y, v.x); let k = saturate(length(v));
  let hue = 0.5 + 0.5 * cos(a + vec3f(0.0, -2.094, 2.094));
  return vec4f(mix(vec3f(0.05, 0.05, 0.12), hue * 1.5, sqrt(k)), 1.0);
}`;

export function createMotion(app, ctx, plugs) {
  const d = app.device, G = ctx.G, Q = ctx.Q;
  const sw = app.switch?.('g-motion') ?? { on: app.on?.('g-motion') ?? true };
  const taa = plugs.find((p) => p.name === 'r-taa') ?? null;
  const U = new Float32Array(40), now = new Float32Array(16), last = new Float32Array(16), eye = new Float32Array(3);
  let valid = false, reset = true, lastT = 0, lastFrame = -1, stamp = 1, A = null;
  const info = { actors: false, scenery: false, why: '' };
  const fail = (e) => { info.why = String(e.message ?? e); console.warn(info.why); };

  const q = Q.get('motion') ?? '';
  const dbg = q.startsWith('debug') ? G.pass('motion-debug', DEBUG(+(q.split(':')[1] ?? 1) || 1), ['rgba16float']) : null;
  let dbgOut = null, dbgDraws = null;

  const M = {
    sw, info, U, tex: null,
    get reset() { return reset; },
    resize(w, h) {
      M.tex = G.tex('g-motion', w, h, FORMAT, { usage: 0x15 });
      valid = false;
      if (dbg) { dbgOut = G.tex('motion-debug', w, h, 'rgba16float'); dbgDraws = new Map(); }
    },
    /** Before the plugins' begin, while the matrices carry no jitter. */
    before(f) { now.set(f.viewProj); },
    after(f) {
      const T = ctx.shared.rTemporal, dt = Math.max(0, f.dt || 0);
      const live = T && (!taa || taa.sw.on);
      if (live) reset = !valid || T.reset || T.frame !== lastFrame + 1;
      else reset = !valid || Math.hypot(f.eye[0] - eye[0], f.eye[1] - eye[1], f.eye[2] - eye[2]) > 2 + 60 * dt || f.t < lastT || f.t - lastT > 0.5 + dt;
      if (!live && app.roam?.cut) { app.roam.cut = false; reset = true; }
      if (live) lastFrame = T.frame;
      U.set(now, 0); U.set(reset ? now : live ? T.prevViewProj : last, 16);
      last.set(now); eye.set(f.eye); lastT = f.t; valid = sw.on;
      stamp = stamp >= 1e6 ? 1 : stamp + 1;
      if (stamp === 1) reset = true;
      U[32] = stamp & 1; U[33] = stamp; U[34] = 2 + 60 * dt; U[35] = reset ? 0 : 1;
      if (M.engine) M.engine(reset);
    },
    show(enc, view) {
      if (!dbg) return view;
      let D = dbgDraws.get(view);
      if (!D) dbgDraws.set(view, (D = G.draw(dbg, dbgOut, [view, M.tex])));
      G.run(enc, D);
      return dbgOut.view;
    },
    /** Hooks the scenery engine, whose uniform block `eng` has room after its first 48 bytes. */
    scenery(E, eng) {
      if (!E.config.moves) return;
      const draw = E.draw;
      E.draw = (shade, src, L) => {
        const s = draw(shade, src, L);
        try { const r = sceneryPatch(s); info.scenery = r !== s; return r; } catch (e) { fail(e); return s; }
      };
      const B = new Float32Array(36); let t0 = 0;
      M.engine = (cut) => {
        const t = E.tune.time ?? app.frame.t;
        B.set(U.subarray(0, 32)); B[32] = cut ? t - 1 / 30 : t0; B[33] = sw.on ? 1 : 0; B[34] = cut ? 0 : 1;
        t0 = t;
        d.queue.writeBuffer(eng, 48, B);
      };
    },

    // ---- actors, called from rt/actors.js
    /** Bytes the record buffer needs. */
    size(drawn, cap) { A = { L: tail(drawn, cap), fresh: true }; return A.L.end * 16; },
    cull(src, dyn, layout) {
      try { const s = cullPatch(src, A.L); A.dyn = dyn; A.hold = d.createBuffer({ label: 'actors past', size: A.L.drawn * REC * 16, usage: 12 }); A.mod = d.createShaderModule({ label: 'actors-motion', code: s }); A.pipe = d.createComputePipelineAsync({ label: 'actors motion', layout, compute: { module: A.mod, entryPoint: 'uMvLink' } }); return A.mod; }
      catch (e) { fail(e); A = null; return null; }
    },
    async ready() { if (A) { A.pipe = await A.pipe; info.actors = true; } },
    /** Before the actors' compute pass: keep last frame's records. */
    keep(enc) {
      if (!A) return;
      A.on = sw.on;
      if (!A.on) { A.fresh = true; return; }
      if (A.fresh) U[35] = 0;
      A.fresh = false;
      enc.copyBufferToBuffer(A.dyn, 0, A.hold, 0, A.hold.size); enc.copyBufferToBuffer(A.hold, 0, A.dyn, A.L.old * 16, A.hold.size);
      d.queue.writeBuffer(A.dyn, A.L.h * 16, U, 0, 36);
    },
    link(p, n) { if (A?.on) { p.setPipeline(A.pipe); p.dispatchWorkgroups(Math.ceil(Math.min(n, A.L.drawn) / 64)); } },
    /** The actors' shader with motion, or null. */
    draw(src) {
      if (!A || !src.includes('fn acVs(')) return null;
      try { return drawPatch(src, A.L); } catch (e) { fail(e); return null; }
    },
    /** Remembers a stand-in that writes no motion, used while g-motion is off. */
    pair(on, off) { (twins ??= new WeakMap()).set(on, off); },
    stats: () => ({ ...info, on: sw.on }),
  };
  let twins = null;
  const P = GPURenderPassEncoder.prototype, set = P.setPipeline;
  P.setPipeline = function (p) { return set.call(this, !sw.on && twins?.has(p) ? twins.get(p) : p); };
  return M;
}
