// Lamp light held in thick fog after dark. Every chosen lamp is summed in one low-resolution pass, so that
// halos overlapping down a street saturate together, and the sum is laid over the image after temporal
// anti-aliasing. Glow spills softly over what stands in front of a lamp, as light spread by fog does.
import { FOGS } from './r-wet-lamps.js';
import { pass } from './r-wet-core.js';

const HEAD = 16;
const SUM = /* wgsl */`
// right, up: half extents of the view at unit depth, with the two terms that turn depth into distance. fwd: forward, lamp count.
struct RwfU { right: vec4f, up: vec4f, fwd: vec4f, size: vec4f, lamp: array<vec4f, ${FOGS * 2}> };
@group(0) @binding(0) var<uniform> rwf: RwfU;
@group(0) @binding(1) var rwfDepth: texture_depth_2d;
fn rwfZ(uv: vec2f) -> f32 {
  let dim = vec2f(textureDimensions(rwfDepth));
  let raw = textureLoad(rwfDepth, clamp(vec2i(uv * dim), vec2i(0), vec2i(dim) - 1), 0);
  return select(rwf.up.w / (raw + rwf.right.w), 4000.0, raw >= 1.0);
}
/** Light of a point source gathered along [a, b] of a ray passing it at distance h, closest at tc. */
fn rwfI(a: f32, b: f32, tc: f32, h: f32) -> f32 { return max(atan((b - tc) / h) - atan((a - tc) / h), 0.0) / h; }
/** A tight core of light scattered once inside a broader share scattered many times. */
fn rwfGlow(a: f32, b: f32, tc: f32, h2: f32, R2: f32) -> f32 {
  return rwfI(a, b, tc, sqrt(h2 + R2 * 0.01)) * 0.4 + rwfI(a, b, tc, sqrt(h2 + R2 * 0.04)) * 0.6;
}
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let ndc = vec2f(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0);
  let ray = rwf.fwd.xyz + rwf.right.xyz * ndc.x + rwf.up.xyz * ndc.y;
  let len = length(ray); let dir = ray / len;
  // A few taps, so that thin posts and leaf edges don't speckle the glow.
  let o = rwf.size.xy * 0.5; let q = vec2f(o.x, -o.y);
  let dist = 0.25 * (rwfZ(i.uv + o) + rwfZ(i.uv - o) + rwfZ(i.uv + q) + rwfZ(i.uv - q)) * len;
  var sum = vec3f(0.0);
  let count = u32(rwf.fwd.w);
  for (var j = 0u; j < count; j++) {
    let L = rwf.lamp[j * 2u]; let R = L.w;
    let tc = dot(L.xyz, dir); let h2 = max(dot(L.xyz, L.xyz) - tc * tc, 0.0); let R2 = R * R;
    if (h2 >= R2) { continue; }
    let ch = sqrt(R2 - h2); let a = max(tc - ch, 0.0); let b = tc + ch;
    if (b <= a) { continue; }
    let C = rwf.lamp[j * 2u + 1u];
    var g = rwfGlow(a, b, tc, h2, R2);
    if (dist < b) {
      // What stands close in front of the lamp takes its glow; what stands far before it takes less.
      let spill = 0.5 * smoothstep(0.0, 0.8, dist / max(tc, 1.0));
      g = mix(rwfGlow(a, max(dist, a), tc, h2, R2), g, spill);
    }
    let edge = 1.0 - h2 / R2;
    // Fixtures throw more light down than up.
    let below = (L.y - dir.y * tc) / R;
    let shape = mix(1.0, mix(0.75, 1.1, smoothstep(-0.4, 0.4, below)), C.w);
    sum += C.rgb * (g * R * edge * edge * shape);
  }
  return vec4f(sum / (1.0 + dot(sum, vec3f(0.2126, 0.7152, 0.0722))), 0.0);
}
`;
const LAY = /* wgsl */`
@group(0) @binding(0) var rwfT: texture_2d<f32>;
@group(0) @binding(1) var rwfS: sampler;
@fragment fn fs(i: FsIn) -> @location(0) vec4f { return vec4f(textureSampleLevel(rwfT, rwfS, i.uv, 0.0).rgb, 0.0); }
`;
const ADD = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } };

export function makeFogGlow(ctx, W, C) {
  const F = W.halos?.fogGlow;
  if (!F) return null;
  const { device, G } = ctx;
  const sum = pass(ctx, 'fogglow', SUM, ['rgba16float']);
  const lay = pass(ctx, 'foglay', LAY, [{ format: 'rgba16float', blend: ADD }]);
  const U = new Float32Array(HEAD + FOGS * 8), ubuf = G.uniform(U.byteLength);
  let D = null, depth = null, out = null;
  return {
    active: () => !!D && F.count > 0,
    resize(w, h) {
      const k = Math.max(C.low ? 4 : 3, h / 270);
      // Drawn after the stages whose targets are shared.
      const t = G.tex('rwet-fogglow', Math.ceil(w / k), Math.ceil(h / k), 'rgba16float', { persist: true });
      D = { t, sum: null, lay: null }; depth = out = null;
      U[12] = 1 / t.w; U[13] = 1 / t.h;
    },
    draw(enc, f, T) {
      const dv = T.depth?.view ?? T.depth, ov = T.out?.view ?? T.out;
      if (dv !== depth) { depth = dv; D.sum = G.draw(sum, D.t, [ubuf, dv]); }
      if (ov !== out) { out = ov; D.lay = G.draw(lay, ov, [D.t, G.lin], { load: true }); }
      const V = f.view, P = f.proj, sx = 1 / P[0], sy = 1 / P[5], s = F.data;
      U[0] = V[0] * sx; U[1] = V[4] * sx; U[2] = V[8] * sx; U[3] = P[10];
      U[4] = V[1] * sy; U[5] = V[5] * sy; U[6] = V[9] * sy; U[7] = P[14];
      U[8] = -V[2]; U[9] = -V[6]; U[10] = -V[10]; U[11] = F.count;
      for (let i = 0; i < F.count * 8; i += 8) {
        const q = HEAD + i;
        U[q] = s[i] - f.eye[0]; U[q + 1] = s[i + 1] - f.eye[1]; U[q + 2] = s[i + 2] - f.eye[2];
        for (let c = 3; c < 8; c++) U[q + c] = s[i + c];
      }
      device.queue.writeBuffer(ubuf, 0, U, 0, HEAD + F.count * 8);
      G.run(enc, D.sum); G.run(enc, D.lay);
    },
    stats: () => ({ fogGlow: F.count }),
  };
}
