// xcurb: curbs, gutters and road shoulders in quiet neighbourhoods.
// Gutters there are poured with the curb and read as pale concrete beside asphalt. Silt drifts along the flow line,
// splash climbs the curb face, each poured section has its own tone, joints are firmer, a dark seam parts gutter
// from asphalt and soil creeps over the back of curbs that lawns touch. Asphalt shoulders gather dust in uneven
// drifts. Busy streets keep the earlier look.
// Quietness is wpave's. No data and no bindings. `?xcurb=0` leaves all of it out.
import { fl } from '../shade-gpu.js';
import { markQuiet } from './wpave.js';

export const TUNE = {
  pan: 0.86,     // gutter concrete beside asphalt, as a share of the curb's
  panConc: 0.72, // and beside concrete paving
  sun: 0.86,     // share of direct sun on gutters, as on concrete paving; walks hold it at 0.62
  width: 0.4,    // usual width of a gutter pan
  back: 0.32,    // usual end of a curb's profile
  section: 0.16, // spread of tone between poured sections
  silt: 0.75,
  soil: 0.7,
  dust: 0.7,
  cell: 20,      // metres per cell of the quietness grid the road reads
};

export const curbOn = (Q) => Q?.get('xcurb') !== '0';

const CURB = (wear, stamps) => /* wgsl */`
/** How quiet the surroundings of this fragment are, 0 in busy streets. */
var<private> xcurbK: f32;

fn xcurbTap(q: vec2f, k: vec2f, ft: vec2f) -> vec4f {
  return textureSampleGrad(shNoiseT, shRep, q * k, vec2f(ft.x * k.x, 0.0), vec2f(0.0, ft.y * k.y)) - 0.5;
}

fn xcurbCurb(s0: Surf, m: UMat, V: vec3f, dist: f32, fp: f32, hi: bool) -> Surf {
  var s = s0;
  let gut = s.param == 1u;
  let uv = s.uv / m.scale; let v = uv.y; let p = m.tint.a;
  let t = select(vec3f(0.5, 0.0, 1.0), matWalkData(s.emis), uHas(U_EMIS));
  let on = select(0.0, 1.0, ${wear});
  let seg = floor(uv.x / 3.0); let h = matWalkH(vec2f(seg, 31.0));
  let run = matWalkH(vec2f(floor(uv.x / 15.0), 57.0));
  let ft = matWalkFoot(m, V, fp);
  // Half the true stretch keeps grain alive at grazing angles.
  let fs = vec2f(sqrt(ft.x * fp), sqrt(ft.y * fp));
  let near = 1.0 - smoothstep(25.0, 70.0, dist);

  // Drift along the street, shared by curb and gutter; grain of its own in each section.
  let a = xcurbTap(uv, vec2f(1.0 / 23.0, 1.0 / 3.4), fs);
  var b = vec4f(0.0);
  if (hi && dist < 70.0) { b = xcurbTap(uv + h.xy * 7.0, vec2f(1.0 / 4.3, 1.0 / 2.1), fs) * near; }
  let grain = (t.x - 0.5) * 1.3 + b.z * 0.14 + b.y * 0.1;
  let old = saturate(run.x * 0.6 + h.y * 0.5) * on;
  let fresh = step(0.93, h.z) * on;
  let tone = (1.0 + (h.x - 0.5) * ${fl(TUNE.section)} + (run.y - 0.5) * 0.1 + fresh * 0.1 + a.x * 0.12) * (1.0 + grain);
  let warm = mix(vec3f(0.985, 1.0, 1.02), vec3f(1.03, 1.0, 0.955), saturate(run.z * 0.7 + h.y * 0.4 - fresh * 0.5));
  let silt = vec3f(0.15, 0.132, 0.106) * select(1.0, 0.8, gut) * (1.0 + b.z * 0.35 + b.y * 0.2 + (t.x - 0.5));
  let drift = saturate(0.5 + a.y * 1.3 + a.x * 0.7 + (old - 0.5) * 0.5);
  let stand = mix(0.35, 1.0, p);
  let sd = (fract(uv.x / 3.0 + 0.5) - 0.5) * 3.0; let jd = abs(sd);
  let halo = (1.0 - smoothstep(0.0, 0.12 + ft.x, jd)) * on;

  var col: vec3f; var rough = matWalkROUGH; var ao = t.z; var cav = t.z;
  if (gut) {
    var conc = 0.0;
    if (hi) { conc = matWalkField(s.pos.xz, 0, vec4f(0.0)).w; }
    let base = matWalkCURB * mix(${fl(TUNE.pan)}, ${fl(TUNE.panConc)}, conc) * warm;
    // Water stains run along the pan.
    let flow = 1.0 - smoothstep(0.02, 0.34, v + a.z * 0.08);
    col = base * tone * (1.0 - flow * (0.08 + 0.14 * drift) * on * stand);
    col *= mix(vec3f(1.0), vec3f(0.86, 0.84, 0.81), smoothstep(0.0, 0.4, a.w + b.x * 0.5) * on * 0.7);
    // Silt in drifts against the curb, thinning out in loose grains.
    let reach = (0.04 + 0.16 * drift * drift + 0.03 * old) * mix(1.0, 0.75, conc);
    let e = reach - v + b.x * 0.06 + b.y * 0.035 + b.z * 0.015 + halo * 0.03;
    let soft = 0.03 + ft.y;
    let pack = smoothstep(-soft, soft * 1.5, e) * (0.75 + 0.25 * saturate(t.y));
    let film = (1.0 - smoothstep(0.0, 0.18 + ft.y, -e)) * 0.4;
    let loose = saturate(t.y * 1.2 - 0.3) * 0.3;
    let k = max(max(pack, film), loose) * ${fl(TUNE.silt)} * on * stand;
    col = mix(col, silt, k);
    // The seam where the pan meets the paving: a dark joint with tar and grit along it.
    let lip = ${fl(TUNE.width)} - v;
    // A line this thin would break into dots further off, so it fades to its true share of the pixel.
    let sw = 0.012 + max(b.y + 0.2, 0.0) * 0.02;
    let seam = matWalkLine(lip, sw, max(ft.y, 0.004)) * (1.0 - smoothstep(0.03, 0.1, ft.y)) * mix(1.0, 0.6, conc);
    let scum = (1.0 - smoothstep(0.0, 0.1 + ft.y, lip + b.x * 0.06)) * (0.12 + 0.16 * drift) * on;
    col = mix(col * (1.0 - scum), vec3f(0.07, 0.066, 0.062), saturate(seam * 1.6) * 0.7);
    rough = mix(0.86, 0.96, k);
    ao *= mix(0.62, 1.0, max(smoothstep(0.0, 0.13, v), 1.0 - p));
  } else {
    var lawn = 0.0;
    if (hi && dist < 80.0) { lawn = (1.0 - smoothstep(0.5, 1.1, matWalkField(s.pos.xz, 1, vec4f(1.0)).x * 2.0)) * (1.0 - smoothstep(50.0, 80.0, dist)); }
    let face = (1.0 - smoothstep(0.09, 0.125, v)) * p;
    let nose = (1.0 - smoothstep(0.015, 0.06 + ft.y, abs(v - 0.14))) * p;
    col = matWalkCURB * warm * (tone * mix(1.0, 0.9, face) * (1.0 + nose * 0.1));
    // Splash and road film climb the face unevenly.
    let rise = 0.04 + 0.07 * drift + b.x * 0.04;
    let splash = (1.0 - smoothstep(rise * 0.2, rise + 0.02 + ft.y, v)) * stand * on;
    col = mix(col, mix(col * vec3f(0.55, 0.52, 0.48), silt, 0.5), max(splash * 0.85, saturate(t.y) * 0.45 * on * stand));
    // Weathering on the top.
    col *= mix(vec3f(1.0), vec3f(0.84, 0.82, 0.79), smoothstep(0.05, 0.4, a.w * 0.8 + b.x * 0.6) * (0.4 + old * 0.6) * on);
    // Soil, and here and there turf, creep in from the lawn behind.
    let bk = max(${fl(TUNE.back)} - v, 0.0);
    let creep = lawn * on * (0.02 + 0.05 * saturate(0.5 + a.y * 1.3 + a.z + (h.z - 0.5) * 0.4));
    let ce = creep - bk + (b.x * 0.03 + b.y * 0.03 + b.z * 0.025) * lawn;
    let cs = 0.012 + ft.y;
    let soil = smoothstep(-cs, cs, ce) * lawn * on * mix(0.5, 1.0, near);
    let dust = (1.0 - smoothstep(0.0, 0.08, -ce)) * lawn * on * 0.25;
    let turf = smoothstep(0.0, 0.03, ce) * smoothstep(-0.1, 0.25, a.x + b.x * 0.5) * 0.7;
    let earth = mix(matWalkSOIL * (0.75 + b.z * 0.4), vec3f(0.1, 0.125, 0.045) * (1.0 + b.z * 0.6), turf);
    col = mix(col, matWalkSOIL * 1.2, dust);
    col = mix(col, earth, soil * ${fl(TUNE.soil)});
    rough = mix(matWalkROUGH, 0.95, max(splash, soil));
    ao *= mix(1.0, 0.62, (1.0 - smoothstep(0.0, 0.09, v)) * p) * (1.0 - soil * 0.15);
  }

  // A crack across the odd old section.
  let c = fract(h.zxy * vec3f(7.31, 3.17, 5.53));
  if (hi && c.x < 0.16 * (0.4 + old) && dist < 30.0) {
    let off = (uv.x - (seg + 0.35 + c.y * 0.3) * 3.0) + (v - 0.2) * (c.z - 0.5) * 1.4 + b.x * 0.12 + b.y * 0.05;
    let px = max(ft.x, 0.002);
    col *= 1.0 - 0.4 * matWalkLine(off, max(0.004, px * 0.5), px) * min(1.0, 0.012 / px) * (1.0 - smoothstep(15.0, 30.0, dist));
  }

  // Joints: every fourth a wider, sealed one. Grime gathers beside them.
  col *= 1.0 - halo * (0.08 + 0.08 * old);
  var n = select(m.n, normalize(s.n), hi);
  if (jd < 0.03 + fp * 12.0) {
    let wide = step(fract(floor(uv.x / 3.0 + 0.5) / 4.0), 0.1);
    let w = mix(0.005, 0.009, wide) + old * 0.0015;
    let j = matWalkGroove(sd + b.z * 0.004, w, ft.x);
    col = mix(col, vec3f(0.055, 0.051, 0.047), j * 0.85); ao *= 1.0 - j * 0.45; cav *= 1.0 - j * 0.3;
    if (hi && fp < 0.012) { n = normalize(n - normalize(m.t) * sign(sd) * (1.0 - smoothstep(w, w + 0.02, jd)) * 0.4 * (1.0 - smoothstep(0.004, 0.012, fp))); }
  }
  ${stamps ? `if (gut && hi) {
    var rc: roadC; rc.p = s.pos.xz; rc.dx = m.px.xz; rc.dy = m.py.xz; rc.dist = dist; rc.px = max(fp * 2.0, 1e-4); rc.lod = log2(rc.px);
    var r: roadS; r.col = col; r.n = vec2f(0.0); r.rough = rough; r.ao = ao; r.h = 0.5;
    roadStamps(&r, rc, true, false, 0.6);
    col = r.col; rough = r.rough; ao = r.ao; n = normalize(n + vec3f(r.n.x, 0.0, r.n.y));
  }` : ''}
  s.albedo = col; s.n = n; s.rough = rough; s.ao = ao;
  matCavity = cav; matClass = select(MAT_SIDEWALK, MAT_ROADCONCRETE, gut);
  return s;
}
`;

/** Adds the quieter curbs to r-mat's walk shader, whose table must carry wpave's quietness. */
export function curbs(code, wear, stamps) {
  const head = 'fn matWalkCurb(s0: Surf, m: UMat, V: vec3f, dist: f32, fp: f32, hi: bool) -> Surf {';
  const far = 's.albedo = select(matWalkCURB * 0.97, matWalkGUT * 0.8, s.param == 1u);';
  const lit = /\n  shLit = ([\d.]+);\n  return s;/.exec(code);
  const fam = '  let fam = s.family & 255u;\n';
  if (!code.includes(head) || !code.includes(far) || !code.includes(fam) || !lit) { console.warn('xcurb: unfamiliar curb shading'); return code; }
  return code.replace(fam, () => `${fam}  if (fam == 18u && s.param < 2u) { xcurbK = floor(matWalkPlace(s.pos.xz).y * 0.5) / 8.0; }\n`).replace(head, () => `${CURB(wear, stamps)}
fn matWalkCurb(s0: Surf, m: UMat, V: vec3f, dist: f32, fp: f32, hi: bool) -> Surf {
  let k = xcurbK;
  var o = s0; var cav = 1.0;
  if (k < 1.0) { o = xcurbWas(s0, m, V, dist, fp, hi); cav = matCavity; }
  if (k <= 0.0) { return o; }
  var s = xcurbCurb(s0, m, V, dist, fp, hi);
  if (k < 1.0) {
    s.albedo = mix(o.albedo, s.albedo, k); s.rough = mix(o.rough, s.rough, k); s.ao = mix(o.ao, s.ao, k); s.n = normalize(mix(o.n, s.n, k));
    matCavity = mix(cav, matCavity, k);
  }
  return s;
}
fn xcurbWas(s0: Surf, m: UMat, V: vec3f, dist: f32, fp: f32, hi: bool) -> Surf {`)
    .replace(far, () => `${far}
      if (s.param == 1u) { s.albedo = mix(s.albedo, matWalkCURB * ${fl(TUNE.pan * 0.82)}, xcurbK); }`)
    // Most of the lift is in direct sun: in shade the earlier gutters already matched.
    .replace(lit[0], () => `\n  shLit = ${lit[1]};\n  if (fam == 18u && s.param == 1u) { shLit = mix(${lit[1]}, ${fl(TUNE.sun)}, xcurbK); }\n  return s;`);
}

// ---------------------------------------------------------------- shoulders

/** Quietness over the map on a coarse grid, four cells to a float. Null without a walk table. */
export async function quietGrid(app) {
  try {
    const get = (f) => app.get(`ultra/r-mat/walk/${f}`);
    const [T, raw] = await Promise.all([get('place.json').then((r) => r.json()), get('place.bin').then((r) => r.arrayBuffer())]);
    if (!T.wide || !T.trod) return null;
    const tab = T.z ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : raw;
    if (!markQuiet(tab, T, 5)) return null;
    const f = new Float32Array(tab), per = T.split ? 4 : 2, at = T.split ? 2 : 1, C = TUNE.cell / 5;
    const w = Math.ceil(T.gw / C), h = Math.ceil(T.gh / C), data = new Float32Array(Math.ceil((w * h) / 16) * 4);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = Math.floor(f[(Math.min(T.gh - 1, j * C + 2) * T.gw + Math.min(T.gw - 1, i * C + 2)) * per + at] * 0.5), n = j * w + i;
      data[n >> 2] += q * 16 ** (n & 3);
    }
    return { x0: T.x0, z0: T.z0, w, h, data };
  } catch { return null; }
}

/** Appends the grid to the road tables. */
export function extend(G, data) {
  G.at = data.length / 4;
  const out = new Float32Array(data.length + G.data.length);
  out.set(data); out.set(G.data, data.length);
  return out;
}

export function shoulders(code, G) {
  const was = `    let dk = saturate((1.0 - smoothstep(0.2, 1.0 + W.w * 0.6, F.edge)) * (1.2 - a.h * 0.6));
    col = mix(col, vec3f(0.17, 0.155, 0.135) * a.a, dk * 0.6); rough = mix(rough, 0.92, dk);`;
  const head = 'fn matRoadGround(';
  if (!code.includes(was) || !code.includes(head)) { console.warn('xcurb: unfamiliar road shading'); return code; }
  const help = /* wgsl */`
fn xcurbAt(c: vec2i) -> f32 {
  let i = u32(clamp(c.y, 0, ${G.h - 1}) * ${G.w} + clamp(c.x, 0, ${G.w - 1}));
  return f32((u32(roadB[${G.at}u + (i >> 4u)][(i >> 2u) & 3u]) >> ((i & 3u) * 4u)) & 15u) / 8.0;
}
fn xcurbOpen(p: vec2f) -> f32 {
  let g = (p - vec2f(${fl(G.x0)}, ${fl(G.z0)})) / ${fl(TUNE.cell)} - 0.5; let c = vec2i(floor(g)); let f = fract(g);
  return mix(mix(xcurbAt(c), xcurbAt(c + vec2i(1, 0)), f.x), mix(xcurbAt(c + vec2i(0, 1)), xcurbAt(c + vec2i(1, 1)), f.x), f.y);
}
`;
  const now = `    var dk = saturate((1.0 - smoothstep(0.2, 1.0 + W.w * 0.6, F.edge)) * (1.2 - a.h * 0.6));
    var xk = 0.0;
    if (F.edge < 2.6 && F.hi && F.det && F.wear && kind == 0u) { xk = xcurbOpen(F.c.p); }
    if (xk > 0.0) {
      let col0 = col;
      let xn = shNoise(F.c.p / 19.0 + 0.37, max(F.c.lod + 3.75, 0.0)) - 0.5;
      let xm = shNoise(F.c.p.yx / 3.1, max(F.c.lod + 6.37, 0.0)) - 0.5;
      let drift = saturate(0.5 + xn.x * 1.3 + xn.y * 0.9);
      let e = F.edge + xm.x * 0.4 + xm.y * 0.2 + (a.h - 0.5) * 0.3;
      // Dust and grit thrown off by traffic gather in uneven drifts and settle between the stones.
      let reach = mix(1.0, 2.2, drift);
      let dust = saturate((1.0 - smoothstep(0.4, reach, e)) * (0.45 + 0.9 * drift) * (1.3 - a.h * 0.7)) * (1.0 - smoothstep(2.0, 2.6, F.edge));
      var xc = mix(col, vec3f(0.2, 0.18, 0.15) * a.a, dust * ${fl(TUNE.dust)});
      // Damp grime right against the edge, and loose stones speckling the strip.
      xc *= (1.0 - 0.15 * (1.0 - smoothstep(0.0, 0.45, e))) * (1.0 + dust * xm.z * 0.35);
      col = mix(mix(col0, vec3f(0.17, 0.155, 0.135) * a.a, dk * 0.6), xc, xk);
      dk = mix(dk, dust, xk);
    } else { col = mix(col, vec3f(0.17, 0.155, 0.135) * a.a, dk * 0.6); }
    rough = mix(rough, 0.92, dk);`;
  return code.replace(head, () => help + head).replace(was, () => now);
}
