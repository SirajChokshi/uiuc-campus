

import { THIRD_SHADE } from './steady-nnight-shade.ts';

export const ROWS = 8;
export const OWN = 0, BEAM = 1, TAIL = 2, BEACON = 3, SEARCH = 4;

const f = (x: number) => x.toFixed(4);
const RUN = Math.hypot(13, 1.7), LEVEL = 13 / RUN, SINK = 1.7 / RUN;

export const lampsCode = (gbuf: string, low: boolean) =>   `${gbuf}
struct MapcarU {
  toEye: mat4x4f,   // clip to world axes around the eye
  size: vec4f,      // w, h, 1/w, 1/h
  k: vec4f,         // x gain, y night, z share of colour greenery gives up, w road roll-off
  m: vec4f,         // x 1 when foliage is marked in the G-buffer, y least albedo, z share of flat wash, w 1/proj scale
};
// a: origin around the eye, reach. b: colour, kind. c: forward, extra. d: up, extra.
// e: screen rectangle. g, h, i: per kind.
struct MapcarL { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, g: vec4f, h: vec4f, i: vec4f };
@group(0) @binding(0) var<uniform> mapcarU: MapcarU;
@group(0) @binding(1) var<storage, read> mapcarL: array<MapcarL>;
@group(0) @binding(2) var mapcarZ: texture_depth_2d;
@group(0) @binding(3) var mapcarG0: texture_2d<f32>;
@group(0) @binding(4) var mapcarG1: texture_2d<f32>;

struct MapcarV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) i: u32 };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> MapcarV {
  let r = mapcarL[i].e;
  let c = vec2f(f32(v & 1u), f32(v >> 1u));
  return MapcarV(vec4f(mix(r.xy, r.zw, c), 0.0, 1.0), i);
}
fn mapcarLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

/** Light left past something standing in a beam. s: where it stands, its sides as slopes, how much it stops. */
fn mapcarPast(s: vec4f, along: f32, k: f32, soft: f32) -> f32 {
  return 1.0 - s.w * smoothstep(s.x - 0.4, s.x + 0.5, along) * smoothstep(s.y - soft, s.y + soft, k) * (1.0 - smoothstep(s.z - soft, s.z + soft, k));
}
fn mapcarSpot(x: f32, y2: f32, w: f32) -> f32 { let q = x / w; let r = 1.0 / (q * q + y2 + 1.0); return r * r; }

@fragment fn fs(v: MapcarV) -> @location(0) vec4f {
  let q = vec2i(v.pos.xy);
  let z = textureLoad(mapcarZ, q, 0);
  if (z >= 0.99999) { discard; }
  let L = mapcarL[v.i];
  let hp = mapcarU.toEye * vec4f(v.pos.xy * mapcarU.size.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), z, 1.0);
  let p = hp.xyz / hp.w;
  let o = p - L.a.xyz;
  let d2 = dot(o, o);
  if (d2 >= L.a.w * L.a.w) { discard; }
  let ga = textureLoad(mapcarG0, q, 0);
  let G = uGbuf(ga, textureLoad(mapcarG1, q, 0), vec4f(0.0));
  let fam = G.family;
  // Movers take their light in three.js.
  if (!G.ok || fam == 6u || fam == 7u || fam == 100u || fam == 120u) { discard; }

  var n = G.n; var alb = G.albedo; var metal = G.metal; var rough = G.rough;
  let foliage = fam == 3u || (fam >= 128u && fam < 144u);
  let leaf = foliage && (mapcarU.m.x < 0.5 || fam != 3u || metal > 0.1);
  if (foliage) { metal = 0.0; if (!leaf) { n = vec3f(0.0, 1.0, 0.0); } }
  if ((fam == 4u || (fam >= 32u && fam <= 35u) || fam == 97u || fam == 98u) && metal > 0.5) { alb = vec3f(0.0); metal = 0.0; rough = 0.12; }
  let ik = 1.0 / max(alb.g, 0.01);
  let green = smoothstep(-0.15, 0.1, (alb.g - alb.r) * ik) * smoothstep(0.1, 0.35, (alb.g - alb.b) * ik);
  let grown = select(select(0.0, green, fam == 2u && n.y > 0.6), 1.0, foliage);
  if (grown > 0.0) {
    alb = mix(alb, vec3f(mapcarLum(alb)), mapcarU.k.z * max(green, 0.6) * grown);
    alb *= mix(1.0, select(0.6, 1.1, leaf), grown * mapcarU.k.y);
  }
  alb *= 1.0 - metal;

  let kind = i32(L.b.w);
  let d = sqrt(max(d2, 1e-4));
  let to = -o / d;
  let dist = length(p);
  let V = -p / max(dist, 1e-3);
  var E = 0.0;        // irradiance
  var dir = to;
  var wash = 0.0;     // share of the light laid on flat, as the game paints its pools
  var shine = 1.0;
  let level = smoothstep(0.55, 0.85, abs(n.y));

  if (kind == ${OWN}) {
    // The game's own beam (render/headlamps.ts, beamnear.ts).
    let along = dot(o, L.c.xyz);
    if (along < 0.6) { discard; }
    let rise = dot(o, L.d.xyz);
    let a2 = along * along;
    let off2 = max(d2 - a2 - rise * rise, 0.0);
    let y = rise / along;
    let w = 1.0 - d2 / (L.a.w * L.a.w);
    let shape = (1.0 - smoothstep(0.03, 1.0, off2 / a2)) * (1.0 - smoothstep(0.1, 0.24, y)) * (smoothstep(-1.2, -0.15, y) * 0.5 + 0.5) * w * w;
    let power = 9500.0 / (d2 + 2200.0);
    var I = shape * smoothstep(1.3, 3.5, along);
    dir = normalize(to + L.d.xyz * 0.5);
    let past = max(along * ${f(LEVEL)} + rise * ${f(SINK)} - 1.0, 0.0);
    if (past < 5.0) {
      let high = rise * ${f(LEVEL)} - along * ${f(SINK)} + 1.7;
      let sw = 0.3 + 0.6 * past; let sh = 0.22 + 0.25 * past;
      let dy = (high - L.g.y) / sh; let x = sqrt(off2);
      let s = min(mapcarSpot(x - L.g.x, dy * dy, sw) + mapcarSpot(x + L.g.x, dy * dy, sw) * step(0.01, L.g.x), 1.0);
      let hand = 1.0 - smoothstep(2.0, 5.0, past);
      let near = max(s * (1.0 + 0.35 / (1.0 + past / 1.5)) * hand, shape * smoothstep(0.3, 2.2, past)) * smoothstep(0.02, 0.1, past);
      I = max(I, near * (1.0 - level));
      dir = normalize(mix(dir, L.d.xyz * -${f(SINK)} - L.c.xyz * ${f(LEVEL)}, (1.0 - level) * hand));
    }
    // Whatever stands in the beam keeps most of it off the ground behind.
    let right = cross(L.c.xyz, L.d.xyz);
    let k = dot(o, right) / (past + 4.0);
    let soft = 0.03 + past * 0.004;
    I *= mapcarPast(L.h, past, k, soft) * mapcarPast(L.i, past, k, soft) * ${THIRD_SHADE};
    E = I * power;
  } else if (kind == ${BEAM}) {
    // The pool the game paints ahead of other vehicles (vehicles/beams.ts), thrown onto what stands in it.
    let along = dot(o, L.c.xyz);
    let high = dot(o, L.d.xyz);
    let side = dot(o, cross(L.c.xyz, L.d.xyz));
    let back = L.g.x; let len = L.g.y;
    if (along < -0.5 || along > len) { discard; }
    let k = side / (max(along, 0.0) + back);
    let soft = 0.02 + along * 0.002;
    let left = mapcarPast(L.h, along, k, soft) * mapcarPast(L.i, along, k, soft);
    let t = saturate(along / len);
    let across = 1.0 - smoothstep(0.0, 1.0, saturate(abs(side) / ((max(along, 0.0) + back) * 0.2 + L.g.w)));
    let pool = across * across * smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.6) * (1.0 - smoothstep(L.c.w - 1.5, L.c.w, along)) * (1.0 - smoothstep(0.8, 2.0, abs(high)));
    // Kerbs, walls and trunks beside and beyond the pool.
    let wide = 1.0 - smoothstep(0.05, 0.34, abs(k));
    let cut = 1.0 - smoothstep(0.9 + along * 0.03, 1.5 + along * 0.08, high);
    let wall = wide * cut * smoothstep(-1.5, -0.3, high) * smoothstep(0.0, 1.5, along) * (1.0 - t) * (1.0 - smoothstep(L.c.w + 0.5, L.c.w + 3.0, along));
    dir = normalize(L.a.xyz + L.d.xyz * 1.6 - L.c.xyz * 2.0 - p);
    let face = saturate(dot(n, dir) * 1.2 + 0.1);
    E = mix(wall * face * 0.7, pool, select(level, 0.3, leaf)) * left * L.g.z;
    wash = mapcarU.m.z * level;
    shine = 0.6;
  } else if (kind == ${TAIL}) {
    let along = dot(o, L.c.xyz);
    let side = dot(o, cross(L.c.xyz, L.d.xyz));
    let high = dot(o, L.d.xyz);
    let r = length(vec2f(side / L.g.x, (along - L.g.y * 0.45) / L.g.y));
    let s = saturate(1.0 - r);
    E = s * s * (1.0 - smoothstep(0.6, 1.6, abs(high))) * mix(0.5, 1.0, level) * smoothstep(-0.6, 0.0, along);
    wash = mapcarU.m.z;
    shine = 0.0;
  } else if (kind == ${BEACON}) {
    // c.xyz: toward the side that flashes. g.x: metres down to the ground.
    // The pool gathers beside the flashing side, as the game paints it.
    let m = o - L.c.xyz * L.g.z + vec3f(0.0, L.g.x, 0.0);
    let r2 = (dot(m.xz, m.xz) + m.y * m.y * 0.5) / (L.g.y * L.g.y);
    let w = saturate(1.0 - d2 / (L.a.w * L.a.w));
    let flat = normalize(vec3f(o.x, 0.0, o.z) + vec3f(1e-4, 0.0, 0.0));
    let side = mix(0.25, 1.0, smoothstep(-0.8, 0.5, dot(flat, L.c.xyz)));
    let fall = w * w * (exp(-r2 * 1.3) + 0.04 / (1.0 + d2 / 40.0));
    // Light seems to come from higher up, so that it carries across the road.
    dir = normalize(to + vec3f(0.0, 0.6, 0.0));
    E = fall * side * (1.0 - smoothstep(3.0, 8.0, o.y));
    wash = min(mapcarU.m.z * 1.2, 1.0);
    shine = 0.3;
  } else {
    // Searchlight. c.w: cosine of the outer edge. g.x: metres to where it lands.
    let along = dot(o, L.c.xyz);
    let cs = along / d;
    let edge = 1.0 - L.c.w;
    let r = sqrt(saturate((1.0 - cs) / edge));
    if (r >= 1.0) { discard; }
    let disc = (1.0 - smoothstep(0.55, 0.8, r)) * (1.0 - r * 0.35) + (1.0 - smoothstep(0.3, 1.0, r)) * 0.25;
    E = disc * (1.0 - smoothstep(L.g.x + 6.0, L.g.x + 14.0, along));
    wash = mapcarU.m.z * 0.5;
  }
  if (E <= 1e-4) { discard; }

  var nl = saturate(dot(n, dir));
  if (kind == ${BEAM} || kind == ${TAIL}) { nl = 1.0; }
  else if (leaf) { nl = (0.3 + 0.5 * nl) / (1.0 + E * 0.25); }
  var I = E * nl;
  if (kind == ${OWN} && (fam == 16u || fam == 19u || fam == 174u || fam == 175u)) { I = I / (1.0 + I / mapcarU.k.w); }
  // Pools the game paints keep part of their strength whatever lies beneath, so dark asphalt shows them.
  let base = mix(alb + vec3f(mapcarU.m.y), vec3f(0.2) + alb * 0.6, wash);
  var out = L.b.rgb * base * (I / 3.14159);
  ${low ? '' : `if (shine > 0.0 && !leaf && I > 0.02) {
    let H = normalize(dir + V);
    let r = max(rough, 0.25); let a = r * r; let a2 = a * a;
    let nh = saturate(dot(n, H)); let den = nh * nh * (a2 - 1.0) + 1.0;
    let o1 = 1.0 - saturate(dot(V, H)); let o2 = o1 * o1;
    let F = 0.04 + 0.96 * o2 * o2 * o1;
    out += L.b.rgb * min(shine * E * saturate(dot(n, dir)) * F * a2 / (3.14159 * den * den) * 0.25 / max(a, 0.1), 2.0) * (1.0 - grown);
  }`}
  return vec4f(min(out * mapcarU.k.x, vec3f(64.0)), 0.0);
}
`;
