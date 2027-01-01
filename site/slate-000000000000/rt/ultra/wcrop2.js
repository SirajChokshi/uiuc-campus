// Matte, varied light on crop fields, for r-leaf-plants.js. Follows wcrop.js, which marks the crops.
// Shrub lighting gives leaves a sheen and a grey veil of sky, and wcrop's rolloff flattens what is left. Crop
// leaves here are matte, as in the game's nature/shading.ts: wrapped sunlight, richer light through the leaf,
// and colour that drifts from plant to plant and across the field. `?wcrop2=0` keeps wcrop's response.

export const CROP2 = {
  c2Gain: 1.4,    // reflectance scale
  c2Sun: 1.0,     // direct light
  c2Thru: 0.8,    // light through the leaves
  c2Sky: 1.0,     // sky light
  c2Deep: 0.3,    // light left at the foot of the canopy
  c2Vary: 1.0,    // drift of colour between plants and across the field
  c2Grain: 0.3,   // fine contrast added to the leaf texture up close
  c2Top: 0.1,     // how soon bright direct light rolls off
  c2Warm: 1.0,    // warmth of the leaves
};

const wgsl = (K) => /* wgsl */`
fn wcrop2Light(s: Surf, n: vec3f, V: vec3f, dist: f32, depth: f32, high: bool) -> vec3f {
  let L = shU.sun.xyz;
  let sky = saturate(s.ao); let thin = f32(s.extra & 255u) / 255.0;
  var alb = max(s.albedo, vec3f(0.0)) * ${K('c2Gain')};
  let green = shGreen(alb);
  alb *= mix(vec3f(1.0), vec3f(1.06, 1.0, 0.86), green * ${K('c2Warm')});
  let foot = depth * shU.eye.w;
  let q = s.pos.xz + vec2f(s.pos.y * 0.7, -s.pos.y * 0.5);
  // Patches tens of metres across, plants a stride apart, and leaves.
  let broad = leafPlDrift(s.pos.xz * 0.09) * 0.7 + leafPlDrift(s.pos.zx * 0.31 + 3.0) * 0.3;
  var plant = 0.0; var hue = 0.0; var grain = 0.0;
  if (high) {
    let near = 1.0 - smoothstep(0.08, 0.3, foot);
    if (near > 0.0) {
      plant = (leafPlNoise(q * 1.7) - 0.5) * 2.0 * near;
      hue = (leafPlNoise(q.yx * 1.1 + 11.0) - 0.5) * 2.0 * near;
      let fine = 1.0 - smoothstep(0.008, 0.03, foot);
      if (fine > 0.0) { grain = (leafPlNoise(q * 14.0 + s.pos.y * 9.0) - 0.5) * 2.0 * fine; }
    }
  }
  let k = ${K('c2Vary')} * green;
  let warm = (broad * 0.6 + hue * 0.8) * k;
  alb *= max(vec3f(1.0 + 0.2 * warm, 1.0 + 0.03 * warm, 1.0 - 0.15 * warm) * (1.0 + (0.07 * broad + 0.16 * plant) * k + grain * ${K('c2Grain')}), vec3f(0.2));

  let open = mix(${K('c2Deep')}, 1.0, sky) * (1.0 + 0.15 * plant);
  let peak = max(max(alb.r, alb.g), max(alb.b, 0.02));
  let T = mix(alb, alb * alb / peak, 0.55) * (1.5 * ${K('c2Thru')});

  var D = vec3f(0.0);
  let vis = leafPlShadow(s.pos + L * 0.4, depth, false);
  if (vis > 0.0) {
    let nl = dot(n, L);
    let back = saturate(-dot(V, L));
    let wrap = saturate(nl) * (0.4 + 0.6 * open) + max((nl + 0.7) / 1.7 - max(nl, 0.0), 0.0) * 0.5;
    let thru = (0.2 + 0.8 * open) * (max(0.4 - nl, 0.0) * 0.32 + pow(back, 2.5) * (0.5 + 0.8 * thin) * ${K('c2Back')} + 0.12);
    D = (alb * wrap * ${K('c2Sun')} + T * thru) / SH_PI * vis;
    D /= 1.0 + shLum(D) / ${K('c2Top')};
    D *= shU.light.rgb;
  }
  let na = normalize(n + vec3f(0.0, 0.6, 0.0));
  let E = leafPlOpen(leafPlAmb(s.pos + vec3f(0.0, 0.3, 0.0), na, alb, !high || dist > 40.0), 0.9);
  let I = E * (alb + T * 0.25) * (open * ${K('c2Sky')} / SH_PI);
  return leafPlDone(D, I);
}
`;

/** Sends marked crops to their own response. `mark` is wcrop's radius byte. */
export function crop2WGSL(code, K, mark) {
  const head = 'fn leafPlShrub(s: Surf, n: vec3f, V: vec3f, dist: f32, depth: f32, clump: bool) -> vec3f {\n  let own = leafPlOwn(s); let high = leafPlHigh();\n';
  if (!code.includes(head) || !code.includes('let crop = own')) return code;
  return wgsl(K) + code.replace(head, `${head}  if (own && (s.param >> 24u) == ${mark}u) { return wcrop2Light(s, n, V, dist, depth, high); }\n`);
}
