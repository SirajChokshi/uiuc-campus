// instreet `region`: the temporal resolve, the occlusion filters and the composite skip the part of the view the room's walls
// cover. That part is read off the frame itself: a pixel with depth and no G-buffer entry was filled by the cover,
// whoever drew it. Tiles near an open pixel are always worked in full, so filters and history keep their margin.
import { isFull, variant, bindLike, run, swap } from './instreet-pass.js';

const SLOT = 15;
/** Most tiles kept around every open tile. */
const REACH = 4;

const FIND = (T) => /* wgsl */`
@group(0) @binding(0) var z: texture_depth_2d;
@group(0) @binding(1) var g0: texture_2d<f32>;
@group(0) @binding(2) var near: sampler;
@group(0) @binding(3) var<storage, read_write> seen: array<u32>;
@group(0) @binding(4) var<uniform> grid: vec4u;
var<workgroup> any_: atomic<u32>;
const T = ${T}u;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) k: u32) {
  let size = vec2f(textureDimensions(g0));
  let o = vec2f(w.xy * T + l.xy * 2u) + 1.0;
  var hit = false;
  for (var y = 0u; y < T; y += 16u) {
    for (var x = 0u; x < T; x += 16u) {
      let at = o + vec2f(f32(x), f32(y));
      if (any(at - 1.0 >= size)) { continue; }
      let uv = at / size;
      let a = textureGather(3, g0, near, uv);
      if (any(a > vec4f(0.0))) { hit = true; continue; }
      if (any(textureGather(z, near, uv) >= vec4f(1.0))) { hit = true; }
    }
  }
  if (hit) { atomicOr(&any_, 1u); }
  workgroupBarrier();
  if (k == 0u) { seen[w.y * grid.x + w.x] = atomicLoad(&any_); }
}`;

const GROW = /* wgsl */`
@group(0) @binding(0) var<storage, read> seen: array<u32>;
@group(0) @binding(1) var<storage, read_write> open: array<u32>;
@group(0) @binding(2) var<uniform> grid: vec4u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= grid.x || g.y >= grid.y) { return; }
  let c = vec2i(g.xy); let hi = vec2i(grid.xy) - 1;
  var v = 0u; let r = i32(grid.w);
  for (var y = -r; y <= r; y++) { for (var x = -r; x <= r; x++) { let q = clamp(c + vec2i(x, y), vec2i(0), hi); v |= seen[u32(q.y) * grid.x + u32(q.x)]; } }
  open[g.y * grid.x + g.x] = v;
}`;

/** Header: tiles across and down, full pixels per tile. The tiles follow at the next bindable offset. */
const HEAD = /* wgsl */`
struct IsGrid { n: vec4u, pad: array<vec4u, 15>, t: array<u32> };
@group(0) @binding(${SLOT}) var<storage, read> isGrid: IsGrid;
fn isShut(px: vec2u) -> bool { let c = min(px / isGrid.n.z, isGrid.n.xy - 1u); return isGrid.t[c.y * isGrid.n.x + c.x] == 0u; }
`;

const FS = /@fragment\s+fn\s+fs\(i: FsIn\)\s*->\s*@location\(0\)\s*vec4f\s*\{/;
const after = (s, a, b) => swap(s, a, a + b);

export const KINDS = {
  'rtaa-resolve-mv': (s) => {
    if (!/fn rtaaPack\(/.test(s) || !/fn rtaaSafe\(/.test(s)) throw new Error('unknown resolve');
    // What is left here counts as a single fresh sample should a later frame look it up.
    return after(s, 'let p = vec2i(i.pos.xy);', '\n  if (isShut(vec2u(p))) { return vec4f(rtaaSafe(textureLoad(rtaaCur, p, 0).rgb), rtaaPack(RTAA_WORLD, 1.0, 0.0)); }');
  },
  'wscreen-gather': (s) => after(s, 'if (d >= RAO_FAR) { return vec4f(0.0, -1.0, 0.0, d); }', '\n  if (isShut(vec2u(c) * 2u)) { return vec4f(0.0, -1.0, 0.0, d); }'),
  'rao-resolve': (s) => after(s, 'let c = vec2i(i.pos.xy);', '\n  if (isShut(vec2u(c) * 2u)) { return vec4f(1.0, 1.0, 1.0, raoLd(raoSrc, c).a); }'),
  'composite-factor': (s) => swap(s, 'col *= uFactor(px, d);', 'if (!isShut(vec2u(px))) { col *= uFactor(px, d); }'),
};

export function regionCode(label, code) {
  if (!FS.test(code) || new RegExp(`@binding\\(${SLOT}\\)`).test(code)) throw new Error('unknown pass');
  return HEAD + KINDS[label](code);
}

/** Tile edge in full pixels: about 48 tiles down the view. */
export const tileOf = (h) => (h > 1100 ? 32 : 16);

/** Tiles of margin for a view that moved `px` pixels since the last frame, so that history is there next frame. */
export const reachOf = (px, t) => Math.max(1, Math.min(REACH, Math.ceil((px * 1.25 + 8) / t)));

/** Pixels a point 10 m ahead moved between two view-projections. */
export function travel(now, was, v, eye, w, h) {
  const x = eye[0] - v[2] * 10, y = eye[1] - v[6] * 10, z = eye[2] - v[10] * 10;
  const at = (m) => { const q = m[3] * x + m[7] * y + m[11] * z + m[15]; return q > 1e-3 ? [(m[0] * x + m[4] * y + m[8] * z + m[12]) / q, (m[1] * x + m[5] * y + m[9] * z + m[13]) / q] : null; };
  const a = at(now), b = at(was);
  return a && b ? Math.hypot((a[0] - b[0]) * w * 0.5, (a[1] - b[1]) * h * 0.5) : 1e9;
}

export function region(S, W) {
  const { d, ctx } = S;
  const alts = new Map(), cache = new Map();
  let bound = new WeakMap(), M = null, P = null, built = false, failed = false, n = 0;

  const add = (R) => {
    if (!KINDS[R.label] || !isFull(R)) return;
    let job = cache.get(R.code);
    if (!job) {
      try { job = variant(W, R, `instreet-${R.label}`, regionCode(R.label, R.code)); } catch (e) { job = Promise.reject(e); }
      cache.set(R.code, job);
    }
    S.job('region', job.then((V) => { alts.set(R.pipe, V); }));
  };

  const near = d.createSampler({});
  const grow = W.raw.module({ label: 'instreet-grow', code: GROW });
  const finds = new Map();
  const find = (T) => {
    let j = finds.get(T);
    if (!j) finds.set(T, (j = d.createComputePipelineAsync({ label: 'instreet-find', layout: 'auto', compute: { module: W.raw.module({ label: 'instreet-find', code: FIND(T) }), entryPoint: 'main' } })));
    return j;
  };
  const growJob = d.createComputePipelineAsync({ label: 'instreet-grow', layout: 'auto', compute: { module: grow, entryPoint: 'main' } });
  const ready = {};
  for (const T of [16, 32]) S.job('region', Promise.all([find(T), growJob]).then(([a, b]) => { ready[T] = a; P = b; }, (e) => { failed = true; throw e; }));
  for (const R of W.made) add(R);
  W.on.push(add);

  const free = () => { if (M) { M.seen.destroy(); M.open.destroy(); M.grid.destroy(); M = null; } bound = new WeakMap(); };
  function fit(T) {
    const I = ctx.targets(), g0 = T.gbuf?.[0];
    if (M && M.depth === I.depth.view && M.g0 === g0) return M;
    free();
    if (!g0 || !ctx.shade.slots?.[0]) return null;
    const t = tileOf(T.h), F = ready[t];
    if (!F || !P) return null;
    const nx = Math.ceil(T.w / t), ny = Math.ceil(T.h / t), head = new Uint32Array([nx, ny, t, 0]);
    const seen = d.createBuffer({ label: 'instreet-seen', size: nx * ny * 4, usage: 0x80 });
    const open = d.createBuffer({ label: 'instreet-open', size: 256 + nx * ny * 4, usage: 0x8c });
    const grid = d.createBuffer({ size: 16, usage: 0x48 });
    d.queue.writeBuffer(grid, 0, head); d.queue.writeBuffer(open, 0, head);
    const b = (buffer, offset = 0) => ({ buffer, offset });
    const grp = (p, list) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map((resource, binding) => ({ binding, resource })) });
    head[3] = 1; d.queue.writeBuffer(grid, 0, head);
    return (M = { depth: I.depth.view, g0, F, nx, ny, seen, open, grid, head, t,
      a: grp(F, [I.depth.view, g0, near, b(seen), b(grid)]), c: grp(P, [b(seen), b(open, 256), b(grid)]) });
  }
  const desc = { label: 'instreet-region' };

  return {
    resize: free,
    /** After the cover is tagged and before any screen pass. */
    begin(enc, T, f) {
      built = false;
      if (failed) return;
      const m = fit(T);
      if (!m) return;
      const rt = ctx.shared.rTemporal;
      const r = rt?.prevViewProj && !rt.reset ? reachOf(travel(f.viewProj, rt.prevViewProj, f.view, f.eye, T.w, T.h), m.t) : 1;
      if (r !== m.head[3]) { m.head[3] = r; d.queue.writeBuffer(m.grid, 0, m.head); }
      const p = enc.beginComputePass(desc), x = Math.ceil(m.nx / 8), y = Math.ceil(m.ny / 8);
      p.setPipeline(m.F); p.setBindGroup(0, m.a); p.dispatchWorkgroups(m.nx, m.ny);
      p.setPipeline(P); p.setBindGroup(0, m.c); p.dispatchWorkgroups(x, y);
      p.end();
      built = true; n++;
    },
    end() { built = false; },
    draw(enc, D) {
      if (!built) return false;
      const V = alts.get(D.pipe);
      if (!V) return false;
      let g = bound.get(D.group);
      if (!g) {
        const rec = W.groups.get(D.group);
        if (!rec) return false;
        bound.set(D.group, (g = bindLike(d, V, rec.entries, [{ binding: SLOT, resource: { buffer: M.open } }])));
      }
      run(enc, V.pipe, g, D.desc);
      return true;
    },
    get frames() { return n; },
    get passes() { return alts.size; },
  };
}
