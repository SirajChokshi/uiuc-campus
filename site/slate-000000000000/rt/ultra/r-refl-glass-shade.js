// Shading of facade glass (family 33). facade.js hosts it; what the glass mirrors comes from facadeMirror.
import { ATLAS as A } from './r-refl-glass-atlas.js';
import { spandrelWGSL } from './dfacade2-spandrel.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3f(${a.slice(0, 3).map(fl).join(', ')})`;

export const LOOK = {
  /** Face-on reflectance of the blue coating on curtain walls. */
  blue: [0.09, 0.16, 0.32],
  /** Mean radiance leaving a lamp-lit room. 500 lux is about 0.005 where full sunlight (5.9) is 80,000 lux. */
  lamp: 0.008,
  /** Wave strength on ordinary panes and on curtain walls. */
  wave: 1.0, waveCoat: 0.5,
  /** Metres out to which furniture keeps its own layer and the full reflection is traced. */
  mid: 60, far: 220,
};

/** What one point of glass needs. Lengths in metres in the wall's frame: x along T, y up. */
const PANE = /* wgsl */`
struct ReflGPane {
  P: vec3f, V: vec3f, N: vec3f, T: vec3f,
  dist: f32, px: f32,
  kind: u32, tint: vec3f,
  use_: u32,          // 0 office, 1 home, 2 shop
  at: vec2f,          // from the centre of the opening
  half: vec2f,        // half size of the opening
  pane: vec2f,        // -1..1 inside the single lite
  lite: vec2f,        // size of that lite
  seed: f32,          // per lite
  r: vec3f,           // random per room
  room: vec2f,        // x from the room's centre, half width of the room
  sill: f32,          // floor to the foot of the opening
  gain: f32,          // glazing of the room against the baked one
  sun: f32,           // share of sunlight the reveal lets onto this point
  baked: f32,         // sunlight baked for this stretch of wall, < 0 when unknown
  street: vec4f,      // ground, distance and height of what stands opposite
  mirror: bool, inside: bool, high: bool,
};
`;

export function shadeWGSL({ on, gi, rooms, mean, low = false, look = LOOK }) {
  const M = mean ?? { home: [0.08, 0.075, 0.065, 0.35], office: [0.076, 0.076, 0.073, 0.54], shop: [0.08, 0.071, 0.062, 0.36] };
  const full = rooms && !low;
  return PANE + /* wgsl */`
fn reflGOn() -> bool { return ${on('glass')}; }
fn reflGHigh() -> bool { return ${low ? 'false' : on('high')}; }
/** Metres one pixel covers on a wall, from distance alone. */
fn reflGFoot(V: vec3f, dist: f32, N: vec3f) -> f32 { return max(dist * shU.eye.w / sqrt(max(abs(dot(V, N)), 0.1)), 1e-4); }

/** Diffuse irradiance / pi on the outside of the wall. */
fn reflGAmb(P: vec3f, N: vec3f) -> vec3f {
  ${gi ? 'return giIrradiance(P, N) / SH_PI;' : 'return shAmbient(P, N, shIrr(N), vec3f(0.2), 1.0, false).irr / SH_PI;'}
}
fn reflGVis(P: vec3f, N: vec3f) -> f32 {
  return shVis(P + N * 0.3 + shU.sun.xyz * 0.1, -(shU.view * vec4f(P, 1.0)).z);
}

/** Coating for a building from the colour its style gives the glass. */
fn reflGTint(c: vec3f) -> vec3f {
  let l = max(shLum(c), 0.004);
  let own = clamp(c / l, vec3f(0.5), vec3f(1.8)) * clamp(0.12 + l * 0.5, 0.14, 0.24);
  // Bluish styles take the common blue coating; others keep their hue.
  return mix(own, ${v3(look.blue)}, saturate((c.b / max(c.r, 0.004) - 1.3) * 1.5));
}
/** Glazing of one building. */
fn reflGKind(coat: bool, use_: u32, c: vec3f, area: f32, b: f32) -> u32 {
  if (coat) { return REFL_COAT; }
  let l = shLum(c);
  if (area > 3.0 && (l > 0.13 || (c.b > c.r * 3.5 && l > 0.08))) { return REFL_COAT; }
  if (use_ == 2u) { return select(REFL_DOUBLE, REFL_CLEAR, b < 0.5); }
  if (use_ == 1u && b < 0.1) { return REFL_CLEAR; }
  return select(REFL_LOWE, REFL_DOUBLE, b < 0.3);
}
/** Share of diffuse daylight that gets through the glass. */
fn reflGIn(kind: u32, tint: vec3f) -> vec3f {
  if (kind == REFL_CLEAR) { return vec3f(0.8, 0.82, 0.81); }
  if (kind == REFL_DOUBLE) { return vec3f(0.68, 0.71, 0.7); }
  if (kind == REFL_LOWE) { return vec3f(0.62, 0.67, 0.64); }
  return vec3f(reflGCoatT(shLum(tint)) * 0.9);
}
fn reflGGain(open: f32) -> f32 { return clamp(open / ${fl(A.OPEN)}, 0.5, 1.8); }
fn reflGMean(u: u32) -> vec4f {
  if (u == 1u) { return vec4f(${M.home.map(fl)}); }
  if (u == 2u) { return vec4f(${M.shop.map(fl)}); }
  return vec4f(${M.office.map(fl)});
}
const REFL_G_BULB = vec3f(1.0, 0.86, 0.7);
const REFL_G_CLOTH = vec3f(0.62, 0.6, 0.56);

/** Share of rooms with something drawn across the window. */
fn reflGShare(g: ReflGPane) -> f32 {
  return select(select(0.5, 0.8, g.use_ == 1u), 0.06, g.use_ == 2u) * select(1.0, 0.2, g.kind == REFL_COAT);
}
/** Filtered stripes of period p: 0.5 once they shrink below a few pixels. */
fn reflGStripe(x: f32, p: f32, px: f32) -> f32 {
  let t = abs(fract(x / p) - 0.5) * 2.0;
  return mix(t, 0.5, smoothstep(p * 0.15, p * 0.5, px));
}
/** Blinds and curtains just inside the glass: rgb radiance, a coverage. */
fn reflGCover(g: ReflGPane, sl: vec2f, E: vec3f, S: vec3f, lamp: f32, k: vec3f) -> vec4f {
  let p = g.at + sl * 0.08; let aa = g.px * 1.2;
  let home = g.use_ == 1u;
  let drop = select(0.15 + 0.85 * k.y, 1.05, k.y > 0.8);
  var cov = 0.0; var shade = 1.0; var cloth = mix(vec3f(0.7, 0.69, 0.66), vec3f(0.6, 0.54, 0.45), k.z); var turn = 0.6;
  let top = g.half.y - p.y;
  if ((!home && k.x < 0.5) || (home && k.x > 0.88 && g.half.y > 0.95)) {
    // Vertical blinds drawn from one side.
    let x = select(p.x, -p.x, k.z > 0.5) + g.half.x;
    cov = shCov(x - drop * g.half.x * 2.0, aa) * 0.95;
    shade = 0.75 + 0.3 * reflGStripe(x, 0.09, g.px);
  } else if (!home || k.x < 0.5) {
    // Horizontal slats, or a roller shade.
    cov = shCov(top - drop * g.half.y * 2.0, aa);
    if (k.x < 0.35 || (!home && k.z < 0.5)) { let st = reflGStripe(top, 0.05, g.px); shade = 0.7 + 0.35 * st; cov *= mix(0.75, 0.97, k.z); turn = 0.5; }
    else { shade = 0.95 - 0.25 * shCov(abs(top - drop * g.half.y * 2.0) - 0.03, aa); turn = 0.8; }
  } else if (k.x < 0.78) {
    // Curtains gathered at both sides.
    let e = g.half.x - abs(p.x);
    let w = g.half.x * mix(0.2, 0.75, k.y * k.y) * (0.85 + 0.15 * abs(p.y / g.half.y));
    cov = shCov(e - w, aa);
    shade = 0.6 + 0.5 * reflGStripe(e + 0.02 * sin(p.y * 3.0 + k.z * 9.0), 0.13, g.px);
    cloth = select(select(vec3f(0.5, 0.45, 0.38), vec3f(0.2, 0.24, 0.3), k.z > 0.45), vec3f(0.38, 0.17, 0.13), k.z > 0.8);
  } else {
    // Sheer curtain.
    let f = reflGStripe(p.x, 0.16, g.px);
    cov = 0.35 + 0.25 * f; shade = 0.8 + 0.25 * f; cloth = vec3f(0.75); turn = 0.7;
  }
  // Slats and folds turn part of the direct sun away.
  return vec4f(cloth * shade * (E * 0.9 + S * turn) + REFL_G_BULB * (lamp * 1.2), cov);
}
${full ? /* wgsl */`
fn reflGTap(t: f32, uv: vec2f, lod: f32) -> vec4f {
  let l = clamp(lod, 0.0, ${fl(A.MIPS - 1)}); let e = exp2(l) / ${fl(A.TILE)};
  let row = floor(t / ${fl(A.COLS)});
  return textureSampleLevel(reflGT, shLin, (vec2f(t - row * ${fl(A.COLS)}, row) + clamp(uv, vec2f(e), vec2f(1.0 - e))) / vec2f(${fl(A.COLS)}, ${fl(A.ROWS)}), l);
}
/** Where a point of the baked room lies in its tile. */
fn reflGProj(q: vec3f) -> vec2f {
  let k = ${fl(A.F)} / (${fl(A.F)} + q.z);
  return vec2f(q.x * k / ${fl(A.W)} + 0.5, 0.5 - (q.y - ${fl(A.H / 2)}) * k / ${fl(A.H)});
}

/** Radiance leaving the room toward the eye. fill: light / pi spread through it. S, L: direct sun and its way in. */
fn reflGRoom(g: ReflGPane, d: vec3f, fill: vec3f, S: vec3f, L: vec3f, lamp: f32, mean: vec4f) -> vec3f {
  var grp = vec2f(${A.office.map(fl)});
  if (g.use_ == 1u) { grp = vec2f(${A.home.map(fl)}); } else if (g.use_ == 2u) { grp = vec2f(${A.shop.map(fl)}); }
  let id = grp.x + min(floor(g.r.x * grp.y), grp.y - 1.0);
  let flip = select(1.0, -1.0, fract(g.r.y * 7.0) > 0.5);
  // Work in the baked box, stretched over this room.
  let rw = g.room.y; let rh = max(g.sill + g.half.y * 2.0 + 0.3, 2.6);
  let sc = vec3f(${fl(A.W / 2)} / rw, ${fl(A.H)} / rh, clamp(${fl(A.H)} / rh, 0.7, 1.0) * mix(0.85, 1.15, fract(g.r.z * 5.0)));
  let o = vec3f(clamp(g.room.x * sc.x, ${fl(-A.W / 2 + 0.03)}, ${fl(A.W / 2 - 0.03)}), clamp((g.at.y + g.half.y + g.sill) * sc.y, 0.02, ${fl(A.H - 0.02)}), 0.0);
  var dd = d * sc; dd = vec3f(select(dd.xy, vec2f(1e-4), abs(dd.xy) < vec2f(1e-4)), max(dd.z, 0.05));
  let tx = (select(${fl(-A.W / 2)}, ${fl(A.W / 2)}, dd.x > 0.0) - o.x) / dd.x;
  let ty = (select(0.0, ${fl(A.H)}, dd.y > 0.0) - o.y) / dd.y;
  let tz = ${fl(A.D)} / dd.z;
  let t = max(min(min(tx, ty), tz), 0.0);
  let hit = o + dd * t;
  let lod = log2(max(g.px * (1.0 + t / g.dist) * ${fl(A.TILE / A.H)} * sc.y * ${fl(A.F)} / (${fl(A.F)} + hit.z), 1.0));
  let a = reflGTap(id, reflGProj(vec3f(hit.x * flip, hit.yz)), lod);
  let day = a.rgb * a.rgb * ${fl(A.DAY)};
  var col = day * fill + REFL_G_BULB * (a.a * a.a * (${fl(A.LAMP)} / max(mean.a, 0.05)) * lamp);
  // The patch of sun on floor and side walls.
  if (S.g > 0.002 && t < tz && dd.y < 0.3) {
    let l = L * sc;
    let back = (hit.xy - l.xy * (hit.z / max(l.z, 0.05)) - o.xy) / sc.xy + g.at;
    let w = abs(back) - g.half; let soft = 0.04 + hit.z * 0.03 + g.px;
    let facing = select(-L.y * sign(dd.y), -L.x * sign(dd.x), tx < ty);
    col += clamp(day * (2.5 + hit.z * 1.5), vec3f(0.05), vec3f(0.7)) * S * (max(facing, 0.0) / max(L.z, 0.25)) * (1.0 - smoothstep(-soft, soft, max(w.x, w.y)));
  }
  // Furniture standing free in the room.
  let tm = ${fl(A.MID)} / dd.z;
  if (tm < t && g.dist < ${fl(look.mid)}) {
    let m = o + dd * tm;
    let f = reflGTap(id + ${fl(A.ROOMS)}, reflGProj(vec3f(m.x * flip, m.yz)), lod - 0.4);
    let fd = f.rgb * f.rgb * (${fl(A.DAY)} / max(f.a, 0.05));
    let fade = f.a * (1.0 - smoothstep(${fl(look.mid * 0.75)}, ${fl(look.mid)}, g.dist));
    col = mix(col, fd * (fill + REFL_G_BULB * (lamp / max(shLum(mean.rgb), 0.01))), fade);
  }
  return col;
}
` : ''}

/** Light leaving one point of glass. */
fn reflGShade(g: ReflGPane) -> vec3f {
  let high = g.high && reflGHigh();
  let coat = g.kind == REFL_COAT;
  var n = g.N; var spread = shU.eye.w;
  ${low ? '' : `if (high && g.mirror) {
    let amp = select(select(${fl(look.wave)}, 0.5, g.kind == REFL_CLEAR), ${fl(look.waveCoat)}, coat);
    let w = reflGSlope(g.pane, g.lite, g.seed, g.px) * amp;
    n = normalize(g.N + g.T * w.x + vec3f(0.0, w.y, 0.0));
    // What fades out of the normal widens the lobe.
    spread += 0.004 * amp * smoothstep(0.06, 0.25, g.px / max(min(g.lite.x, g.lite.y), 0.1));
  }`}
  let cosv = saturate(-dot(g.V, n));
  let G = reflGlass(g.kind, g.tint, cosv);
  var R = reflect(g.V, n);
  R = normalize(R + g.N * max(0.02 - dot(R, g.N), 0.0));
  var rad: vec3f;
  if (!g.mirror) { rad = textureSampleLevel(shEnv, shLin, R, 0.5).rgb; }
  else { let far = !(high && g.dist < ${fl(look.far)}); rad = facadeMirror(g.P, R, g.N, g.street, g.px, g.dist, spread, far); }
  var col = rad * G.refl;

  let L = shU.sun.xyz; let nl = dot(L, g.N);
  var vis = 0.0;
  if (nl > 0.0) {
    if (g.baked >= 0.0 && (!high || g.dist > ${fl(look.far)})) { vis = g.baked; } else { vis = reflGVis(g.P, g.N); }
    // The sun's own image.
    let nh = saturate(dot(n, normalize(L - g.V)));
    let a2 = 0.0004 + spread * spread * 4.0; let q = nh * nh * (a2 - 1.0) + 1.0;
    col += shU.light.rgb * G.refl * (min(a2 / (12.566 * q * q * max(cosv, 0.1)), 30.0) * vis * g.sun);
  }
  // Daylight crosses the glass on the way in as well.
  let Tin = reflGIn(g.kind, g.tint);
  let E = reflGAmb(g.P, g.N) * Tin;
  let S = shU.light.rgb * (max(nl, 0.0) * vis / SH_PI) * Tin;
  let mean = reflGMean(g.use_);
  let k = fract(g.r.zxy * vec3f(7.31, 5.17, 3.71) + g.r.yzx);
  let lamp = select(0.0, ${fl(look.lamp)} * select(1.0, 2.0, g.use_ == 2u), fract(k.x * 11.3 + k.z) < select(select(0.4, 0.12, g.use_ == 1u), 0.9, g.use_ == 2u));
  // Sunlight that got in spreads through the room much as skylight does.
  let fill = (E + S * 0.7) * g.gain;
  let share = reflGShare(g);
  let flat_ = mean.rgb * fill + REFL_G_BULB * lamp;
  let has = k.x < share;
  var inside: vec3f;
  let detail = 1.0 - smoothstep(0.1, 0.25, g.px / max(min(g.half.x, g.half.y) * 2.0, 0.5));
  if (!g.inside || detail <= 0.0) {
    inside = mix(flat_, REFL_G_CLOTH * (E * 0.8 + S * 0.55), share * 0.45);
  } ${full ? `else if (high) {
    let d = vec3f(dot(g.V, g.T), g.V.y, max(-dot(g.V, g.N), 0.08));
    var cv = vec4f(0.0);
    if (has) { cv = reflGCover(g, d.xy / max(d.z, 0.25), E, S * g.sun, lamp, vec3f(k.x / share, k.yz)); }
    inside = cv.rgb;
    if (cv.a < 0.97) {
      let dim = select(1.0, 1.0 - 0.5 * k.y, has);
      let Lt = vec3f(-dot(L, g.T), -L.y, nl);
      inside = mix(reflGRoom(g, d, fill * dim, S * dim, Lt, lamp, mean), cv.rgb, cv.a);
    }
    inside = mix(mix(flat_, REFL_G_CLOTH * (E * 0.8 + S * 0.55), share * 0.45), inside, detail);
  }` : ''} else {
    // Low tier: a gradient for the room and a flat blind.
    let y = g.at.y / g.half.y;
    inside = flat_ * (1.25 - 0.45 * y) * (0.7 + 0.6 * g.r.y);
    if (has && y > 1.0 - 1.8 * k.y) { inside = REFL_G_CLOTH * (E * 0.8 + S * g.sun * 0.55); }
  }
  return col + inside * G.trans;
}
`;
}

const use = (x) => `select(select(0u, 1u, ${x} > 0.5 && ${x} < 1.5), 2u, ${x} > 1.5 && ${x} < 2.5)`;

/** Entry for facade panes. reflGTaken is filled in by shops-facade.js for the panes shops shades. */
export function facadeLink({ on, rows, spandrel = true }) {
  return spandrelWGSL(spandrel) + /* wgsl */`
fn reflGTaken(s0: Surf) -> bool { return false; }
fn reflGFacade(s0: Surf) -> Surf {
  var s = s0;
  let r = s.extra;
  let N = normalize(s.n);
  // shops v3 may shade this pane afterwards and reads the flat normal here.
  shGeo = N; shHasGeo = true;
  if (!${on('all')} || r >= ${rows}u) { s.albedo = vec3f(0.14); s.emis = shU.amb.rgb * 0.05; return s; }
  if (reflGTaken(s0)) { return s; }
  let A = facadeRow(r, 0u); let B = facadeRow(r, 1u); let Fm = facadeRow(r, 2u); let Gl = facadeRow(r, 3u);
  let K = facadeRow(r, 4u); let X = facadeRow(r, 6u);
  var g: ReflGPane;
  let rel = s.pos - shU.eye.xyz; g.dist = max(length(rel), 1e-3); g.V = rel / g.dist;
  g.P = s.pos; g.N = N; g.T = shTangent(N); g.px = reflGFoot(g.V, g.dist, N);
  let mode = u32(K.x + 0.5); let bits = u32(K.y + 0.5); let fl = u32(X.x + 0.5);
  let loose = (fl & 4u) != 0u;
  let cont = select(0.0, 1.0, (mode == 4u || mode == 5u) && X.z > -1.5);
  let cell = max(A.xy, vec2f(0.3)); let size = max(A.zw, vec2f(0.1));
  let id = floor(s.uv / cell); let q = s.uv - id * cell;
  let grp = select(clamp(Gl.w, 1.0, 8.0), 1.0, cont > 0.5);
  let gc = q - vec2f(cell.x * 0.5, B.x + size.y * 0.5);
  let gw = size.x / grp; let gx = gc.x + size.x * 0.5; let gi = clamp(floor(gx / gw), 0.0, grp - 1.0);
  let h = vec2f(max(gw * 0.5 - select(0.0, 0.12, grp > 1.5), 0.05), size.y * 0.5);
  var c = clamp(vec2f(gx - (gi + 0.5) * gw, gc.y), -h, h);
  if (cont > 0.5) { c.x = gc.x; }
  let aa = g.px * 1.3;
  var grid = clamp(B.zw, vec2f(1.0), vec2f(12.0));
  let sunT = vec3f(dot(shU.sun.xyz, g.T), shU.sun.y, dot(shU.sun.xyz, N));
  var sh = 1.0; var frameM = 0.0;
  if (!loose) {
    let kind = clamp(mode, 1u, 8u) - 1u;
    if (sunT.z > 0.02 && B.y > 0.01) { sh = shCov(shOpen(c + sunT.xy / max(sunT.z, 0.1) * B.y, h, kind, cont) - 0.01, aa + 0.01); }
    if ((bits & 2048u) == 0u && (fl & 2u) == 0u && ((bits & 512u) == 0u || (bits & 1024u) != 0u)) {
      frameM = shCov(shBars(c, h, shOpen(c, h, kind, cont), grid, clamp(Fm.w, 0.02, 0.2), bits, cont), aa) * mix(0.4, 1.0, 1.0 - smoothstep(0.06, 0.25, g.px));
    }
  } else {
    let m = (0.5 - abs(fract(s.uv / vec2f(1.5, 1.75)) - 0.5)) * vec2f(1.5, 1.75);
    frameM = shCov(min(m.x, m.y) - 0.035, aa);
    grid = vec2f(1.0, 2.0);
  }
  // The single lite between glazing bars. Fine muntins sit on one larger lite.
  if (!loose && (grid.x * grid.y > 6.0 || (bits & 2048u) != 0u)) { grid = max(vec2f(1.0), round(h * 2.0 / vec2f(1.5, 2.2))); }
  let lc = (c / h * 0.5 + 0.5) * grid; let li = clamp(floor(lc), vec2f(0.0), grid - 1.0);
  g.pane = (lc - li) * 2.0 - 1.0; g.lite = h * 2.0 / grid;

  let so = fract(vec2f(K.z * 0.1371 + X.w * 0.31, K.z * 0.2913)) * 97.0 + floor(dot(s.pos, N) * 0.5) * 3.0;
  g.seed = shHash(id * 7.31 + gi * 3.7 + li * 1.93 + so).x * 113.0;
  g.use_ = ${use('K.w')};
  g.kind = reflGKind(mode == 5u, g.use_, Gl.rgb, size.x * size.y, fract(X.w * 0.618 + 0.37));
  if (g.kind == REFL_COAT) { g.tint = reflGTint(Gl.rgb); }

  // One room behind each opening, or behind a run of narrow bays.
  let span = max(1.0, floor(4.0 / cell.x + 0.5)) / max(1.0, floor(cell.x / 6.0 + 0.5));
  let sw = cell.x * span; let sx = floor(s.uv.x / sw); let inRun = s.uv.x - (sx + 0.5) * sw;
  g.r = shHash(vec2f(sx, id.y) + so);
  g.sill = select(clamp(B.x, 0.1, 1.1), 0.8, (fl & 1u) != 0u && B.x < 0.05);
  g.room = vec2f(inRun, max(sw * 0.5, 1.4));
  if (cont > 0.5) { g.at = vec2f(inRun, c.y); g.half = vec2f(sw * 0.5, h.y); }
  else { g.at = c; g.half = h; }
  g.gain = reflGGain(select(size.x / cell.x, 1.0, cont > 0.5) * size.y / max(cell.y, 2.6));
  g.sun = sh; g.street = facadeRow(r, 5u); g.baked = g.street.w;
  g.mirror = ${on('glass')}; g.inside = ${on('room')}; g.high = ${on('high')} && reflGOn();

  var col = vec3f(0.0);
  let solid = dfacade2Is(mode, fl, X.y);
  var body = vec3f(0.0);
  if (solid) { body = dfacade2Pane(g, Gl.rgb); g.inside = false; g.gain = 0.0; }
  if (frameM < 0.999) { col = reflGShade(g); }
  if (solid) { col = dfacade2Mix(g, body, col); }
  // Glass leaves as emission and skips the stock lighting; frames keep it.
  s.emis = max(col * (1.0 - frameM), vec3f(2e-4));
  s.ao = 1.0;
  if (frameM < 0.01) { s.albedo = vec3f(0.0); s.metal = 1.0; s.rough = 0.05; return s; }
  s.albedo = max(min(Fm.rgb, vec3f(0.7)) * frameM, vec3f(1e-3)); s.metal = 0.0; s.rough = 0.5;
  shLit = sh;
  return s;
}
`;
}
