// r-refl-src: the district grid of r-refl-src-world.js where src.json is version 6, else a world-anchored proxy of Green St, baked by bake/r-refl-src.mjs.
// Each side of the street has a pre-lit facade elevation in three bands of detail and a nearer elevation of trees,
// poles and awnings. Cross-street slabs, two end planes and a lit ground map close the rest. A small table holds,
// per 2 m of street, the planes those layers stand on, so a lookup is a few direct intersections and a few taps.
// Compilers inline every call, so the lookups share one body with a single tap site.
// ?refldebug=1 shows every surface as a full mirror, 2 the proxy seen straight from the eye, 3 distance, 4 reflFast.
// tune({ gain, debug }) changes both live.

import { canEncode } from '../load-tex.js';
import { packPage } from './r-refl-src-pack.js';
import { world } from './r-refl-src-world.js';
import { HEAD, moving, listStreets, follow } from './r-refl-streets.js';

const MIPS = 5;

/** Packs pages in a few workers, or here where workers are unavailable. */
async function packAll(jobs, done) {
  const n = Math.min(4, jobs.length, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
  let next = 0;
  const pool = Array.from({ length: n }, () => { try { return new Worker(new URL('./r-refl-src-work.js', import.meta.url), { type: 'module' }); } catch { return null; } });
  const one = (w, job) => new Promise((ok, no) => {
    if (!w) { packPage(job).then(ok, no); return; }
    w.onmessage = ({ data }) => (data.error ? no(new Error(data.error)) : ok(data.levels));
    w.onerror = (e) => { e.preventDefault?.(); no(new Error('worker')); };
    w.postMessage(job);
  });
  try {
    await Promise.all(pool.map(async (w) => {
      while (next < jobs.length) {
        const job = await jobs[next++]();
        let levels;
        try { levels = await one(w, job); } catch { w?.terminate(); w = null; levels = await packPage(job); }
        done(job.id, levels);
      }
    }));
  } finally { for (const w of pool) w?.terminate(); }
}

const f = (v) => { const s = String(+(+v).toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
const v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

function wgsl(M, { on, low, debug, skip, mips }) {
  const [AW, AH] = M.size, C = M.cross, E = M.end, G = M.ground, N = M.near, Q = M.merged, A = M.atlas, S = M.stride, B = M.back, Tp = M.tops, Dp = M.deep;
  const TW = M.len / Tp.cell, TD = (Tp.half * 2) / Tp.cell, dw = M.len / Dp.m, dh = (Dp.h1 - Dp.h0) / Dp.m;
  const cw = (C.half * 2) / C.m, ch = (C.h1 - C.h0) / C.m, ew = (E.half * 2) / E.m, eh = (E.h1 - E.h0) / E.m;
  const rows = (b) => (b.h1 - b.h0) / b.m;
  const [b0, b1, b2] = M.bands;
  // Strips folded into the atlas: facade bands 0-2, near 3, back 4, merged 5, ground 6.
  // Each holds its placement for both sides, the height of its top row, texels per metre and its rows.
  const strips = [...M.bands.map((b, i) => [A.bands[i], b]), [A.near, N], [A.back, B], [A.merged, Q], [[A.ground, A.ground], { h0: -G.half, h1: G.half, m: G.m }]];
  const PROBES = [7, 12, 18, 25, 34, 46, 62, 85, 120];

  const common = /* wgsl */`
struct ReflU { k: vec4f, c: array<vec4f, ${M.ncol * S}>, w: array<vec4u, ${(TW * TD) / 16}> };
const REFL_X0 = ${f(M.x0)}; const REFL_LEN = ${f(M.len)}; const REFL_ZC = ${f(M.zc)}; const REFL_SL = ${f(M.slope)};
const REFL_FLOOR = ${v3(M.floor)};
var<private> reflWeak: bool;

/** Ground height and the planes of side s (facade, near) at x, blended between columns. */
fn reflCols(x: f32, s: u32) -> vec3f {
  let q = clamp(x * ${f(1 / M.col)} - 0.5, 0.0, ${f(M.ncol - 1.001)}); let i = u32(q); let w = q - f32(i);
  let a = mix(reflU.c[i * 2u], reflU.c[i * 2u + 2u], w);
  if (s == 0u) { return a.xyz; }
  return vec3f(a.x, a.w, mix(reflU.c[i * 2u + 1u].x, reflU.c[i * 2u + 3u].x, w));
}
fn reflOff(p: vec3f) -> f32 { return p.z - (REFL_ZC + REFL_SL * (p.x - REFL_X0)); }
fn reflCover(p: vec3f) -> f32 {
  let x = p.x - REFL_X0;
  return saturate(min(x, REFL_LEN - x) / 60.0) * saturate((70.0 - abs(reflOff(p))) / 25.0);
}
fn reflPlane(oz: f32, dz: f32, D: f32) -> f32 { return min(max(D - oz, 0.0) / dz, 600.0); }

/** Premultiplied radiance and coverage at texel uv of an image of the atlas. */
fn reflTap(org: vec2f, uv: vec2f, size: vec2f, foot: f32) -> vec4f {
  let l = clamp(log2(max(foot, 1.0)) - ${f(skip)}, 0.0, ${f(mips - 1)}); let e = vec2f(exp2(ceil(l) + ${f(skip)}) * 0.5);
  let page = floor(org.y / 4096.0);
  let c = textureSampleLevel(reflT, shLin, (vec2f(org.x, org.y - page * 4096.0) + clamp(uv, e, size - e)) * ${v2(1 / AW, 1 / AH)}, i32(page), l);
  return vec4f(c.rgb * reflU.k.rgb, c.a);
}
fn reflSky(R: vec3f, rough: f32) -> vec3f { return textureSampleLevel(shEnv, shLin, vec3f(R.x, max(R.y, 0.02), R.z), rough * 5.0).rgb; }

/** One tap of the merged elevation or the ground. fast folds the sky in as its mean. */
fn reflLite(p: vec3f, R: vec3f, rough: f32, spread: f32, fast: bool) -> ReflHit {
  let cover = reflCover(p);
  var c = vec4f(0.0); var dist = 1000.0;
  let blur = max(rough * rough * 1.2, select(spread, 0.01, fast));
  if (cover > 0.0) {
    let x = p.x - REFL_X0;
    let dz = R.z - REFL_SL * R.x; let s = select(0u, 1u, dz > 0.0); let sg = select(-1.0, 1.0, s == 1u);
    let o = vec3f(x, p.y - reflCols(x, s).x, reflOff(p) * sg);
    let d = vec3f(R.x, R.y, max(dz * sg, 0.01));
    let tg = select(1e6, max(o.y, 0.05) / max(-R.y, 1e-3), R.y < -1e-3);
    var t = reflPlane(o.z, d.z, max(13.0, o.z + 4.0)); var D = 0.0;
    for (var i = 0; i < select(2, 1, fast); i++) {
      let n = max(reflCols(o.x + d.x * min(t, 250.0), s).y, o.z + 4.0);
      D = select(mix(D, n, 0.6), n, i == 0);
      t = reflPlane(o.z, d.z, D);
    }
    let down = tg < t;
    let q = o + d * select(t, tg, down);
    if (down || q.y < ${f(Q.h1)}) {
      // Placement, texels per metre, rows, and the row of the hit in metres.
      let L = select(vec4f(select(${f(A.merged[0])}, ${f(A.merged[1])}, s == 1u), ${f(1 / Q.m)}, ${f(rows(Q))}, ${f(Q.h1)} - q.y),
        vec4f(${f(A.ground)}, ${f(1 / G.m)}, ${f((G.half * 2) / G.m)}, q.z * sg + ${f(G.half)}), down);
      let foot = select(select(blur * (t + distance(p, shU.eye.xyz)), blur * t + 0.1, fast), blur * tg * 2.0, down);
      let u = clamp(q.x * L.y, 0.0, REFL_LEN * L.y - 0.01); let k = floor(u * ${f(1 / AW)});
      c = reflTap(vec2f(0.0, L.x + k * L.z), vec2f(u - k * ${f(AW)}, L.w * L.y), vec2f(${f(AW)}, L.z), foot * L.y);
      if (down) { c.a = 1.0; dist = tg; }
      else {
        if (R.y < 0.0) { c += vec4f(REFL_FLOOR, 1.0) * (1.0 - c.a); }
        if (c.a > 0.5) { dist = t; }
      }
    } else if (R.y < 0.0 && !fast) { c = vec4f(REFL_FLOOR, 1.0); dist = t; }
  }
  let v = smoothstep(-0.05, 0.12, R.y);
  if (fast) { return ReflHit(select(c.rgb + shU.amb.rgb * 1.3 * (1.0 - c.a), mix(REFL_FLOOR, shU.amb.rgb * 1.3, v), cover <= 0.0), 1.0, dist); }
  return reflClose(c, dist, cover, v, R, rough);
}
/** Adds the sky and, toward the ends of the baked street, blends into sky over dim ground. */
fn reflClose(c: vec4f, dist: f32, cover: f32, v: f32, R: vec3f, rough: f32) -> ReflHit {
  var h = ReflHit(c.rgb, c.a, dist);
  if (cover < 1.0 || c.a < 0.99) {
    let sky = reflSky(R, rough);
    if (c.a < 0.99) { h.rad += sky * (1.0 - c.a); }
    if (cover < 1.0) {
      let o = mix(REFL_FLOOR, sky, v);
      if (cover <= 0.0) { return ReflHit(o, 1.0 - v, select(1000.0, 20.0, v < 0.5)); }
      h.rad = mix(o, h.rad, cover); h.cover = mix(1.0 - v, h.cover, cover);
    }
  }
  return h;
}
/** One tap, with sky folded in as its mean. */
fn reflFast(p: vec3f, R: vec3f, rough: f32) -> vec3f { return reflLite(p, R, rough, 0.0, true).rad; }
`;

  const full = /* wgsl */`
const REFL_L = array<vec4f, 7>(${strips.map(([y, b]) => `vec4f(${[y[0], y[1], b.h1, 1 / b.m].map(f).join(', ')})`).join(', ')});
const REFL_H = array<f32, 7>(${strips.map(([, b]) => f(rows(b))).join(', ')});
const REFL_PROBE = array<f32, 9>(${PROBES.map(f).join(', ')});

/** Height of the buildings over (x, off). */
fn reflTop(q: vec2f) -> f32 {
  let c = vec2i(floor(vec2f(q.x, q.y + ${f(Tp.half)}) / ${f(Tp.cell)}));
  if (any(c < vec2i(0)) || any(c >= vec2i(${TW}, ${TD}))) { return 0.0; }
  let i = u32(c.y * ${TW} + c.x);
  return f32((reflU.w[i >> 4u][(i >> 2u) & 3u] >> ((i & 3u) * 8u)) & 255u) * 0.5;
}

/**
 * Every lookup shares this body, so that each call site inlines one search and one tap.
 * mode 0 full, 1 one tap, 2 one tap with mean sky (reflFast).
 */
fn reflLook(p: vec3f, R0: vec3f, rough: f32, spread: f32, mode: u32) -> ReflHit {
  let cover = reflCover(p);
  let two = mode == 0u; let fast = mode == 2u;
  var acc = vec4f(0.0); var dist = 1000.0; var R = R0;
  if (cover > 0.0) {
    let x0 = p.x - REFL_X0;
    let dz0 = R0.z - REFL_SL * R0.x; let s = select(0u, 1u, dz0 > 0.0); let sg = select(-1.0, 1.0, s == 1u);
    let here = reflCols(x0, s);
    let o = vec3f(x0, p.y - here.x, reflOff(p) * sg);
    var blur = max(rough * rough * 1.2, select(spread, 0.01, fast));
    var own = 0.0;
    if (two) {
      let b = reflCols(x0, 1u - s); own = b.z;
      // Low glass beside the walk leans its view up a little, toward the crowns across the street.
      let lean = 0.07 * smoothstep(b.z - 1.0, b.y - 1.0, -o.z) * (1.0 - smoothstep(3.0, 5.0, o.y)) * (1.0 - smoothstep(0.1, 0.3, abs(R0.y))) * (1.0 - smoothstep(0.02, 0.08, rough));
      R = normalize(R0 + vec3f(0.0, lean, 0.0));
      blur = max(blur, 0.0006);
    }
    let d = vec3f(R.x, R.y, max((R.z - REFL_SL * R.x) * sg, 0.01));
    let tg = select(1e6, max(o.y, 0.05) / max(-R.y, 1e-3), R.y < -1e-3);
    let eyeD = distance(p, shU.eye.xyz); let eye = eyeD * blur;

    // Glass beside the street whose view runs on into the blocks probes their heights. Glass facing across the
    // street keeps the far side, and on the carriageway every choice stays continuous.
    let inBlocks = two && rough < 0.02 && spread < 0.02 && o.z > max(here.y - 3.0, 6.0);
    let along = select(0.0, 1.0 - smoothstep(0.12, 0.22, d.z), two && !inBlocks);

    // Where the ray meets the gently bending planes of the facades and of what stands before them.
    // Damped steps from a fixed start keep the answer continuous as the ray or its origin moves.
    var t = 0.0; var tn = 1e6;
    let meets = select(1, 2, two && here.z > o.z + 0.5 && along < 1.0);
    for (var k = 0; k < meets; k++) {
      let least = select(select(4.0, 3.0, two), 0.5, k == 1);
      let steps = select(select(select(2, 1, fast), 3, two), 2, k == 1);
      var D = max(select(13.0, 7.0, k == 1), o.z + least);
      var m = reflPlane(o.z, d.z, D);
      for (var i = 0; i < steps; i++) {
        let c = reflCols(o.x + d.x * min(m, 250.0), s);
        D = mix(D, max(select(c.y, c.z, k == 1), o.z + least), select(0.6, 1.0, i == 0));
        m = reflPlane(o.z, d.z, D);
      }
      if (k == 0) { t = m; } else { tn = m; }
    }

    // First building along the ray. axis: 0 a wall across x, 1 a wall across z, 2 nothing.
    var bt = 1e6; var axis = 2u;
    if (inBlocks) {
      let bo = vec3f(o.x, o.y, o.z * sg); let bd = vec3f(d.x, d.y, d.z * sg);
      let inv = 1.0 / max(length(d.xz), 0.05); let tmax = min(tg, 160.0);
      var a = 2.0 * inv; var sx = false;
      // Nine probes, three halvings, then the two tests that tell which wall was met.
      for (var i = 0; i < 14; i++) {
        let m = select(0.5 * (a + bt), REFL_PROBE[min(i, 8)] * inv, i < 9);
        let q = bo + bd * select(select(vec3f(m), vec3f(bt, bt, a), i == 12), vec3f(a, bt, bt), i == 13);
        let hit = reflTop(q.xz) > q.y;
        if (i < 12) {
          if (hit && (i >= 9 || m < tmax)) { bt = m; i = max(i, 8); } else { a = m; if (i == 8) { break; } }
        } else if (i == 12) { sx = hit; }
        else { axis = select(select(1u, 0u, abs(d.x) > d.z), select(1u, 0u, sx), sx != hit); }
      }
    }
    let tEnd = min(select(t, bt, inBlocks), tg);

    // The view along the open street: two fixed planes that cross-fade as the origin advances.
    let east = R.x > 0.0; let es = select(-1.0, 1.0, east); let inv = 1.0 / max(abs(R.x), 0.02);
    let u = select(REFL_LEN - x0, x0, east) / ${f(C.slab)};
    let ub = floor(u); let fade = smoothstep(0.3, 1.0, u - ub);
    var ta = min((ub + 2.5 - u) * ${f(C.slab)} * inv, 999.0);

    var solid = false; var back = vec4f(0.0); var ahead = vec4f(0.0); var th = t;
    // Passes: 0 trees behind the ray's start, 1 trees ahead, 2-3 what lies behind, 4-6 the view along the street.
    // Each pass picks a place in the atlas; one tap below serves them all.
    let last = select(select(3, 4, two), 7, along > 0.0);
    for (var k = select(2, 0, two); k < last; k++) {
      var L = 7; var side = s; var at = vec2f(0.0); var foot = 0.0; var shift = 0.0; var w = 1.0; var tk = 0.0;
      var org = vec2f(-1.0); var uv = vec2f(0.0); var size = vec2f(0.0);
      var slab = false; var sx = 0.0; var st = 0.0;
      if (k == 0) {
        // Trees and poles on the side the ray leaves, seen from behind.
        if (o.z >= -own + 0.5 || d.z <= 0.1) { continue; }
        let ts = reflPlane(o.z, d.z, -own);
        tk = reflPlane(o.z, d.z, -reflCols(o.x + d.x * ts, 1u - s).z);
        let q = o + d * tk;
        if (tk >= tEnd || q.y >= ${f(B.h1)}) { continue; }
        L = 4; side = 1u - s; at = q.xy; foot = (eye + blur * tk) * 0.6; w = smoothstep(0.5, -0.5, o.z + own);
      } else if (k == 1) {
        // Trees, poles, awnings and parked cars before the far wall.
        tk = tn; let q = o + d * tn;
        if (tn >= tEnd || q.y >= ${f(N.h1)}) { continue; }
        L = 3; at = q.xy; foot = (eye + blur * tn) * 0.6; w = 1.0 - along;
      } else if (k <= 3) {
        var fl = -1.0;
        if (inBlocks) {
          th = bt;
          if (axis == 0u) { slab = true; st = bt; sx = o.x + d.x * bt + sign(d.x) * 3.0; foot = eye + blur * bt; }
          else if (axis == 1u) {
            let q = o + d * bt;
            let n = s * ${Dp.n}u + u32(clamp(floor((q.z + 3.0) / ${f(Dp.slab)}), 0.0, ${f(Dp.n - 1)}));
            uv = vec2f(q.x, ${f(Dp.h1)} - q.y) * ${f(1 / Dp.m)};
            if (uv.y > 0.0) { org = vec2f(f32(n % ${A.deep.per}u) * ${f(dw)}, ${f(A.deep.y)} + f32(n / ${A.deep.per}u) * ${f(dh)}); size = ${v2(dw, dh)}; foot = (eye + blur * bt) * ${f(1 / Dp.m)}; }
          } else if (tg < 160.0) { fl = tg; } else { th = 1000.0; }
        } else if (along < 1.0) {
          if (tg < t) { fl = select(tg, min(tg, 300.0), two); }
          else {
            let q = o + d * t; at = q.xy;
            if (!two) {
              if (q.y < ${f(Q.h1)}) { L = 5; foot = select(blur * (t + eyeD), blur * t + 0.1, fast); }
            } else if (q.y < ${f(b2.h1)}) {
              // Slanted rays stretch the footprint along the street: two taps keep rooflines smooth.
              foot = eye + blur * t;
              let aniso = clamp(length(d.xz) / d.z, 1.0, 6.0);
              L = select(select(2, 1, q.y < ${f(b1.h1)}), 0, q.y < ${f(b0.h1)});
              if (aniso > 1.5 && foot * aniso > 0.06) {
                let o2 = foot * aniso * 0.25;
                at.x -= o2; foot *= aniso * 0.5; w = 0.5;
                if (k == 3) { shift = 2.0 * o2; }
              } else { foot *= sqrt(aniso); }
            }
          }
        }
        if (fl >= 0.0) { th = fl; let g = o + d * fl; L = 6; at = vec2f(g.x, -g.z * sg); foot = select(0.0, eye, two) + blur * fl * 2.0; }
        if (w == 1.0) { k = 3; }
      } else if (k == 6) {
        if (tg >= ta) { break; }
        let g = o + d * min(tg, 300.0); L = 6; at = vec2f(g.x, -g.z * sg); foot = eye + blur * tg * 2.0; ta = tg;
      } else {
        w = select(1.0 - fade, fade, k == 5);
        if (w <= 0.001) { continue; }
        let j = ub + f32(k - 2);
        st = (j + 0.5 - u) * ${f(C.slab)} * inv;
        if (j < ${f(C.n)}) { slab = true; sx = x0 + es * st * abs(R.x); foot = eye + blur * st; }
        else {
          let xe = select(0.0, REFL_LEN, east); let ge = select(${f(E.g[0])}, ${f(E.g[1])}, east);
          let te = (abs(xe - x0) + 120.0) * inv; let e = p + R * te;
          uv = vec2f(e.z - (REFL_ZC + REFL_SL * xe) + ${f(E.half)}, ge + ${f(E.h1)} - e.y) * ${f(1 / E.m)};
          if (all(uv > vec2f(0.0)) && all(uv < ${v2(ew, eh)})) { org = vec2f(select(0.0, ${f(ew)}, east), ${f(A.end.y)}); size = ${v2(ew, eh)}; foot = (eye + blur * te) * ${f(1 / E.m)}; }
        }
      }
      if (slab) {
        let q = p + R * st;
        let n = clamp(floor((sx + es) / ${f(C.slab)}), 0.0, ${f(C.n - 1)});
        let xm = (n + 0.5) * ${f(C.slab)}; let i = u32(n) * 2u + select(0u, 1u, east);
        uv = vec2f(q.z - (REFL_ZC + REFL_SL * xm) + ${f(C.half)}, reflU.c[u32(xm * ${f(1 / M.col)}) * 2u].x + ${f(C.h1)} - q.y) * ${f(1 / C.m)};
        if (uv.y > 0.0 && uv.x > 0.0 && uv.x < ${f(cw)}) { org = vec2f(f32(i % ${A.cross.per}u) * ${f(cw)}, ${f(A.cross.y)} + f32(i / ${A.cross.per}u) * ${f(ch)}); size = ${v2(cw, ch)}; foot *= ${f(1 / C.m)}; }
      }
      if (L < 7) {
        let l = REFL_L[L]; let h = REFL_H[L];
        let uu = clamp(at.x * l.w, 0.0, REFL_LEN * l.w - 0.01); let fold = floor(uu * ${f(1 / AW)});
        org = vec2f(0.0, select(l.x, l.y, side == 1u) + fold * h);
        uv = vec2f(uu - fold * ${f(AW)} + shift * l.w, (l.z - at.y) * l.w);
        size = vec2f(${f(AW)}, h); foot *= l.w;
      }
      var c = vec4f(0.0);
      if (org.x >= 0.0) { c = reflTap(org, uv, size, foot); }
      if (k < 2) {
        // Firm up thinned cover in coarser mips, which would otherwise let the sky grey the crowns.
        if (c.a > 0.02) { c *= min(1.0 / c.a, 1.0 + 0.8 * smoothstep(0.15, 0.55, c.a)); }
        c *= w;
        if (dist > 999.0 && c.a > 0.5) { dist = tk; }
        acc += c * (1.0 - acc.a);
        if (acc.a > 0.98) { acc.a = 1.0; solid = true; break; }
      } else if (k < 4) { back += c * w; }
      else if (k < 6) { ahead += c * w; }
      else { ahead = vec4f(c.rgb, 1.0); }
    }

    if (!solid) {
      if (two) {
        if (along > 0.0) { back = mix(back, ahead, along); if (along > 0.5) { th = ta; } }
        // Gaps below the horizon show distant ground.
        back += vec4f(REFL_FLOOR, 1.0) * ((1.0 - back.a) * saturate(0.5 - R.y / max(blur * 2.0, 0.002)));
      } else if (tg < t) { back.a = 1.0; }
      else if (R.y < 0.0 && (!fast || (o.y + d.y * t) < ${f(Q.h1)})) { back += vec4f(REFL_FLOOR, 1.0) * (1.0 - back.a); }
      if (dist > 999.0 && back.a > 0.5) { dist = th; }
      acc += back * (1.0 - acc.a);
    }
  }
  let v = smoothstep(-0.05, 0.12, R0.y);
  if (fast) { let sky = shU.amb.rgb * 1.3; return ReflHit(select(acc.rgb + sky * (1.0 - acc.a), mix(REFL_FLOOR, sky, v), cover <= 0.0), 1.0, dist); }
  return reflClose(acc, dist, cover, v, R, rough);
}
`;
  const pick = `${on('high')} && rough < 0.35 && !reflWeak`;
  const entry = low ? /* wgsl */`
fn reflEither(p: vec3f, R: vec3f, rough: f32, spread: f32, fast: bool) -> ReflHit { return reflLite(p, R, rough, spread, fast); }
` : /* wgsl */`
/** reflTrace, or reflFast with full cover when fast is set, from a single call site. */
fn reflEither(p: vec3f, R: vec3f, rough: f32, spread: f32, fast: bool) -> ReflHit {
  return reflLook(p, R, rough, spread, select(select(1u, 0u, ${pick}), 2u, fast));
}
`;
  return common + (low ? '' : full) + entry + /* wgsl */`
fn reflStatic(p: vec3f, R: vec3f, rough: f32, spread: f32) -> ReflHit { return reflEither(p, R, rough, spread, false); }
${debug ? `fn reflDebug(s: Surf, base: vec3f) -> vec3f {
  let m = reflU.k.w; if (m < 0.5) { return base; }
  let V = normalize(s.pos - shU.eye.xyz);
  // Level or upright mirrors, so that bumpy normals do not speckle the view.
  var n = normalize(s.n);
  if (dot(n, V) > 0.0) { n = -n; }
  if ((s.family & 255u) == 3u) { n = normalize(vec3f(-V.x, 0.0, -V.z)); }
  else if (abs(n.y) > 0.7) { n = vec3f(0.0, sign(n.y), 0.0); }
  else {
    let a = round(atan2(n.z, n.x) / 0.3927) * 0.3927; n = vec3f(cos(a), 0.0, sin(a));
    if (abs(n.z) > 0.9) { n = vec3f(0.0, 0.0, sign(n.z)); } else if (abs(n.x) > 0.9) { n = vec3f(sign(n.x), 0.0, 0.0); }
  }
  let thru = m > 1.5 && m < 2.5;
  let r = reflEither(select(s.pos + n * select(0.0, 0.05, m < 1.5), shU.eye.xyz, thru), select(reflect(V, n), V, thru), select(0.0, 0.3, m >= 3.5), shU.eye.w, m >= 3.5);
  if (m > 2.5 && m < 3.5) { return vec3f(fract(r.dist / 10.0), r.dist / 100.0, r.cover) * 0.3; }
  return r.rad;
}` : ''}
`;
}

export async function source(ctx, { on, low }) {
  const d = ctx.device;
  let M;
  try { const r = await ctx.get('src.json'); if (!r.ok) return null; M = await r.json(); } catch { return null; }
  if (M.version === 6) return world(ctx, M, { on, low });
  let list = null;
  if (M.version === 4) { list = await listStreets(ctx, M); if (!list.length) return null; M = list[0].M; }
  const blob = async (n) => (await ctx.get(n)).blob();
  const read = (dir) => ctx.get(`${dir}src-cols.bin`).then((r) => new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const cols = await read(list ? list[0].dir : '');
  // BC7 where the device takes it; elsewhere plain texels at half size. The low tier keeps half size too.
  const bc = d.features.has('texture-compression-bc') && canEncode() && ctx.Q.get('reflbc') !== '0';
  const skip = bc && !low ? 0 : 1, W = M.size[0] >> skip, H = M.size[1] >> skip, mips = MIPS;
  const T = d.createTexture({ label: 'refl-src', size: [W, H, M.tiles], format: bc ? 'bc7-rgba-unorm-srgb' : 'rgba8unorm-srgb', mipLevelCount: mips, usage: 6 });
  let bytes = 0;
  const pages = (dir) => { bytes = 0; return packAll(Array.from({ length: M.tiles }, (_, id) => async () => {
    const [color, cover] = await Promise.all([blob(`${dir}src-c${id}.webp`), blob(`${dir}src-a${id}.webp`)]);
    return { id, color, cover, w: M.size[0], h: M.size[1], skip, mips, bc };
  }), (id, levels) => levels.forEach(({ w, h, data }, m) => {
    d.queue.writeTexture({ texture: T, mipLevel: m, origin: [0, 0, id] }, data, bc ? { bytesPerRow: (w >> 2) * 16, rowsPerImage: h >> 2 } : { bytesPerRow: w * 4, rowsPerImage: h }, [w, h]);
    bytes += data.length;
  })); };
  if (!list) await pages('');

  const head = list ? HEAD * 4 : 16;
  const B = d.createBuffer({ label: 'refl-src-cols', size: head + cols.byteLength, usage: 0x48 });
  if (!list) d.queue.writeBuffer(B, head, cols);
  const debug = ctx.Q.has('refldebug');
  const tune = { gain: 1, debug: +(ctx.Q.get('refldebug') ?? 0) || 0 };
  let relit = [1, 1, 1], tick = 0;
  const write = () => d.queue.writeBuffer(B, 0, Float32Array.of(...relit.map((v) => v * M.range * tune.gain), tune.debug));
  write();
  const code = wgsl(M, { on, low, debug, skip, mips });
  const many = list && follow(ctx.app, list, async ({ dir, axis, M: S }) => {
    const place = Float32Array.of(S.x0, S.zc, S.slope, axis === 'z' ? 1 : 0, S.end.g[0], S.end.g[1], 0, 0);
    d.queue.writeBuffer(B, 16, place);
    const [c] = await Promise.all([read(dir), pages(dir)]);
    M = S; write();
    d.queue.writeBuffer(B, head, c);
    place[6] = 1; d.queue.writeBuffer(B, 16, place);
  });

  return {
    bounds: M.bounds, glass: list?.[0].dir,
    bindings: [
      ['var<uniform> reflU: ReflU', { buffer: {} }, B],
      ['var reflT: texture_2d_array<f32>', { texture: { viewDimension: '2d-array' } }, T.createView({ dimension: '2d-array' })],
    ],
    wgsl: list ? moving(code) : code,
    tune(o) { Object.assign(tune, o); write(); return { ...tune }; },
    patch(w) {
      // Faint reflections on matte-ish dielectrics and far surfaces take the single tap.
      const site = '  rad = uHook_reflect(s, R, rough, rad);', coat = /let coat = uHook_reflect\(s, Rc, 0\.05, (.*)\);\n/;
      const weak = 'reflWeak = (metal < 0.5 && rough > 0.12) || depth > 120.0;';
      const c = coat.exec(w);
      if (c && w.includes(site) && /if \(fam == 7u\) \{[^}]*let Rc = reflect\(-V, n\);\s*let coat = /.test(w)) {
        // The lacquer of family 7 looks up through the same call, so that the hook is inlined once.
        w = w.replace(c[0], 'let coat = reflCoat;\n').replace(site, `  var reflCoat = vec3f(0.0);
  ${weak}
  for (var reflI = 0; reflI < select(1, 2, fam == 7u); reflI++) {
    var reflR = R; var reflG = rough; var reflB = rad;
    if (reflI == 1) { let Rc = reflect(-V, n); reflR = Rc; reflG = 0.05; reflB = ${c[1]}; }
    reflB = uHook_reflect(s, reflR, reflG, reflB);
    if (reflI == 0) { rad = reflB; reflWeak = false; } else { reflCoat = reflB; }
  }`);
      } else w = w.replace(site, `  ${weak}\n${site}\n  reflWeak = false;`);
      if (debug) w = w.replace('  let o = shEval(s, px);', '  var o = shEval(s, px); o.col = reflDebug(s, o.col);').replace('o.col = uHook_final(s, px, o.col);', 'o.col = reflDebug(s, uHook_final(s, px, o.col));');
      return w;
    },
    begin() {
      if ((tick++ % 30 && !ctx.shared.rEnv?.moved) || !ctx.U) return;
      const { U, AT } = ctx, r = [0, 1, 2].map((i) => 0.6 * (U[AT.amb + i] / M.amb[i]) + 0.4 * (U[AT.light + i] / M.light[i]));
      if (r.every((v) => v > 0 && v < 20) && r.some((v, i) => Math.abs(v - relit[i]) > 0.01)) { relit = r; write(); }
    },
    stats: () => ({ srcMB: +((bytes + cols.byteLength) / 1e6).toFixed(1), bc7: bc, ...(many && { streets: list.length, ...many.stats() }) }),
  };
}
