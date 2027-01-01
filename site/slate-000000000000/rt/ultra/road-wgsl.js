// Shading of carriageways, walks, curbs and markings for the road plugin.
// A carriageway pixel takes four lookups in the full tier and two in the low one.
import { fl, v3 } from '../shade-gpu.js';

const v2 = (a) => `vec2f(${a.map(fl).join(', ')})`;

export const LOOK = {
  asphalt: [0.112, 0.108, 0.103],
  concrete: [0.232, 0.214, 0.192],
  walk: [0.305, 0.288, 0.262],
  curb: [0.31, 0.295, 0.272],
  gutter: [0.255, 0.24, 0.218],
  white: [0.40, 0.395, 0.385],
  yellow: [0.39, 0.25, 0.065],
  green: [0.09, 0.22, 0.09],
  soil: [0.13, 0.11, 0.085],
};

/** Under path-traced light, shaded paving came out darker and bluer than in the photos. */
export const LOOK_GI = { shade: { gain: 1.35, grey: 0.45 } };

/** C: cost switches. X: offsets of the tables road.js appends to the plan. */
export function roadWGSL(S, P, C, X, L = LOOK) {
  const F = P.field, W = F.w * F.cell, H = F.h * F.cell;
  // A district set holds only the layers r-mat reads; the rest stand in from those.
  const small = !!(S.held || S.more), all = { ...S.names, ...S.more };
  const N = small ? { walk: all.conc, curb: all.asph, grit: all.asph, macro: all.paint, streak: all.paint, ...all } : S.names;
  return /* wgsl */`
const roadF0 = ${v2([F.x0, F.z0])}; const roadFi = ${v2([1 / W, 1 / H])};
const roadL_CONC = ${N.conc}; const roadL_ASPH = ${N.asph}; const roadL_WALK = ${N.walk}; const roadL_PAINT = ${N.paint};
const roadL_MACRO = ${N.macro}; const roadL_STREAK = ${N.streak}; const roadL_CURB = ${N.curb}; const roadL_GRIT = ${N.grit};
const roadL_MASK = ${N.masks}; const roadL_COV = ${N.covers};
const roadASPH = ${v3(L.asphalt)}; const roadCONC = ${v3(L.concrete)}; const roadWALK = ${v3(L.walk)}; const roadCURB = ${v3(L.curb)};
const roadGUT = ${v3(L.gutter)}; const roadWHITE = ${v3(L.white)}; const roadYEL = ${v3(L.yellow)}; const roadGRN = ${v3(L.green)}; const roadSOIL = ${v3(L.soil)};
const roadMACRO = ${fl(1 / S.tile.macro)}; const roadSTREAK = ${v2(S.tile.streak.map((v) => 1 / v))};
const roadLOGN = ${fl(Math.log2(S.size))};
const roadCALM = vec4f(0.5, 0.12, 0.5, 0.5);

struct roadG { n: vec2f, a: f32, h: f32 };
struct roadS { col: vec3f, n: vec2f, rough: f32, ao: f32, h: f32 };
// lod: log2 of metres per pixel.
struct roadC { p: vec2f, dx: vec2f, dy: vec2f, px: f32, lod: f32, dist: f32 };

fn roadH(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
fn roadTurn(v: vec2f, t: u32) -> vec2f {
  let s = select(v, vec2f(-v.y, v.x), (t & 1u) != 0u);
  return select(s, -s, (t & 2u) != 0u);
}
fn roadUnturn(v: vec2f, t: u32) -> vec2f { return roadTurn(v, (4u - t) & 3u); }
fn roadT(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(roadTex, roadSmp, uv, l, dx, dy); }
/** Broad lookups need no anisotropic filtering. */
fn roadSoft(l: i32, uv: vec2f, c: roadC, k: f32) -> vec4f { return textureSampleLevel(roadTex, roadSmp, uv * k, l, max(c.lod + roadLOGN + log2(k), 0.0)); }
fn roadGrain(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> roadG {
  var t: vec4f;
  if (${C.on('high')}) { t = roadT(l, uv, dx, dy); }
  else { t = textureSampleLevel(roadTex, roadSmp, uv, l, max(0.5 * log2(max(length(dx) * length(dy), 1e-12)) + roadLOGN + 0.5, 0.0)); }
  return roadG(t.xy * 2.0 - 1.0, t.z * t.z * 2.0, t.w);
}
/** Coverage of a line of half width w at distance d under a pixel px wide. */
fn roadLine(d: f32, w: f32, px0: f32) -> f32 {
  let px = max(px0 * 1.3, 0.0008);
  return saturate((min(d + px * 0.5, w) - max(d - px * 0.5, -w)) / px);
}
${X.look ? X.look.field : `fn roadField(p: vec2f, l: i32) -> vec4f { return textureSampleLevel(roadFld, shLin, (p - roadF0) * roadFi, l, 0.0); }
fn roadIn(p: vec2f) -> bool { let q = (p - roadF0) * roadFi; return all(q > vec2f(0.0)) && all(q < vec2f(1.0)); }`}

/** Corridor sample: centre z, half width, age, slope. */
fn roadCorr(x: f32) -> vec4f {
  let f = clamp((x - roadF0.x) / ${fl(P.corr)}, 0.0, ${fl(P.nc - 1.001)}); let i = u32(f);
  return mix(roadB[${P.corrAt}u + i], roadB[${P.corrAt + 1}u + i], fract(f));
}
fn roadMain(x: f32) -> vec4f { return roadB[${P.lanesAt}u + u32(clamp(round((x - roadF0.x) / ${fl(P.corr)}), 0.0, ${fl(P.nc - 1)}))]; }
fn roadTrack(L: vec4f, o: f32) -> f32 {
  let q = clamp(floor((o - L.x) / L.y), 0.0, L.z - 1.0);
  let w = abs(abs(o - (L.x + (q + 0.5) * L.y)) - L.w); let w2 = w * w;
  return exp(-w2 * w2 * 16.67 - w2 * 2.0);
}

/** Lays the stamped damage, stains and ironwork over a surface. */
fn roadStamps(s: ptr<function, roadS>, c: roadC, conc: bool, walk: bool, under: f32) {
  let reach = select(35.0, 60.0, ${C.on('high')});
  if (!${C.on('wear')} || c.dist > reach) { return; }
  ${X.look ? X.look.cell : `let q = (c.p - roadF0) / ${fl(X.grid)};
  if (q.x < 0.0 || q.y < 0.0 || q.x >= ${fl(X.gw)} || q.y >= ${fl(X.gh)}) { return; }
  let ids = roadB[${X.gridAt}u + u32(q.y) * ${X.gw}u + u32(q.x)];`}
  if (ids.x < 0.0) { return; }
  let fade = 1.0 - smoothstep(reach * 0.7, reach, c.dist);
  let inner = ${fl((S.cell - 2 * S.pad) / S.size)};
  let lod0 = c.lod + roadLOGN + ${fl(Math.log2((S.cell - 2 * S.pad) / S.size))};
  for (var e = 0u; e < 4u; e++) {
    let id = ids[e];
    if (id < 0.0) { break; }
    let o = ${X.stampAt}u + u32(id) * 3u;
    let A = roadB[o]; let B = roadB[o + 1u];
    let rel = c.p - A.xy;
    let uv = vec2f(dot(rel, A.zw), dot(rel, B.xy)) + 0.5;
    if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) { continue; }
    let D = roadB[o + 2u];
    let code = u32(D.w); let kind = code >> 3u; let chan = code & 7u;
    let at = D.xy + uv * inner; let lod = max(lod0 + D.z, 0.0);
    let st = B.z * fade;
    if (chan == 4u) {
      if (walk) { continue; }
      let t = textureSampleLevel(roadTex, roadSmp, at, roadL_COV, min(lod, 4.0));
      let a = t.a * st;
      if (a < 0.01) { continue; }
      let d = textureSampleLevel(roadTex, roadSmp, at + vec2f(${fl(S.cell / S.size)}, 0.0), roadL_COV, min(lod, 4.0));
      let tn = d.xy * 2.0 - 1.0;
      let nn = normalize(A.zw) * tn.x + normalize(B.xy) * tn.y;
      (*s).col = mix((*s).col, t.rgb * t.rgb * 0.75, a); (*s).rough = mix((*s).rough, clamp(d.z, 0.6, 0.85), a);
      (*s).n = mix((*s).n, nn, a); (*s).ao = mix((*s).ao, 1.0, a);
      continue;
    }
    let m = textureSampleLevel(roadTex, roadSmp, at, roadL_MASK, min(lod, 4.0))[chan] * st * under;
    if (m < 0.004) { continue; }
    let hh = (*s).h;
    switch kind {
      case 0u, 10u: {
        let k = saturate(m * 1.1);
        (*s).col *= 1.0 - k * select(0.62, 0.55, conc || walk); (*s).ao *= 1.0 - k * 0.6; (*s).rough = mix((*s).rough, 0.95, k);
      }
      case 1u: { let k = smoothstep(0.15, 0.6, m); (*s).col = mix((*s).col, vec3f(0.048), k * 0.8); (*s).rough = mix((*s).rough, 0.62, k); (*s).n *= 1.0 - k * 0.8; }
      case 7u: {
        let k = smoothstep(0.3, 0.6, m);
        (*s).col = mix((*s).col, roadASPH * 0.62, k * 0.85) * (1.0 - saturate(1.0 - abs(m - 0.45) * 5.0) * 0.5);
        (*s).rough = mix((*s).rough, 0.7, k);
      }
      case 2u: { (*s).col *= 1.0 - 0.59 * m * (1.15 - hh * 0.4); (*s).rough -= m * 0.12; }
      case 3u: { (*s).col *= mix(vec3f(1.0), vec3f(0.62, 0.58, 0.53), m); }
      case 4u: { let k = saturate(m * (1.3 - hh * 0.7)); (*s).col = mix((*s).col, roadSOIL, k * 0.7); }
      case 5u: { (*s).col = mix((*s).col, vec3f(0.07, 0.068, 0.065), m * 0.8); }
      case 6u: { (*s).col *= 1.0 - m * 0.45 * (0.6 + hh * 0.8); }
      default: {}
    }
  }
}

struct roadLane { wheel: f32, along: f32, across: f32, age: f32, joint: vec2f, slab: vec2f, dir: vec2f };

fn roadLanes(c: roadC, uv: vec2f, ux: vec2f, uy: vec2f, id: u32, conc: bool, fw: f32) -> roadLane {
  var r: roadLane;
  r.wheel = fw; r.age = 0.55; r.joint = vec2f(9.0); r.dir = vec2f(1.0, 0.0);
  r.across = c.p.y; r.along = c.p.x; r.slab = floor(c.p / vec2f(4.57, 3.5));
  if (id == 1u) {
    let k = roadCorr(c.p.x); let L = roadMain(c.p.x);
    r.dir = vec2f(1.0, k.w);
    let o = c.p.y - k.x; r.across = o; r.age = k.z;
    r.wheel = max(roadTrack(L, o) * 0.95, fw * 0.8);
    if (conc) {
      // Sawn grid: joints lie under the lane lines, as they are cut in practice.
      let q = (o - L.x) / L.y; var j = clamp(floor(q + 0.5), 0.0, L.z);
      if (abs(L.x + j * L.y) > k.y - 1.0) { j = clamp(j, 1.0, max(L.z - 1.0, 1.0)); }
      r.joint = vec2f((q - j) * L.y, (fract(c.p.x / 4.57 + 0.5) - 0.5) * 4.57);
      r.slab = vec2f(floor(c.p.x / 4.57), floor(q) + L.z * 10.0);
    }
  } else if (id >= 2u) {
    let b = ${P.streetAt}u + (id - 2u) * 3u;
    let A = roadB[b]; let B = roadB[b + 1u]; let C = roadB[b + 2u];
    r.across = uv.x; r.along = uv.y; r.age = B.z;
    r.dir = normalize((c.dy * ux.x - c.dx * uy.x) * select(1.0, -1.0, ux.x * uy.y - uy.x * ux.y < 0.0) + vec2f(1e-9, 0.0));
    let q = (uv.x - A.x) / A.y; let ln = floor(q);
    if (ln >= 0.0 && ln < A.z && !(C.z >= 100.0 && ln == A.w)) {
      let open = u32(C.w); var on = B.y;
      if ((open & 1u) != 0u) { on *= smoothstep(C.x, C.x + 6.0, uv.y); }
      if ((open & 2u) != 0u) { on *= 1.0 - smoothstep(C.y - 6.0, C.y, uv.y); }
      let wd = abs(abs((q - ln - 0.5) * A.y) - min(0.9, A.y * 0.26));
      r.wheel = max(exp(-wd * wd / 0.14) * on, fw * 0.7);
    }
    if (conc) {
      let j = floor(q + 0.5);
      let jx = select((q - j) * A.y, 9.0, abs(A.x + j * A.y) > B.x - 1.2);
      let al = (uv.y - max(B.w, 0.0)) / 4.57;
      r.joint = vec2f(jx, (fract(al + 0.5) - 0.5) * 4.57);
      r.slab = vec2f(floor(al), ln + C.z * 13.0);
    }
  } else if (conc) {
    let g = c.p / vec2f(4.2, 3.6);
    r.joint = vec2f((fract(g.y + 0.5) - 0.5) * 3.6, (fract(g.x + 0.5) - 0.5) * 4.2);
  }
  return r;
}

fn roadCarriage(c: roadC, uv: vec2f, ux: vec2f, uy: vec2f, id: u32, kind: u32, tint: vec3f) -> roadS {
  var s: roadS; s.ao = 1.0;
  let conc = kind == 1u;
  let hi = ${C.on('high')}; let det = ${C.on('detail')};
  var f = vec4f(1.0, 0.0, 0.0, 0.0);
  let inF = roadIn(c.p);
  if (inF && (hi || id != 1u)) { f = roadField(c.p, 0); }
  let ln = roadLanes(c, uv, ux, uy, id, conc, f.y);
  var M = roadCALM; var st = vec2f(0.5);
  if (det && hi) {
    M = roadSoft(roadL_MACRO, c.p, c, roadMACRO);
    st = textureSampleLevel(roadTex, roadSmp, vec2f(ln.across, ln.along) * roadSTREAK, roadL_STREAK, max(c.lod + roadLOGN - 3.5, 0.0)).xy;
  }
  let edge = f.x * 4.0;
  let side = vec2f(-ln.dir.y, ln.dir.x);

  if (conc) {
    let h = roadH(ln.slab + 512.0);
    let t = u32(h.x * 3.999); let k = ${fl(1 / S.tile.conc)};
    var g = roadG(vec2f(0.0), 1.0, 0.5);
    if (det) { g = roadGrain(roadL_CONC, roadTurn(c.p * k, t) + h.yz * 3.1, roadTurn(c.dx * k, t), roadTurn(c.dy * k, t)); g.n = roadUnturn(g.n, t); }
    let wear = saturate(ln.wheel * (0.85 + st.x * 0.3));
    let age = ln.age; let fresh = step(0.95, fract(h.z * 7.31)) * step(0.4, age);
    var base = roadCONC * ((1.0 + (h.y - 0.5) * (0.05 + age * 0.05) + fresh * 0.06) * mix(1.04, 0.96, age) * (0.95 + M.x * 0.1) * (1.0 - M.y * (0.05 + age * 0.06)) * (0.97 + st.x * 0.06));
    base *= mix(vec3f(0.99, 1.0, 1.015), vec3f(1.015, 1.0, 0.98), h.z);
    let a = 1.0 + (g.a - 1.0) * (0.85 + wear * 0.33);
    // Rubber darkens the tracks, lying on the high points first.
    let rub = saturate(wear * (0.9 + (g.h - 0.5) * 0.4) * (0.92 + st.y * 0.16));
    let oil = saturate(f.z * (0.3 + st.y * 1.3));
    var col = base * a * mix(vec3f(1.0), vec3f(0.74, 0.74, 0.75), rub);
    col *= mix(vec3f(1.0), vec3f(0.84, 0.835, 0.83), oil * (1.1 - g.h * 0.3));
    if (edge < 1.8) { col *= mix(vec3f(1.0), vec3f(0.88, 0.86, 0.83), saturate((1.0 - smoothstep(0.2, 1.2 + M.z * 0.6, edge)) * (1.1 - g.h * 0.4))); }
    s.rough = clamp(0.9 - (g.h - 0.5) * 0.15 - wear * 0.08 - oil * 0.04, 0.72, 0.98);
    s.n = g.n + (h.zy - 0.5) * 0.008; s.h = g.h;
    s.ao = mix(0.93, 1.0, smoothstep(0.2, 0.6, g.h));
    // Joints.
    let pxa = abs(dot(c.dx, side)) + abs(dot(c.dy, side)); let pxl = abs(dot(c.dx, ln.dir)) + abs(dot(c.dy, ln.dir));
    let jd = min(abs(ln.joint.x), abs(ln.joint.y));
    if (jd < 0.17 + max(pxa, pxl)) {
      let wob = (M.z - 0.5) * 0.006; let jw = 0.006 + age * 0.002;
      let j = max(roadLine(ln.joint.x + wob, jw, pxa), roadLine(ln.joint.y + wob, jw, pxl));
      col *= 1.0 - (1.0 - smoothstep(0.0, 0.08 + M.z * 0.08, jd)) * (0.03 + age * 0.05);
      col = mix(col, vec3f(0.06, 0.057, 0.054), j * 0.7);
      s.ao *= 1.0 - j * 0.5;
      let lip = (1.0 - smoothstep(0.005, 0.03, jd)) * (1.0 - smoothstep(0.004, 0.015, max(pxa, pxl)));
      s.n -= select(ln.dir * sign(ln.joint.y), side * sign(ln.joint.x), abs(ln.joint.x) < abs(ln.joint.y)) * lip * 0.3;
    }
    s.col = col;
  } else {
    let k = ${fl(1 / S.tile.asph)};
    var g = roadG(vec2f(0.0), 1.0, 0.5);
    if (det) {
      // Anti-tiling: two placements, blended only across a narrow seam.
      let sel = (M.w * 0.6 + M.x * 0.4) * 7.0; let i = floor(sel); let bl = smoothstep(0.8, 1.0, fract(sel));
      let ha = roadH(vec2f(i * 1.37 + 17.0, 3.0)); let ta = u32(ha.z * 3.999);
      g = roadGrain(roadL_ASPH, roadTurn(c.p * k, ta) + ha.xy, roadTurn(c.dx * k, ta), roadTurn(c.dy * k, ta)); g.n = roadUnturn(g.n, ta);
      if (bl > 0.0 && hi) {
        let hb = roadH(vec2f((i + 1.0) * 1.37 + 17.0, 3.0)); let tb = u32(hb.z * 3.999);
        let b = roadGrain(roadL_ASPH, roadTurn(c.p * k, tb) + hb.xy, roadTurn(c.dx * k, tb), roadTurn(c.dy * k, tb));
        let w = saturate((bl - 0.5) * 2.0 + (b.h - g.h) + 0.5);
        g = roadG(mix(g.n, roadUnturn(b.n, tb), w), mix(g.a, b.a, w), mix(g.h, b.h, w));
      }
    }
    let age = clamp(ln.age + (M.x - 0.5) * 0.5, 0.0, 1.0);
    let wear = saturate(ln.wheel * (0.7 + st.x * 0.6));
    let base = roadASPH * (mix(0.85, 1.15, age) * (1.03 - M.y * 0.15) * (0.97 + M.z * 0.06)) * mix(vec3f(1.0), clamp(tint, vec3f(0.7), vec3f(1.3)), 0.5);
    let oil = saturate(f.z * (0.4 + st.y * 1.2));
    let crest = smoothstep(0.15, 0.6, g.h);
    s.col = base * (g.a * (1.0 + wear * (0.5 + g.h) * 0.2) * (1.0 - oil * 0.22 * (1.2 - g.h * 0.4)) * mix(0.94, 1.02, crest));
    s.rough = clamp(0.92 - g.h * 0.12 - wear * 0.1 - oil * 0.05, 0.7, 0.98);
    s.n = g.n * (1.0 - wear * 0.33); s.h = g.h; s.ao = mix(0.88, 1.0, crest);
    if (edge < 2.1) {
      let dk = saturate((1.0 - smoothstep(0.1, 1.3 + M.z * 0.8, edge)) * (1.25 - g.h) * 0.8);
      s.col = mix(s.col, vec3f(0.17, 0.155, 0.135) * g.a, dk * 0.55); s.rough = mix(s.rough, 0.95, dk);
    }
  }
  if (inF) { roadStamps(&s, c, conc, false, 1.0); }
  return s;
}

fn roadWalk(c: roadC, uv: vec2f, ux: vec2f, uy: vec2f, kind: u32, tint: vec3f) -> roadS {
  var s: roadS; s.ao = 1.0;
  let hi = ${C.on('high')}; let det = ${C.on('detail')};
  let inF = roadIn(c.p);
  var F = vec4f(1.0, 1.0, 1.0, 0.6);
  if (inF) { F = roadField(c.p, 1); }
  let size = select(select(vec2f(1.524), vec2f(2.4), kind == 1u), vec2f(4.4, 3.7), kind == 2u);
  let q = uv / size; let cell = floor(q);
  let h = roadH(cell + 4096.0);
  let run = roadH(floor(c.p / 9.0) + 300.0).x;
  var M = roadCALM;
  if (det && hi) { M = roadSoft(roadL_MACRO, c.p, c, roadMACRO * 1.3); }
  let t = u32(h.x * 3.999); let k = 1.0 / 2.1;
  var g = roadG(vec2f(0.0), 1.0, 0.5);
  if (det) { g = roadGrain(roadL_WALK, roadTurn(uv * k, t) + h.yz * 5.0, roadTurn(ux * k, t), roadTurn(uy * k, t)); }
  let fpu = max(abs(ux.x) + abs(uy.x), 0.0005); let fpv = max(abs(ux.y) + abs(uy.y), 0.0005);
  let f = (q - cell - 0.5) * size; let e = size * 0.5 - abs(f); let d = min(e.x, e.y);
  let margin = 1.0 - smoothstep(0.045, 0.06, d);
  let renewed = step(0.86, run * 0.7 + h.z * 0.3);
  let trod = F.w;
  let tone = (1.0 + (h.y - 0.5) * 0.06 + (run - 0.5) * 0.06 + renewed * 0.06) * (0.96 + M.x * 0.08) * (1.0 - M.y * 0.07) * (1.0 - trod * 0.06 * (0.5 + M.w));
  let a = 1.0 + (g.a - 1.0) * (1.0 - margin * 0.5);
  var col = roadWALK * mix(vec3f(1.0, 1.0, 1.01), vec3f(1.015, 1.0, 0.98), h.z) * mix(vec3f(1.0), clamp(tint, vec3f(0.6), vec3f(1.2)), 0.6) * (tone * a * (1.0 + margin * 0.025));
  s.rough = 0.88 - trod * 0.05 - margin * 0.04;
  s.h = mix(0.5, g.h, 0.5); s.ao = mix(0.95, 1.0, smoothstep(0.2, 0.6, g.h));
  // Soil creeps in from lawns and beds; grime gathers at walls and curbs.
  let rag = (M.w - 0.5) * 0.5 + (g.h - 0.5) * 0.4;
  let soil = 1.0 - smoothstep(0.0, 0.45, F.x * 2.0 + rag);
  let grime = 1.0 - smoothstep(0.0, 0.9, F.y * 3.0 + rag);
  let splash = 1.0 - smoothstep(0.2, 1.0, F.z * 4.0 + rag);
  col = mix(col, roadSOIL * a, soil * 0.45) * mix(vec3f(1.0), vec3f(0.82, 0.81, 0.79), max(grime * 0.7, splash * 0.4));
  s.ao *= 1.0 - grime * 0.25;
  var bump = roadUnturn(g.n, t) * (1.0 - margin * 0.6);
  if (d < 0.1 + max(fpu, fpv)) {
    let j = max(roadLine(e.x, 0.005, fpu), roadLine(e.y, 0.005, fpv));
    col *= 1.0 - (1.0 - smoothstep(0.0, 0.1, d)) * 0.03;
    col = mix(col, mix(vec3f(0.11, 0.105, 0.098), vec3f(0.11, 0.1, 0.075), saturate(soil * 2.0 + grime)), j * 0.7);
    s.ao *= 1.0 - j * 0.35;
    bump += (vec2f(1.0) - smoothstep(vec2f(0.004), vec2f(0.025), e)) * sign(f) * (1.0 - smoothstep(0.004, 0.015, max(fpu, fpv))) * 0.3;
  }
  s.col = col;
  if (hi) {
    let sg = select(1.0, -1.0, ux.x * uy.y - uy.x * ux.y < 0.0);
    let Tu = normalize((c.dx * uy.y - c.dy * ux.y) * sg + vec2f(1e-12, 0.0)); let Tv = normalize((c.dy * ux.x - c.dx * uy.x) * sg + vec2f(0.0, 1e-12));
    s.n = Tu * bump.x + Tv * bump.y + (h.zy - 0.5) * 0.012;
  }
  if (inF) { roadStamps(&s, c, true, true, 1.0); }
  return s;
}

fn roadCurb(c: roadC, uv: vec2f, ux: vec2f, uy: vec2f, kind: u32, tone: f32, p: f32) -> roadS {
  var s: roadS; s.ao = 1.0; s.h = 0.5; s.rough = 0.85;
  let hi = ${C.on('high')}; let det = ${C.on('detail')};
  let fpu = max(abs(ux.x) + abs(uy.x), 0.0005); let fpv = max(abs(ux.y) + abs(uy.y), 0.0005);
  if (kind >= 2u) {
    let red = mix(vec3f(0.30, 0.13, 0.12), vec3f(0.32, 0.17, 0.16), p * 0.6);
    s.rough = 0.7;
    if (kind == 3u) { s.col = red * 0.6; return s; }
    let q = (fract(uv / 0.061) - 0.5) * 0.061; let r = length(q);
    let x = fract(uv.x / 0.61) * 0.61; let e = min(min(x, 0.61 - x), min(uv.y, 0.61 - uv.y));
    let sharp = (1.0 - smoothstep(0.012, 0.04, max(fpu, fpv))) * step(0.02, e);
    let dome = 1.0 - smoothstep(0.0075, 0.0125, r);
    let w = roadSoft(roadL_MACRO, uv, c, 0.4);
    s.col = red * mix(0.92, mix(0.75, 1.25, dome), sharp) * (0.85 + w.z * 0.3);
    s.col = mix(s.col, roadSOIL, smoothstep(0.55, 0.95, w.w) * 0.35 * (1.0 - dome * sharp)) * (1.0 - roadLine(e, 0.004, max(fpu, fpv)) * 0.6);
    s.n = q / max(r, 1e-4) * smoothstep(0.006, 0.009, r) * (1.0 - smoothstep(0.011, 0.014, r)) * 0.8 * sharp;
    s.ao = mix(0.9, mix(0.7, 1.0, dome), sharp);
    return s;
  }
  let h = roadH(vec2f(floor(uv.x / 3.0), 7.0 + f32(kind)));
  let k = 1.0 / 1.3;
  var g = roadG(vec2f(0.0), 1.0, 0.5); var w = vec4f(0.5);
  if (det) {
    g = roadGrain(roadL_CURB, uv * k + h.xy, ux * k, uy * k);
    if (hi) { w = textureSampleLevel(roadTex, roadSmp, vec2f(uv.y * 0.6, uv.x / 14.0) + h.x, roadL_STREAK, max(c.lod + roadLOGN - 2.0, 0.0)); }
  }
  let v = uv.y; let a = 1.0 + (g.a - 1.0) * 0.6;
  let tn = mix(1.0, clamp(tone, 0.7, 1.2), 0.5) * (1.0 + (h.y - 0.5) * 0.1) * a;
  s.n = g.n * 0.4; s.h = g.h;
  if (kind == 0u) {
    let face = 1.0 - smoothstep(0.10, 0.12, v);
    let nose = 1.0 - smoothstep(0.0, 0.045, abs(v - 0.13));
    let foot = (1.0 - smoothstep(0.0, 0.03 + w.y * 0.07, v)) * mix(0.4, 1.0, p);
    let rub = smoothstep(0.78, 0.95, w.x) * smoothstep(0.03, 0.06, v) * (1.0 - smoothstep(0.1, 0.14, v)) * p;
    let chip = smoothstep(1.12, 1.18, w.z * 0.7 + nose * 0.4 + w.w * 0.2 - h.x * 0.2) * p;
    var col = roadCURB * (tn * mix(1.0, 0.88, face * p) * (1.0 - rub * 0.3) * (1.0 + nose * 0.08));
    col = mix(col, col * vec3f(0.6, 0.58, 0.55), foot * 0.7);
    s.col = mix(col, col * vec3f(0.8, 0.78, 0.74), chip);
    s.ao = mix(1.0, 0.6, (1.0 - smoothstep(-0.01, 0.09, v)) * p);
    s.n *= 1.0 + chip * 1.5; s.rough = 0.86 - nose * 0.15 + chip * 0.1;
  } else {
    let conc = select(0.0, roadField(c.p, 0).w, roadIn(c.p));
    s.col = roadGUT * (mix(0.82, 1.02, conc) * tn * (1.0 - (1.0 - smoothstep(0.0, 0.35, v)) * (0.1 + w.w * 0.15)));
    let reach = (0.03 + w.y * 0.12 + w.z * 0.06) * mix(1.25, 0.6, conc);
    s.rough = 0.82;
    if (v < reach + 0.13) {
      var gr = roadG(vec2f(0.0), 1.0, g.h);
      if (det && hi) { gr = roadGrain(roadL_GRIT, c.p / 0.7, c.dx / 0.7, c.dy / 0.7); }
      let silt = saturate((reach - v) * 8.0 + (gr.h - 0.5) * 2.0) * mix(0.5, 1.0, p);
      s.col = mix(s.col, vec3f(0.14, 0.128, 0.11) * gr.a, silt * mix(0.65, 0.5, conc));
      s.n = mix(s.n, gr.n, silt); s.rough = mix(0.82, 0.96, silt);
    }
    s.ao = mix(0.6, 1.0, max(smoothstep(0.0, 0.12, v), 1.0 - p));
  }
  let sd = (fract(uv.x / 3.0 + 0.5) - 0.5) * 3.0;
  let wide = step(fract(floor(uv.x / 3.0 + 0.5) / 4.0), 0.1);
  let j = roadLine(sd, mix(0.004, 0.008, wide), fpu);
  s.col = mix(s.col, vec3f(0.05, 0.047, 0.043), j * 0.85); s.ao *= 1.0 - j * 0.5;
  if (kind == 1u) { roadStamps(&s, c, true, false, 1.0); }
  return s;
}

fn roadPaintCol(tint: vec3f) -> vec3f {
  let t = tint / max(max(tint.r, max(tint.g, tint.b)), 1e-3);
  if (t.b < 0.45 && t.r > 0.9 && t.g > 0.3) { return roadYEL; }
  if (t.g > 0.9 && t.r < 0.6) { return roadGRN; }
  if (min(t.r, min(t.g, t.b)) < 0.7) { return t * 0.3; }
  return roadWHITE;
}

fn roadPaint(c: roadC, uv: vec2f, ux: vec2f, uy: vec2f, shape: u32, ex: u32, tint: vec3f) -> roadS {
  let hi = ${C.on('high')}; let det = ${C.on('detail')};
  let reachI = ex & 7u; let age = f32((ex >> 3u) & 7u) / 7.0; let conc = ((ex >> 6u) & 1u) != 0u;
  var reach = array<f32, 6>(0.06, 0.1, 0.15, 0.25, 0.3, 9.0);
  let inF = roadIn(c.p);
  let k = roadCorr(c.p.x);
  var wheel = 0.0;
  if (inF) {
    if (abs(c.p.y - k.x) < k.y + 2.0) { wheel = roadTrack(roadMain(c.p.x), c.p.y - k.x); }
    else { wheel = roadField(c.p, 0).y; }
  }
  let crossed = select(0.25, 1.0, shape == 1u);
  let edgeD = reach[min(reachI, 5u)] - abs(uv.y);
  let lined = reachI < 5u;
  var M = roadCALM; var t = vec4f(0.5, 0.7071, 0.5, 0.5);
  let far = smoothstep(0.008, 0.06, c.px);
  if (det) {
    if (hi) { M = roadSoft(roadL_MACRO, c.p, c, roadMACRO * 2.0); }
    // Wear: fine pitting stretched along the traffic.
    let pk = vec2f(1.0 / 1.8, 1.0 / 0.7);
    if (far < 1.0) { t = roadT(roadL_PAINT, c.p * pk, c.dx * pk, c.dy * pk); }
  }
  let ev = t.x; let ga = t.y * t.y * 2.0; let gh = t.z;
  let rim = select(0.0, 1.0 - smoothstep(0.0, 0.02, edgeD), lined);
  let loss = (0.06 + age * 0.1 + (M.z - 0.5) * 0.1) * select(1.0, 0.5, shape == 2u) + wheel * crossed * (0.08 + age * 0.12) + rim * 0.12 + select(0.0, 0.06 + 0.08 * crossed, conc);
  let soft = clamp(c.px * 6.0, 0.04, 0.4);
  let keep = mix(smoothstep(loss - soft, loss + soft, ev), saturate(1.0 - loss), select(1.0, max(far, select(0.0, 0.45, conc)), det));
  let thin = mix(mix(0.82, 1.0, saturate((ev - loss) * 4.0)), 0.95, far);
  var pc = roadPaintCol(tint) * ((0.8 + M.w * 0.2 - wheel * 0.1 * crossed) * thin * (1.0 + (ga - 1.0) * 0.45));
  pc = mix(pc, vec3f(shLum(pc)), age * 0.12);
  let uc = select(roadASPH * (1.0 + wheel * 0.25), roadCONC * (1.0 - wheel * 0.3), conc) * ga;
  let fpv = max(abs(ux.y) + abs(uy.y), 0.003);
  let cover = select(1.0, saturate((edgeD - 0.004 - (gh - 0.5) * 0.012) / fpv + 0.5), lined);
  let a = keep * mix(0.35, 1.0, cover);
  var s: roadS;
  s.col = mix(uc, pc, a); s.n = vec2f((t.w * 2.0 - 1.0) * mix(0.8, 0.4, a) * select(1.0, 0.6, conc), 0.0);
  s.rough = mix(0.88, 0.72, a); s.ao = 1.0; s.h = gh;
  if (inF && hi) { roadStamps(&s, c, conc, false, 0.8); }
  return s;
}

/** Mean colour of each surface. */
fn roadFlat(s: Surf, fam: u32) -> vec3f {
  if (fam == 16u) { return select(roadASPH * 1.05, roadCONC * 0.84, s.param == 1u); }
  if (fam == 18u) { return select(select(roadCURB, roadGUT * 0.9, s.param == 1u), vec3f(0.28, 0.13, 0.12), s.param >= 2u); }
  if (fam == 19u) { return roadPaintCol(s.albedo * 2.0) * 0.75; }
  return roadWALK * 0.9;
}

/** Opens and neutralises sky light on paving. */
fn roadAmbient(s: Surf, base: vec3f) -> vec3f {
  let fam = s.family & 255u;
  if (fam < 16u || fam > 19u) { return base; }
  return mix(base, vec3f(shLum(base)), ${fl(L.shade?.grey ?? 0)}) * ${fl(L.shade?.gain ?? 1)};
}

fn roadSurface(s0: Surf) -> Surf {
  var s = s0;
  let fam = s.family & 255u;
  if (fam < 16u || fam > 19u) { return s; }
  let dx = dpdx(s.pos); let dy = dpdy(s.pos); let ux = dpdx(s.uv); let uy = dpdy(s.uv);
  let rel = shU.eye.xyz - s.pos; let dist = length(rel);
  let N = normalize(s.n);
  shGeo = N; shHasGeo = true;
  s.emis = vec3f(0.0); s.metal = 0.0;
  let hi = ${C.on('high')};
  if (!${C.on('all')} || dist > select(70.0, 120.0, hi)${small ? ' || true' : ''}) {
    s.albedo = roadFlat(s, fam); s.rough = 0.9; s.ao = 1.0;
    return s;
  }
  var c: roadC; c.p = s.pos.xz; c.dx = dx.xz; c.dy = dy.xz; c.dist = dist;
  c.px = max(sqrt(length(c.dx) * length(c.dy)), 1e-4); c.lod = log2(c.px);
  let tint = s.albedo * 2.0;
  var r: roadS; var n = N;
  if (fam == 16u) { r = roadCarriage(c, s.uv, ux, uy, s.extra, s.param, tint); }
  else if (fam == 17u) { r = roadWalk(c, s.uv, ux, uy, s.param, tint); }
  else if (fam == 19u) { r = roadPaint(c, s.uv, ux, uy, s.param, s.extra, tint); }
  else { r = roadCurb(c, s.uv, ux, uy, s.param, tint.r, s.ao); }
  if (fam == 18u && s.param != 1u) {
    let sg = select(1.0, -1.0, ux.x * uy.y - uy.x * ux.y < 0.0);
    let Tu = normalize((dx * uy.y - dy * ux.y) * sg + vec3f(1e-12, 0.0, 0.0)); let Tv = normalize((dy * ux.x - dx * uy.x) * sg + vec3f(0.0, 0.0, 1e-12));
    n = normalize(N + Tu * r.n.x + Tv * r.n.y);
  } else { n = normalize(N + vec3f(r.n.x, 0.0, r.n.y) * (1.0 - smoothstep(0.03, 0.2, c.px) * 0.6)); }
  s.albedo = max(r.col, vec3f(0.002)); s.n = n; s.rough = clamp(r.rough, 0.3, 1.0); s.ao = r.ao;
  return s;
}

/** Rough diffuse (Oren-Nayar at roughness 0.88) in place of Lambert, with less sun glare. */
fn roadDirect(s: Surf, n: vec3f, V: vec3f, E: vec3f, base: vec3f) -> vec3f {
  let fam = s.family & 255u;
  if (fam < 16u || fam > 19u || !${C.on('brdf')}) { return base; }
  let L = shU.sun.xyz; let nl = saturate(dot(n, L)); let nv = saturate(dot(n, V));
  let lp = L.xz - n.xz * nl; let vp = V.xz - n.xz * nv;
  let cphi = max(dot(lp, vp) * inverseSqrt(max(dot(lp, lp) * dot(vp, vp), 1e-8)), 0.0);
  let lo = min(nl, nv);
  let on = (0.73 + 0.365 * cphi * (1.0 - lo * lo) / max(max(nl, nv), 0.2)) * 1.05;
  let lam = E * s.albedo * (1.0 / SH_PI);
  return lam * on + max(base - lam * 0.96, vec3f(0.0)) * 0.6;
}
`;
}
