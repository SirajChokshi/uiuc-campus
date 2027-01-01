// Ultra additions to the culling shader: cross-fades, alpha-tested shadow casters, padded bounds, tuning knobs.
// Cluster info bits: 8 alpha-tested caster, 16 fades, 32 moves. `spare` holds padding in metres.

export const swap = (src, a, b) => { if (!src.includes(a)) throw new Error(`engine: anchor missing: ${a}`); return src.replace(a, () => b); };

export function cullPatch(src, o) {
  let s = src;
  const S = (a, b) => { s = swap(s, a, b); };
  S('fn inView(', /* wgsl */`
// Knobs ride in the main view's spare limits: x level distance scale, y smallest radius per metre, z fade width, w far limit.
fn knob() -> vec4f { return U.views[0].lim; }
var<private> uFade: u32;
fn uHalf(e: f32) -> f32 { return select(0.0, e * knob().z, e > 0.0 && e < 1e8); }
fn uIn(d: f32, b: vec2f) -> bool { return d >= b.x - uHalf(b.x) && d < b.y + uHalf(b.y); }
fn uHard(d: f32, b: vec2f) -> bool { return d >= b.x && d < b.y; }
// 0 solid; 1..127 keeps noise below t; 129..255 keeps noise at or above t. 255 means hidden.
fn uFadeOf(d: f32, b: vec2f, on: bool) -> u32 {
  if (!on || knob().z <= 0.0) { return select(255u, 0u, uHard(d, b)); }
  let hi = uHalf(b.x); let ho = uHalf(b.y);
  if (d < b.x - hi || d >= b.y + ho) { return 255u; }
  if (hi > 0.0 && d < b.x + hi) { let q = u32((d - b.x + hi) / (2.0 * hi) * 128.0); return select(min(q, 127u), 255u, q == 0u); }
  if (ho > 0.0 && d >= b.y - ho) { let q = u32((d - b.y + ho) / (2.0 * ho) * 128.0); return select(128u + min(q, 127u), 0u, q == 0u); }
  return 0u;
}
fn uTiny(c: vec3f, r: f32) -> bool {
  let k = knob();
  let d = distance(c, U.eye.xyz);
  return r < d * k.y || (k.w > 0.0 && d - r > k.w);
}
fn uPad(c: Cl) -> f32 { return bitcast<f32>(c.spare); }
fn inView(`);
  S('ext: u32, spare: u32 }', 'ext: u32, spare: u32 }');
  // Fading opaque clusters take buckets 5 and 6; the fade code rides above the bucket.
  S('fn emit(c: Cl, inst: u32, kind: u32, p: vec3f) {', 'fn emit(c: Cl, inst: u32, kind0: u32, p: vec3f) {\n  var kind = kind0; var code = 0u;\n  if (kind < 8u && uFade != 0u) { code = uFade; if (kind == 0u) { kind = 5u; } else if (kind == 3u) { kind = 6u; } }');
  S('ent[i] = E(c.base, inst, c.matBase, c.first, c.count, o, bucket, key);', 'ent[i] = E(c.base, inst, c.matBase, c.first, c.count, o, bucket | (code << 16u), key);');
  S('work[U.scr.z + i * 2u] = ci;', 'work[U.scr.z + i * 2u] = ci | (uFade << 24u);');
  S('let c = cl[work[U.scr.z + i * 2u]];', 'let cw = work[U.scr.z + i * 2u]; let c = cl[cw & 0xffffffu]; uFade = cw >> 24u;');
  S('var p = c.s.xyz; var e = extOf(c);\n    if (inst != NONE) { let x = xf(inst); p = apply(x, p); e = boxOf(x, e); }', 'var p = c.s.xyz; var e = extOf(c);\n    if (inst != NONE) { let x = xf(inst); p = apply(x, p); e = boxOf(x, e); }\n    e += vec3f(uPad(c));');
  S('if ((e.bucket % NB) < 5u', 'if (((e.bucket & 0xffffu) % NB) < 5u');
  s = s.replaceAll('ctr[e.bucket * 8u', 'ctr[(e.bucket & 0xffffu) * 8u');
  S('var at = layout_(0u, select(3u, 2u, mode(2u)), 0u);', 'var at = layout_(5u, 6u, layout_(0u, select(3u, 2u, mode(2u)), 0u));');
  S('layout_(2u, 5u, atomicLoad(', 'layout_(6u, 7u, layout_(2u, 5u, atomicLoad(');
  S('&ctr[CG + 7u])));', '&ctr[CG + 7u]))));');
  S('select(0u, 1u, pass_ == 1u), p);', 'select(0u, 1u, pass_ == 1u || (c.info & 8u) != 0u), p);');

  S(`  let d = distance(U.eye.xz, c.band.zw);
  if (d < c.band.x || d >= c.band.y) { return; }
  let pass_ = c.info & 3u;
  if (pass_ < 3u && inView(0u, c.s.xyz, c.s.w)) { mainTest(i, c, c.s.xyz, extOf(c), NONE); }
  shadowTest(c, c.s.xyz, c.s.w, NONE, (1u << U.n.z) - 1u);`, `  let d = distance(U.eye.xz, c.band.zw) * knob().x;
  uFade = uFadeOf(d, c.band.xy, (c.info & 16u) != 0u);
  let hard = uHard(d, c.band.xy);
  if (uFade == 255u && !hard) { return; }
  let pass_ = c.info & 3u; let pad = uPad(c); let r = c.s.w + pad;
  if (uFade != 255u && pass_ < 3u && inView(0u, c.s.xyz, r) && !uTiny(c.s.xyz, c.s.w)) { mainTest(i, c, c.s.xyz, extOf(c) + vec3f(pad), NONE); }
  if (hard) { shadowTest(c, c.s.xyz, r, NONE, (1u << U.n.z) - 1u); }`);

  S('let d = distance(U.eye.xz, vec2f(x.a.w, x.c.w));', 'let d = distance(U.eye.xz, vec2f(x.a.w, x.c.w)) * knob().x;');
  S('d = distance(U.eye.xz, shG);', 'd = distance(U.eye.xz, shG) * knob().x;');
  S('if (d < band.x || d >= band.y) { return; }', 'if (!uIn(d, band)) { return; }');
  S('if (d < hb.x || d >= hb.y) { return; }', 'if (!uIn(d, hb)) { return; }');
  S('let p = apply(x, s.xyz); let r = s.w * scaleOf(x);\n  var mask = 0u;', `let p = apply(x, s.xyz); let r0 = s.w * scaleOf(x); let r = r0 + ${o.reach.toFixed(3)};\n  var mask = 0u;`);
  // The main view's first limit carries the level scale, not a smallest radius.
  S('if (r >= U.views[v].lim.x && inView(v, p, r))', 'if ((v == 0u || r >= U.views[v].lim.x) && inView(v, p, r))');
  S('if (mask == 0u) { return; }', 'if (uTiny(p, r0)) { mask &= ~1u; }\n  if (mask == 0u) { return; }');
  S('if (d < lb.x || d >= lb.y) { continue; }', 'if (!uIn(d, lb)) { continue; }');
  S(`    if (d < c.band.x || d >= c.band.y) { continue; }
    let x = xf(inst);
    let p = apply(x, c.s.xyz); let r = c.s.w * scaleOf(x);
    let mask = w >> 8u;
    if ((mask & 1u) != 0u && (c.info & 3u) < 3u && inView(0u, p, r)) { mainTest(ci, c, p, boxOf(x, extOf(c)), inst); }
    shadowTest(c, p, r, inst, mask);`, `    let ib = bitcast<vec2f>(tab[T_INST + inst * 4u + 3u].zw);
    let b = vec2f(max(ib.x, c.band.x), min(ib.y, c.band.y));
    uFade = uFadeOf(d, b, (c.info & 16u) != 0u);
    let hard = uHard(d, b);
    if (uFade == 255u && !hard) { continue; }
    let x = xf(inst);
    let pad = uPad(c);
    let p = apply(x, c.s.xyz); let r = c.s.w * scaleOf(x) + pad;
    let mask = w >> 8u;
    if (uFade != 255u && (mask & 1u) != 0u && (c.info & 3u) < 3u && inView(0u, p, r)) { mainTest(ci, c, p, boxOf(x, extOf(c)) + vec3f(pad), inst); }
    if (hard) { shadowTest(c, p, r, inst, mask); }`);
  return s;
}
