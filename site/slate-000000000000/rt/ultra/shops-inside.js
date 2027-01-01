// WGSL for what lies behind shop glass: photographed interiors, blinds, posters and film on the glass, and the
// light of modelled interiors. shops-wgsl.js composes it with reflections.
import { fl } from '../shade-gpu.js';
import { PANO, ATLAS, ROOM_ROWS, SET_ROWS } from './shops-views.js';

/** Radiance of the stored interiors before the gains in K. */
const SCALE = 0.27;

export const insideWGSL = (Q, on, K) => /* wgsl */`
// ---------------- interiors
struct ShopsRoom { kind: u32, seed: f32, lamp: f32, ground: f32, open: vec4f, wallC: vec3f, lampC: vec3f, fit: vec4f, fitY: vec4f, upper: bool, across: vec2f, id: u32 };
// Distance to and height of what stands opposite the pane being shaded; 0 when unknown.
var<private> shopsAcross: vec2f;
fn shopsRoomOf(i: u32, upper: bool) -> ShopsRoom {
  let at = ${Q.base}u + i * ${ROOM_ROWS}u;
  let a = shopsTab(at); let b = shopsTab(at + 1u); let c = shopsTab(at + 2u);
  var R: ShopsRoom;
  R.kind = u32(a.w); R.seed = b.x; R.lamp = b.y; R.ground = c.w; R.open = shopsTab(at + 3u);
  let w = shopsTab(at + 4u); let l = shopsTab(at + 5u);
  R.wallC = w.rgb; R.lampC = l.rgb; R.across = vec2f(w.w, l.w); shopsAcross = R.across;
  R.fit = shopsTab(at + 6u); R.fitY = shopsTab(at + 7u); R.upper = upper; R.id = i;
  return R;
}
fn shopsPal(i: f32) -> vec3f {
  let c = saturate(abs(fract(i + vec3f(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0);
  return mix(vec3f(0.32), c * 0.55, 0.25 + 0.5 * fract(i * 7.31)) * (0.6 + 0.8 * fract(i * 3.17));
}

/** Eases bright and strongly coloured light down so that no interior glows by day. */
fn shopsCalm(c0: vec3f, knee: f32) -> vec3f {
  let y = shLum(c0); let top = max(c0.r, max(c0.g, c0.b));
  let sat = (top - min(c0.r, min(c0.g, c0.b))) / max(top, 1e-5);
  let c = mix(vec3f(y), c0, mix(1.0, 0.7, smoothstep(0.5, 1.0, sat) * smoothstep(knee * 0.3, knee, top)));
  let v = mix(y, top, 0.5) / knee;
  return c * inverseSqrt(1.0 + v * v);
}

struct ShopsPano { cell: vec2f, size: vec2f, layer: i32, inset: vec2f };
fn shopsPanoTap(P: ShopsPano, v: vec3f, lod: f32) -> vec3f {
  let z = max(v.z, 0.01); let h = max(length(vec2f(v.x, z)), 1e-3);
  let uv = vec2f(atan2(v.x, z) / SH_PI + 0.5, 0.5 - atan2(v.y, h) / ${fl(2 * PANO.el)});
  return textureSampleLevel(shopsV, shLin, P.cell + clamp(uv, P.inset, 1.0 - P.inset) * P.size, P.layer, lod).rgb;
}

/** The photographed room behind window R. o and d are in the window's room space. */
fn shopsPhoto(R: ShopsRoom, o: vec3f, d: vec3f, sun: vec3f, sunC: vec3f, spread: f32) -> vec3f {
  let at = (u32(R.fit.x) - 1u) * ${SET_ROWS}u;
  let S = shopsTab(at); let up = shopsTab(at + 1u).w > 0.5;
  let k = vec2f(R.fit.z, R.fitY.y);
  var x = o.x - R.fit.y;
  var pd = normalize(vec3f(d.xy * k, d.z));
  if (R.fitY.z > 0.0) {
    let bay = floor(x / R.fitY.z + 0.5);
    x -= bay * R.fitY.z;
    if (fract(bay * 0.5) > 0.25) { x = -x; pd.x = -pd.x; }
  }
  let po = vec3f(clamp(x * k.x, -S.x + 0.1, S.x - 0.1), clamp((o.y - R.fitY.x) * k.y, 0.05, S.y - 0.05) - ${fl(PANO.eye)}, 0.0);
  var P: ShopsPano;
  let cell = i32(S.w);
  P.layer = cell >> 2u;
  P.size = select(vec2f(1.0), vec2f(0.5), up);
  P.cell = vec2f(f32(cell & 1), f32((cell >> 1u) & 1)) * 0.5;
  let texels = ${fl(PANO.w)} * P.size.x;
  let lod = clamp(shopsLod(spread * texels / SH_PI), 0.0, ${fl(ATLAS.mips - 2)});
  P.inset = exp2(ceil(lod)) * 0.5 / (vec2f(${fl(PANO.w)}, ${fl(PANO.h)}) * P.size);

  // Where the ray meets the box fitted to the room.
  let dd = select(pd, vec3f(1e-4), abs(pd) < vec3f(1e-4));
  let lim = vec3f(select(-S.x, S.x, dd.x > 0.0), select(${fl(-PANO.eye)}, S.y - ${fl(PANO.eye)}, dd.y > 0.0), S.z);
  let tb = (lim - po) / dd;
  let t = max(min(min(tb.x, tb.y), tb.z), 0.0);
  let e = shopsPanoTap(P, po + pd * t, lod);
  let hit = e * e * ${fl(ATLAS.top)};
  // Daylight dies away behind the glass.
  var c = hit * R.fit.w * mix(1.15, 0.6, smoothstep(1.0, 9.0, t));
  if (sunC.g > 0.0 && sun.z < -0.02) {
    // Sunlight through the opening falls on what the ray met.
    let q = o + d * t;
    let s = q.xy + sun.xy * (q.z / -sun.z);
    let edge = min(min(s.x - R.open.x, R.open.z - s.x), min(s.y - R.open.y, R.open.w - s.y));
    let soft = 0.04 + q.z * 0.05;
    c += sunC * hit / (shLum(hit) + ${fl(ATLAS.level)}) * smoothstep(-soft, soft, edge) * 0.08;
  }
  return c * ${fl(SCALE)};
}

/** Daylight arriving at a window facing N. */
fn shopsDaylight(N: vec3f) -> vec3f { return shIrr(N) / SH_PI * ${fl(0.8 * K.day)}; }

/** One poster of the decal sheet at uv, with coverage in w. */
fn shopsDecal(i: i32, uv: vec2f, lod: f32) -> vec4f {
  let grid = vec2f(8.0, 2.0);
  let cell = vec2f(f32(i & 7), f32(i >> 3u));
  let inset = exp2(lod) / vec2f(128.0, 256.0);
  let e = textureSampleLevel(shopsV, shLin, (cell + clamp(uv, inset, 1.0 - inset)) / grid, ${Q.decals}, lod);
  return vec4f(shopsLin(e.rgb), e.a);
}

/**
 * Light a window gives off after dark, added to its interior. None by day; a later plugin may replace this.
 * R.id is the room index (the vertex extra), R.seed, R.kind and R.lamp come from its rows.
 */
fn shopsNight(R: ShopsRoom, uv: vec2f) -> vec3f { return vec3f(0.0); }

/**
 * Radiance leaving the room behind pane s, before the tint and Fresnel of the glass.
 * V: unit direction from the eye. N: flat outward normal. vis: sunlight on the pane, 0..1. px: metres per pixel.
 */
fn shopsInterior(s: Surf, R: ShopsRoom, V: vec3f, N: vec3f, dist: f32, px: f32, vis: f32) -> vec3f {
  let upper = R.upper;
  let high = shopsHigh();
  let T = shTangent(N);
  let nl = dot(N, shU.sun.xyz);
  let day = shopsDaylight(N);
  let gain = select(${fl(K.inside)}, ${fl(K.upper)}, upper);
  let lampC = R.lampC;
  let d = normalize(vec3f(dot(V, T), V.y, max(-dot(V, N), 0.02)));
  let o = vec3f(s.uv, 0.0);
  let sun = vec3f(dot(shU.sun.xyz, T), shU.sun.y, -nl);
  let sunC = shU.light.rgb * vis / SH_PI * 0.8;
  let keep = 1.0 - smoothstep(0.05, 0.25, px);
  // Light on paper and cloth just behind the glass.
  let lit = (day * 0.7 + sunC * max(nl, 0.0) * 0.16) * mix(gain, 1.0, 0.2);

  var inside = R.wallC * lampC * (0.02 + 0.06 * R.lamp) * gain;
  if (!${on('rooms')}) { return inside; }

  // Blinds and curtains just behind the glass.
  var cover = 0.0; var cloth = vec3f(0.0);
  let b = shopsH(vec2f(R.seed, 21.0));
  let dress = i32(R.fitY.w);
  let chance = select(select(0.12, 0.45, dress >= 4), 0.6, upper);
  if (b.x < chance) {
    let q = s.uv + d.xy / d.z * 0.08;
    let glow = lit * 0.45 + lampC * R.lamp * 0.05 * gain;
    if (b.z < 0.55 || !upper) {
      let drop = mix(R.open.w, R.open.y, select(mix(0.12, 0.4, b.y), mix(0.15, 0.95, b.y * b.y + 0.1), upper));
      let slat = mix(0.7 + 0.3 * smoothstep(0.2, 0.8, fract(q.y / 0.05)), 0.85, smoothstep(0.01, 0.04, px));
      cover = smoothstep(drop - px, drop + px, q.y) * 0.92;
      cloth = vec3f(0.7, 0.68, 0.63) * glow * slat;
    } else {
      let wdt = (R.open.z - R.open.x) * mix(0.15, 0.4, b.y);
      let side = min(q.x - R.open.x, R.open.z - q.x);
      let fold = 0.7 + 0.3 * sin(q.x * 40.0) * (1.0 - smoothstep(0.02, 0.08, px));
      cover = 1.0 - smoothstep(wdt - px, wdt + px, side);
      cloth = mix(vec3f(0.6, 0.55, 0.48), shopsPal(b.z * 7.0), 0.3) * glow * fold;
    }
  }

  let reach = select(select(150.0, 100.0, upper), select(90.0, 60.0, upper), !high);
  let farK = smoothstep(reach * 0.75, reach, dist);
  if (R.fit.x > 0.5 && farK < 1.0 && cover < 0.999) {
    // Rooms take some light from the street, so they sit a little brighter on bright fronts.
    let amb = mix(0.85, 1.15, saturate(shLum(day) * 6.0));
    let c = shopsPhoto(R, o, d, sun, sunC * 0.6, shU.eye.w / sqrt(max(d.z, 0.15))) * amb * gain;
    inside = mix(c, inside, farK);
  }
  inside = mix(inside, cloth, cover);

  if (!upper && R.fit.x > 0.5 && dist < 90.0) {
    let v = shopsH(vec2f(R.seed, 33.0));
    let wide = R.open.z - R.open.x; let tall = R.open.w - R.open.y;
    if (v.x < 0.3 && dress >= 4) {
      let film = (1.0 - smoothstep(0.1 - px, 0.1 + px, abs(s.uv.y - 1.25))) * 0.55;
      inside = mix(inside, vec3f(0.5) * lit * 0.6 + inside * 0.6, film);
    }
    // Posters, menus and cards taped inside the glass, at most one per stretch of front.
    if (wide > 1.0 && tall > 1.2) {
      let n = max(1.0, floor(wide / 1.5));
      let cw = wide / n;
      let q = s.uv + d.xy / d.z * 0.02;
      let ci = clamp(floor((q.x - R.open.x) / cw), 0.0, n - 1.0);
      let p = shopsH(vec2f(R.seed + ci * 7.0, 47.0 + floor(R.open.x)));
      let odds = select(select(0.4, 0.55, dress <= 2), 0.2, dress == 5);
      if (p.x < odds) {
        let r = p.y;
        var id = 13 + i32(r * 2.99);
        if (p.z < 0.7) {
          switch dress {
            case 1: { id = i32(r * 5.99); }
            case 2: { id = select(6 + i32(r * 2.99), 5, r > 0.85); }
            case 3: { id = select(9 + i32(r * 1.99), 5, r > 0.75); }
            case 4: { id = select(11, 5, r > 0.7); }
            default: { id = 12; }
          }
        }
        let card = id >= 13;
        let sz = select(vec2f(0.46, 0.92) * (0.75 + 0.35 * fract(r * 7.0)), vec2f(0.3, 0.6), card);
        let cx = R.open.x + (ci + 0.5) * cw + (fract(p.z * 13.0) - 0.5) * max(cw - sz.x - 0.2, 0.0);
        let top = clamp(1.95 + (fract(r * 3.0) - 0.5) * 0.5, R.open.y + sz.y * select(1.0, 0.5, card) + 0.1, R.open.w - 0.1);
        let uv = vec2f((q.x - cx) / sz.x + 0.5, (top - q.y) / sz.y);
        if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0, select(1.0, 0.5, card)))) {
          let e = shopsDecal(id, uv, clamp(shopsLod(px * 128.0 / sz.x), 0.0, 4.0));
          inside = mix(inside, e.rgb * (lit * 0.9 + 0.03 * gain), e.a * 0.95);
        }
      }
    }
    if (v.y < 0.5) {
      let c = vec2f(s.uv.x - R.open.x - 0.25, s.uv.y - max(R.open.y, 0.6) - 0.35);
      let i = floor(c.x / 0.11); let f = vec2f(fract(c.x / 0.11), c.y / 0.08);
      if (i >= 0.0 && i < 3.0 && f.y > 0.0 && f.y < 1.0 && f.x < 0.85) { inside = mix(inside, shopsPal(v.z + i * 0.37) * lit, 0.9 * keep); }
    }
  }
  return shopsCalm(inside, ${fl(0.16 * K.inside)}) + shopsNight(R, s.uv);
}

/** Modelled rooms behind clear glass: their own lamplight and daylight, no direct sky. */
fn shopsInside(s0: Surf) -> Surf {
  var s = s0;
  let gain = f32(s.param & 255u) / 64.0;
  let warm = f32((s.param >> 8u) & 255u) / 255.0;
  let lampC = mix(vec3f(0.95, 0.97, 1.0), vec3f(1.0, 0.88, 0.76), warm);
  let n = normalize(s.n);
  let shape = 0.75 + 0.25 * n.y + 0.1 * n.x;
  let lit = s.albedo * (lampC * gain * shape + shSkyFill() * 0.25);
  let c = (s.emis * 0.8 + lit * 0.5) * ${fl(K.model * 0.75)};
  s.emis = max(shopsCalm(c, ${fl(0.09 * K.model)}), vec3f(2e-4));
  s.albedo = vec3f(0.0);
  return s;
}
`;
