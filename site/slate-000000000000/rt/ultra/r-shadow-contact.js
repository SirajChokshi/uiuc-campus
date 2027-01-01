// Screen-space contact shadows for r-shadow: a march toward the sun through the depth buffer, applied in place
// to the lit image by removing only the share of light that came from the sun.
import { COMMON, TAG } from '../shade-common.js';
import { SCREEN } from '../shade-screen.js';
import { decl, fl } from '../shade-gpu.js';

export const CONTACT = {
  steps: 16,
  /** Ray length in metres, and its growth per metre of depth. */
  len: 0.9, grow: 0.035,
  /** Depths over which contact shadows fade out. */
  fade: [45, 70],
  /** Assumed thickness of what the depth buffer shows. */
  thick: 0.22,
  strength: 1,
  /** Strength on, and cast by, people and vehicles that the cars plugin marks and grounds itself. */
  movers: 0.4, fromMovers: 0.5,
  /** Full-resolution pixels per traced texel along each axis. */
  scale: 2,
};

const SHARE = /* wgsl */`
/** Share of the pixel's light that came straight from the sun. */
fn rshShare(tag: ShTag) -> f32 {
  if (!tag.ok || tag.kind == SH_LEAF || tag.kind == SH_UNLIT) { return 0.0; }
  // Glossy tags hold two coarse bits of it, and much of their light is reflection.
  if (tag.glossy) { return max(tag.sun - 0.2, 0.0) * 0.6 * (1.0 - saturate(tag.spec * 2.0)); }
  return tag.sun;
}
`;

const trace = (K, rayLen) => COMMON + TAG + decl(['u:shU:ShU', 'd:depthT', 't:colT', 'u:rshU:vec4f']) + SCREEN + SHARE + /* wgsl */`
const RSH_K = ${K};
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let px = min(c * RSH_K, vec2i(shU.size.xy) - 1); let st = uvOf(px); let d = zAt(px);
  let none = vec4f(0.0, 1.0, min(d, 1000.0), 0.0);
  if (d >= ${fl(CONTACT.fade[1])} || shU.light.w < 0.5) { return none; }
  let src = textureLoad(colT, px, 0);
  let tag = shRead(src.rgb, px);
  // The cars plugin marks people and vehicles with alpha 0.5; their curved, finely shaded bodies take less.
  let mover = select(1.0, ${fl(CONTACT.movers)}, abs(src.a - 0.5) < 0.01);
  let share = rshShare(tag) * mover;
  if (share < 0.03) { return none; }
  let p = vpos(st, d); let V = normalize(-p);
  let n = faceOut(vnorm(px, p), V);
  let L = dirV(shU.sun.xyz); let ndl = dot(n, L);
  if (ndl < 0.06) { return none; }
  let turf = select(0.0, 1.0, tag.kind == SH_TURF);
  let mpp = d * shU.eye.w;
  var len = (${fl(CONTACT.len * rayLen)} + d * ${fl(CONTACT.grow)}) * mix(1.0, 0.6, turf);
  len *= min(1.0, shU.size.y * 0.2 / max(length((toUV(p + L * len) - st) * shU.size.xy), 1.0));
  let bias = mpp * 1.5 + mix(0.006, 0.03, turf);
  let o = p + n * bias;
  let slab = ${fl(CONTACT.thick)} + d * 0.012;
  let pr = shU.proj.xy * vec2f(0.5, -0.5);
  let o0 = o.xy * pr; let o1 = L.xy * pr; let h0 = dot(o, n); let h1 = ndl;
  let jr = fract(shIgn(vec2f(c)) + rshU.x);
  var hit = 0.0; var at = 1.0; var prev = 0.0;
  for (var k = 0; k < ${CONTACT.steps}; k++) {
    let fi = f32(k);
    let f0 = (fi + mix(0.5, jr, saturate(fi * 0.34))) / ${fl(CONTACT.steps)};
    let f = f0 * (f0 * 0.75 + 0.25);
    let t = len * f + mpp; let zq = -(o.z + L.z * t); let iz = 1.0 / max(zq, 1e-3);
    let s = (o0 + o1 * t) * iz + 0.5; let e = min(s, 1.0 - s); let rim = min(e.x, e.y);
    if (zq < 0.1 || rim < 0.0) { break; }
    let zs = zUV(s); let gap = zq - zs;
    if (gap > 0.0) {
      let back = slab + (t - prev) * abs(L.z) + t * 0.25;
      let low = bias * 0.7 + t * 0.03;
      let up = (h0 + h1 * t) * (zs * iz) - h0 + bias;
      // Only what stands clearly above the receiver's plane casts, which spares the crown and seams of a road.
      let rise = low + 0.012 + t * 0.03;
      let cov = saturate(gap / low) * saturate((back - gap) / (back * 0.5) + 1.0) * saturate((up - rise) / rise) * saturate(rim * 20.0) * (1.0 - smoothstep(0.6, 1.0, f));
      if (cov > hit) {
        // Leaves are too broken up in the depth buffer to cast cleanly; the shadow map covers them.
        let hp = vec2i(s * shU.size.xy);
        let oc = textureLoad(colT, hp, 0);
        var k = select(1.0, 0.0, shRead(oc.rgb, hp).kind == SH_LEAF);
        // Grounding under people and vehicles is the cars plugin's own.
        if (abs(oc.a - 0.5) < 0.01) { k *= ${fl(CONTACT.fromMovers)}; }
        if (cov * k > hit) { hit = cov * k; at = f; }
      }
    }
    prev = t;
    if (hit > 0.97) { break; }
  }
  hit *= (1.0 - smoothstep(${fl(CONTACT.fade[0])}, ${fl(CONTACT.fade[1])}, d)) * smoothstep(0.06, 0.2, ndl) * mix(1.0, 0.6, turf) * ${fl(CONTACT.strength)};
  return vec4f(hit, at, d, share);
}`;

/** `own`: the lit image is the tagged one, so the share traced alongside is used. */
const apply = (K, debug, own) => COMMON + TAG + decl(['u:shU:ShU', 'd:depthT', own ? 't:srcT' : 't:colT', ...(own ? [] : ['t:srcT'])]) + SCREEN + SHARE + /* wgsl */`
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let d = zAt(px);
  if (d >= ${fl(CONTACT.fade[1])}) { ${debug ? 'return vec4f(1.0);' : 'discard;'} }
  let g = vec2f(px) / ${fl(K)}; let hiT = vec2i(textureDimensions(srcT)) - 1;
  let c0 = vec2i(floor(g + 0.5));
  let inv = 1.0 / (d * 0.02 + 0.02);
  let mid = textureLoad(srcT, clamp(c0, vec2i(0), hiT), 0);
  let spread = select(0.7, mix(0.7, 1.3, saturate(mid.y)), mid.w > 0.0);
  var sum = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = clamp(c0 + vec2i(x, y), vec2i(0), hiT); let v = textureLoad(srcT, q, 0);
    let o = (vec2f(q) - g) / spread; let e = (v.z - d) * inv;
    // Texels that were not traced, such as those already in shade, carry no vote.
    let w = (exp(-dot(o, o)) / (1.0 + e * e * 4.0) + 1e-5) * select(0.0, 1.0, v.w > 0.0);
    sum += vec3f(v.x * w, v.w * w, w);
  } }
  if (sum.x <= 1e-4) { ${debug ? 'return vec4f(1.0);' : 'discard;'} }
  ${own ? 'let share = sum.y / sum.z;' : `let src = textureLoad(colT, px, 0);
  let share = rshShare(shRead(src.rgb, px)) * select(1.0, ${fl(CONTACT.movers)}, abs(src.a - 0.5) < 0.01);`}
  if (share <= 0.0) { ${debug ? 'return vec4f(1.0);' : 'discard;'} }
  let keep = 1.0 - saturate(share * sum.x / sum.z);
  return vec4f(vec3f(keep), 1.0);
}`;

/** Pipelines compile in the background of `G`. */
export function buildContact(G, device, debug, edit = String) {
  const U = new Float32Array(4), ubuf = G.uniform(16);
  const mul = { format: 'rgba16float', blend: { color: { srcFactor: 'zero', dstFactor: 'src', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } };
  const K = CONTACT.scale, T0 = G.pass('rsh-trace', edit(trace(K, 1.2)), ['rgba16float']), A0 = G.pass('rsh-apply', apply(K, debug, false), [debug ? 'rgba16float' : mul]);
  const A1 = G.pass('rsh-apply-own', apply(K, debug, true), [debug ? 'rgba16float' : mul]);
  let A = null, B = null, last = -1;
  return {
    resize(w, h, T, shadeU) {
      const t = G.tex('rsh-contact', Math.ceil(w / K), Math.ceil(h / K), 'rgba16float');
      A = G.draw(T0, t, [shadeU, T.depth, T.color, ubuf]);
      B = T.out === T.color ? G.draw(A1, T.out, [shadeU, T.depth, t], { load: !debug }) : G.draw(A0, T.out, [shadeU, T.depth, T.color, t], { load: !debug });
    },
    run(enc, temporal, out) {
      B.desc.colorAttachments[0].view = out;
      const j = temporal ? ((temporal.frame ?? 0) * 0.618034) % 1 : 0;
      if (j !== last) { last = j; U[0] = j; device.queue.writeBuffer(ubuf, 0, U); }
      G.run(enc, A); G.run(enc, B);
    },
  };
}
