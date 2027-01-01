// How each kind of surface takes water: paving, walls, lawns, crowns, crops, gravel, woodland floor and water. Lane `land`.
// The kind comes from rwGround where the map knows it, and otherwise from the surface's family, colour, roughness
// and surroundings. Every kind is a share, so that responses blend where kinds meet.

export const TUNE = { dark: 0.45, leaf: 0.4, green: 0.6, land: 1, landcrop: 0.75, landsoil: 0.48, landgravel: 0.62, landwoods: 0.7, landwater: 0.3, landripple: 1, landwall: 1, landroof: 1, landmap: 1, landshow: 0, landplant: 0.5, landcropk: 0.6, landsheen: 1.6 };
export const COMMON = '';

/** Surface passes. */
export const SURF = /* wgsl */`
/** Shares of each kind on one pixel; what is left over is hard ground. */
struct RwKinds { a: vec4f, b: vec2f }; // a: grass, crop, soil, gravel. b: woods, water.
var<private> rwK: RwKinds;
var<private> rwKlow: f32;
var<private> rwKroof: f32;
var<private> rwKbody: vec3f;

/** Share of turf on this pixel, from its colour. */
fn rwTurf(f: u32, alb: vec3f, n: vec3f) -> f32 { return select(0.0, rwGreen(alb) * smoothstep(0.6, 0.9, n.y), !rwPaved(f) && !rwLeaf(f)); }

fn rwLandOne(k: u32) -> RwKinds {
  return RwKinds(vec4f(f32(k == RW_GRASS), f32(k == RW_CROP), f32(k == RW_SOIL), f32(k == RW_GRAVEL)), vec2f(f32(k == RW_WOODS), f32(k == RW_WATER)));
}
fn rwKindsMix(x: RwKinds, y: RwKinds, t: f32) -> RwKinds { return RwKinds(mix(x.a, y.a, t), mix(x.b, y.b, t)); }
fn rwKindsScale(x: RwKinds, t: f32) -> RwKinds { return RwKinds(x.a * t, x.b * t); }

/** Kinds read off one texel's colour and roughness. Baked loose ground and crops are rougher than paving, water far smoother. */
fn rwLandGuess(c: vec3f, rough: f32, turf: f32) -> RwKinds {
  let gr = c.g / max(c.r, 0.004); let bg = c.b / max(c.g, 0.004);
  let water = 1.0 - smoothstep(0.12, 0.22, rough);
  let land = 1.0 - water;
  let loose = smoothstep(0.875, 0.915, rough) * land;
  // Straw and young crops: yellow-green with little blue.
  let crop = loose * smoothstep(0.93, 0.96, rough) * (1.0 - smoothstep(0.44, 0.54, bg)) * smoothstep(0.7, 0.8, gr);
  let rest = loose - crop;
  let soil = rest * (1.0 - smoothstep(0.76, 0.84, gr));
  let gravel = (rest - soil) * (1.0 - smoothstep(0.9, 0.96, gr)) * (1.0 - smoothstep(0.84, 0.9, bg));
  let worn = land * smoothstep(0.815, 0.845, rough) * (1.0 - smoothstep(0.4, 0.55, bg)) * (1.0 - smoothstep(1.35, 1.5, gr)) * (1.0 - loose);
  let grass = turf * land * (1.0 - crop);
  let woods = worn * grass;
  let bare = saturate(1.0 - grass);
  return RwKinds(vec4f(grass - woods, crop, soil * bare, gravel * bare), vec2f(woods + worn * bare * smoothstep(0.95, 1.1, gr), water));
}

/** The guess steadied over neighbouring texels of the same surface. */
fn rwLandGuessNear(s: RwIn) -> RwKinds {
  let k = rwLandGuess(s.alb, s.g.rough, s.turf);
  if (rw.u_land[2].z > 0.5 || (k.a.x > 0.98) || k.b.y > 0.98) { return k; }
  let r = i32(clamp(0.25 / max(s.d * shU.eye.w, 1e-4), 2.0, 8.0));
  let hi = vec2i(shU.size.xy) - 1;
  var acc = RwKinds(k.a * 2.0, k.b * 2.0); var sum = 2.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(select(-r, r, (i & 1) == 1), select(-r / 2, r / 2, i >= 2));
    let q = clamp(s.px + o, vec2i(0), hi);
    let ga = textureLoad(g0, q, 0);
    if (ga.w <= 0.0 || rwFam(ga) != s.f) { continue; }
    let g = uGbuf(ga, textureLoad(g1, q, 0), vec4f(0.0));
    let n = rwLandGuess(g.albedo, g.rough, rwGreen(g.albedo));
    acc.a += n.a; acc.b += n.b; sum += 1.0;
  }
  return rwKindsScale(acc, 1.0 / sum);
}

/** Kinds the map gives around p, blended between its cells. Returns the share known. like is what the pixel itself
 *  looks like: cells that agree with it weigh more, so that an edge follows the surface and not the map's grid. */
fn rwLandMap(p: vec3f, like: RwKinds, k: ptr<function, RwKinds>, low: ptr<function, f32>) -> f32 {
  let c = rwGround(p);
  if (c.known <= 0.0) { return 0.0; }
  *low = c.low;
  *k = rwLandOne(c.kind);
  if (rw.u_land[2].z > 0.5) { return saturate(c.known); }
  let q = p.xz - 0.5; let i0 = floor(q); let fr = q - i0;
  var acc = RwKinds(vec4f(0.0), vec2f(0.0)); var sum = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2f(f32(i & 1), f32(i >> 1u)); let at = i0 + o + 0.5;
    let bw = mix(1.0 - fr, fr, o); let b = bw.x * bw.y;
    let g = rwGround(vec3f(at.x, p.y, at.y));
    if (g.kind == RW_UNKNOWN || g.kind > RW_WATER) { continue; }
    let n = rwLandOne(g.kind);
    let mine = dot(n.a, vec4f(1.0)) + n.b.x + n.b.y; let theirs = dot(like.a, vec4f(1.0)) + like.b.x + like.b.y;
    let agree = dot(n.a, like.a) + dot(n.b, like.b) + (1.0 - mine) * saturate(1.0 - theirs);
    let w = b * (0.25 + agree);
    acc.a += n.a * w; acc.b += n.b * w; sum += w;
  }
  if (sum > 1e-4) { *k = rwKindsScale(acc, 1.0 / sum); }
  return saturate(c.known);
}

/** How s takes water. */
fn rwLand(s: RwIn) -> RwLand {
  let hard = select(1.0 - s.turf, 0.0, s.leaf);
  let wet = saturate(rw.a.y * s.open * mix(0.4, 1.0, smoothstep(-0.3, 0.8, s.n.y)) * (0.8 + 0.3 * s.fine));
  let porous = select(smoothstep(0.35, 0.8, s.g.rough) * (1.0 - s.g.metal), 1.0, s.paved || s.leaf);
  let f = s.f;
  let pools = select(select(0.0, 1.0, f == 2u || f == 0u || f == 144u) * (1.0 - smoothstep(1.0, 2.0, s.climb)), 1.0, s.paved) * hard;
  let ground = s.paved || f == 2u;
  let soak = select(mix(1.0, rw.k.z, 0.6), rwSoak(), ground);
  var l = RwLand(wet, porous, hard, pools, soak, select(s.turf * 0.5, 1.0, s.leaf));
  let none = RwKinds(vec4f(0.0), vec2f(0.0));
  rwK = none; rwKlow = 0.5; rwKroof = 0.0;
  let T = rw.u_land[0]; let U = rw.u_land[1]; let S = rw.u_land[2];
  if (T.x <= 0.0 || s.paved) { return l; }
  let night = rw.x.x;

  if (s.leaf) {
    // Blades of a lawn take water like the turf under them. Crowns keep their darker look.
    let blade = select(0.0, 1.0 - smoothstep(0.3, 1.2, s.climb), s.n.y > 0.995);
    // Crops grow as low plants. Without the map only low plants clear of any crown count, and only in part.
    let low = (1.0 - smoothstep(3.0, 4.0, s.climb)) * (1.0 - blade);
    var crop = 0.0;
    if (low > 0.0) {
      let clear = (1.0 - smoothstep(2.5, 4.0, s.cv.z - s.cv.y)) * s.cv.w;
      crop = (1.0 - smoothstep(1.2, 2.0, s.climb)) * clear * rw.u_land[3].x;
      if (S.y > 0.0) {
        let g = rwGround(s.p);
        let on = select(0.0, saturate(g.known), g.kind != RW_UNKNOWN) * S.y;
        crop = mix(crop, select(0.0, low, g.kind == RW_CROP), on);
      }
    }
    rwK.a.y = crop;
    l.green = mix(mix(1.0, 0.6, blade), rw.u_land[3].y, crop);
    return l;
  }

  // Family 0 lays ballast, earthworks and mulch over the ground.
  let laid = f == 0u && s.climb < 1.5 && s.n.y > 0.7 && s.g.rough > 0.8;
  if (f == 2u || laid) {
    let up = smoothstep(0.5, 0.8, s.n.y);
    var k = none;
    if (laid) {
      let gr = s.alb.g / max(s.alb.r, 0.004);
      let soil = (1.0 - smoothstep(0.7, 0.8, gr)) * smoothstep(0.86, 0.92, s.g.rough);
      k.a = vec4f(s.turf, 0.0, soil * (1.0 - s.turf), 0.0);
    } else {
      k = rwLandGuessNear(s);
      // Under a closed canopy turf turns to woodland floor.
      let canopy = saturate((1.0 - s.cv.x) / 0.6) * smoothstep(0.1, 0.35, s.cv.x) * s.cv.w;
      let shade = smoothstep(0.3, 0.9, canopy) * 0.7 * k.a.x;
      k.a.x -= shade; k.b.x += shade;
    }
    var m = none; var low = 0.5; var known = 0.0;
    // The map speaks only for what lies on the ground.
    let lies = 1.0 - smoothstep(select(1.5, 0.6, laid), select(2.5, 1.2, laid), s.climb);
    if (S.y > 0.0 && lies > 0.0) { known = rwLandMap(s.p, k, &m, &low) * S.y * lies; }
    if (known > 0.0) {
      // The shore follows the smooth surface itself, whatever the coarser map says.
      let water = select(k.b.y, 0.0, laid);
      let dry = saturate(1.0 - m.b.y);
      m = rwKindsMix(RwKinds(k.a, vec2f(k.b.x, 0.0)), RwKinds(m.a, vec2f(m.b.x, 0.0)), dry);
      // On laid surfaces only loose kinds count; a bench or kerb over a lawn stays hard.
      if (laid) { m = RwKinds(vec4f(s.turf, 0.0, m.a.z, m.a.w), vec2f(0.0)); }
      // Worn, brown texels inside a lawn stay part of it, but bare patches take some of the soil's response.
      let worn = m.a.x * (1.0 - smoothstep(0.0, 0.6, rwGreen(s.alb))) * 0.5;
      m.a.x -= worn; m.a.z += worn;
      m = rwKindsScale(m, 1.0 - water); m.b.y = water;
      k = rwKindsMix(k, m, known);
      rwKlow = mix(0.5, low, known);
    }
    k = rwKindsScale(k, up);
    rwK = k;
    let grass = k.a.x; let crop = k.a.y; let soil = k.a.z; let gravel = k.a.w; let woods = k.b.x; let water = k.b.y;
    let soft = saturate(grass + crop + soil + gravel + woods + water);
    let pave = 1.0 - soft;
    let floor0 = 1.0 - smoothstep(1.0, 2.0, s.climb);
    // Gains per kind. After dark loose ground darkens a little further, as paving does.
    let deep = mix(1.0, 0.85, night);
    let hollow = (rwKlow - 0.5) * 2.0;
    let gain = (pave + grass) * soak + crop * T.y * deep + soil * (T.z - 0.08 * hollow) * deep + gravel * (T.w - 0.05 * hollow) * deep + woods * U.x * deep + water;
    l.soak = gain / max(pave + grass + crop + soil + gravel + woods + water, 1e-3);
    l.porous = mix(porous, 1.0, soft);
    l.hard = pave;
    l.green = grass * 0.5 + woods * 0.2;
    // Loose ground gets its own sheen in rwLandEnd.
    l.pools = pave * floor0;
    // Crowns keep part of the rain off the floor, but drips reach it all the same.
    let drip = saturate(rw.a.y * clamp(s.open, 0.45 * smoothstep(0.1, 0.35, s.cv.x), 0.75));
    l.wet = mix(wet, drip, woods);
    if (laid) { l.pools = pave * floor0; }
    return l;
  }

  // Walls and roofs.
  let built = f == 1u || f == 96u || (f >= 144u && f <= 167u) || f == 0u;
  if (built) {
    let side = 1.0 - smoothstep(0.3, 0.6, abs(s.n.y));
    let high = smoothstep(1.5, 3.0, s.climb);
    if (side > 0.0) {
      // Rain runs down walls in streaks and splashes their foot.
      let along = dot(s.p.xz, vec2f(-s.n.z, s.n.x));
      let foot = s.d * shU.eye.w;
      let streak = textureSampleLevel(noiseT, rep, vec2f(along * 0.35, s.p.y * 0.03), max(log2(foot * 256.0 * 0.35), 0.0)).a;
      let splash = 1.0 - smoothstep(0.1, 0.9 + 0.4 * s.nz.g, s.climb);
      let wall = saturate(rw.a.y * s.open * (0.42 + 0.4 * smoothstep(0.35, 0.8, streak) + 0.35 * splash));
      l.wet = mix(l.wet, wall, side * U.w);
    }
    rwKroof = smoothstep(0.45, 0.75, s.n.y) * high * S.x * (1.0 - s.turf);
    l.wet = mix(l.wet, saturate(rw.a.y * s.open * 1.1), rwKroof);
    l.soak = mix(l.soak, mix(1.0, rwSoak(), 0.85), rwKroof);
  }
  return l;
}
/** Colour of s once wet, before standing water. */
fn rwSoakCol(s: RwIn, l: RwLand, col: vec3f, glow: f32) -> vec3f {
  rwKbody = col;
  var c = col * mix(mix(1.0, l.soak, l.wet * l.porous), 1.0, glow);
  let rich = 0.15 + 0.3 * rwK.a.z + 0.1 * rwK.a.y;
  c = max(mix(vec3f(shLum(c)), c, 1.0 + rich * l.wet * l.porous), vec3f(0.0));
  // Wet crowns are dark and muted under rain.
  let green = l.green * rw.a.y * (1.0 - rw.x.x);
  if (green > 0.0) { c = mix(c, mix(vec3f(shLum(col)), col, rw.y.y) * rw.y.x, green); }
  return c;
}

fn rwLandF(ndv: f32, rough: f32) -> f32 { return 0.02 + (max(1.0 - rough, 0.02) - 0.02) * pow(1.0 - saturate(ndv), 5.0); }

/** Rings of falling drops: xy tilt, z strength. */
fn rwLandRings(q: vec2f, t: f32, cells: f32) -> vec3f {
  var o = vec3f(0.0);
  for (var i = 0; i < 2; i++) {
    let g = q * cells * (1.0 + 0.37 * f32(i)) + f32(i) * 31.7; let c = floor(g); let h = rwHash(c);
    let ph = fract(t * 1.1 + h);
    let d = fract(g) - 0.5 - (vec2f(h, fract(h * 7.1)) - 0.5) * 0.3; let r = length(d) + 1e-4;
    let x = (r - ph * 0.38) * 16.0;
    let w = exp(-x * x) * (1.0 - ph) * smoothstep(0.0, 0.1, ph);
    o += vec3f(d / r * sin(x * 1.6) * w, w);
  }
  return o;
}

/** Last say on a wet surface, after water was laid on it. */
fn rwLandEnd(s: RwIn, l: RwLand, o0: RwS) -> RwS {
  var o = o0;
  if (rw.u_land[0].x <= 0.0) { return o; }
  let k = rwK; let U = rw.u_land[1];
  if (rw.u_land[2].w > 0.5) { o.col = (vec3f(k.a.y + k.a.z, k.a.x + k.a.y * 0.8 + k.b.x * 0.4 + k.a.w * 0.4, k.b.y + k.a.w) + 0.05) * 0.3; o.spec = 0.0; return o; }
  let foot = s.d * shU.eye.w;
  let up = smoothstep(0.9, 0.98, s.n.y);
  let lit = 1.0 + 0.5 * rw.x.x;

  // Packed gravel and soaked soil carry a broad, rough sheen that gathers in hollows and ruts.
  let loose = saturate(k.a.w + k.a.z);
  if (loose > 0.02) {
    let q = vec2f(s.p.x * 0.8 - s.p.z * 0.6, s.p.x * 0.6 + s.p.z * 0.8) * vec2f(0.12, 0.07);
    let n = textureSampleLevel(noiseT, rep, q, max(log2(foot * 256.0 * 0.2), 0.0));
    let field = n.r * 0.6 + n.g * 0.4 + (rwKlow - 0.5) * 0.3 + (rw.a.y - 1.0) * 0.3;
    let pool = smoothstep(0.5, 0.85, field);
    let share = (k.a.w * (0.45 + 0.55 * pool) + k.a.z * (0.2 + 0.6 * pool)) * rw.u_land[3].z * up * smoothstep(0.3, 0.95, rw.a.y) * smoothstep(0.3, 0.8, s.open);
    if (share > 0.01) {
      var nn = normalize(vec3f((n.g - 0.5) * 0.08, 1.0, (n.b - 0.5) * 0.08));
      let near = (1.0 - smoothstep(6.0, 20.0, s.d)) * rw.a.z * pool;
      if (near > 0.0) { let r = rwLandRings(s.p.xz, rw.b.w, 2.4) * near; nn = normalize(nn + vec3f(r.x, 0.0, r.y) * 0.15); }
      let rough = mix(0.5, 0.28, pool);
      let sp = min(share * rwLandF(dot(nn, s.V), rough) * rw.k.y, 0.35);
      o.col *= 1.0 - sp * 0.7;
      if (sp > o.spec) { o.n = nn; o.rough = rough; }
      o.spec += sp * lit;
    }
  }

  // Pitched and flat roofs carry a thin running film.
  if (rwKroof > 0.02) {
    let rough = mix(0.3, 0.45, l.porous);
    let sp = min(rwKroof * l.wet * 0.5 * rwLandF(dot(s.n, s.V), rough) * rw.k.y, 0.3);
    if (sp > o.spec) { o.n = s.n; o.rough = rough; o.spec = sp * lit; }
  }

  // Open water: no soaking, a greyer body and a reflection broken up by rain.
  let water = k.b.y;
  if (water > 0.02) {
    let rain = rw.a.z; let t = rw.b.w;
    let on = smoothstep(0.0, 0.6, rw.a.y);
    let rough = U.y * mix(0.6, 1.0, saturate(rain * 1.5));
    let lod = max(log2(foot * 256.0 * 0.4 * 2.0 / max(sqrt(max(s.V.y, 0.05)), 0.3)), 0.0);
    let a = textureSampleLevel(noiseT, rep, s.p.xz * 0.4 + vec2f(t * 0.05, t * 0.03), lod);
    let b = textureSampleLevel(noiseT, rep, s.p.zx * 0.23 - vec2f(t * 0.04, t * 0.02), max(lod - 0.8, 0.0));
    var tilt = (vec2f(a.g, b.g) - 0.5) * 0.16 * (0.4 + rain);
    let near = (1.0 - smoothstep(12.0, 36.0, s.d)) * rain * U.z * step(rw.u_land[2].z, 0.5);
    var ring = 0.0;
    if (near > 0.0) { let r = rwLandRings(s.p.xz, t, 1.3) * near; tilt += r.xy * 0.35; ring = r.z; }
    let nn = normalize(vec3f(tilt.x, 1.0, tilt.y));
    let F = rwLandF(dot(nn, s.V), rough);
    let body = rwKbody;
    let grey = mix(vec3f(shLum(body)), body, 0.45);
    // Chop and the stipple of far drops break up the mirrored light.
    let chop = clamp(0.7 + (b.r - 0.5) * 0.5 + (a.g - 0.5) * 0.6 * rain + ring * 0.6, 0.4, 1.4);
    let sp = min(F * chop * rw.k.y, 0.55);
    let c = grey * (1.0 - sp * 0.8) * (1.0 + 0.4 * ring);
    let w = water * on;
    o.col = mix(o.col, c, w);
    o.n = normalize(mix(o.n, nn, w));
    o.rough = mix(o.rough, rough + ring * 0.1, w);
    o.spec = mix(o.spec, sp * lit, w);
  }
  return o;
}
`;

export async function make(ctx, W, C) {
  return {
    fill(u, own, f, { tune }) {
      u[30] = tune.dark; u[44] = tune.leaf; u[45] = tune.green;
      own[0] = tune.land; own[1] = tune.landcrop; own[2] = tune.landsoil; own[3] = tune.landgravel;
      own[4] = tune.landwoods; own[5] = tune.landwater; own[6] = tune.landripple; own[7] = tune.landwall;
      own[8] = tune.landroof; own[9] = tune.landmap; own[10] = C.low || !C.is('high') ? 1 : 0; own[11] = tune.landshow;
      own[12] = tune.landplant; own[13] = tune.landcropk; own[14] = tune.landsheen;
    },
  };
}
