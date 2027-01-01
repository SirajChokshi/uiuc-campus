// Lookup code for the baked irradiance volume. Self-contained WGSL: it needs only `giVol`, `giWall`, `giS` and `giU`.
import { fl } from '../shade-gpu.js';
import { barriers } from './xgas.js';

/** Floats in the uniform block: 5 vec4 of tuning, then the base lattices. */
export const HEAD = 20;

/** Where each tier's lattice starts in giU.base. Every cell holds its four corners. */
const starts = (M) => { if (M.win) return [2, 2 + M.win.LW * M.win.LW]; let at = 0; return M.tiers.map((t) => { const o = at; at += (t.lw - 1) * (t.lh - 1); return o; }); };

/**
 * `on(part)` gives a WGSL condition for the cost switches 'all', 'high', 'reflect' and 'walls'.
 * Without it the switches are read from the uniform block, where the plugin mirrors them.
 */
export function coreWGSL(M, on, more = null) {
  const [W, H, D] = M.vol.size, two = M.tiers.length > 1, t0 = M.tiers[0], tl = M.tiers.at(-1);
  const mirror = { all: 'giU.k.w > 0.0', high: 'giU.s.x > 0.0', reflect: 'giU.s.y > 0.0', walls: 'giU.s.z > 0.0' };
  const is = (p) => (on ? `(${on(p)} && ${mirror[p]})` : `(${mirror[p]})`);
  const S = starts(M), cells = M.win ? S[1] + (tl.lw - 1) * (tl.lh - 1) : M.tiers.reduce((n, t) => n + (t.lw - 1) * (t.lh - 1), 0);
  const v2 = (a, b) => `vec2f(${fl(a)}, ${fl(b)})`;
  const inside = (t, p) => (M.win && t === t0 ? `giEdge(${p}, giU.base[0].xy, giU.base[0].zw - giU.base[0].xy)` : `giEdge(${p}, ${v2(t.x0, t.z0)}, ${v2((t.n[0] - 1) * t.step, (t.n[2] - 1) * t.step)})`);
  const tiers = M.tiers.map((t, i) => {
    const [nx, ny, nz] = t.n, [h0, a, b] = t.map, w = M.win;
    const look = !w || i ? `let g = clamp((p.xz - ${v2(t.x0, t.z0)}) * ${fl(1 / t.step)}, vec2f(0.0), ${v2(nx - 1.001, nz - 1.001)});
  let l = g * ${fl(1 / t.lat)}; let c = min(vec2i(l), vec2i(${t.lw - 2}, ${t.lh - 2})); let f = l - vec2f(c);
  let q = giU.base[${S[i]} + c.y * ${t.lw - 1} + c.x];` : `let g = max((p.xz - ${v2(t.x0, t.z0)}) * ${fl(1 / t.step)}, vec2f(0.0));
  let l = clamp(g * ${fl(1 / t.lat)} - giU.base[1].xy, vec2f(0.0), vec2f(${fl(w.LW - 0.001)})); let c = vec2i(l); let f = l - vec2f(c);
  let q = giU.base[${S[i]} + c.y * ${w.LW} + c.x];`;
    const at = w && i && w.px * w.pz > 1 ? `let q = min(floor(g.xz / ${v2(w.sx, w.sz)}), ${v2(w.px - 1, w.pz - 1)});
  return (vec3f(g.x - q.x * ${fl(w.sx)}, g.z - q.y * ${fl(w.sz)}, g.y + (q.y * ${fl(w.px)} + q.x) * ${fl(ny * 6)}) + vec3f(0.5, 0.5, ${fl(t.slab + 0.5)})) * GI_INV;`
      : `return (g.xzy + vec3f(0.5, 0.5, ${fl(t.slab + 0.5)})) * GI_INV;`;
    return /* wgsl */`
/** Grid coordinates of p in tier ${i}. */
fn giGrid${i}(p: vec3f) -> vec3f {
  ${look}
  let base = mix(mix(q.x, q.y, f.x), mix(q.z, q.w, f.x), f.y);
  let y = clamp(log(max(p.y - base - ${fl(h0)}, 0.0) * ${fl(1 / a)} + 1.0) * ${fl(1 / b)}, 0.0, ${fl(ny - 1.001)});
  return vec3f(g.x, y, g.y);
}
fn giTex${i}(g: vec3f) -> vec3f { ${at} }
const GI_F${i} = ${fl(ny / D)};`;
  });
  const outerVis = fl(M.outerVis ?? 1);
  const src = /* wgsl */`
struct GiU { k: vec4f, m: vec4f, r: vec4f, s: vec4f, t: vec4f, cube: array<vec4f, 12>, base: array<vec4f, ${cells}> };
const GI_SCALE = ${fl(M.scale)};
const GI_STEP = ${fl(t0.step)};
const GI_INV = vec3f(${fl(1 / W)}, ${fl(1 / H)}, ${fl(1 / D)});
fn giCube(o: i32, n: vec3f) -> vec3f {
  let i = o + select(vec3i(1, 3, 5), vec3i(0, 2, 4), n >= vec3f(0.0));
  let w = n * n;
  return giU.cube[i.x].rgb * w.x + giU.cube[i.y].rgb * w.y + giU.cube[i.z].rgb * w.z;
}
fn giOpen(n: vec3f) -> vec3f { return giCube(0, n); }
fn giOuter(n: vec3f) -> vec3f { return giCube(6, n); }
/** Metres inside the edge of a rectangle. */
fn giEdge(p: vec3f, o: vec2f, size: vec2f) -> f32 { let q = p.xz - o; let e = min(q, size - q); return min(e.x, e.y); }
${tiers.join('\n')}
fn giLive() -> bool { return ${is('all')}; }
fn giHigh() -> bool { return ${is('high')}; }
/** Keeps the lookup on the side of a wall that the point stands on. */
fn giSide(g: vec3f, n: vec3f) -> vec3f {
  let c = floor(g); let t = g - c;
  let b = textureLoad(giWall, ${M.win ? `vec3i(vec3f(c.x - floor(c.x * ${fl(1 / M.win.S)}) * ${fl(M.win.S)}, c.z - floor(c.z * ${fl(1 / M.win.S)}) * ${fl(M.win.S)}, c.y))` : 'vec3i(vec3f(c.x, c.z, c.y))'}, 0).xyz;
  let w = ${barriers('b', 'n')};
  return c + select(t, mix(t, step((w * 255.0 - 1.0) / 254.0, t), giU.m.y), w > vec3f(0.0));
}
/** Share of the baked volume at p: 1 inside, 0 beyond it or while switched off. */
fn giCover(p: vec3f) -> f32 {
  if (!giLive()) { return 0.0; }
  return smoothstep(0.0, ${two ? '60.0' : '12.0'}, ${inside(tl, 'p')});
}

// ---- the point last located in this invocation
var<private> giTc: vec4f;      // texture coordinate of face 0, w stride between faces
var<private> giIn: f32;        // share of the baked volume there
var<private> giSeen: f32;      // sky visibility of the last read, for the parts

/** Locates p in one tier. With walls set, the lookup stays on the side of a wall that p stands on. */
fn giLocate(p: vec3f, g0: vec3f, walls: bool) {
  let q = p + g0 * (GI_STEP * giU.m.x);
  ${two ? `if (${inside(t0, 'q')} <= 8.0) {
    giTc = vec4f(giTex1(giGrid1(p + g0 * ${fl(tl.step * 0.3)})), GI_F1);
    giIn = smoothstep(0.0, 60.0, ${inside(tl, 'q')});
    return;
  }` : ''}
  var g = giGrid0(q);
  if (walls) { g = giSide(g, g0); }
  giTc = vec4f(giTex0(g), GI_F0); giIn = ${two ? '1.0' : `smoothstep(0.0, 12.0, ${inside(t0, 'q')})`};
}
fn giFace(f: f32) -> vec4f { return textureSampleLevel(giVol, giS, giTc.xyz + vec3f(0.0, 0.0, f * giTc.w), 0.0); }
/** The strongest face toward n and the next: x, y face indices, z weight of the second, w weight of the first. */
fn giAxes(n: vec3f) -> vec4f {
  let w = n * n;
  let f = vec3f(0.5, 2.5, 4.5) - select(vec3f(-0.5), vec3f(0.5), n >= vec3f(0.0));
  let xy = w.x >= w.y;
  let a = select(vec2f(f.y, w.y), vec2f(f.x, w.x), xy);
  let b = select(vec2f(f.x, w.x), vec2f(f.y, w.y), xy);
  let c = vec2f(f.z, w.z);
  let top = select(a, c, c.y > a.y);
  let mid = select(select(b, c, c.y > b.y), a, c.y > a.y);
  return vec4f(top.x, mid.x, mid.y, top.y);
}
fn giDone(s: vec4f, n: vec3f) -> vec4f {
  var r = vec4f(s.rgb * GI_SCALE, s.a);
  if (giIn < 1.0) { r = mix(vec4f(giOuter(n), ${outerVis}), r, giIn); }
  giSeen = r.a;
  return vec4f(r.rgb * giU.k.rgb, r.a);
}
/** rgb irradiance / pi, a sky visibility toward n, from the strongest face and, past cut, the next. */
fn giRead(n: vec3f, cut: f32) -> vec4f {
  let A = giAxes(n);
  var s = giFace(A.x);
  if (A.z > cut) { let b = A.z * saturate((A.z - cut) * 8.0); s = mix(s, giFace(A.y), b / (A.w + b)); }
  return giDone(s, n);
}
/** The same from one face. */
fn giOne(n: vec3f) -> vec4f { return giDone(giFace(giAxes(n).x), n); }
fn giFetch(p: vec3f, n: vec3f, g0: vec3f) -> vec4f {
  if (!giLive()) { return vec4f(giOuter(n), ${outerVis}); }
  giLocate(p, g0, false);
  return giRead(n, 0.12);
}
/** Diffuse irradiance arriving at p on a surface facing n, in the units of the sun's light (E; radiance out = albedo * E / pi). */
fn giIrradiance(p: vec3f, n: vec3f) -> vec3f { return giFetch(p, n, n).rgb * 3.14159265; }
/** Cosine-weighted share of the sky dome seen from p, 0 enclosed to 1 open. */
fn giVisibility(p: vec3f) -> f32 { return giFetch(p, vec3f(0.0, 1.0, 0.0), vec3f(0.0)).a; }
/** Share of the sky seen from p toward direction d. */
fn giSkyToward(p: vec3f, d: vec3f) -> f32 {
  return giFetch(p, normalize(vec3f(d.x, max(d.y, 0.0), d.z) + vec3f(0.0, 1e-3, 0.0)), vec3f(0.0)).a;
}
/** Coarse specular occlusion: the share of open sky inside the lobe around R. */
fn giSpecOcclusion(p: vec3f, R: vec3f, rough: f32) -> f32 {
  let v = giSkyToward(p, R);
  return mix(smoothstep(0.1, 0.8, v), v, saturate(rough * 1.5)) * smoothstep(-0.15, 0.05, R.y);
}
${more?.wgsl ?? ''}`;
  return { src, floats: HEAD + 48 + cells * 4 };
}

export function fillBase(M, u) {
  const cubes = [...M.open, ...(M.outer ?? M.open)];
  for (let i = 0; i < 12; i++) u.set(cubes.slice(i * 3, i * 3 + 3), HEAD + i * 4);
  const S = starts(M);
  if (M.win) { M.win.at = HEAD + 48; u.set([1e9, 1e9, -1e9, -1e9], M.win.at); }
  M.tiers.forEach((t, i) => {
    if (M.win && !i) return;
    for (let y = 0; y < t.lh - 1; y++) for (let x = 0; x < t.lw - 1; x++) {
      const k = y * t.lw + x, B = t.base;
      u.set([B[k], B[k + 1], B[k + t.lw], B[k + t.lw + 1]], HEAD + 48 + (S[i] + y * (t.lw - 1) + x) * 4);
    }
  });
}

export async function unpack(res) {
  const b = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const n = b.length >> 2, o = new Uint8Array(b.length);
  for (let c = 0; c < 4; c++) { let v = 0; const s = c * n; for (let i = 0; i < n; i++) { v = (v + b[s + i]) & 255; o[i * 4 + c] = v; } }
  return o;
}
