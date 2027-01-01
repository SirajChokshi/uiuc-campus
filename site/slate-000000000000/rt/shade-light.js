// Per-fragment lighting: contact-hardening sun shadows, three.js's PBR response, baked sky visibility and bounce,
// the game's daylight rebalance, foliage and aerial perspective.
import { K } from './shade-calib.js';
import { CSM, NC } from './shade-csm.js';
import { COMMON, TAG } from './shade-common.js';
import { FACADE } from './shade-facade.js';
import { ENV_MIPS } from './shade-env.js';
import { fl, v3 } from './shade-gpu.js';

const GOLD = 2.399963;
const disc = (n, turn = 0) => Array.from({ length: n }, (_, i) => { const r = Math.sqrt((i + 0.5) / n), a = i * GOLD + turn; return [r * Math.cos(a), r * Math.sin(a)]; });
const arr = (name, p) => `const ${name} = array<vec2f, ${p.length}>(${p.map(([x, y]) => `vec2f(${fl(x)}, ${fl(y)})`).join(', ')});`;
const GATE = [[0, 0], [0.3, 0.08], [-0.3, -0.08], ...Array.from({ length: CSM.gate }, (_, i) => { const a = (i / CSM.gate) * 2 * Math.PI + 1.2; return [0.88 * Math.cos(a), 0.88 * Math.sin(a)]; })];
const SEARCH = [[0, 0], ...disc(CSM.search - 1, 0.7)];
const SMALL = disc(4, 0.4).map(([x, y]) => [x * 1.2, y * 1.2]);
const REACH = CSM.taps * 0.75, N1 = Math.round(CSM.taps * 1.33), N0 = Math.round(CSM.taps * 0.67);

/** Shadow lookups over `shU`, `shCsm` and `shCmp`. */
export const SHADOW_COMMON = /* wgsl */`
fn shCascade(depth: f32) -> i32 {
  var c = ${NC};
  ${CSM.splits.map((_, i) => NC - 1 - i).map((i) => `if (depth < shU.csm[${i * 4 + 3}].x) { c = ${i}; }`).join(' ')}
  return c;
}
/** One tap, for screen passes. */
fn shVis(p: vec3f, depth: f32) -> f32 {
  if (shU.light.w < 0.5) { return 1.0; }
  let c = shCascade(depth);
  if (c >= ${NC}) { return 1.0; }
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let q = p - C.xyz * D.z * 2.0;
  return textureSampleCompareLevel(shCsm, shCmp, vec2f(dot(A.xyz, q) + A.w, dot(B.xyz, q) + B.w), c, (dot(C.xyz, q) + C.w) / D.w);
}
fn shGiAt(t: i32, st: vec2f) -> vec4f {
  let e = 0.5 / shU.giSize.xy;
  return textureSampleLevel(shGi, shLin, clamp(st, e, 1.0 - e), t, 0.0);
}
fn shGiFade(xz: vec2f, st: vec2f) -> f32 {
  if (shU.giSize.z < 0.5) { return 0.0; }
  let edge = min(min(st.x, 1.0 - st.x) / shU.gi.z, min(st.y, 1.0 - st.y) / shU.gi.w);
  return (1.0 - smoothstep(105.0, 160.0, length(xz - shU.eye.xz))) * smoothstep(0.0, 12.0, edge);
}
fn shFall(t: f32, m: vec2f) -> vec2f { let a = (1.0 - t) * m; return a / max(a + t * (1.0 - m), vec2f(1e-3)); }
fn shPath(h: f32, dh: f32, len: f32, H: f32) -> f32 {
  let a = max(h, 0.0); let k = clamp((max(h + dh, 0.0) - a) / H, -20.0, 40.0);
  return len * exp(-a / H) * select(1.0, (1.0 - exp(-k)) / k, abs(k) > 1e-3);
}
/** Share of light that crosses the air between the eye and a point v away. */
fn shThrough(v: vec3f, dist: f32) -> f32 {
  let len = dist * dist / (dist + ${fl(K.air.onset)}); let up = shU.eye.y - shU.sun.w;
  return exp(-(${fl(K.air.ext)} * shPath(up, v.y, len, ${fl(K.air.height)}) + ${fl(K.air.low)} * shPath(up, v.y, len, ${fl(K.air.lowHeight)})));
}
`;

const SHADOW = /* wgsl */`
${arr('SH_GATE', GATE)}
${arr('SH_SEARCH', SEARCH)}
${arr('SH_SMALL', SMALL)}
const SH_ANGLE = ${fl(CSM.angle)};
struct ShR { st: vec2f, z: f32, g: vec2f, inv: f32, c: i32 };
fn shTap(r: ShR, o: vec2f) -> f32 { return textureSampleCompareLevel(shCsm, shCmp, r.st + o, r.c, (r.z + dot(r.g, o)) * r.inv); }
fn shSmall(r: ShR, k: f32) -> f32 {
  return (shTap(r, SH_SMALL[0] * k) + shTap(r, SH_SMALL[1] * k) + shTap(r, SH_SMALL[2] * k) + shTap(r, SH_SMALL[3] * k)) * 0.25;
}

fn shShadow(pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, leaf: bool) -> f32 {
  if (shU.light.w < 0.5) { return 1.0; }
  let first = shCascade(depth);
  if (first >= ${NC}) { return 1.0; }
  let size = f32(textureDimensions(shCsm).x);
  let head = shU.csm[first * 4 + 3];
  let blend = smoothstep(head.y, head.x, depth);
  let last = first == ${NC - 1};
  let count = select(1, 2, blend > 0.0 && !last);
  let pixel = depth * shU.eye.w * 0.5;
  let grain = shIgn(px) - 0.5;
  var sum = select(0.0, blend, last);
  for (var k = 0; k < count; k++) {
    let c = first + k;
    let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
    let texel = D.z; let uvM = 1.0 / (size * texel); let next = shU.csm[min(c + 1, ${NC - 1}) * 4 + 3].z;
    var r: ShR; r.c = c; r.inv = 1.0 / D.w;
    var s = 1.0;
    if (leaf) {
      let p = pos - C.xyz * (texel * 1.2 + 0.12);
      r.st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w); r.z = dot(C.xyz, p) + C.w; r.g = vec2f(0.0);
      var lo = texel * 2.4;
      if (k == 0) { lo = mix(lo, max(lo, next * 2.04), smoothstep(D.y * 0.65, D.y, depth)); }
      lo = max(max(lo, min(pixel, texel * 3.0)), min(0.035, texel * 5.0));
      let q = clamp(SH_ANGLE * 6.0, lo, max(lo, texel * 4.0)) * uvM;
      s = (shTap(r, vec2f(0.66, -0.27) * q) + shTap(r, vec2f(-0.66, 0.27) * q) + shTap(r, vec2f(0.27, 0.66) * q) + shTap(r, vec2f(-0.27, -0.66) * q)) * 0.25;
    } else {
      let ndl = -dot(nrm, C.xyz);
      let f = nrm * select(1.0, -1.0, ndl < 0.0);
      let slope = sqrt(saturate(1.0 - ndl * ndl));
      let p = pos - C.xyz * (texel * 0.3) + f * (texel * (slope + 0.3) * 0.6);
      r.g = clamp(vec2f(dot(A.xyz, f), dot(B.xyz, f)) / uvM / max(abs(ndl), 0.02), vec2f(-6.0), vec2f(6.0)) * (texel * size);
      r.st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w); r.z = dot(C.xyz, p) + C.w;
      let least = texel * ${fl(1.05 * 0.75)};
      let ahead = select(max(least, next * ${fl(1.05 * 0.85 * 0.45)}), least, k == 0 && last);
      let lo = max(mix(least, ahead, smoothstep(D.y * 0.85, D.y, depth)), min(pixel, texel * 3.0));
      if (c < ${CSM.soft}) {
        let hi = max(lo, min(texel * select(${fl(REACH * 0.7)}, ${fl(REACH)}, c == 0), SH_ANGLE * 45.0));
        let su = hi * uvM; let gu = max(su, 3.0 / size);
        var gate = 0.0;
        for (var i = 0; i < ${GATE.length}; i++) { gate += shTap(r, SH_GATE[i] * gu); }
        gate /= ${fl(GATE.length)};
        s = step(0.5, gate);
        if (gate > 0.001 && gate < 0.999) {
          var acc = vec2f(0.0); let margin = 1.0 / (texel * 1.5 + 0.01);
          for (var i = 0; i < ${SEARCH.length}; i++) {
            let o = SH_SEARCH[i] * su * 1.1;
            let tc = clamp(vec2i((r.st + o) * size), vec2i(0), vec2i(i32(size) - 1));
            let gap = min(r.z + dot(r.g, o) - textureLoad(shCsm, tc, c, 0) * D.w, 100.0);
            let w = saturate(gap * margin);
            acc += vec2f(gap * w, w);
          }
          let rt = clamp(acc.x / max(acc.y, 0.05) * SH_ANGLE, lo, hi) / texel;
          if (rt < 1.9) { s = shSmall(r, rt / size); }
          else {
            let n = select(${N0}, ${N1}, rt > 4.0); let invN = 1.0 / f32(n);
            let turn = grain * saturate((rt - 3.0) * 0.25) * 1.6 + 0.3;
            var dir = vec2f(cos(turn), sin(turn)); let ru = rt * 1.1 / size; var tot = 0.0;
            for (var i = 0; i < n; i++) {
              let u = (f32(i) + 0.5) * invN;
              tot += shTap(r, dir * sqrt(u) * ru) * (1.0 - 0.6 * u);
              dir = vec2f(dir.x * ${fl(Math.cos(GOLD))} - dir.y * ${fl(Math.sin(GOLD))}, dir.x * ${fl(Math.sin(GOLD))} + dir.y * ${fl(Math.cos(GOLD))});
            }
            s = tot * invN / 0.7;
          }
        }
      } else { s = shSmall(r, clamp(SH_ANGLE * 20.0, lo, max(lo, texel * 1.8)) * uvM); }
    }
    sum += s * select(blend, 1.0 - blend, k == 0);
  }
  return sum;
}
`;

const G = K.gi;
const LIGHT = /* wgsl */`
fn shIrr(n: vec3f) -> vec3f {
  let r = shU.sh[0].rgb + shU.sh[1].rgb * n.y + shU.sh[2].rgb * n.z + shU.sh[3].rgb * n.x
    + shU.sh[4].rgb * (n.x * n.y) + shU.sh[5].rgb * (n.y * n.z) + shU.sh[6].rgb * (3.0 * n.z * n.z - 1.0)
    + shU.sh[7].rgb * (n.x * n.z) + shU.sh[8].rgb * (n.x * n.x - n.y * n.y);
  return max(r, vec3f(0.0)) * SH_PI;
}
fn shCap(a: vec3f) -> vec3f { let l = shLum(a) / ${fl(G.cap)}; return a * inverseSqrt(l * l + 1.0); }
fn shStreetFill(l: vec3f, hide: f32) -> vec3f { return mix(l, vec3f(shLum(l)), 0.3) * (1.05 + 0.4 * hide); }
fn shKept(irr: vec3f, hide: f32) -> vec3f { return irr * (${v3(G.dim)} * hide + 1.0) + ${v3(G.grey)} * (shLum(irr) * hide); }

struct ShAmb { irr: vec3f, hide: f32 };
/** Sky light hidden by the blocks around, bounce from sunlit ground and walls, and the daylight rebalance. */
fn shAmbient(p: vec3f, n: vec3f, irr: vec3f, alb: vec3f, ease: f32, mover: bool) -> ShAmb {
  let az = normalize(shU.sun.xz + vec2f(1e-5, 0.0));
  let axis = vec2f(az.x * ${fl(Math.cos(1.15))} - az.y * ${fl(Math.sin(1.15))}, az.x * ${fl(Math.sin(1.15))} + az.y * ${fl(Math.cos(1.15))});
  var gain = vec3f(1.5 - 0.5 * n.y) + ${v3(G.lean)} * dot(n.xz, axis);
  let xz = p.xz + n.xz * 1.2;
  let st = (xz - shU.gi.xy) * shU.gi.zw;
  let fade = shGiFade(xz, st);
  if (fade <= 0.0) {
    if (mover) { return ShAmb(irr * mix(vec3f(1.0), gain, 0.3) * 0.88, 0.0); }
    if (ease < 1.0) { return ShAmb(irr * mix(vec3f(1.0), gain, ease), 0.0); }
    let l = irr * gain;
    let light = mix(l, shStreetFill(l, 0.0), saturate(n.y) * (1.0 - saturate(dot(n.xz, n.xz))));
    return ShAmb(mix(light, vec3f(shLum(light)), saturate(dot(n.xz, n.xz)) * 0.5), 0.0);
  }
  if (n.y > 0.99 && ease >= 1.0) {
    let f = shGiAt(4, st);
    if (p.y <= f.y) {
      let hide = min(f.x, 0.95) * fade;
      return ShAmb(shStreetFill(shKept(irr, hide) * gain, hide) + shCap(${v3(G.floors)} * f.z * fade), hide);
    }
  }
  let s = shGiAt(0, st); let r = shGiAt(1, st);
  let climb = p.y - r.x; let flat_ = saturate(dot(n.xz, n.xz));
  let ks = shFall(saturate(climb / max(r.y, 1.0)), r.zw).y;
  let hidden = min(s.x * (1.0 - flat_) * shFall(saturate(climb / max(r.y, 1.0)), r.zw).x + max(s.y * flat_ + dot(s.zw, n.xz), 0.0) * ks, 0.95) * fade;
  let hide = hidden * (1.0 - flat_ * 0.2) * select(1.0, 0.6, ease < 1.0);
  let below = (0.5 - n.y * 0.5) * fade * (1.0 - smoothstep(12.0, 40.0, climb));
  let sky = shKept(max(irr - ${v3(G.owed)} * below, irr * 0.3), hide);
  let at = st + n.xz * shU.gi.zw;
  let v = mix(shGiAt(2, at), shGiAt(3, at), saturate((climb - 0.2) / 8.0));
  let around = dot(v, vec4f(0.25)) * (saturate(-n.y) * 1.6 + saturate(n.y) * s.x * 0.5);
  let e = select(v.y, v.x, n.x >= 0.0) * n.x * n.x + select(v.w, v.z, n.z >= 0.0) * n.z * n.z + around;
  let shaped = e * clamp(pow(e / 0.04 + 0.05, 0.4), 0.3, 2.5);
  let more = ${v3(G.glow)} * (shaped * fade * (1.0 - 0.7 * smoothstep(9.0, 39.0, climb)));
  gain *= clamp(1.0 - dot(s.zw, n.xz) * ks * fade * 0.5, 0.6, 1.4);
  if (mover) { return ShAmb((sky * mix(vec3f(1.0), gain, 0.3) + shCap(more * 0.2)) * 0.88, hide); }
  if (ease < 1.0) { return ShAmb(sky * mix(vec3f(1.0), gain, ease) + shCap(more * ease), hide); }
  let lift = clamp(pow(0.2 / max(shLum(alb), 0.04), flat_ * 0.35), 0.85, 1.5);
  let red = saturate(((alb.x - alb.y) / max(alb.x, 0.02) - 0.15) * 2.5) * flat_;
  let steady = mix(vec3f(1.0), vec3f(0.87, 1.04, 1.0), red) * lift;
  let sunk = 1.0 - (1.0 - smoothstep(0.0, 5.0, climb)) * flat_ * fade * 0.3;
  let lit = sky * gain * sunk;
  let light = mix(lit, shStreetFill(lit, hide), saturate(n.y) * (1.0 - flat_));
  return ShAmb(mix(light, vec3f(shLum(light)), flat_ * 0.5) * steady + shCap(more * steady), hide);
}

fn shGreen(c: vec3f) -> f32 { let g = 1.0 / max(c.g, 0.004); return smoothstep(-0.1, 0.12, (c.g - c.r) * g) * smoothstep(0.12, 0.4, (c.g - c.b) * g); }
fn shDrift(p: vec2f, f: f32) -> f32 {
  let q = p * f;
  return sin(q.x + sin(q.y * 0.71 + 1.3) * 1.6) * 0.55 + sin(q.y * 1.23 - q.x * 0.37 + sin(q.x * 0.53 + 4.1) * 1.4) * 0.45;
}
/** Natural greens by day (features/dayfoliage): gain per channel. */
// kind: 0 lawn, 1 crown, 2 plant.
fn shGreens(D: vec3f, I: vec3f, alb: vec3f, p: vec3f, dist: f32, w: f32, kind: u32) -> vec3f {
  let total = D + I; let all_ = max(shLum(total), 1e-5); let key = shLum(D);
  let share = saturate(key / all_ * 1.25);
  var sunT = vec3f(0.3, 1.0, 0.76); var shadeT = vec3f(0.27, 1.0, 1.0); var spread = vec3f(0.26, 0.14, 0.06); var hold = vec3f(0.2, 7.1429, 0.3); var dim = vec3f(0.02, 0.0, 0.0);
  var v: vec3f; var far = smoothstep(8.0, 60.0, dist); var inner = 0.0;
  if (kind == 0u) {
    let fine = shDrift(p.zx + 17.0, 0.55); let broad = shDrift(p.xz, 0.16); let other = shDrift(p.xz + 40.0, 0.23);
    v = vec3f(broad * 0.7 + fine * 0.5, other * 0.6 + fine * 0.6 - broad * 0.3, -other);
  } else {
    far = smoothstep(40.0, 160.0, dist);
    if (kind == 1u) {
      sunT = vec3f(0.26, 1.0, 0.86); shadeT = vec3f(0.18, 1.0, 1.05); spread = vec3f(0.32, 0.14, 0.08); hold = vec3f(0.15, 10.0, 0.2); dim = vec3f(0.24, 0.3, 0.6);
      v = vec3f(shDrift(p.xz, 0.3), shDrift(p.zx + 9.0, 0.27), shDrift(p.xz + 31.0, 0.21));
      let a = sin(dot(p, vec3f(1.3, 0.9, 0.7)) + sin(p.y * 1.1 + p.z * 0.8) * 1.5); let c = sin(dot(p, vec3f(-0.8, 1.2, 1.5)) + sin(p.x * 0.9) * 1.5);
      inner = (a + c) * 0.6 * 0.2 * (1.0 - smoothstep(50.0, 110.0, dist));
    } else {
      sunT = vec3f(0.28, 1.0, 0.84); shadeT = vec3f(0.25, 1.0, 1.04); spread = vec3f(0.25, 0.1, 0.08); hold = vec3f(0.15, 7.1429, 0.3); dim = vec3f(0.1, 0.25, 0.3);
      v = vec3f(shDrift(p.xz, 0.3));
    }
  }
  let t = mix(shadeT, sunT, share);
  let cool = smoothstep(0.4, 0.55, alb.b / max(alb.g, 0.004)) * dim.z;
  let warm = (t.x + v.x * spread.x + inner) * (1.0 - cool);
  var gain = t.z * (1.0 + (v.y * spread.y + inner * 0.5) * (share * 0.6 + 0.4)) * (1.0 - far * hold.x * share);
  if (dim.y > 0.0) { let reach = all_ * 3.457 / sqrt(max(shLum(alb), 0.03) * 10.0); gain *= min(pow(max(dim.x / max(reach, 1e-4), 1.0), dim.y), 2.2); }
  gain *= pow(max(key * 1.0721 * hold.y, 1.0), -hold.z);
  let q = total / all_;
  let gap = max(q.g - q.r, 0.0); let even = min(max(q.g - q.b, 0.0) * 0.55, gap * 1.6);
  var o = vec3f(max(q.r + mix(gap, even, 0.5) * warm, 0.0), q.g, q.b);
  o /= shLum(o);
  let vivid = smoothstep(0.55, 0.95, (o.g - o.b) / max(o.g, 1e-3));
  let res = max(mix(vec3f(1.0), o, max(t.y + v.z * spread.z - vivid * 0.04, 0.0)), vec3f(0.0)) * all_ * gain;
  return mix(total, res, w) / max(total, vec3f(1e-6));
}

struct ShOut { col: vec3f, tag: u32 };
fn shMatte(kind: u32, sun: f32) -> u32 { return u32(saturate(sun) * 63.0 + 0.5) | (kind << 6u); }
fn shAir(col: vec3f, v: vec3f, dist: f32, tr: f32) -> vec3f {
  let d = v / max(dist, 1e-4);
  let az = atan2(d.z, d.x + 1e-6) / 6.2831853 + 0.5; let el = sqrt(asin(saturate(d.y)) / 1.5707963);
  let c = textureSampleLevel(shAirT, shWrap, vec2f(az, el * (23.0 / 24.0) + 0.5 / 24.0), 0.0);
  return col * tr + mix(c.rgb, vec3f(shLum(c.rgb)), c.a * (1.0 - smoothstep(120.0, 1600.0, dist))) * (1.0 - tr);
}

/** Foliage kind: param 1 crown, 2 plant, 3 grass, 4 impostor. Without one, the roughness the vegetation baker gives each. */
fn shLeafKind(s: Surf) -> u32 {
  let k = s.param & 255u;
  if (k != 0u) { return k; }
  let r = s.rough;
  if (r > 0.995 && s.ao > 0.995 && s.n.y > 0.99) { return 3u; }
  if (abs(r - 0.9) < 0.005) { return 4u; }
  if (abs(r - 0.62) < 0.005) { return 1u; }
  return 2u;
}

/** Crowns (nature/realism/trees-light.ts) and plants (planting-shading.ts). Openness is 0.8 x vertex occlusion. */
fn shLeaves(s: Surf, n: vec3f, V: vec3f, dist: f32, depth: f32, px: vec2f, kind: u32) -> vec3f {
  let L = shU.sun.xyz; let alb = max(s.albedo, vec3f(0.0)); let l0 = max(shLum(alb), 1e-3);
  let raw = clamp(s.ao * 0.8, 0.2, 1.0);
  let g = shGreen(alb);
  let nl = dot(n, L); let back = saturate(-dot(V, L));
  // No crown centre is known per fragment: take the normal for the way out of the crown and openness for depth in it.
  let o = n * mix(0.45, 0.95, saturate((raw - 0.2) / 0.6));
  let b = dot(o, L); let oo = dot(o, o);
  let path = max(sqrt(max(b * b - oo + 1.0, 0.0)) - b, 0.0);
  let rim = (1.0 - abs(dot(n, V))) * smoothstep(0.2, 1.1, oo);
  let amb = max(shAmbient(s.pos, n, shIrr(n), alb, 0.35, false).irr, vec3f(0.0));
  var D: vec3f; var I: vec3f; var col = alb;
  if (kind == 2u) {
    let pass_ = exp(-path * 1.5);
    let E = shU.light.rgb * shShadow(s.pos + L * 0.45, n, depth, px, true);
    let hue = mix(alb, alb * alb / max(max(alb.r, alb.g), max(alb.b, 0.02)), 0.5) * 1.4;
    let wrap = max((nl + 0.8) / 1.8 - max(nl, 0.0), 0.0) * 0.6;
    let thr = (max(0.5 - nl, 0.0) * 0.22 + back * back * back * (rim * 0.7 + 0.25)) * (pass_ * 0.7 + 0.15);
    D = E / SH_PI * ((alb * wrap + hue * thr) * (pass_ * 0.5 + 0.5) + alb * saturate(nl) * (pass_ * 0.6 + 0.4));
    let ao = mix(0.6, 1.0, raw);
    I = amb * alb / SH_PI * ((1.0 - ao) * max(alb - 0.08, vec3f(0.0)) * 1.6 + 1.0) * ao * 0.97;
  } else {
    let far = kind == 4u;
    let open = select(pow(saturate((raw - 0.12) * 1.16), 0.93), 0.55, far);
    let pass_ = saturate(exp(-path * select(0.8, 1.0, far)));
    // Look sunward out of the crown's own shade, which pass_ already accounts for.
    let lift = path * 3.0 * (smoothstep(-0.1, 0.5, back) * 0.9 + 0.3) + 0.65;
    let E = shU.light.rgb * shShadow(s.pos + L * lift, n, depth, px, true);
    let even = alb * vec3f(0.976, 1.006, 1.006);
    col = mix(alb, max(mix(vec3f(l0), even, 0.87), vec3f(0.0)), g) * mix(1.0, clamp(pow(clamp(l0, 0.09, 0.11) / l0, 0.5), 0.7, 1.4), g);
    let side = saturate(dot(n, normalize(L * vec3f(1.0, 0.7, 1.0))) * 0.8 + 0.6);
    let reach = mix(0.25, 1.0, saturate(pass_ * 1.25)) * mix(0.28, 1.35, saturate(open * 1.2));
    let through = mix(0.15, 1.0, pass_) * (open * 0.5 + 0.55) * (rim * 0.8 + 0.6) * select(raw * 0.6 + 0.5, 0.85, far);
    let shape = mix(0.3, 1.15, open) * (n.y * 0.4 + 1.0);
    let sunny = vec3f(0.976, 1.0055, 0.397);
    let fill = sunny * (0.90877 * 1.25 * mix(0.55, 1.5, side) * mix(0.25, 1.6, open) * (saturate(-n.y) * 0.3 + 1.0));
    let b2 = back * back;
    let t = (saturate(0.4 - nl * 0.6) * 0.3 + b2 * b2 * 1.2) * through;
    let sum = vec3f(1.05, 1.0, 0.7) * t + sunny * (saturate((nl + 0.5) / 1.5) * reach * 0.17) + vec3f(1.08, 0.97, 1.35) * (saturate((nl + 0.05) / 1.05) * reach * 0.38);
    D = E * col * sum / SH_PI;
    let li = shLum(amb);
    I = col / SH_PI * (mix(vec3f(li), amb, 0.35) * vec3f(0.98, 1.01, 0.84) * (0.65 / (li * 0.68774 + 1.0) * shape) + fill);
  }
  var c = D + I;
  if (g > 0.001) { c *= shGreens(D, I, col, s.pos, dist, g, select(1u, 2u, kind == 2u)); }
  return c;
}

/** Stand-in for the ring of buildings cars mirror (vehicles/mirror.ts): the street panorama wrapped around. */
fn shAround(sky: vec3f, r: vec3f, rough: f32, key: f32, hide: f32) -> vec3f {
  let gloss = 1.0 - smoothstep(0.12, 0.5, rough);
  if (gloss <= 0.0) { return sky; }
  let run = max(length(r.xz), 1e-3); let d = r.xz / run;
  let t = shStreet(atan2(d.y, d.x) / 6.2831853 * 256.0, 1.2 + r.y / run * 22.0, 1.0 + hide, 3.0 + rough * 4.0);
  let lit = shU.amb.rgb * 1.3 + shU.light.rgb * (max(-dot(d, normalize(shU.sun.xz + vec2f(1e-5, 0.0))), 0.0) * 0.25 + 0.05);
  let seen = t.rgb / max(t.a, 0.02) * lit;
  let o = mix(sky, mix(vec3f(shLum(seen)), seen, 0.35), t.a * gloss * 0.7);
  return o * mix(1.0, mix(0.45, 1.0, key), (1.0 - smoothstep(-0.2, 0.02, r.y)) * gloss);
}

fn shEval(s: Surf, px: vec2f) -> ShOut {
  let fam = s.family & 255u;
  let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = -rel / max(dist, 1e-4);
  let depth = -(shU.view * vec4f(s.pos, 1.0)).z;
  let tr = shThrough(rel, dist);
  var n = normalize(s.n);
  let alb = max(s.albedo, vec3f(0.0));
  if (max(alb.r, max(alb.g, alb.b)) <= 0.0 && max(s.emis.r, max(s.emis.g, s.emis.b)) > 0.0) {
    return ShOut(shAir(s.emis, rel, dist, tr), shMatte(SH_UNLIT, 0.0));
  }
  var blades = false;
  if (fam == 3u) {
    let kind = shLeafKind(s);
    if (kind != 3u) { return ShOut(shAir(shLeaves(s, n, V, dist, depth, px, kind) + s.emis, rel, dist, tr), shMatte(SH_LEAF, 0.0)); }
    blades = true; n = vec3f(0.0, 1.0, 0.0);
  }

  let L = shU.sun.xyz;
  let geo = select(n, shGeo, shHasGeo);
  let at = select(s.pos, s.pos + vec3f(0.0, 0.2, 0.0), blades);
  let rough = clamp(s.rough, 0.045, 1.0); let metal = saturate(s.metal); let ao = saturate(s.ao);
  let ndv = saturate(dot(n, V)); let nl = saturate(dot(n, L));
  // Ground class in the low byte of param: 1 grass, 7 water; 0 leaves it to the colour.
  let cls = select(0u, s.param & 255u, fam == 2u);
  var turf = 0.0;
  if (blades) { turf = max(shGreen(alb), 0.5); } else if (fam == 2u && cls <= 1u) { turf = shGreen(alb) * select(smoothstep(0.5, 0.7, rough), 1.0, cls == 1u); }
  let f0d = vec3f(select(mix(0.04, 0.02, turf), 0.02, cls == 7u));
  let f0 = mix(f0d, alb, metal); let diff = alb * (1.0 - metal);
  let dfg = textureSampleLevel(shDfgT, shLin, vec2f(rough, ndv), 0.0).rg;

  var dd = vec3f(0.0); var ds = vec3f(0.0); var E = vec3f(0.0);
  if (nl > 0.0) {
    let vis = shLit * shShadow(at, geo, depth, px, false);
    E = shU.light.rgb * (nl * vis);
    let H = normalize(L + V); let vh = saturate(dot(V, H)); let nh = saturate(dot(n, H));
    let fr = exp2((-5.55473 * vh - 6.98316) * vh);
    let a2 = rough * rough * rough * rough;
    let gv = nl * sqrt(a2 + (1.0 - a2) * ndv * ndv); let gl = ndv * sqrt(a2 + (1.0 - a2) * nl * nl);
    let q = nh * nh * (a2 - 1.0) + 1.0;
    let spec = (f0 * (1.0 - fr) + fr) * (0.5 / max(gv + gl, 1e-6)) * (a2 / (SH_PI * q * q));
    dd = E * diff / SH_PI * (1.0 - (f0d * (1.0 - fr) + fr));
    ds = E * spec * (f0 * (1.0 / (dfg.x + dfg.y) - 1.0) + 1.0);
    if (turf > 0.0) {
      let d = rel.xz; let az = dot(d / max(length(d), 2.0), normalize(L.xz + vec2f(1e-5, 0.0)));
      let f = saturate(az);
      dd += dd * (vec3f(1.25, 1.1, 0.55) * (f * f * f * 0.3311) + saturate(-az) * 0.22 - 0.0495) * turf * select(0.8, 1.0, blades);
    }
  }
  // Families 6 (people and vehicles) and 7 (clear-coated car paint) are for an actor system to set.
  let amb = shAmbient(s.pos, n, shIrr(n), diff, 1.0, fam >= 6u);
  let r2 = rough * rough;
  let R = normalize(mix(reflect(-V, n), n, r2 * r2));
  var rad = textureSampleLevel(shEnv, shLin, R, rough * ${fl(ENV_MIPS - 1)}).rgb * (1.0 - amb.hide * 0.6);
  let key = saturate(E.g * 2.0);
  if (fam >= 6u) { rad = shAround(rad, R, rough, key, amb.hide); }
  let Fd = shDfg(f0d, dfg); let Fm = mix(Fd, shDfg(alb, dfg), metal);
  var id = amb.irr * shBounce(ao, diff) * diff / SH_PI * (1.0 - Fd);
  var w = Fm * shBounce(shSpecOcc(ndv, ao, rough), f0);
  var is = rad * w; var lobe = rough;
  if (turf > 0.001) { let g = shGreens(dd, id, alb, s.pos, dist, turf, 0u); dd *= g; id *= g; }
  if (fam == 7u) {
    // Clear lacquer over car paint (vehicles/coating.ts, climb/bold/lacquer.ts).
    let fc = 0.04 + 0.96 * exp2((-5.55473 * ndv - 6.98316) * ndv); let keep = 1.0 - fc;
    let H = normalize(L + V); let nh = saturate(dot(n, H)); let a2 = 0.00002; let q = nh * nh * (a2 - 1.0) + 1.0;
    let vh = saturate(dot(V, H)); let fh = 0.04 + 0.96 * exp2((-5.55473 * vh - 6.98316) * vh);
    let Rc = reflect(-V, n);
    let coat = shAround(textureSampleLevel(shEnv, shLin, Rc, 0.3).rgb * (1.0 - amb.hide * 0.6), Rc, 0.05, key, amb.hide);
    let up = smoothstep(-0.03, 0.06, Rc.y);
    let band = smoothstep(0.0, 0.08, Rc.y) * (1.0 - smoothstep(0.12, 0.45, Rc.y));
    let gain = mix(1.6, 1.2, (1.0 - ndv) * (1.0 - ndv)) * (mix(0.5, 1.1, up) + band * 0.2);
    let cw = fc * gain * shSpecOcc(ndv, ao, 0.05);
    dd *= keep; id *= keep;
    ds = ds * keep + E * min(fh * 0.25 * a2 / (SH_PI * q * q) / max(vh * vh, 0.1), 20.0);
    let base = keep * mix(0.7, 1.2, up);
    is = is * base + coat * cw;
    w = w * base + fc * gain * ao; lobe = mix(rough, 0.05, 0.75);
  }
  let col = dd + ds + id + is + s.emis;
  let share = shLum(dd) / max(shLum(col), 1e-4);
  var tag = shMatte(select(SH_SOLID, SH_TURF, turf > 0.5), share);
  if (lobe < 0.64 && shU.misc.w > 0.5 && depth < 240.0 && fam != 5u) {
    let k = shLum(w) * (1.0 - smoothstep(0.48, 0.64, lobe)) * (1.0 - smoothstep(156.0, 240.0, depth)) * tr;
    let q = u32(sqrt(saturate(k)) * 15.0 + 0.5);
    if (q > 0u) { tag = 512u | u32(saturate((lobe - 0.05) / 0.57) * 7.0 + 0.5) | (q << 3u) | (u32(saturate(share) * 3.0 + 0.5) << 7u); }
  }
  return ShOut(shAir(col, rel, dist, tr), tag);
}
`;

const ONCE = /* wgsl */`
fn light(s: Surf, px: vec2f) -> vec3f {
  let o = shEval(s, px);
  if (shU.amb.w > 0.5) { return shTag(o.col, px, o.tag); }
  return o.col;
}`;
// Each repeat sees a slightly moved input that depends on the last result, so no compiler can merge them.
const MANY = /* wgsl */`
fn light(s: Surf, px: vec2f) -> vec3f {
  var o = ShOut(vec3f(0.0), 0u); var acc = vec3f(0.0); var t = s;
  let n = max(i32(shU.misc.x), 1);
  for (var i = 0; i < n; i++) {
    o = shEval(t, px);
    acc += o.col;
    t.n = normalize(s.n + (fract(o.col * 7.31) - 0.5) * 0.004);
    t.pos = s.pos + (fract(o.col.gbr * 3.17) - 0.5) * 0.002;
  }
  let c = acc / f32(n);
  if (shU.amb.w > 0.5) { return shTag(c, px, o.tag); }
  return c;
}`;

export const BINDINGS = [
  ['shU', 'var<uniform> shU: ShU', { buffer: {} }],
  ['shCsm', 'var shCsm: texture_depth_2d_array', { texture: { sampleType: 'depth', viewDimension: '2d-array' } }],
  ['shCmp', 'var shCmp: sampler_comparison', { sampler: { type: 'comparison' } }],
  ['shLin', 'var shLin: sampler', { sampler: {} }],
  ['shRep', 'var shRep: sampler', { sampler: {} }],
  ['shWrap', 'var shWrap: sampler', { sampler: {} }],
  ['shEnv', 'var shEnv: texture_cube<f32>', { texture: { viewDimension: 'cube' } }],
  ['shDfgT', 'var shDfgT: texture_2d<f32>', { texture: {} }],
  ['shGi', 'var shGi: texture_2d_array<f32>', { texture: { viewDimension: '2d-array' } }],
  ['shAirT', 'var shAirT: texture_2d<f32>', { texture: {} }],
  ['shNoiseT', 'var shNoiseT: texture_2d<f32>', { texture: {} }],
  ['shStreetT', 'var shStreetT: texture_2d<f32>', { texture: {} }],
  ['shStyleT', 'var shStyleT: texture_2d<f32>', { texture: { sampleType: 'unfilterable-float' } }],
];

export const lightWGSL = (heavy) => COMMON + BINDINGS.map(([, d], i) => `@group(2) @binding(${i}) ${d};\n`).join('') + TAG + SHADOW_COMMON + SHADOW + FACADE + LIGHT + (heavy ? MANY : ONCE);
