// Self-shadowing of wall relief for any sun, from what r-mat's wall shading already has bound.
//
// r-mat traces two relief shadows for the 15:45 sun (bake/r-mat-wall-tex.mjs): A for a wall the sun rakes from the
// left, B for one it lights more squarely from the right. Away from 15:45 the traced shadow from the sun's side is
// scaled by how far the light now runs along the wall per unit of depth. On coursed masonry, bed joints follow the
// vertical run and head joints the horizontal one. It reads no texture and has no loop: a short trace over the
// height map put the renderer's texture selection inside a loop of the largest scenery shaders.
// Constants were fitted against retraces of the full-size height fields (bake/r-tod-wall-fit.mjs).

/** Light in texture space (x right, y up, z out) the two maps were traced for. */
export const SUN_A = [-0.715, 0.496, 0.493], SUN_B = [0.493, 0.496, 0.715];

export const LOOK = {
  /** Weight of the horizontal run against the vertical: plain relief, at bed joints, between them. */
  side: 0.45, bed: 0.25, head: 2.0,
  /** Run below which relief casts nothing, and the most the traced shadow may grow. */
  from: 0.35, most: 2.2,
  /** Where the bed joint's reach ends, in courses from its line, and how far below the line it is centred. */
  reach: [0.12, 0.3], drop: 0.04,
  /** The painted lip under each brick course: its strength at no vertical run and at a long one. */
  lip: [0.6, 1.3],
};

const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const f = (v) => { const s = String(+(+v).toPrecision(5)); return /[.e]/.test(s) ? s : s + '.0'; };

/** Run of light L along the wall per unit of depth: [right, up]. */
export const runOf = (L) => { const z = Math.max(L[2], 0.1); return [L[0] / z, L[1] / z]; };
const lean = (r, w, K) => Math.max(Math.abs(r[0]) * w + Math.max(r[1], 0) - K.from, 0);
const RA = runOf(SUN_A), RB = runOf(SUN_B);

/** Scale on the shadow traced for A, for light running `r`. */
export const gainOf = (r, w, K = LOOK) => Math.min(K.most, lean(r, w, K) / lean(RA, w, K));

/** How far a point at course coordinate `c` (whole at bed joints, growing downward) belongs to a bed joint. */
export function bedOf(c, K = LOOK) {
  const u = c - K.drop - Math.floor(c - K.drop);
  return 1 - smooth(K.reach[0], K.reach[1], Math.min(u, 1 - u));
}

/** What r-mat's shading makes of the two maps today. */
export const before = (a, b, L) => mix(a, b, smooth(-0.2, 0.2, L[0]));

/** Shadow 0..1 scaled from the traced maps. `bed` < 0 for relief without courses. */
export function scaled(a, b, L, bed = -1, K = LOOK) {
  const w = bed < 0 ? K.side : mix(K.head, K.bed, bed), la = lean(RA, w, K), g = Math.min(lean(runOf(L), w, K), K.most * la);
  return mix(((1 - a) * g) / la, ((1 - b) * g) / lean(RB, w, K), smooth(-0.2, 0.2, L[0]));
}

/** Light let past the relief, as the shader finds it. */
export const lit = (a, b, L, { bed = -1 } = {}, K = LOOK) => 1 - Math.min(scaled(a, b, L, bed, K), 0.95);

const pair = (r) => `vec2f(${f(Math.abs(r[0]))}, ${f(r[1])})`;

/** `row`: the vec4 whose z is the share of this shading and w the strength of relief shadows. */
const commonWGSL = (row, K) => /* wgsl */`
fn rTodWallOn() -> bool { return ${row}.z > 0.0; }
fn rTodWallLean(r: vec2f, w: f32) -> f32 { return max(abs(r.x) * w + max(r.y, 0.0) - ${f(K.from)}, 0.0); }
/** Shadow from the traced maps ab, scaled to light L in texture space. w weighs the horizontal run. */
fn rTodWallScaled(ab: vec2f, L: vec3f, w: f32) -> f32 {
  let k = vec2f(rTodWallLean(${pair(RA)}, w), rTodWallLean(${pair(RB)}, w));
  let g = min(rTodWallLean(L.xy / max(L.z, 0.1), w), ${f(K.most)} * k.x) / k;
  let o = (1.0 - ab) * g;
  return mix(o.x, o.y, smoothstep(-0.2, 0.2, L.x));
}
`;

export const wallWGSL = (row, K = LOOK) => commonWGSL(row, K) + /* wgsl */`
/** Scale on the shade painted under each brick course. */
var<private> rTodWallLip: f32 = 1.0;
/** Light let past the relief of a wall surface. was: the 15:45 result; ab: the two traced maps; c: course coordinate; pc: courses per pixel. */
fn rTodWallLit(was: f32, ab: vec2f, m: UMat, head: u32, c: f32, pc: f32) -> f32 {
  let L = vec3f(dot(shU.sun.xyz, m.t), dot(shU.sun.xyz, m.b), dot(shU.sun.xyz, m.n));
  if (L.z <= 0.05) { return was; }
  let share = ${row}.z; let power = ${row}.w;
  let r = L.xy / max(L.z, 0.1);
  rTodWallLip = mix(1.0, mix(${f(K.lip[0])}, ${f(K.lip[1])}, saturate(r.y * 0.75 - 0.15)), min(power, 1.0) * share * smoothstep(0.05, 0.25, L.z));
  var w = ${f(K.side)};
  if ((head & 0x2000000u) != 0u) {
    let u = abs(fract(c + ${f(0.5 - K.drop)}) - 0.5);
    let bed = mix(1.0 - smoothstep(${f(K.reach[0])}, ${f(K.reach[1])}, u), ${f(K.reach[0] + K.reach[1])}, smoothstep(0.2, 0.5, pc));
    w = mix(${f(K.head)}, ${f(K.bed)}, bed);
  }
  return mix(was, 1.0 - min(rTodWallScaled(ab, L, w) * power, 0.95), share);
}
`;

/**
 * Older landmark data holds relief shadows traced for 15:45 on west (x) and south (y) walls and drops them as soon
 * as the sun moves. The same scaling carries them to any sun and facing.
 */
export const heroWGSL = (row, K = LOOK) => /* wgsl */`
fn rTodHeroLit(was: f32, shade: vec2f, m: UMat, k: f32) -> f32 {
  let L = vec3f(dot(shU.sun.xyz, normalize(m.t)), dot(shU.sun.xyz, normalize(m.b)), dot(shU.sun.xyz, m.n));
  let o = select(0.0, min(rTodWallScaled(saturate(shade.yx), L, ${f(K.side)}), 0.95), L.z > 0.0);
  return mix(was, 1.0 - o * k * min(${row}.w, 1.0), ${row}.z);
}
`;

const WALL = /let lit = (mix\(sa, (saturate\(\(sb - 0\.6\) \* 2\.5\)), smoothstep\(-0\.2, 0\.2, lx\)\));/;
const LIP = /(alb \*= 1\.0 - matWallLine\(fract\(f\) - 0\.2, 0\.1, pc\) \* keep)/;
const HERO = /(lit = 1\.0 - matHeroHorizon\(m, shade, [^;]*\) \* r4\.w);/;
const OLD = /lit = (1\.0 - dot\(vec2f\(1\.0\) - saturate\(shade\), matHeroFacing\(N\)\) \* r4\.w);/;

/** Routes the relief shadows of the composed shader through this part. Returns { code, hit }. */
export function patchWall(code, { row }) {
  const hit = [];
  let add = '';
  const w = WALL.exec(code);
  if (w && code.includes('let f = (uv.y - matWallF(q + 2u)) * f32(rows);') && code.includes('let head = matWallT[q];') && code.includes('let course = matWallF(q + 15u);')) {
    code = code.replace(WALL, () => `var lit = ${w[1]};\n    if (rTodWallOn()) { lit = rTodWallLit(lit, vec2f(sa, ${w[2]}), m, head, f, px / max(course, 1e-4)); }`);
    code = code.replace(LIP, '$1 * rTodWallLip');
    hit.push('wall');
  }
  if (OLD.test(code)) {
    code = code.replace(OLD, (_, e) => `lit = ${e}; if (rTodWallOn()) { lit = rTodHeroLit(lit, shade, m, r4.w); }`);
    add = heroWGSL(row);
    hit.push('hero');
  } else if (HERO.test(code)) {
    // Horizons already follow the sun; only their strength follows weather and the moon.
    code = code.replace(HERO, (_, e) => `${e} * mix(1.0, ${row}.w, ${row}.z);`);
    hit.push('hero');
  }
  if (!hit.length) return { code, hit };
  const own = hit.includes('wall') ? wallWGSL(row) : add ? commonWGSL(row, LOOK) : '';
  return { code: `${code}\n${own}${add}`, hit };
}
