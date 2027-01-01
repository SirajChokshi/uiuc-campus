// wpave: grain and moderate wear on hard ground that comes out smooth.
// - Running tracks, courts and concrete pads of the trails ground (family 2). Their baked scans hold about 3%
//   contrast, and the mottling and scuffing of the game's trails shader is not carried over.
// - Sidewalks and concrete slabs (family 17) in quiet neighbourhoods. r-mat's walk wear gathers around benches,
//   bins and stops, so paving away from them stays clean. Fuel aprons are worn wherever they lie.
// No data and no bindings: noise comes from the shared shNoiseT. ?wpave=0 leaves both out.
import { fl } from '../shade-gpu.js';

/** Trails surfaces by layer in bits 8-15 of param: strengths of grain, mottling and scuffing. */
export const GROUNDS = {
  43: { name: 'court', grain: 0.1, mottle: 0.04, scuff: 0.15 },
  44: { name: 'track', grain: 0.2, mottle: 0.035, scuff: 0.15 },
  48: { name: 'concrete', grain: 0.16, mottle: 0.07, scuff: 0.15 },
};

export const groundOf = (m) => {
  const p = (m?.param ?? 0) >>> 0, l = (p >> 8) & 255;
  return (m?.family === 'ground' || m?.family === 2) && (p & 255) === 0 && GROUNDS[l] ? l : 0;
};
export const paveOn = (Q) => Q?.get('wpave') !== '0';

/** Noise over level ground, filtered along the view so that grain survives at grazing angles. */
const tap = (n) => /* wgsl */`
struct WpaveF { p: vec2f, dx: vec2f, dy: vec2f };
fn wpaveFoot(pos: vec3f, V: vec3f, fp: f32) -> WpaveF {
  let h = V.xz * inverseSqrt(max(dot(V.xz, V.xz), 1e-6));
  // Half the true stretch: full filtering would blur the grain away, none would shimmer.
  let st = sqrt(1.0 / max(V.y, 0.04));
  return WpaveF(pos.xz, vec2f(-h.y, h.x) * fp, h * (fp * st));
}
fn wpaveTap(F: WpaveF, k: f32, off: vec2f) -> vec4f {
  return textureSampleGrad(shNoiseT, shRep, F.p * k + off, F.dx * k, F.dy * k) - 0.5;
}
fn wpaveTurn(F: WpaveF) -> WpaveF {
  let R = mat2x2f(0.8, 0.6, -0.6, 0.8);
  return WpaveF(R * F.p, R * F.dx, R * F.dy);
}
`.replace(/[wW]pave/g, (w) => w + n);

export function groundWGSL(list, on, low = false) {
  const pick = (k) => list.slice(1).reduce((e, l) => `select(${e}, ${fl(GROUNDS[l][k])}, l == ${l}u)`, fl(GROUNDS[list[0]][k]));
  return tap('G') + /* wgsl */`
fn wpaveIs(s: Surf) -> bool {
  if ((s.family & 255u) != 2u) { return false; }
  let l = s.param & 0xffffu;
  return ${list.map((l) => `l == ${l << 8}u`).join(' || ')};
}
fn wpaveGround(s: Surf) -> Surf {
  let rel = shU.eye.xyz - s.pos; let dist = max(length(rel), 1e-3);
  if (dist > 160.0) { return s; }
  var o = s;
  let l = (s.param >> 8u) & 255u;
  let grain = ${pick('grain')}; let mottle = ${pick('mottle')}; let scuff = ${pick('scuff')};
  let V = rel / dist; let fp = dist * shU.eye.w;
  let F = wpaveGFoot(s.pos, V, fp); let G = wpaveGTurn(F);
  let far = 1.0 - smoothstep(90.0, 160.0, dist);
  // Broad fading and patchiness.
  let a = wpaveGTap(G, 1.0 / 37.0, vec2f(0.13, 0.71));
  let b = wpaveGTap(F, 1.0 / 6.3, vec2f(0.41, 0.27));
  var tone = 1.0 + mottle * (a.r * 1.1 + b.r * 0.9 + b.g * 0.6);
  var c = s.albedo;
  ${low ? '' : `if (${on('high')} && dist < 45.0) {
    let near = 1.0 - smoothstep(20.0, 45.0, dist);
    // Rubber crumb and grit: two scales, the finer one only close by.
    let g = wpaveGTap(G, 1.0 / 1.3, vec2f(0.0));
    var f = g.b * 1.8;
    if (dist < 14.0) { f += wpaveGTap(F, 1.0 / 0.47, vec2f(0.5, 0.2)).b * 1.8 * (1.0 - smoothstep(7.0, 14.0, dist)); }
    tone *= 1.0 + grain * f * near;
  }`}
  // Scuffed, sun-faded patches.
  let w = smoothstep(0.1, 0.45, b.r * 0.5 + a.g * 0.6 + b.g * 0.3) * scuff;
  c = c * max(tone, 0.5);
  c = mix(c, c * 1.16 + 0.006, w);
  o.albedo = mix(s.albedo, c, far);
  return o;
}
`;
}

// ---------------------------------------------------------------- walks

export const WALK = {
  reach: 120,             // metres over which foot traffic is averaged
  quiet: [0.018, 0.021],  // mean busyness over which the added wear fades out
  slab: 0.7,              // least wear on wide slabs and drives
  apron: 1.0,             // and on fuel aprons
  grain: 0.14, mottle: 0.07, stain: 0.35, crack: 0.2,
};

/** Two passes of a box blur along both axes. */
function blur(src, w, h, r) {
  let a = src;
  const pass = (from, n, lines, step, stride) => {
    const to = new Float32Array(from.length);
    for (let j = 0; j < lines; j++) {
      const at = (i) => from[j * stride + Math.min(n - 1, Math.max(0, i)) * step];
      let s = 0;
      for (let i = -r; i <= r; i++) s += at(i);
      for (let i = 0; i < n; i++) { to[j * stride + i * step] = s / (2 * r + 1); s += at(i + r + 1) - at(i - r); }
    }
    return to;
  };
  for (let k = 0; k < 2; k++) a = pass(pass(a, w, h, 1, w), h, w, w, 1);
  return a;
}

/**
 * Folds how quiet each cell's surroundings are into the busyness of the walk table, in place:
 * busyness + 2 * round(8 * quiet). Returns the share of cells touched.
 */
export function markQuiet(tab, T, grid) {
  const f = new Float32Array(tab), per = T.split ? 4 : 2, at = T.split ? 2 : 1, { gw, gh } = T;
  if (!gw || !gh || f.length < gw * gh * per) return 0;
  const C = 4, w = Math.ceil(gw / C), h = Math.ceil(gh / C), sum = new Float32Array(w * h);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) sum[((j / C) | 0) * w + ((i / C) | 0)] += f[(j * gw + i) * per + at] / (C * C);
  const avg = blur(sum, w, h, Math.max(1, Math.round(WALK.reach / (grid * C))));
  const [lo, hi] = WALK.quiet;
  const q = (i, j) => avg[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))];
  let n = 0;
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = (i + 0.5) / C - 0.5, y = (j + 0.5) / C - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0;
    const d = (q(x0, y0) * (1 - u) + q(x0 + 1, y0) * u) * (1 - v) + (q(x0, y0 + 1) * (1 - u) + q(x0 + 1, y0 + 1) * u) * v;
    const t = Math.min(1, Math.max(0, (hi - d) / (hi - lo))), k = Math.round(8 * t * t * (3 - 2 * t));
    if (k) { f[(j * gw + i) * per + at] += 2 * k; n++; }
  }
  return n / (gw * gh);
}

/** Adds the wear to r-mat's walk shader. Unknown code is returned as it is. `taken`: another layer weathers slabs and aprons. */
export function walkWear(code, wear, taken = false) {
  const edits = [
    ['fn matWalkSlab(', `${tap('')}
/** Wear on one slab. k strength, kind 0 walk, 1 slab, 2 apron. Returns the factor on colour. */
fn wpaveSlab(pos: vec3f, V: vec3f, dist: f32, fp: f32, k: f32, kind: u32, h: vec3f, f: vec2f, size: vec2f, age: f32, grain: f32, rag: f32) -> vec3f {
  let F = wpaveFoot(pos, V, fp); let G = wpaveTurn(F);
  let near = 1.0 - smoothstep(25.0, 50.0, dist);
  let big = select(0.0, 1.0, kind > 0u);
  let a = wpaveTap(G, 1.0 / 9.7, vec2f(0.3, 0.6));
  let b = wpaveTap(F, 1.0 / 2.3, vec2f(0.7, 0.1));
  // The lift makes up for what dirt and stains take, so the mean tone holds.
  var c = vec3f(1.03 + ${fl(WALK.mottle)} * (a.r * 1.0 + b.r * 0.8 + b.g * 0.5) * (0.6 + 0.6 * age));
  // Broom finish and exposed sand.
  var g = b.b * 1.5 + grain * 3.0;
  if (dist < 16.0) { g += wpaveTap(G, 1.0 / 0.67, vec2f(0.2, 0.9)).b * 1.8 * (1.0 - smoothstep(8.0, 16.0, dist)); }
  c *= 1.0 + ${fl(WALK.grain)} * g * near * (1.0 - 0.3 * big);
  // Weathering settles unevenly, a little warm.
  let dirt = smoothstep(0.05, 0.35, a.g * 0.7 + b.g * 0.4 + (rag - 0.5) * 0.3) * (0.35 + 0.65 * age);
  c *= mix(vec3f(1.0), vec3f(0.84, 0.83, 0.81), dirt * 0.7);
  // Drips and spills, mostly on drives and aprons.
  let r = fract(h.zxy * vec3f(7.31, 3.17, 5.53) + h.yzx * 1.7);
  let odds = select(select(0.2, 0.4, kind == 1u), 0.75, kind == 2u);
  if (r.x < odds) {
    // Kept inside the slab, so that no stain is cut off at a joint.
    let rad = min(mix(0.2, 0.45, fract(r.x * 17.0)) * (1.0 + big * 0.8), 0.22 * min(size.x, size.y));
    let m = (f - 0.5) * size - (r.yz - 0.5) * max(size - 4.4 * rad, vec2f(0.0));
    let d = length(m) / rad + a.g * 0.8 + b.r * 0.8;
    let s = (1.0 - smoothstep(0.1, 1.3, d)) * (1.0 - smoothstep(1.4, 2.0, length(m) / rad)) * (0.5 + 0.5 * fract(r.z * 11.0));
    c *= 1.0 - ${fl(WALK.stain)} * (0.6 + 0.4 * big) * s;
  }
  // A hairline crack across a few old slabs.
  let q = fract(h.yxz * vec3f(9.13, 4.71, 2.39) + 0.37);
  if (q.x < ${fl(WALK.crack)} * (0.5 + age) && dist < 25.0) {
    let m = (f - 0.5) * size;
    let ang = q.y * 3.1416; let dir = vec2f(cos(ang), sin(ang));
    let along = dot(m, dir);
    let off = dot(m, vec2f(-dir.y, dir.x)) + (q.z - 0.5) * 0.5 * size.x + a.g * 0.5 + b.g * 0.25 + b.b * 0.04;
    let px = max(fp * 1.5, 0.002);
    let line = saturate(1.0 - abs(off) / (px + 0.004)) * min(1.0, 0.01 / px) * (1.0 - smoothstep(0.3, 0.6, abs(along) / size.x - 0.2 * q.z));
    c *= 1.0 - 0.45 * line * (1.0 - smoothstep(12.0, 25.0, dist));
  }
  return mix(vec3f(1.0), c, k * near);
}
fn matWalkSlab(`],
    ['if (dist < 60.0) { pl = matWalkPlace(p); }', `var worn = 0.0;
    if (dist < 60.0) {
      pl = matWalkPlace(p);
      let qk = floor(pl.y * 0.5); pl.y -= qk * 2.0;
      ${taken ? '// wwear weathers wide slabs and aprons.\n      worn = select(qk / 8.0, 0.0, s.param >= 1u);' : `worn = max(qk / 8.0, select(select(0.0, ${fl(WALK.slab)}, s.param == 1u), ${fl(WALK.apron)}, s.param == 2u));`}
    }`],
    ['// Grime at walls, soil from lawns and tree pits, splash behind curbs.', `if (${wear} && worn > 0.0 && dist < 50.0) {
      col *= wpaveSlab(s.pos, V, dist, fp, worn * (1.0 - fresh * 0.7), s.param, h, f, size, age, grain, t.z);
    }
    // Grime at walls, soil from lawns and tree pits, splash behind curbs.`],
  ];
  if (!edits.every(([a]) => code.includes(a))) { console.warn('wpave: unfamiliar walk shader'); return code; }
  return edits.reduce((c, [a, b]) => c.replace(a, () => b), code);
}
