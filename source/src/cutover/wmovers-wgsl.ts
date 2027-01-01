

const swap = (src: string, a: string, b: string) => {
  if (!src.includes(a)) throw new Error(`wmovers: shader changed near "${a.slice(0, 40)}"`);
  return src.replace(a, b);
};

export function markOnly(code: string, gbuf: boolean, motion: boolean) {
  let s = code.slice(0, code.indexOf('struct O {'));
  if (!s.includes('fn flow(')) throw new Error('wmovers: solid shader changed');
  s = swap(s, '@group(0) @binding(1) var src: texture_2d<f32>;', '');
  const outs = [gbuf && 'g: vec4f', motion && 'm: vec2f'].filter(Boolean).map((o, i) => `@location(${i}) ${o}, `).join('');
  return `${s}struct O { ${outs}@builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  var o: O;
  o.d = textureLoad(z, vec2i(p.xy), 0);
  ${gbuf ? 'o.g = vec4f(0.5, 0.5, 0.6, 7.0 / 255.0);' : ''}
  ${motion ? 'o.m = flow(world(p.xy, o.d));' : ''}
  return o;
}`;
}

export const CELL = 16;

export const NEAREST =   `
@group(0) @binding(0) var wmMap: texture_depth_2d;
@group(0) @binding(1) var wmNear: sampler;
@group(0) @binding(2) var wmOut: texture_storage_2d<r32float, write>;
@group(0) @binding(3) var wmIn: texture_2d<f32>;
fn wmLow(v: vec4f) -> f32 { return min(min(v.x, v.y), min(v.z, v.w)); }
@compute @workgroup_size(8, 8) fn blocks(@builtin(global_invocation_id) g: vec3u) {
  let inv = 1.0 / vec2f(textureDimensions(wmMap));
  let o = vec2f(g.xy * 8u + 1u);
  var m = 1.0;
  for (var j = 0; j < 8; j += 2) {
    for (var i = 0; i < 8; i += 2) { m = min(m, wmLow(textureGather(wmMap, wmNear, (o + vec2f(f32(i), f32(j))) * inv))); }
  }
  textureStore(wmOut, g.xy, vec4f(m, 0.0, 0.0, 0.0));
}
@compute @workgroup_size(8, 8) fn cells(@builtin(global_invocation_id) g: vec3u) {
  let inv = 1.0 / vec2f(textureDimensions(wmIn));
  let o = vec2f(g.xy * 2u);
  let m = min(min(wmLow(textureGather(0, wmIn, wmNear, o * inv)), wmLow(textureGather(0, wmIn, wmNear, (o + vec2f(2.0, 0.0)) * inv))),
    min(wmLow(textureGather(0, wmIn, wmNear, (o + vec2f(0.0, 2.0)) * inv)), wmLow(textureGather(0, wmIn, wmNear, (o + vec2f(2.0, 2.0)) * inv))));
  textureStore(wmOut, g.xy, vec4f(m, 0.0, 0.0, 0.0));
}`;

export function castFirst(code: string) {
  const a = code.indexOf('@fragment fn fs(@builtin(position) p: vec4f)'), b = code.indexOf('struct DaycarV');
  if (a < 0 || b < a) throw new Error('wmovers: cast shader changed');
  const was = code.slice(a, b).trim();
  const g = /let g = vec2f\(([\d.]+), ([\d.]+)\) \* o;\s*let v0 = daycarTap\(q\.xy \+ g, i, d\) \+ daycarTap\(q\.xy - g, i, d\);\s*if \(v0 == 2\.0 \|\| v0 == 0\.0\) \{ return v0 \* 0\.5; \}/.exec(code);
  if (!g || Math.max(+g[1], +g[2]) > 6) throw new Error('wmovers: shadow filter changed');
  for (const k of ['let q = (m * vec4f(p, 1.0)).xyz;', 'let o = daycarK.sun.w;', 'let d = q.z - (texel * 0.7 + 0.004) / span;', 'if (any(q.xy <= vec2f(0.002)) || any(q.xy >= vec2f(0.998))) { return 1.0; }']) swap(code, k, k);
  for (const k of ['if (lin >= daycarK.proj.w ||', 'if (lin < daycarK.proj.z) { v = daycarLit(daycarU.m0, w, 0, daycarK.map.x, daycarK.map.y, p.xy); }',
    'else { v = daycarLit(daycarU.m1, w, 1, daycarK.map.z, daycarK.map.w, p.xy); }', 'if (v >= 1.0) { return vec4f(c, 1.0); }', 'let d = textureLoad(daycarZ, q, 0);', 'var w = daycarAt(p.xy, d0);', 'if (daycarK.lawn.w > 0.5 && lawnBlade(q)) { w = lawnSeat(q, w); }']) swap(was, k, k);
  const head = 'var c = clamp(textureLoad(daycarSrc, q, 0).rgb * daycarK.gain.x, vec3f(0.0), vec3f(6e4));';
  swap(was, head, head);
  const body = swap(was, '@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {', 'fn wmCast(p: vec4f) -> vec4f {');
  return `${code.slice(0, a)}@group(0) @binding(11) var wmCells: texture_2d_array<f32>;
/** Whether a caster may stand between the light and q, a point in shadow map i. */
fn wmReached(q: vec3f, i: i32, span: f32, texel: f32) -> bool {
  if (any(q.xy <= vec2f(0.002)) || any(q.xy >= vec2f(0.998))) { return false; }
  let n = vec2i(textureDimensions(wmCells));
  let low = textureLoad(wmCells, min(vec2i(q.xy * vec2f(n)), n - 1), i, 0).r;
  return q.z - (texel * 0.7 + 0.004) / span + 1e-5 > low;
}
fn wmReachedAt(w: vec3f, lin: f32) -> bool {
  if (lin < daycarK.proj.z) { return wmReached((daycarU.m0 * vec4f(w, 1.0)).xyz, 0, daycarK.map.x, daycarK.map.y); }
  return wmReached((daycarU.m1 * vec4f(w, 1.0)).xyz, 1, daycarK.map.z, daycarK.map.w);
}
${body}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  let c = clamp(textureLoad(daycarSrc, q, 0).rgb * daycarK.gain.x, vec3f(0.0), vec3f(6e4));
  if (daycarK.gain.y <= 0.0) { return vec4f(c, 1.0); }
  let d = textureLoad(daycarZ, q, 0);
  let lin = daycarLin(d);
  if (lin >= daycarK.proj.w) { return vec4f(c, 1.0); }
  var w = daycarAt(p.xy, d);
  var reached = wmReachedAt(w, lin);
  if (!reached && daycarK.lawn.w > 0.5 && lawnFoliage(textureLoad(daycarG, q, 0))) {
    w = daycarAt(p.xy, textureLoad(daycarZ0, q, 0));
    let V = -normalize(w);
    let seat = w - V * min(LAWN_TALL / max(V.y, 0.08), 0.5);
    reached = wmReachedAt(mix(w, seat, 0.4), lin) || wmReachedAt(seat, lin);
    if (reached) { reached = lawnTurf(textureLoad(daycarRaw, q, 0).rgb, q); }
  }
  if (!reached) { return vec4f(c, 1.0); }
  return wmCast(p);
}
${code.slice(b)}`;
}
