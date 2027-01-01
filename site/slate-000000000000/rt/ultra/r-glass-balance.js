// One balance for shop, upper and clear glass, after the way the game shades its glazing (materials/glazing.ts,
// signage/glass.ts with glass-turn.ts, heroes/glass-room.ts, landmarks/material.ts). It takes the place of the
// stack SHOP + r-daygrade glass + LIFT, whose files stay only for ?rglass=0.
//
// - Reflectance follows the game: about 0.13 head-on, rising early and in full toward grazing, varied per pane.
//   Storefronts seen head-on hold the mirrored street back and show their room.
// - The game lights mirrored scenery above the real street and holds pale walls below the sky. Traced scenery is
//   carried to that level, brighter when the sun is on the far side, and keeps its contrast.
// - The grid's quarter-metre texels and metre-wide ground blur up close. Outlines against the sky are firmed,
//   foliage and strong warm hues are muted, and ground seen at a slant settles to the even tone the game gives it.
// - Upper and coated glass holds back excess: a little less sky, a lower cap on bright scenery and dimmer strong
//   warm and green hues.
// - Where a ray finds nothing near the horizon, and outside the grid, the game's own street stands in.
// - Storefronts whose rays escape, as over a parking lot, take that street too, placed and calmed as the game's
//   shop glass has it. Bare sky there read as milky grey panes.
// - Storefronts facing open ground, known from the baked distance to and height of the front opposite, take that
//   street for every ray. Mixing it ray by ray with distant traced hits cut one front into bright and dark patches.
//   There the street stands lower, so its roofline and some sky show, and it is held nearer the game's level.
// - Interiors of upper windows stay dim; clear glass seen head-on from close by shows its room.
// After dark the traced light passes through plainly, at the strength r-glass-hours.js gives it.
// drefl4's softened sky is kept here; its levelling of clear panes stays in shops-wgsl.js.

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const BALANCE = {
  /** Face-on reflectance of storefronts, low facade glass, upper windows, coated and clear glass. */
  fShop: 0.11, fLow: 0.15, fUp: 0.15, fCoat: 0.16, fClear: 0.12,
  /** How early reflectance rises toward grazing, and its spread between panes. */
  rise: 1.4, vary: 0.35,
  /** Storefronts: share of reflectance kept head-on, and gain on the mirror head-on and along the front. */
  head: 0.65, turnLow: 0.45, turnHigh: 1.4,
  /** Gain on traced scenery and sky, contrast of scenery about `pivot`, and the radiance it is held under. */
  gain: 3.0, sky: 1.35, gamma: 1.2, pivot: 0.1, cap: 1.8,
  /** Share of the game's lighting of the far side that is followed. */
  sun: 0.4,
  /** Saturation of scenery, of its strong warm and green hues and of sky, and the radiance leaving the pane rolls off toward. */
  colour: 0.75, vivid: 0.4, skySat: 1.2, top: 0.5,
  /** Upper and coated glass: share of sky kept and its saturation, cap on scenery, and level kept by strong warm
   *  and green hues. */
  upSky: 0.85, upSkySat: 1.0, upCap: 0.9, upWarm: 0.55, upLeaf: 0.35,
  /** How far mirrored light follows the light before the window, about `ref`, and the most stops it gains. */
  follow: 1.0, ref: 0.15, most: 0.4,
  /** Level kept by mirrored foliage on storefronts and on upper or coated glass, evening of slanted ground, and
   *  level of the stand-in street. */
  leaf: 0.7, leafUp: 0.5, ground: 0.85, stand: 0.8,
  /** Level of that street and of the sky above it where storefront rays escape. */
  open: 0.45, openSky: 0.6,
  /** Storefronts facing open ground: metres to the front opposite over which one street takes over every ray,
   * its height and lift, gain on its light and sky, share of its contrast kept, and gain head-on and turned. */
  wideFrom: 40, wideTo: 65, wideTall: 0.75, wideLift: 4.5, wide: 1.0, wideSky: 0.7, wideKeep: 0.8, wideLow: 0.5, wideHigh: 1.2,
  /** Least share of a ray leaving the wall, upward lean, and lean and bow of single panes. */
  out: 0.25, lean: 0.04, tilt: 0.025, bow: 0.006,
  /** Interior let through, its saturation and roll-off, and the shade along the rim of an opening. */
  passShop: 1.0, passLow: 0.6, passUp: 0.4, inSat: 0.75, knee: 0.07, rim: 0.25,
  /** Share let through the clearest and the densest clear panes from afar. */
  clear: 0.7, clearDense: 0.55,
  /** Up close and head-on clear glass shows its room: share let through, share of the reflection kept, and
   * the metres over which that gives way. */
  nearPass: 0.9, nearMirror: 0.2, nearFrom: 15, nearTo: 40,
  /** Reflection and interior kept after dark when r-glass-hours.js is off. */
  night: 0.3, nightIn: 0.4,
};

let query = null;
/** Remembers the engine's options for callers that have none. */
export function glassQuery(Q) { query = Q ?? null; }
export function glassOn(Q = query) {
  let v = Q?.get?.('rglass');
  if (v == null) {
    // Inside the game the engine gets only ?eng=..., so the page's own ?rglass= counts too.
    const page = new URLSearchParams(globalThis.location?.search ?? '');
    v = page.get('rglass') ?? new URLSearchParams(page.get('eng') ?? '').get('rglass');
  }
  return v !== '0';
}

const fixed = (n) => fl(BALANCE[n]);

export function balanceWGSL({ on, gi = false, K = fixed }) {
  return /* wgsl */`
var<private> reflSoft: f32 = 1.0;
const REFL_SOFT_CLEAR = 2.5;
/** Whether shop glass takes this balance. Callers keep their own while it is off. */
fn reflShopOn() -> bool { return ${on('glass')}; }

var<private> rglP: vec3f;
var<private> rglN: vec3f = vec3f(0.0, 0.0, 1.0);
var<private> rglR: vec3f = vec3f(0.0, 0.0, 1.0);
// x coverage, y metres to the hit, z share of the grid, w height over the ground.
var<private> rglHit: vec4f = vec4f(1.0, 1000.0, 0.0, 1.5);
// x random of the pane, y metres to its rim, z 1 coated, w metres to the front opposite.
var<private> rglPane: vec4f = vec4f(0.5, 9.0, 0.0, 28.0);
var<private> rglWall: bool;
var<private> rglLevel: f32 = 1.0;
/** Whether the pane being shaded is a storefront. */
var<private> rglFront: bool;
// How open the ground before the pane is, 0..1, and how far the view has turned along the front.
var<private> rglWide: f32;
var<private> rglTurn: f32;

// r-glass-hours.js fills in the first three of these from the shared terms, and r-glass-peek.js the last.
// Without them the bodies below hold.
fn rglNight() -> f32 {
  if (shU.env[11].w > 0.5) { return shU.env[1].w; }
  return 1.0 - smoothstep(0.1, 0.18, shLum(shU.amb.rgb));
}
/** Gain on the interior by day. */
fn rglIn() -> f32 { return 1.0; }
/** What the pane gives off after dark. */
fn rglDark(rad: vec3f, inside: vec3f, F: f32) -> vec3f { return rad * (F * ${K('night')}) + inside * (${K('nightIn')} * (1.0 - 0.5 * F)); }
/** Share of the close look of clear glass that is left to this balance. */
fn rglNear() -> f32 { return 1.0; }
/** Grazing rays still meet surroundings of readable size, as in the game. */
fn rglRay(P: vec3f, R: vec3f, N: vec3f, ground: f32) -> vec3f {
  rglR = normalize(R + N * max(${K('out')} - dot(R, N), 0.0) + vec3f(0.0, ${K('lean')}, 0.0));
  rglHit = vec4f(1.0, 1000.0, 0.0, max(P.y - ground, 0.3));
  return rglR;
}
fn rglSeen(rad: vec3f, cover: f32, dist: f32, k: f32, fast: bool) -> vec3f {
  // The one-tap lookup folds sky in as full cover.
  rglHit = vec4f(select(cover, select(1.0, 0.0, dist > 400.0 && rglR.y > 0.06), fast), dist, k, rglHit.w);
  return rad;
}
fn rglAt(seed: f32, rim: f32, coat: bool, wall: bool, away: f32) {
  rglPane = vec4f(seed, rim, select(0.0, 1.0, coat), select(28.0, clamp(away, 14.0, 45.0), away > 0.0));
  rglWall = wall;
}
/** Distance to and height of what stands opposite. Far or low fronts leave the view open. */
fn rglOpen(away: f32, tall: f32) {
  rglWide = select(0.0, smoothstep(${K('wideFrom')}, ${K('wideTo')}, away) * (1.0 - smoothstep(0.3, 0.5, tall / max(away, 1.0))), away > 0.0);
}

fn reflShopAt(p: vec3f, n: vec3f) {
  rglP = p; rglN = n;
  ${gi ? `let l = shLum(giIrradiance(p + n * 1.5, n)) / SH_PI / max(shLum(shU.amb.rgb), 0.02) * 0.3;
  rglLevel = exp2(clamp(log2(max(l, 0.01) / ${K('ref')}) * ${K('follow')}, -1.0, ${K('most')}));` : 'rglLevel = 1.0;'}
}

fn rglF(f0: f32, cosv: f32) -> f32 { let u = 1.0 - saturate(cosv); let u2 = u * u; return f0 + (1.0 - f0) * min(u2 * u2 * ${K('rise')}, 1.0); }
fn rglEase(c: vec3f, top: f32) -> vec3f { let x = shLum(c) / top; return c * inverseSqrt(1.0 + x * x); }
fn rglSat(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(shLum(c)), c, k), vec3f(0.0)); }

/** Radiance the pane mirrors, at the level the game gives it. */
fn rglSeenAt(rad: vec3f, night: f32, leaf: f32, high: bool) -> vec3f {
  if (night >= 0.99) { return rad; }
  let R = rglR; let N = rglN; let T = shTangent(N);
  let amb = shSkyFill(); let A = max(shLum(amb), 0.01);
  // Light on the front opposite, which faces away from our sun.
  let opp = amb * 1.4 + shU.light.rgb * ((max(-dot(shU.sun.xyz, N), 0.0) * 0.25 + 0.06) * (1.0 - night));
  let k = rglHit.z; let cover = rglHit.x; let dist = rglHit.y; let h = rglHit.w;
  let eye = distance(rglP, shU.eye.xyz);

  let l = max(shLum(rad), 1e-4);
  let g = exp2(clamp(log2(l * 0.3 / A / ${K('pivot')}) * (${K('gamma')} - 1.0), -1.5, 1.5));
  // Foliage and strong warm hues in the grid read as paint once raised to this level.
  let hi = max(max(rad.r, max(rad.g, rad.b)), 1e-4);
  let green = saturate((rad.g - max(rad.r, rad.b)) / l * select(5.0, 8.0, high));
  let warm = saturate(1.0 - 3.0 * (rad.b - max(rad.r, rad.g)) / hi);
  let vivid = warm * smoothstep(select(0.3, 0.15, high), select(0.7, 0.5, high), (hi - min(rad.r, min(rad.g, rad.b))) / hi);
  var land = rglSat(rad, mix(${K('colour')}, ${K('vivid')}, vivid)) * (g * ${K('gain')} * mix(1.0, leaf, green) * select(1.0, mix(1.0, ${K('upWarm')}, vivid), high) * mix(1.0, shLum(opp) / (A * 2.57), ${K('sun')}));
  land /= 1.0 + shLum(land) / (select(${K('cap')}, ${K('upCap')}, high) * A / 0.3);

  // Ground met at a slant: the grid's metre-wide texels smear into waves there.
  let ry = R.y + 0.05 * (1.0 - smoothstep(3.0, 5.0, h)) * (1.0 - smoothstep(0.1, 0.3, abs(R.y)));
  let down = select(0.0, smoothstep(0.7, 0.95, dist * max(-ry, 0.0) / h) * (1.0 - smoothstep(0.12, 0.3, -ry)), ry < 0.0);
  let floorC = opp * vec3f(0.13, 0.135, 0.12);
  land = mix(land, mix(floorC, land, 0.15), down * ${K('ground')} * smoothstep(4.0, 14.0, dist));
  let skyS = select(${K('skySat')}, ${K('upSkySat')}, high); let skyG = select(${K('sky')}, ${K('sky')} * ${K('upSky')}, high);
  var c = mix(rglSat(rad, skyS) * skyG, land, smoothstep(0.25, 0.75, cover));

  // Nothing met, or no grid here.
  let f = select(0.0, 1.0, rglFront);
  let o = rglWide * f;
  let w = max(select(max(mix(1.0, cover, k), f), 1.0 - k, dist < 400.0), o);
  if (w > 0.0) {
    // The game sets the street before storefronts 30 m off, lifts it and flattens its rise.
    let run = mix(rglPane.w, 30.0, f) / max(dot(R, N), 0.35);
    let x = dot(rglP, T) + dot(R, T) * run + dot(N, vec3f(37.0, 0.0, 91.0));
    let y = h + mix(4.0, ${K('wideLift')}, o) * f + R.y * run * (1.0 - 0.2 * f);
    let q = shStreet(x, y, mix(1.15 + 0.15 * f, ${K('wideTall')}, o), log2(max(shU.eye.w * (eye + run) * 12.0, 1.0)) + 0.5 + 1.5 * f + (0.8 - 1.6 * rglTurn) * o);
    let gnd = 1.0 - smoothstep(-0.3 - 2.0 * o, 0.3 + 1.2 * o, y);
    let sky = rglSat(textureSampleLevel(shEnv, shLin, vec3f(R.x, max(R.y, 0.15), R.z), max(reflSoft, 1.5)).rgb, skyS) * (skyG * mix(1.0, mix(${K('openSky')}, ${K('wideSky')}, o), f));
    let lit = mix(opp * ${K('stand')}, min(opp, amb * 3.2) * mix(${K('open')}, ${K('wide')}, o), f);
    let wall = mix(rglSat(q.rgb, mix(0.6, 0.25, f)), vec3f(0.2 * q.a), mix(0.5, 1.0 - ${K('wideKeep')} * mix(0.6, 1.0, rglTurn), o) * f);
    c = mix(c, mix(wall * lit + sky * (1.0 - q.a), mix(floorC, lit * 0.13, f), gnd), w);
  }
  return mix(c * rglLevel, rad, night);
}

/** Outgoing light of shop glass. rad: radiance mirrored. inside: radiance of the room. kind: 0 shop, 1 upper window. */
fn reflShop(rad: vec3f, inside: vec3f, cosv: f32, kind: u32) -> vec3f {
  let up = kind == 1u; let coat = rglPane.z > 0.5; let shop = !up && !rglWall; let night = rglNight();
  let turn = smoothstep(0.2, 0.6, 1.0 - cosv);
  var f0 = select(select(${K('fLow')}, ${K('fUp')}, up), ${K('fShop')} * mix(${K('head')}, 1.0, turn), shop);
  f0 = select(f0, ${K('fCoat')}, coat) * (1.0 + (rglPane.x - 0.5) * ${K('vary')});
  let F = rglF(f0, cosv);
  let rim = mix(1.0 - ${K('rim')}, 1.0, smoothstep(0.0, 0.3, rglPane.y));
  rglFront = shop; rglTurn = turn;
  let seen = rglSeenAt(rad, night, select(${K('leaf')}, ${K('upLeaf')}, up || coat), up || coat) * F;
  let gainT = mix(mix(${K('turnLow')}, ${K('turnHigh')}, turn), mix(${K('wideLow')}, ${K('wideHigh')}, turn), rglWide);
  let m = rglEase(seen * (rim * select(1.0, gainT, shop)), ${K('top')});
  let t = select(select(select(${K('passLow')}, ${K('passUp')}, up), ${K('passShop')}, shop), ${K('passUp')} * 0.5, coat);
  let ki = rglIn();
  let i = rglEase(rglSat(inside, ${K('inSat')}) * (t * (1.0 - F) * rglLevel * rim * ki), ${K('knee')} * ki);
  return mix(m + i, rglDark(rad, inside, F), night);
}

/** Clear glass over modelled rooms: premultiplied light and alpha. body: 0.2 clearest to 0.5 densest. */
fn reflShopClear(rad: vec3f, cosv: f32, body: f32) -> vec4f {
  let F = rglF(${K('fClear')}, cosv); let night = rglNight(); rglFront = false;
  let seen = rglSeenAt(rad, night, ${K('leafUp')}, false) * F;
  let near = (1.0 - smoothstep(${K('nearFrom')}, ${K('nearTo')}, distance(rglP, shU.eye.xyz))) * smoothstep(0.25, 0.6, cosv) * rglNear();
  let t = mix((1.0 - F) * mix(${K('clear')}, ${K('clearDense')}, saturate((body - 0.2) / 0.3)), ${K('nearPass')}, near);
  return vec4f(mix(rglEase(seen, ${K('top')}) * mix(1.0, ${K('nearMirror')}, near), rglDark(rad, vec3f(0.0), F), night), saturate(1.0 - t));
}
`;
}

/** Hands the pane and the traced hit of shops' glass to the balance. */
export function linkGlass(code, K = fixed) {
  if (!code.includes('reflShopAt(')) return code;
  const sub = (a, b) => { if (!code.includes(a)) console.warn(`r-glass: no ${a.slice(0, 40)}`); code = code.replace(a, () => b); };
  const head = 'fn shopsStreet(P: vec3f, R: vec3f, N: vec3f, px: f32, dist: f32, ground: f32) -> ShopsRefl {';
  const call = 'reflEither(P, R, 0.0, shU.eye.w, dist > 120.0)';
  const seen = (k) => `rglSeen(rglH.rad, rglH.cover, rglH.dist, ${k}, dist > 120.0)`;
  sub(head, `${head.replace('R: vec3f', 'R0: vec3f')}\n  let R = rglRay(P, R0, N, ground);`);
  if (code.includes(`c = ${call}.rad;`)) sub(`c = ${call}.rad;`, `{ let rglH = ${call}; c = ${seen('k')}; }`);
  else sub(`return ShopsRefl(${call}.rad, 1.0);`, `let rglH = ${call}; return ShopsRefl(${seen('1.0')}, 1.0);`);
  sub('let tilt = ((ph.xy - 0.5) * select(0.016, 0.04, upper) + pl * (ph.z - 0.5) * select(0.012, 0.02, upper) + nz.xy * 0.006) * keep;',
    `let tilt = ((ph.xy - 0.5) * ${K('tilt')} + pl * (ph.z - 0.5) * ${K('bow')} + nz.xy * 0.006) * keep;`);
  sub('reflShopAt(s.pos, N); s.emis = reflShop(', 'rglAt(ph.y, edge, tint.r < 0.9, s.family == 33u, R.across.x); rglOpen(R.across.x, R.across.y); reflShopAt(s.pos, N); s.emis = reflShop(');
  return code;
}
