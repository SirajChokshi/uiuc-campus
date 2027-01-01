// Physical response of leaves and crowns to light, for rt/ultra/trees.js.
import { NC } from '../shade-csm.js';

export const LEAF = {
  refl: 1.05,      // reflectance scale
  sat: 1.0,      // reflectance saturation
  trans: 1.5,    // transmittance over reflectance
  yellow: 0.5,    // how far transmittance leans to yellow-green
  sunK: 2.6,      // exponent on baked sun transmittance
  thruK: 2.2,     // the same for light that comes through leaves
  skyK: 0.85,     // exponent on baked sky visibility
  proj: 0.75,      // mean cosine of incidence
  form: 1.0,      // shaping of direct light by each clump's facing
  hot: 0.05,      // hidden shadows with the sun behind the eye
  fwd: 0.5,       // share of transmission thrown forward
  glow: 1.0,      // sunlight diffused through the leaves in front
  multi: 0.12,    // sunlight scattered on between leaves
  fine: 0.65,      // share of the shadow map's sharper clump shadows
  soft: 0.2,      // metres over which direct light dies behind a caster
  amb: 1.45,      // indirect scale
  out: 1.2,       // metres outward at which irradiance is read
  back: 1.0,      // share of sky light a leaf transmits
  fill: 0.8,     // sky light scattered on between leaves
  tilt: 1.3,      // strength of each leaf's own facing
  relief: 0.7,    // shaping of sky light by that facing
  under: 0.5,     // paleness of undersides
  spec: 1.0,
  sheen: 0.9,
  hue: 1.0,       // per-tree and per-limb warmth
  near: 15, far: 60,
  wind: 1.0,
  deep: 1.0,      // how far sunlit reflectance is held to a deeper green
  mute: 0.38,     // share of chroma taken from sunlit crowns far off
  muteSky: 0.2,   // the same for their sky light
  muteDeep: 0.4,  // share of the hold's shift toward green given up far off
  muteFrom: 15.0, // metres where that easing starts
  muteTo: 50.0,   // metres where it is full
  dbg: 0,
};

/** Plain irradiance E with sky visibility in a. */
export function leafAmbient(code, gi) {
  const head = /* wgsl */`
fn leafSky(n: vec3f) -> vec3f { return max(shU.sh[0].rgb + shU.sh[1].rgb * n.y + shU.sh[2].rgb * n.z + shU.sh[3].rgb * n.x, vec3f(0.0)) * SH_PI; }
// Without gi the baseline's ambient is brought to traced levels.
fn leafBase(p: vec3f, n: vec3f) -> vec4f {
  let sky = leafSky(n); let a = shAmbient(p, n, sky, vec3f(0.08), 1.0, false);
  let up = saturate(n.y); let dn = saturate(-n.y);
  return vec4f(sky * ((1.0 - a.hide) * (0.63 + 0.23 * up - 0.09 * dn)) + a.irr * (0.15 + 0.02 * up - 0.12 * dn), 1.0 - a.hide);
}
`;
  if (!gi || !code.includes('fn giIrradiance(')) return head + 'fn leafIrr(p: vec3f, n: vec3f, quick: bool) -> vec4f { return leafBase(p, n); }\nfn leafGuess(n: vec3f) -> vec4f { return vec4f(leafSky(n) * 0.5, 0.5); }\n';
  const has = (n) => new RegExp(`fn ${n}\\(`).test(code);
  const live = has('giLive') ? 'giLive()' : 'true';
  const full = has('giLeafLight') ? 'return giLeafLight(p, n);' : /fn giFetch\(p: vec3f, n: vec3f, g0: vec3f\) -> vec4f/.test(code) ? 'let r = giFetch(p, n, n); return vec4f(r.rgb * SH_PI, r.a);' : 'return vec4f(giIrradiance(p, n), giSkyToward(p, n));';
  return head + /* wgsl */`
fn leafIrr(p: vec3f, n: vec3f, quick: bool) -> vec4f {
  if (!(${live})) { return leafBase(p, n); }
  ${has('giLeafQuick') ? 'if (quick) { return giLeafQuick(p, n); }' : ''}
  ${full}
}
fn leafGuess(n: vec3f) -> vec4f { return vec4f(${has('giOpen') ? 'giOpen(n) * SH_PI' : 'leafSky(n)'} * 0.5, 0.5); }
`;
}

export const leafWGSL = (K_, on, low, tune) => /* wgsl */`
var<private> treesShare: f32;
fn treesMine(s: Surf) -> bool { let m = (s.param >> 8u) & 15u; return ((s.param >> 20u) & 15u) == 10u && m >= 1u && m <= 4u; }

fn leafHolds(c: i32, p: vec3f) -> bool {
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2];
  let e = abs(vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w) - 0.5); let z = dot(C.xyz, p) + C.w;
  return max(e.x, e.y) < 0.49 && z > 0.0 && z < shU.csm[c * 4 + 3].w;
}
fn leafDepth(st: vec2f, c: i32, hi: vec2i) -> f32 { return textureLoad(shCsm, clamp(vec2i(st), vec2i(0), hi), c, 0); }
/** Metres from p back to the first caster toward the sun, at one or three points spread by wide; below zero in the open. */
fn leafGap(p: vec3f, depth: f32, wide: f32) -> vec3f {
  if (shU.light.w < 0.5) { return vec3f(-1.0); }
  var c = shCascade(depth);
  while (c < ${NC} && !leafHolds(c, p)) { c++; }
  if (c >= ${NC}) { return vec3f(-1.0); }
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let size = f32(textureDimensions(shCsm).x); let hi = vec2i(i32(size) - 1);
  let st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w) * size;
  let z = dot(C.xyz, p) + C.w - D.z * 2.0;
  let g0 = z - leafDepth(st, c, hi) * D.w;
  if (wide <= 0.0) { return vec3f(g0); }
  let o = max(vec2f(length(A.xyz), length(B.xyz)) * (size * max(0.07, depth * shU.eye.w * 1.5)), vec2f(0.75)) * wide;
  return vec3f(g0, z - leafDepth(st + o * vec2f(0.85, 0.5), c, hi) * D.w, z - leafDepth(st - o * vec2f(0.7, 0.7), c, hi) * D.w);
}

fn treesLeaf(s: Surf, n: vec3f, V: vec3f, dist: f32, depth: f32, px: vec2f) -> vec3f {
  let high = ${low ? 'false' : on('high')};
  let L = shU.sun.xyz;
  let mode = (s.param >> 8u) & 15u;
  let rad = max(f32(s.param >> 24u) * 0.1, 1.0);
  let m = uMat();
  let nc = select(n, m.n, m.ok);
  let close = select(0.0, 1.0 - smoothstep(${K_('near')}, ${K_('far')}, dist), high);

  var a0 = max(s.albedo, vec3f(0.0));
  var sky: f32; var sun: f32; var grain = 1.0; var warm = 0.0;
  if ((s.param & 16u) != 0u && m.ok) {
    let c = max(m.tint, vec4f(0.02, 0.02, 0.02, 0.0));
    a0 = a0 / c.rgb * (c.r * 2.0);
    warm = (c.g - 0.5) * 2.0; sun = c.b * c.b; sky = c.a;
    // Impostors hold the whole crown's occlusion in their texture.
    if (mode < 4u) { grain = clamp(s.ao / max(c.a, 0.05) * 1.25, 0.45, 1.3); }
  } else {
    let o = nc * 0.8; let b = dot(o, L);
    sky = select(saturate(s.ao * 0.8), 0.45, mode == 4u);
    sun = exp(-max(sqrt(max(b * b + 0.36, 0.0)) - b, 0.0) * 1.8) * mix(0.5, 1.2, sky);
  }
  let leafy = saturate(s.metal * 1.35);
  // How far a pixel stands for many leaves follows distance, so that levels agree where they meet.
  let agg = mix(select(0.4, 0.2, mode == 1u), 0.9, smoothstep(8.0, ${K_('far')} * 1.3, dist));
  // Far crowns keep their light and dark, which filtering would even out.
  let away = smoothstep(40.0, 140.0, dist);
  // Distant crowns read too vivid; their colour eases off with distance.
  let mute = smoothstep(${K_('muteFrom')}, ${K_('muteTo')}, dist);
  let open = pow(max(sky, 0.02), ${K_('skyK')} * (1.0 + 0.25 * away));

  // Each tree leans toward yellow-green or toward a deeper blue-green.
  a0 *= ${K_('refl')} * max(vec3f(1.0 + 0.32 * warm + 0.1 * max(-warm, 0.0), 1.0 + 0.05 * warm, 1.0 - 0.2 * warm), vec3f(0.2));
  let la = shLum(a0);
  var R = max(mix(vec3f(la), a0, ${K_('sat')}), vec3f(0.0));

  // Sky and surroundings, read once a little outside the crown's own shade in the volume.
  let na = normalize(nc * vec3f(1.0, 0.7, 1.0) + vec3f(0.0, 0.5, 0.0));
  var A: vec4f;
  if (${on('ambient')}) { A = leafIrr(s.pos + nc * ${K_('out')}, na, close <= 0.0); } else { A = leafGuess(na); }
  let E = max(A.rgb, vec3f(0.0)) * ${K_('amb')};
  if (!${on('all')}) {
    let D0 = shU.light.rgb * R * (sun * sun * 0.4 / SH_PI); let I0 = E * R * ((0.3 + 1.6 * open) / SH_PI);
    treesShare = shLum(D0) / max(shLum(D0 + I0), 1e-4);
    return D0 + I0;
  }

  // Each leaf's own facing: the blade for single leaves, the painted tilt for sprays. It calms with distance.
  let lean = n - nc;
  var nl3 = normalize(nc + lean * (${K_('tilt')} * close));
  if (mode == 1u && close > 0.0) {
    let cr = cross(m.px, m.py); let l2 = dot(cr, cr);
    if (l2 > 1e-24) { var f = cr * inverseSqrt(l2); f = select(f, -f, dot(f, nc) < 0.0); nl3 = normalize(mix(nl3, f, 0.6 * close) + lean * 0.5); }
  }
  let g = select(nl3, -nl3, dot(nl3, V) < 0.0);
  // Undersides: those painted so, and blades seen from below.
  let painted = smoothstep(0.64, 0.74, s.rough) * leafy;
  let under = max(painted * 0.6, smoothstep(0.1, -0.7, g.y)) * ${K_('under')} * leafy * close;
  R = mix(R, mix(vec3f(shLum(R)), R, 0.7) * 1.25, under * (1.0 - painted));

  // Chlorophyll passes yellow-green and holds back blue.
  let hue = mix(a0 * vec3f(1.5, 1.2, 0.5), la * vec3f(1.3, 1.6, 0.2), ${K_('yellow')});
  let tk = ${K_('trans')} * 0.1 * f32((s.param >> 12u) & 15u) * leafy;
  let T = hue * tk;
  // Sky light through a leaf keeps more of its green.
  let Ts = a0 * vec3f(1.35, 1.15, 0.7) * tk;
  let W = min(R + T, vec3f(0.85));
  let gloss = (0.6 + 0.8 * f32((s.param >> 16u) & 15u) / 15.0) * leafy * (1.0 - 0.75 * max(under, painted * close));
  let ndv = max(dot(g, V), 0.05);
  let cvl = clamp(dot(V, L), -1.0, 1.0);
  let tex = mix(1.0, grain, 0.6 + 0.4 * close);

  // A caster far beyond the crown is a building or another tree; nearer ones are the crown's own clumps.
  let shadows = ${on('shadow')};
  // The side taps draw in toward the centre before they stop.
  let gaps = leafGap(s.pos, depth, select(0.0, 1.0 - smoothstep(${K_('far')} * 0.45, ${K_('far')} * 0.6, dist), shadows && high));
  let reach = rad * (1.0 + 1.3 * (1.0 - sun)) + 2.0;
  let q4 = vec3f(1.0 / 3.0);
  let outer = 1.0 - dot(smoothstep(vec3f(reach), vec3f(reach + 2.5), gaps), q4);
  var D = vec3f(0.0);
  if (outer > 0.0) {
    let s0 = max(sun, 1e-3);
    var lit = pow(s0, ${K_('sunK')} * (1.0 - ${K_('hot')} * saturate(cvl)));
    var thru = pow(s0, ${K_('thruK')});
    if (shadows && mode < 4u) {
      let g0 = max(gaps - 0.12, vec3f(0.0)); let soft = ${K_('soft')} + dist * 0.012;
      let k = ${K_('fine')} * (1.0 - smoothstep(60.0, 140.0, dist));
      lit = mix(lit, dot(exp(-g0 / soft), q4) * mix(0.4, 1.0, sqrt(s0)), k);
      thru = mix(thru, dot(exp(-g0 / (soft * 3.0)), q4) * mix(0.5, 1.0, sqrt(s0)), k * 0.6);
    }
    lit *= tex; thru *= mix(1.0, tex, 0.7);
    let nl = dot(g, L); let ncl = dot(nc, L);
    let ac = abs(cvl); let arc = (0.5 - 0.05 * ac) * sqrt(1.0 - ac);
    let stat = select(arc, 1.0 - arc, cvl > 0.0);
    let same = mix(smoothstep(-0.5, 0.5, mix(nl, ncl, 0.4)), stat, 0.35 + 0.5 * agg);
    let form = mix(1.0, 0.25 + (1.5 + 0.4 * away) * saturate(mix(nl, ncl, 0.5 + 0.5 * away) * 0.8 + 0.4), ${K_('form')});
    let dd = 1.25 + cvl;
    let phase = mix(1.0, min(0.75 / (dd * sqrt(dd)), 3.0), ${K_('fwd')} * (1.0 - 0.5 * smoothstep(50.0, 160.0, dist)));
    let refl = R * (same * ${K_('proj')} * 1.45 * form * lit);
    // Leaves square to the beam pass more of it.
    let face = mix(0.35 + 1.4 * abs(nl), 1.0, agg);
    // Thin, young leaves pass more than thick old ones.
    let thin = mix(clamp(0.4 + 0.6 * la / 0.09, 0.6, 1.5), 1.0, agg);
    // The glow stays on edges and thin foliage; light through thick foliage comes out dimmer and greener.
    let edge = smoothstep(0.12, 0.45, sky);
    let trans = mix(Ts * 0.8, T * 1.35, edge) * ((1.0 - same) * ${K_('proj')} * phase * thru * face * thin * (1.0 + 0.15 * away));
    // Sunlight diffused through the outer leaves glows in thin foliage at the rim.
    let rim = smoothstep(0.25, 0.65, sky);
    let glow = T * (${K_('glow')} * 0.25 * sqrt(s0) * rim * rim * (0.1 + 0.9 * saturate(0.3 - cvl)) * mix(0.6, 1.2, saturate(0.5 - nl)));
    let multi = W * W / (1.0 - W) * (${K_('multi')} * (0.1 + 0.5 * sqrt(s0)));
    D = (refl + trans + glow + multi) / SH_PI;
    // Hold bright sunlit foliage to a deeper green. Thin edges seen against the sun keep their glow.
    let hold = ${K_('deep')} * (1.0 - 0.4 * smoothstep(0.5, 0.95, -cvl) * rim);
    let dl = shLum(D);
    let held = D * vec3f(0.7, 0.95, 1.1);
    let eased = held + (vec3f(shLum(held)) * D / max(dl, 1e-6) - held) * (${K_('muteDeep')} * mute);
    D = mix(D, eased, hold) / (1.0 + hold * dl * 14.0) * (1.0 + 0.2 * hold);
    // Broad glint of the cuticle.
    let nh = saturate(dot(g, normalize(L + V))); let nh2 = nh * nh; let nh4 = nh2 * nh2;
    D += vec3f(0.014 * nh4 * nh4 * ${K_('spec')} * gloss * lit * (0.4 + 0.6 * close));
    D *= shU.light.rgb * outer;
    D = mix(D, vec3f(shLum(D)), ${K_('mute')} * mute);
  }

  // Sky light on the near face and through the far one.
  let rel = ${K_('relief')} * (0.4 + 0.6 * close);
  let kf = clamp(1.0 + rel * (dot(g, na) - 0.35), 0.45, 1.6) * (1.0 + 0.4 * nc.y);
  let kb = clamp(1.0 + rel * (-dot(g, na) - 0.1), 0.45, 1.6);
  let inner = W * W / (1.0 - W) * ((1.0 - open) * ${K_('fill')} * (0.3 + open));
  var I = E * (R * (open * kf * tex) + Ts * (open * kb * ${K_('back')} * tex) + inner) / SH_PI;
  I = mix(I, vec3f(shLum(I)), ${K_('muteSky')} * mute);
  // Sky mirrored by the cuticle, strongest at grazing angles outside the crown.
  let u = 1.0 - mix(ndv, max(ndv, 0.45), agg); let u2 = u * u;
  let up = saturate(reflect(-V, g).y * 1.2 + 0.4);
  let F = (0.03 + 0.12 * u2 * u2) * ${K_('sheen')} * gloss * open * sqrt(open) * mix(0.4, 1.2, up) * tex;
  I += mix(E, leafSky(vec3f(0.0, 1.0, 0.0)), saturate(A.a) * 0.7) * (F / SH_PI);

  treesShare = shLum(D) / max(shLum(D + I), 1e-4);
${tune ? `  let dbg = ${K_('dbg')};
  if (dbg > 0.5) {
    if (dbg < 1.5) { return D; } if (dbg < 2.5) { return I; } if (dbg < 3.5) { return vec3f(open) * 0.1; }
    if (dbg < 4.5) { return vec3f(sun) * 0.1; } if (dbg < 5.5) { return (g * 0.5 + 0.5) * 0.1; }
    return vec3f(1.0, 0.0, 1.0) * 0.5;
  }` : ''}
  return D + I;
}
`;

/** Vertex side: picks the baked sunlight for the way the tree is turned. */
export const leafVertex = (hue) => /* wgsl */`
fn leafAz(v: UVert, i: u32) -> f32 {
  if (i == 0u) { return v.col.b; } if (i == 1u) { return v.col.a; }
  return f32((v.extra >> ((i - 2u) * 4u)) & 15u) / 15.0;
}
fn leafSun(v: UVert, turn: f32) -> f32 {
  let az = fract((atan2(F.sun.z, F.sun.x) - turn) / 6.2831853 + 1.0) * 6.0;
  let i = min(u32(az), 5u);
  return max(mix(leafAz(v, i), leafAz(v, (i + 1u) % 6u), az - f32(i)), 0.03);
}
/** tone / 2, warmth, sqrt of sunlight, sky seen. */
fn leafBaked(v: UVert, given: f32) -> vec4f {
  var sun = given;
  if (sun < 0.0) { let w = v.pos.xz - v.origin.xz; let l = v.local.xz; sun = leafSun(v, atan2(l.x * w.y - l.y * w.x, dot(l, w))); }
  let h1 = treesHash(v.origin.xz + 17.0) - 0.5; let h2 = treesHash(v.origin.zx + 5.0) - 0.5;
  let q = v.local * 0.8 + h1 * 20.0;
  let limb = sin(q.x + sin(q.y * 1.3) * 1.5) * sin(q.z * 0.8 + q.y * 0.6);
  // Young leaves outside the crown run yellower.
  // Trees far off differ more from one another, where single leaves no longer show.
  let away = smoothstep(30.0, 120.0, distance(v.origin, F.eye.xyz));
  let hue = clamp((h1 * (1.4 + 0.6 * away) + limb * 0.5 + (v.col.g - 0.4) * 0.8) * ${hue}, -0.95, 0.95);
  return vec4f(max(v.col.r * (1.0 + h2 * (0.3 + 0.3 * away) * ${hue}), 0.05), 0.5 + 0.5 * hue, sun, max(v.col.g, 0.06));
}
`;
