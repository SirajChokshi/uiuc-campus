// Lamp light scattered in wet air after dark: one soft volume per chosen lamp, integrated along each view ray
// up to the surface it meets, so walls and trees cut it softly. Drawn after temporal anti-aliasing.
import { HALOS } from './r-wet-lamps.js';

const WGSL = /* wgsl */`
struct RwhU { vp: mat4x4f, eye: vec4f, right: vec4f, up: vec4f, lamp: array<vec4f, ${HALOS * 2}> };
@group(0) @binding(0) var<uniform> rwh: RwhU;
@group(0) @binding(1) var rwhDepth: texture_depth_2d;
struct RwhO { @builtin(position) pos: vec4f, @location(0) ray: vec3f, @location(1) @interpolate(flat) L: vec4f, @location(2) @interpolate(flat) C: vec4f };
fn rwhZ(px: vec2f) -> f32 {
  let dim = vec2i(textureDimensions(rwhDepth));
  return rwh.up.w / (textureLoad(rwhDepth, clamp(vec2i(px), vec2i(0), dim - 1), 0) + rwh.right.w);
}
@vertex fn rwhVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> RwhO {
  var o: RwhO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let L = rwh.lamp[ii * 2u]; let C = rwh.lamp[ii * 2u + 1u];
  let to = L.xyz - rwh.eye.xyz; let d = length(to); let R = L.w;
  let mid = rwh.vp * vec4f(L.xyz, 1.0);
  if (mid.w < 1.0) { return o; }
  // A lamp hidden behind a wall or a crown loses its glow. Taps around the head skip its own post.
  let dim = vec2f(textureDimensions(rwhDepth));
  let at = (mid.xy / mid.w * vec2f(0.5, -0.5) + 0.5) * dim;
  let inside = 1.0 - smoothstep(0.95, 1.1, max(abs(mid.x), abs(mid.y)) / mid.w);
  var seen = 0.0;
  let spread = clamp(0.9 / mid.w, 0.006, 0.05) * dim.y;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7854 + 0.39; let off = vec2f(cos(a), sin(a)) * spread * (0.6 + 0.4 * f32(i & 1));
    seen += smoothstep(-max(R * 0.5, 3.0), -1.5, rwhZ(at + off) - mid.w) * 0.125;
  }
  seen = mix(1.0, smoothstep(0.1, 0.6, seen), inside);
  if (seen <= 0.01) { return o; }
  let c = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let dir = to / d;
  let right = normalize(cross(dir, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-5, 0.0, 0.0)); let up = cross(right, dir);
  // Pulled toward the eye so the quad covers the whole sphere.
  let pull = min(R, d - 0.8); let k = (d - pull) / d;
  let size = R * k / sqrt(max(1.0 - (R * R) / (d * d), 0.2));
  let w = to * k + (right * c.x + up * c.y) * size;
  o.pos = rwh.vp * vec4f(rwh.eye.xyz + w, 1.0);
  o.ray = w; o.L = vec4f(to, R); o.C = vec4f(C.rgb * seen, C.w);
  return o;
}
@fragment fn rwhFs(o: RwhO) -> @location(0) vec4f {
  let len = length(o.ray); let dir = o.ray / len; let R = o.L.w;
  let tc = dot(o.L.xyz, dir); let h2 = max(dot(o.L.xyz, o.L.xyz) - tc * tc, 0.0);
  if (h2 >= R * R) { discard; }
  let ch = sqrt(R * R - h2);
  // In the fragment stage position.w holds the reciprocal of clip w.
  let end = min(tc + ch, rwhZ(o.pos.xy) * len * o.pos.w);
  let a = max(tc - ch, 0.0);
  if (end <= a) { discard; }
  let fog = rwh.eye.w;
  // Light scattered once, falling off as the inverse square; fog adds a broader share scattered many times.
  let h = sqrt(h2 + R * R * 0.012);
  let I = (atan((end - tc) / h) - atan((a - tc) / h)) / h;
  let hb = sqrt(h2 + R * R * 0.05);
  let B = (atan((end - tc) / hb) - atan((a - tc) / hb)) / hb;
  let edge = 1.0 - h2 / (R * R);
  // Fixtures throw more light down than up.
  let below = (o.L.y - dir.y * tc) / R;
  let shape = mix(1.0, mix(0.7, 1.1, smoothstep(-0.3, 0.4, below)), o.C.w * (1.0 - 0.5 * fog));
  // Scaled by the radius, so that large and small lamps glow alike.
  let g = (I * 0.6 + B * (1.0 + 0.4 * fog)) * R * 0.15 * edge * edge * shape;
  return vec4f(o.C.rgb * (g / (1.0 + g * 0.7)), 0.0);
}
`;

export async function makeHalo(ctx, W) {
  const H = W.halos;
  if (!H) return null;
  const { device } = ctx;
  const module = device.createShaderModule({ label: 'r-wet-halo', code: WGSL });
  let pipe;
  try {
    pipe = await device.createRenderPipelineAsync({
      label: 'r-wet-halo', layout: 'auto', vertex: { module, entryPoint: 'rwhVs' },
      fragment: { module, entryPoint: 'rwhFs', targets: [{ format: 'rgba16float', blend: { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
      primitive: { topology: 'triangle-strip' },
    });
  } catch (e) { console.warn('r-wet: lamp halos off', e?.message ?? e); return null; }
  const U = new Float32Array(28 + HALOS * 8), ubuf = device.createBuffer({ label: 'r-wet-halo', size: U.byteLength, usage: 0x48 });
  const layout = pipe.getBindGroupLayout(0), color = { view: null, loadOp: 'load', storeOp: 'store' }, desc = { label: 'r-wet-halo', colorAttachments: [color] };
  let depth = null, group = null;
  return {
    active: () => H.count > 0,
    draw(enc, f, T) {
      const dv = T.depth?.view ?? T.depth;
      if (dv !== depth) { depth = dv; group = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: dv }] }); }
      const V = f.view, P = f.proj;
      U.set(f.viewProj, 0);
      U[16] = f.eye[0]; U[17] = f.eye[1]; U[18] = f.eye[2]; U[19] = H.fog;
      U[20] = V[0]; U[21] = V[4]; U[22] = V[8]; U[23] = P[10];
      U[24] = V[1]; U[25] = V[5]; U[26] = V[9]; U[27] = P[14];
      U.set(H.data.subarray(0, H.count * 8), 28);
      device.queue.writeBuffer(ubuf, 0, U, 0, 28 + H.count * 8);
      color.view = T.out?.view ?? T.out;
      const p = enc.beginRenderPass(desc);
      p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(4, H.count); p.end();
    },
    stats: () => ({ halos: H.count }),
  };
}
