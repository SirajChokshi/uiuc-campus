// Grain, broad tone and paint wear of the r-dayroad look.
// drDDetail gives k (albedo factor, mean 1), n (tilt in the street frame) and cav. drPaint shades markings.
// Textures come from bake/r-dayroad-look-detail.mjs: r, g fine grain; b, a broad tone; a second layer holds paint wear.

const T = {
  fine: 2.0, broad: 14,            // metres per repeat
  amp: [0.28, 0.22], ampB: [0.14, 0.12], // contrast of fine grain and broad tone, asphalt and concrete
};
const fl = (x) => (+x).toFixed(4);

export async function detail(K) {
  const n = K.low ? 512 : 1024;
  const G = await K.layers({ w: n, list: [{ r: 'ga.webp', g: 'gc.webp', b: 'gb.webp', a: 'gd.webp' }, { r: 'gw.webp' }], label: 'dayroad.grain' });
  const pick = (a) => `select(${fl(a[0])}, ${fl(a[1])}, conc)`;
  const wgsl = /* wgsl */`
struct drD { k: f32, n: vec2f, cav: f32 };
var<private> drDWear: f32;
var<private> drDGrain: f32;
const drDRot = mat2x2f(0.8, 0.6, -0.6, 0.8);

fn drDDetail(F: drF, conc: bool) -> drD {
  var D = drD(1.0, vec2f(0.0), 1.0);
  if (!${K.on('grain')}) { return D; }
  // Broad, soft variation in tone carries the character.
  let kb = ${fl(1 / T.broad)};
  let b = textureSampleLevel(drDTex, drSmp, drDRot * F.p * kb + 0.37, 0, clamp(log2(F.px * kb * ${fl(n)}), 0.0, 5.0));
  let gb = select(b.b, b.a, conc) * 4.0 - 2.0;
  drDWear = gb;
  var k = gb * ${pick(T.ampB)};
  // Fine, even grain that fades before it can shimmer.
  let near = 1.0 - smoothstep(0.03, 0.12, F.px);
  if (near > 0.0) {
    let kf = ${fl(1 / T.fine)};
    var g: vec4f;
    if (F.hi) { g = textureSampleGrad(drDTex, drSmp, F.q * kf, 0, F.gx * kf, F.gy * kf); }
    else { g = textureSampleLevel(drDTex, drSmp, F.q * kf, 0, max(log2(F.px * kf * ${fl(n)}), 0.0)); }
    let gf = (select(g.r, g.g, conc) * 4.0 - 2.0) * near;
    drDGrain = gf;
    k += gf * ${pick(T.amp)} * (1.0 + 0.2 * gb) * mix(1.0, 1.6, smoothstep(0.006, 0.04, F.px));
  }
  D.k = exp(clamp(k, -0.6, 0.6));
  return D;
}

/** Paint worn thin in places, speckled through and chipped at its edges. */
fn drPaint(F: drF, g: drS, m: drMark) -> drS {
  var r = g;
  let conc = F.kind == 1u;
  let ground = shLum(g.col) / shLum(drLTone(conc));
  let area = m.shape == 2u;
  let scrub = saturate(max(g.rub, drPath(F.lane, F.pitch) * F.load * 0.8)) * select(1.0, 0.4, m.shape == 0u);
  let edged = m.hw > 0.0;
  let fp = max(m.fp, 0.004);
  let far = smoothstep(0.02, 0.15, F.px);
  let rimW = min(0.015 + 0.012 * m.age, max(m.hw, 0.03) * 0.35);
  let rim = select(0.0, 1.0 - smoothstep(0.0, rimW, m.edge), edged);
  let white = m.col.b > m.col.r * 0.8;
  let green = m.col.g > m.col.r * 1.4 && m.col.g > m.col.b;
  var loss = select(0.1, 0.04, area) + m.age * 0.08 + scrub * select(0.12, 0.05, area) + max(-drDWear, 0.0) * 0.08;
  loss += rim * (0.1 + 0.08 * m.age);
  if (green) { loss = saturate(-drDWear * 0.6 - 0.3) * 0.06; }
  var keep = 1.0 - loss;
  var thin = 0.5;
  if (far < 1.0 && F.hi) {
    let kc = select(1.1, 0.3, green);
    let e = textureSampleGrad(drDTex, drSmp, F.q * kc, 1, F.gx * kc, F.gy * kc).r;
    let w = select(0.06, 0.12, green) + F.px * 2.0;
    keep = mix(smoothstep(loss - w, loss + w, e), keep, far);
    thin = mix(e, 0.5, far);
  }
  // A joint running under a line along the street stays hidden beneath it.
  let onJoint = select(0.0, 1.0 - smoothstep(0.04, 0.12, abs(F.lane - round(F.lane)) * F.pitch), m.shape == 0u && conc);
  keep *= 1.0 - smoothstep(0.4, 0.7, g.cut) * (1.0 - onJoint) * 0.7;
  let cover = select(1.0, mix(saturate(m.edge / max(fp, 0.006) + 0.3), 1.0, smoothstep(0.1, 0.5, fp / max(m.hw, 0.01))), edged);
  var base = m.col * select(select(1.05, 0.95, area), 1.08, white);
  if (white) { base *= vec3f(1.0, 0.98, 0.93); }
  if (green) { base = m.col * vec3f(0.52, 0.54, 0.5) * clamp(1.0 + drDWear * 0.08 + drDGrain * 0.05, 0.8, 1.2); }
  let pc = base * clamp(mix(1.0, ground, 0.2), 0.9, 1.08) * (1.0 - scrub * 0.08) * (1.0 + drDGrain * 0.04 + drDWear * 0.05);
  let body = select(0.72 + 0.25 * thin, 0.95, green);
  let a = saturate(keep) * cover * body;
  r.col = mix(g.col, pc, a); r.rough = mix(g.rough, 0.82, a * 0.6); r.n = g.n * (1.0 - a * 0.6);
  r.cav = mix(g.cav, 1.0, a * 0.7);
  r.rub = a;
  return r;
}
`;
  return { bindings: [G.bind('drDTex')], wgsl };
}
