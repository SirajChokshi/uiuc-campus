// Landmark windows in the shops shader.
// - Modelled mullions are 3-8 cm wide, under half a pixel from across a lawn. Temporal anti-aliasing averages such
//   slivers away. The bars each window really has (bake/r-glass-frames-gen.mjs) are drawn again over the glass, at
//   least about a pixel wide, once they shrink toward a pixel. Close by the geometry alone shows them.
// - One lean per window in place of one per 1.2 m column, and clear glass takes the plane of its window, so that
//   neighbouring panes no longer break a reflection into a checkerboard.
// - Smooth, non-metal panes left on family 96 keep their gloss and their reflection.
// ?rglass=0 restores the earlier path.
import { expand, CELL, BAR } from './r-glass-frames.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const LANDMARK = {
  /** Least width of a drawn bar in pixels, and the width of its soft edge. */
  wide: 0.85, soft: 0.7,
  /** How far a widened bar gives back the light its widening adds: 0 none, 1 all. */
  conserve: 1.0,
  /** Pixels between bars over which minor bars come back, the strength they keep before, and where all bars leave their mean cover. */
  thin: [9, 14], faint: 0.2, crowd: [1.5, 3],
  /** Metres per pixel over which drawn bars come in. */
  from: [0.012, 0.03],
  /** Gain on the albedo of drawn bars. */
  gain: 1.0,
  /** Share of the lean one window keeps. */
  lean: 0.6,
  /** Roughness below which a non-metal surface of family 96 counts as glazing. */
  smooth: 0.1,
};

/** Whether the landmark glass changes are on. Inside the game the engine sees only `?eng=`. */
export function rglassOn(Q) {
  let v = Q?.get?.('rglass');
  if (v == null) {
    const page = new URLSearchParams(globalThis.location?.search ?? '');
    v = page.get('rglass') ?? new URLSearchParams(page.get('eng') ?? '').get('rglass');
  }
  return v !== '0';
}

/** Starts loading the frame table. Resolves to null without one. */
export function loadFrames(ctx) {
  if (!rglassOn(ctx.Q)) return Promise.resolve(null);
  return Promise.resolve().then(() => ctx.app.get('ultra/r-glass-frames/frames.bin'))
    .then((r) => new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
    .then(expand).catch(() => null);
}

/** Appends the frame table to shops' table. V: shops' views.json. Returns { table, lines, rows, frames }. */
export function withFrames(tab, F, V) {
  if (!F?.count) return { ...tab, frames: null };
  const at = tab.lines * 256, lines = tab.lines + Math.ceil(F.rows.length / 1024);
  if (lines > 8192) return { ...tab, frames: null };
  const table = new Float32Array(lines * 1024);
  table.set(tab.table.subarray(0, at * 4)); table.set(F.rows, at * 4);
  // Panes stacked or set side by side in one window show one room: seed, lamp, interior and its gain.
  if (V && F.rooms === V.rooms) for (let i = 0; i < F.shared.length; i += 2) {
    const to = (V.base + F.shared[i] * 8) * 4, from = (V.base + F.shared[i + 1] * 8) * 4;
    for (const k of [4, 5, 16, 17, 18, 20, 21, 22, 24, 27]) table[to + k] = table[from + k];
  }
  return { ...tab, table, lines, frames: { at, mask: F.mask, count: F.count } };
}

const K = (k) => fl(LANDMARK[k]);

const ramp = (k, x) => `smoothstep(${fl(LANDMARK[k][0])}, ${fl(LANDMARK[k][1])}, ${x})`;

const cover = /* wgsl */`
/** Half width drawn for a bar of half width hw in a pixel px wide, and the strength it keeps. */
fn rglPen(hw: f32, px: f32) -> vec2f {
  let wide = max(hw, px * ${fl(LANDMARK.wide / 2)});
  return vec2f(wide, mix(1.0, hw / wide, ${K('conserve')}));
}
/** Share of a pixel px metres wide covered e metres from the centre of a bar. gap: metres to the next bar. */
fn rglCover(e: f32, gap: f32, w: f32, px: f32) -> f32 {
  let pen = rglPen(w * 0.5, px);
  return mix(saturate(w / gap), saturate((pen.x - e) / (px * ${K('soft')}) + 0.5) * pen.y, ${ramp('crowd', 'gap / px')});
}
/** Metres a pixel covers across and up an upright pane. */
fn rglFoot(V: vec3f, N: vec3f, dist: f32) -> vec2f {
  let p = max(dist * shU.eye.w, 1e-4);
  let h = max(length(V.xz), 1e-3);
  return vec2f(p / max(abs(dot(V.xz, N.xz)) / h, 0.2), p / max(h, 0.3));
}
`;

const frames = (F) => /* wgsl */`
// Frame over the pane being shaded: colour and cover, and the plane's normal when one was found.
var<private> rglFrame: vec4f;
var<private> rglPlane: vec2f;
/** Cover of up to eight packed bars at x. */
fn rglBars(t: vec4f, x: f32, w: f32, px: f32, gap: f32, less: f32) -> f32 {
  let hi = floor(t / 4096.0);
  let pen = rglPen(w * 0.5, px);
  let keep = mix(${K('faint')}, 1.0, ${ramp('thin', 'gap / px')});
  var c = 0.0;
  for (var i = 0; i < 2; i++) {
    let q = select(hi, t - hi * 4096.0, i == 0);
    let m = step(vec4f(${fl(BAR.MINOR)}), q); let b = q - m * ${fl(BAR.MINOR)};
    let e = abs(b * ${fl(BAR.Q)} - ${fl(BAR.LEAD)} - x) + step(vec4f(${fl(BAR.NONE)}), b) * 50.0;
    let l = saturate((pen.x - e) / (px * ${K('soft')}) + 0.5) * (1.0 - m * (1.0 - keep));
    c = max(c, max(max(l.x, l.y), max(l.z, l.w)));
  }
  return mix(saturate(w / gap), c * pen.y, ${ramp('crowd', 'gap / (px * (1.0 - less * (1.0 - keep)))')});
}
fn rglFind(p: vec3f, n: vec3f) {
  let rel = p - shU.eye.xyz; let dist = max(length(rel), 1e-3); let V = rel / dist;
  let px = rglFoot(V, n, dist);
  let on = ${ramp('from', 'px.x')};
  if (on <= 0.0) { return; }
  let c = bitcast<vec3u>(vec3i(floor(p / ${fl(CELL)})));
  let h = ((c.x * 73856093u) ^ (c.y * 19349663u) ^ (c.z * 83492791u)) & ${F.mask}u;
  let B = vec2u(shopsTab(${F.at}u + h).xy);
  for (var i = 0u; i < min(B.y, 16u); i++) {
    let k = B.x + i;
    let at = ${F.at}u + u32(shopsTab(${F.at}u + (k >> 2u))[k & 3u]);
    var R: array<vec4f, 6>;
    for (var j = 0u; j < 2u; j++) { R[j] = shopsTab(at + j); }
    let nn = R[0].xy;
    let side = dot(nn, n.xz);
    let T = vec2f(nn.y, -nn.x);
    let q = vec2f(dot(p.xz, T) - R[0].w, p.y - R[1].x);
    if (abs(side) < 0.99 || abs(dot(p.xz, nn) - R[0].z) > 0.08 || any(q < vec2f(-0.03)) || any(q > R[1].yz + 0.03)) { continue; }
    for (var j = 2u; j < 6u; j++) { R[j] = shopsTab(${F.at - 2}u + u32(R[1].w) + j); }
    let m = u32(R[4].w);
    let w = vec2f(f32(m & 255u), f32((m >> 8u) & 255u)) * 0.001;
    // Bars stand a little in front of the glass.
    let s = q - vec2f(dot(V.xz, T), V.y) * (f32(m >> 16u) * 0.001 / max(abs(dot(V.xz, nn)), 0.25));
    var open = 1.0;
    for (var j = 0u; j < 2u; j++) { open *= 1.0 - rglBars(R[2u + j], s[j], w[j], px[j], R[5][j], R[5][j + 2u]); }
    rglFrame = vec4f(min(R[4].rgb * ${K('gain')}, vec3f(0.85)), (1.0 - open) * on);
    rglPlane = nn * sign(side);
    return;
  }
}
`;

/** The same results through fewer call sites, which pays for the code added here. */
function thrift(code) {
  // Surfaces and awnings share one call of shopsSurface.
  const awn = /fn shopsAwning\(s0: Surf\) -> Surf \{\n  if \(!([^\n]*)\) \{ return s0; \}\n  var s = shopsSurface\(s0\);\n/.exec(code);
  if (awn) code = code.replace(awn[0], () => `fn rglSurface(s0: Surf) -> Surf {
  if (s0.family == 101u && !${awn[1]}) { return s0; }
  let s = shopsSurface(s0);
  if (s0.family == 101u) { return shopsAwning(s); }
  return s;
}
fn shopsAwning(s0: Surf) -> Surf {
  var s = s0;
`);
  // One call of the stand-in street, inside and outside the traced area.
  const own = 'shopsOwnStreet(P, R, N, px, dist, ground)';
  const two = / {2}if \(shopsShared\(\)\) \{\n {4}let k = reflCover\(P\);\n {4}var c = vec3f\(0\.0\);\n {4}(if \(k > 0\.0\)[^\n]*)\n {4}if \(k >= 1\.0\) \{ return ShopsRefl\(c, 1\.0\); \}\n[^\n]*\n {4}let o = shopsOwnStreet\([^)]*\);\n([^\n]*)\n {2}\}\n {2}return shopsOwnStreet\([^)]*\);/;
  return code.replace(two, (_, trace, blend) => `  let traced = shopsShared(); var k = 0.0; var c = vec3f(0.0);
  if (traced) {
    k = reflCover(P);
    ${trace}
    if (k >= 1.0) { return ShopsRefl(c, 1.0); }
  }
  let o = ${own};
  if (traced) { ${blend.trim()} }
  return o;`);
}

/**
 * Rewrites the shops shader `code`. F: the appended frame table or null. Returns the code unchanged when off.
 */
export function landmarkShops(ctx, code, F) {
  if (!rglassOn(ctx.Q)) return code;
  let out = code;
  const sub = (a, b) => {
    const hit = typeof a === 'string' ? out.includes(a) : a.test(out);
    if (hit) out = out.replace(a, () => b); else console.warn(`r-glass: not found: ${a}`);
    return hit;
  };
  const ret = 'return shopsLater(s, R, N, V, dist, px, frame, vec3f(0.04), ph, pl, f00, vec3f(1.0));';
  const clearEnd = /(\n)  return s;\n}\n\nfn shopsAwning/;
  if (!out.includes(ret) || !clearEnd.test(out)) return code;

  // Painted mullions keep their cover with distance.
  sub(`let dm = min(abs(fract(f + 0.5) - 0.5) * bw, edge);
    frame = 1.0 - smoothstep(0.025 - px, 0.025 + px, dm);`,
  `let fp = rglFoot(V, N, dist);
    let dm = vec2f(min(abs(fract(f + 0.5) - 0.5) * bw, min(s.uv.x - R.open.x, R.open.z - s.uv.x)), min(s.uv.y - R.open.y, R.open.w - s.uv.y));
    frame = max(rglCover(dm.x, bw, 0.05, fp.x), rglCover(dm.y, R.open.w - R.open.y, 0.05, fp.y));`);
  // One lean for the whole window.
  sub(`let pw = select(1.6, 1.2, upper);
  let ph = shopsH(vec2f(floor(s.uv.x / pw), R.seed));
  let pl = vec2f(fract(s.uv.x / pw) * 2.0 - 1.0, (s.uv.y - (R.open.y + R.open.w) * 0.5) / max(R.open.w - R.open.y, 0.5));`,
  `let ph = mix(vec3f(0.5), shopsH(vec2f(R.seed, 61.0)), vec3f(${K('lean')}, ${K('lean')}, 1.0));
  let pl = (s.uv - (R.open.xy + R.open.zw) * 0.5) / max(R.open.zw - R.open.xy, vec2f(0.5)) * vec2f(2.0, 1.0);`);
  // The noise that bent reflections into blotches.
  sub(/var nz = vec3f\(0\.0\);\n\s*if \(high\) \{ nz = shopsTex4\([^\n]*\n/, 'let nz = vec3f(0.0);\n');
  sub(' + nz.xy * 0.006)', ')');

  // Clear glass: no lean of its own.
  sub(/let T = shTangent\(N\);\n\s*let p = vec2f\(dot\(s\.pos, T\), s\.pos\.y\);\n(\s*)let px = shopsFoot\(V, dist, N\);\n[\s\S]*?\n    }\n/, 'let px = shopsFoot(V, dist, N);\n');
  out = out.replace('var pn = N; var mirror = vec3f(0.0);', 'let pn = N; var mirror = vec3f(0.0);');

  if (!F) return cover + thrift(out);
  sub(ret, `let fc = select(vec4f(0.04, 0.04, 0.04, frame), rglFrame, rglFrame.w > 0.0);
  return shopsLater(s, R, N, V, dist, px, fc.w, fc.rgb, ph, pl, f00, vec3f(1.0));`);
  sub('let N = normalize(vec3f(n0.x, n0.y * smoothstep(0.05, 0.1, abs(n0.y)), n0.z));',
    'let N = select(normalize(vec3f(n0.x, n0.y * smoothstep(0.05, 0.1, abs(n0.y)), n0.z)), vec3f(rglPlane.x, 0.0, rglPlane.y), rglPlane.x != 0.0 || rglPlane.y != 0.0);');
  // The stock light shades the bar, so it matches the geometry beside it.
  sub(clearEnd, `
  if (rglFrame.w > 0.0) {
    let c = rglFrame.w; let a2 = c + s.alpha * (1.0 - c);
    s.emis *= s.alpha * (1.0 - c) / a2;
    s.albedo = max(rglFrame.rgb * (c / a2), vec3f(1e-3));
    s.alpha = a2; s.rough = 0.6; s.n = N;
  }
  return s;
}

fn shopsAwning`);
  return cover + frames(F) + thrift(out);
}

/** Fits shops' surface hook to the rewritten `code`. Both kinds of glass share one lookup. */
export function landmarkHook(hook, code, on) {
  let h = hook;
  if (code.includes('fn rglSurface(')) h = h.replace('case 96u: { return shopsSurface(s); }', 'case 96u, 101u: { return rglSurface(s); }').replace('case 101u: { return shopsAwning(s); }', '');
  if (code.includes('fn rglFind(')) h = h.replace(/(if \([^\n]*\) \{ return shopsGlass\(s\); \})/, `if (f >= 97u && f <= 99u && ${on}) { rglFind(s.pos, normalize(s.n)); }\n  $1`);
  return h;
}

/** rDaySurfMirror's weight: smooth glazing on family 96 keeps its reflection. */
export function landmarkMirror(ctx, code) {
  if (!rglassOn(ctx?.Q)) return code;
  return code.replace('var w = select(0.0, 1.0, fam == 96u);', `var w = select(0.0, 1.0, fam == 96u && (rough > ${K('smooth')} || s.metal > 0.5));`);
}

/** r-mat's guess for family 96 leaves smooth glazing as authored. */
export function landmarkMat(ctx, code) {
  if (!rglassOn(ctx?.Q)) return code;
  return code.replace('if (matSkip || !matMine(s)) { return s; }', `if (matSkip || !matMine(s) || (f == 96u && s.rough <= ${K('smooth')} && s.metal < 0.5)) { return s; }`);
}

/**
 * r-mat's overlay files smooth glazing of family 96 under enamel or panel and roughens it. Such rows get their
 * own roughness back and lose wear and grain. rows: heroTable's output; head: floats before the first row.
 * Returns the number of rows changed.
 */
export function landmarkRows(ctx, rows, head, stride, layers, classes, kept) {
  if (!rglassOn(ctx?.Q)) return 0;
  const take = new Map();
  for (const L of layers ?? []) for (const m of L.materials ?? []) {
    if (m.family !== kept) continue;
    const r = (m.param ?? 0) & 0xffff;
    take.set(r, (take.get(r) ?? true) && (m.metal ?? 0) < 0.5 && (m.rough ?? 1) <= LANDMARK.smooth && !(m.tex?.orm >= 0));
  }
  let n = 0;
  for (const [r, ok] of take) {
    const o = head + r * stride * 4, C = classes[rows[o]];
    if (!ok || !C || C.metal !== 0 || rows[o + 3] !== 0 || rows[o + 9] > LANDMARK.smooth) continue;
    rows[o] = 0; rows[o + 8] = rows[o + 9]; rows[o + 11] = 1;
    rows.fill(0, o + 12, o + 16);
    n++;
  }
  return n;
}
export function landmarkHero(code) {
  return code.replace('rough = max(rough, min(0.12 + px * 6.0, 0.45));', 'rough = max(rough, select(min(0.12 + px * 6.0, 0.45), 0.0, r2.w > 0.5 && s.family == 161u));');
}
