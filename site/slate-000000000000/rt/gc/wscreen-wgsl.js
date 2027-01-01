// WGSL of gc-wscreen. r-ao's own sample is traced on one half of its texels each frame, in a checkerboard packed
// into a target half as wide. The pass that replaces r-ao's horizontal blur fills in the rest from the samples
// around and from last frame's result. r-ao's resolve follows unchanged.

/** Source of function `name` in `code`, or null. */
function fnOf(code, name) {
  const at = code.search(new RegExp(`\\bfn\\s+${name}\\s*\\(`));
  if (at < 0) return null;
  let i = code.indexOf('{', at), depth = 0;
  for (; i < code.length; i++) { if (code[i] === '{') depth++; else if (code[i] === '}' && !--depth) break; }
  return code.slice(at, i + 1);
}
const FS = /@fragment\s+fn\s+fs\(i: FsIn\)\s*->\s*@location\(0\)\s*vec4f\s*\{/;
export const SLOT = 7;

const BLOCK = /* wgsl */`
struct WsU {
  back: mat4x4f, // view space now -> view space of the last frame
  a: vec4f,      // x parity traced, y 1 when history holds, zw shift of the sampling pattern
  b: vec4f,      // weight of the new value where traced and where not, margin of the clamp, depth tolerance
  c: vec4f,      // x weight of a new contact shadow, y gain
};
@group(0) @binding(${SLOT}) var<uniform> wsU: WsU;
`;

/** r-ao's near pass on half of its texels. */
export function trace(near) {
  const A = 'let c = vec2i(i.pos.xy);', B = 'let j = raoPattern(vec2f(c));';
  if (!FS.test(near) || !near.includes(A) || !near.includes(B) || !near.includes('var raoHZT:') || /@binding\([6-9]\)/.test(near)) return null;
  return BLOCK + near
    .replace(A, 'let wsQ = vec2i(i.pos.xy); let c = min(vec2i(wsQ.x * 2 + ((wsQ.y + i32(wsU.a.x)) & 1), wsQ.y), vec2i(textureDimensions(raoHZT)) - 1);')
    // A low-discrepancy pattern along the diagonals of the checkerboard. r-ao's 4x4 pattern would repeat every
    // eight texels there, wider than the filter.
    .replace(B, 'let wsL = vec2f(vec2i((c.x + c.y) >> 1u, (c.x - c.y + 8192) >> 1u) & vec2i(1023)); let j = fract(wsL.x * vec2f(0.7548777, 0.5698403) + wsL.y * vec2f(0.5698403, 0.3247179) + wsU.a.zw);');
}

// Neighbours in the packed target: the pair's own sample, one on either side, and two in each row above and below.
const TAPS = [['0', 0], ['1', 0], ['-1', 0], ['0', -1], ['0', 1], ['vs', -1], ['vs', 1]];

/** Fills every texel and blends in history. Output in the layout of r-ao's blurred samples. */
export function gather(near) {
  const g = near.indexOf('@group(0) @binding(0)');
  const view = ['raoPos', 'raoToUV'].map((n) => fnOf(near, n)), far = /const RAO_FAR = [^;]*;/.exec(near);
  if (g < 0 || view.includes(null) || !far || !near.includes('struct ShU')) return null;
  const tap = ([x, y], n) => `  {
    let k = clamp(q + vec2i(${x}, ${y}), vec2i(0), qs); let t = t${n};
    let o = vec2f(vec2i(k.x * 2 + ((k.y + ph) & 1), k.y) - c); let r = dot(o, o);
    let off = abs(abs(t.a) - (d + gx * o.x)) * inv; let e = saturate(1.0 - off);
    // Where nothing matches, the nearest depth stands in.
    let w = e * exp2(-r * 0.3) + 0.001 / (1.0 + off);
    sum += vec3f(t.xz * w, w); hit += wsC(t.y, e * exp2(-r));
    ${n ? 'let ok = e > 0.1; lo = min(lo, select(t0.xyz, t.xyz, ok)); hi = max(hi, select(t0.xyz, t.xyz, ok));' : ''}
  }`;
  return near.slice(0, g) + BLOCK + /* wgsl */`
@group(0) @binding(0) var<uniform> shU: ShU;
@group(0) @binding(1) var wsS: texture_2d<f32>;
@group(0) @binding(2) var wsZ: texture_2d<f32>;
@group(0) @binding(3) var wsH: texture_2d<f32>;
${far[0]}
${view.join('\n')}
// Texels that traced no contact shadow carry no vote.
fn wsC(y: f32, w: f32) -> vec2f { let k = w * step(0.0, y); return vec2f(y * k, k); }

@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let top = vec2i(textureDimensions(wsZ)) - 1; let qs = vec2i(textureDimensions(wsS)) - 1;
  let d = min(abs(textureLoad(wsZ, c, 0).x), 1000.0);
  if (d >= RAO_FAR) { return vec4f(0.0, -1.0, 0.0, d); }
  let ph = i32(wsU.a.x); let q = vec2i(c.x >> 1u, c.y);
  // Offset of the traced texel in this pair and in the pairs above and below.
  let o0 = ((c.y + ph) & 1) - (c.x & 1); let o1 = 1 - ((c.y + ph) & 1) - (c.x & 1);
  let own = o0 == 0;
  let vs = select(-o1, 1, o1 == 0);
${TAPS.map(([x, y], n) => `  let t${n} = textureLoad(wsS, ${n ? `clamp(q + vec2i(${x}, ${y}), vec2i(0), qs)` : 'q'}, 0);`).join('\n')}
  let soft = t0.a < 0.0;
  let inv = 1.0 / ((d + 1.0) * select(0.02, 0.06, soft));
  let gr = (abs(t1.a) - abs(t0.a)) * 0.5; let gl = (abs(t0.a) - abs(t2.a)) * 0.5; let gx = select(gr, gl, abs(gl) < abs(gr));
  var sum = vec3f(0.0); var hit = vec2f(0.0); var lo = t0.xyz; var hi = t0.xyz;
${TAPS.map(tap).join('\n')}
  let gain = wsU.c.y;
  let cur = sum.xy / sum.z * gain;
  let cy = select(-1.0, hit.x / max(hit.y, 1e-5), hit.y > 0.01);

  let st = (vec2f(c * 2) + 0.5) * shU.size.zw;
  let p = (wsU.back * vec4f(raoPos(st, d), 1.0)).xyz; let z = max(-p.z, 0.1);
  let g = (raoToUV(p) * shU.size.xy - 0.5) * 0.5; let g0 = floor(g); let f = g - g0; let gi = vec2i(g0);
  let inside = wsU.a.y > 0.5 && -p.z > 0.1 && all(g > vec2f(-0.5)) && all(g < vec2f(top) + 0.5);
  let h0 = textureLoad(wsH, clamp(gi, vec2i(0), top), 0); let h1 = textureLoad(wsH, clamp(gi + vec2i(1, 0), vec2i(0), top), 0);
  let h2 = textureLoad(wsH, clamp(gi + vec2i(0, 1), vec2i(0), top), 0); let h3 = textureLoad(wsH, clamp(gi + vec2i(1, 1), vec2i(0), top), 0);
  let tol = 1.0 / ((z + 1.0) * wsU.b.w * select(1.0, 3.0, soft));
  let hw = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y)
    * saturate(1.0 - abs(abs(vec4f(h0.a, h1.a, h2.a, h3.a)) - z) * tol) * select(0.0, 1.0, inside);
  let hs = dot(hw, vec4f(1.0));
  let m = wsU.b.z; let conf = saturate(hs * 2.0 - 0.1);
  let h = clamp((h0.xz * hw.x + h1.xz * hw.y + h2.xz * hw.z + h3.xz * hw.w) / max(hs, 1e-4), lo.xz * gain - m, hi.xz * gain + m);
  let o = mix(h, cur, mix(1.0, select(wsU.b.y, wsU.b.x, own), conf));
  let hy = wsC(h0.y, hw.x) + wsC(h1.y, hw.y) + wsC(h2.y, hw.z) + wsC(h3.y, hw.w);
  let oy = select(cy, mix(clamp(hy.x / max(hy.y, 1e-4), max(lo.y, 0.0) - m, max(hi.y, 0.0) + m), cy, mix(1.0, wsU.c.x, conf)), hy.y > 0.1 && cy >= 0.0);
  return vec4f(o.x, oy, o.y, select(d, -d, soft));
}`;
}
