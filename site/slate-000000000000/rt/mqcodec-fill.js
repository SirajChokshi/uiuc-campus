// Colour under clear texels for the GPU encoder (load-gpu.js).
//
// The CPU path (load-tex.js, `bleed`) gives every clear texel the colour of the coarser level above it, so that
// filtering along a cutout's edge pulls in no black or white. The GPU path left whatever the image held there.
// Here the encoder looks that colour up itself in the whole chain: the nearest coarser texel that is not clear,
// or the coarsest one.

/** Binding of the whole chain. */
export const CHAIN = { binding: 3, visibility: 4, texture: { sampleType: 'float', viewDimension: '2d' } };

const LOAD = 'P[i] = floor(t * 255. + 0.5);\n    }\n';

const FILL_WGSL = /* wgsl */`
@group(0) @binding(3) var fillChain: texture_2d<f32>;
// Colour above texel p of level l, in 0..255.
fn fillAbove(p: vec2u, l: u32, last: u32) -> vec3f {
  var q = p; var c = vec4f(0.);
  for (var k = l + 1u; k <= last; k++) {
    q = q >> vec2u(1u);
    c = textureLoad(fillChain, vec2i(q), i32(k));
    if (c.w > 0.) { break; }
  }
  return floor(c.xyz * 255. + 0.5);
}
// Each quarter of a block lies under one coarser texel.
fn fillClear(o: vec2u) {
  let last = textureNumLevels(fillChain) - 1u;
  let l = firstLeadingBit(textureDimensions(fillChain).x / job.size.x);
  if (l >= last) { return; }
  for (var h = 0u; h < 4u; h++) {
    let b = (h & 1u) * 2u + (h >> 1u) * 8u;
    if (min(min(P[b].w, P[b + 1u].w), min(P[b + 4u].w, P[b + 5u].w)) > 0.) { continue; }
    let c = fillAbove(min(o + vec2u((h & 1u) * 2u, (h >> 1u) * 2u), job.size - 1u), l, last);
    for (var j = 0u; j < 4u; j++) {
      let i = b + (j & 1u) + (j >> 1u) * 4u;
      if (P[i].w == 0.) { P[i] = vec4f(c, 0.); }
    }
  }
}
`;

/** The encoder `code` with the lookup added wherever colour counts by coverage (flag 4), or null for other code. */
export function withFill(code) {
  const main = code.indexOf('@compute');
  if (main < 0 || !code.includes(LOAD)) return null;
  return (code.slice(0, main) + FILL_WGSL + code.slice(main)).replace(LOAD, `${LOAD}    if ((job.flags & 4u) != 0u) { fillClear(o); }\n`);
}
