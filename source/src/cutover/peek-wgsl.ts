
import { CLEAR, FORWARD, FRONT, GRID, LEAN, PRESSED, ROW, SOLID } from './peek-glass.ts';

export const EACH = 40, BOXES = 16;
export const BOX = 28, WINS = BOX + BOXES * 2, FLOATS = WINS * 4 + EACH * ROW;

const COMMON =   `
diagnostic(off, derivative_uniformity);
struct Win {
  a: vec4f,   // centre, half width
  b: vec4f,   // outward normal, half height, flags; on a slope the normal's length is the cosine of the tilt
  c: vec4f,   // through top, bottom, by day; press
  d: vec4f,   // boost top, bottom; mean depth of the glass and its spread
  e: vec4f,   // extent of opaque glass: u0, v0, u1, v1
  f: vec4f,   // extent of clear glass
  g: vec4f,   // depth range of opaque and of clear glass
  h: vec4f,   // outline in the atlas
};
struct U {
  vp: mat4x4f, now: mat4x4f, was: mat4x4f,   // vp takes the copy's own coordinates
  eye: vec4f,     // xyz, w share shown
  at: vec4f,      // origin of the copy, w windows
  day: vec4f,     // daylight, w night
  gain: vec4f,    // rooms, lamps, knee, w after dark
  look: vec4f,    // contrast, colour, lamp colour, w to engine units
  k: vec4f,       // lamp and sky gain, fill, w alpha cut
  tone: vec4f, lift: vec4f, tint: vec4f,   // lift.zw: clear and kept boxes; tint.w: pressed windows
  keep: vec4f, eve: vec4f,   // eve: x gain, y on, z 1 while stand-ins still stand, w debug
  glass: vec4f,   // x reflection kept head on, y at grazing, z room let through
  size: vec4f,    // w, h, proj[10], proj[14]
  right: vec4f, up: vec4f, fwd: vec4f,   // camera axes scaled to the view; right.w, up.w jitter in ndc
  box: array<vec4f, ${BOXES * 2}>,
  win: array<Win, ${EACH}>,
};
@group(0) @binding(0) var<uniform> u: U;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn peak(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
const FRONT = ${FRONT};
fn has(f: u32, k: u32) -> bool { return (f & k) != 0u; }
struct Frame { n: vec3f, u: vec2f, v: vec3f };
fn frame(b: vec4f) -> Frame {
  let f = u32(b.w);
  if (!has(f, ${LEAN}u)) { return Frame(vec3f(b.x, 0.0, b.y), b.xy, vec3f(0.0, 1.0, 0.0)); }
  let cs = length(b.xy); let n = b.xy / cs;
  let sn = sqrt(max(1.0 - cs * cs, 0.0)) * select(1.0, -1.0, has(f, ${FORWARD}u));
  return Frame(vec3f(b.x, sn, b.y), n, vec3f(-n.x * sn, cs, -n.y * sn));
}
fn spot(F: Frame, h: vec3f) -> vec2f { return vec2f(h.z * F.u.x - h.x * F.u.y, dot(h, F.v)); }
`;

const room = (masked: boolean) =>   `${COMMON}
@group(0) @binding(1) var rep: sampler;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var colors: texture_2d_array<f32>;
@group(0) @binding(4) var lampsT: texture_2d<f32>;
@group(0) @binding(5) var skyT: texture_2d<f32>;
@group(0) @binding(6) var eveT: texture_2d<f32>;
@group(0) @binding(7) var signT: texture_2d<f32>;
struct V { @builtin(position) clip: vec4f, @location(0) b: vec4f, @location(1) c: vec4f, @location(2) d: vec4f, @location(3) l: f32${masked ? ', @location(4) p: vec3f' : ''} };
@vertex fn vs(@location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f) -> V {
  return V(u.vp * vec4f(a.xyz, 1.0), b, c, d, a.w${masked ? ', a.xyz + u.at.xyz' : ''});
}
${masked ? `fn seenThrough(p: vec3f) -> bool {
  let D = p - u.eye.xyz;
  let n = i32(u.at.w);
  for (var i = 0; i < n; i++) {
    let a = u.win[i].a; let b = u.win[i].b;
    let F = frame(b); let rel = u.eye.xyz - a.xyz;
    let from_ = dot(rel, F.n); let go = dot(D, F.n);
    if (go > -1e-4 || from_ <= 0.0 || from_ + go >= FRONT) { continue; }
    let s = spot(F, rel - D * (from_ / go));
    if (abs(s.x) < a.w && abs(s.y) < b.z) { return true; }
  }
  return false;
}` : ''}
fn richer(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(lum(c)), c, k), vec3f(0.0)); }
fn glow(c: vec3f) -> vec3f { return richer(c / max(peak(c) / 2.0, 1.0) * u.gain.y, u.look.z); }
fn shift(v: vec3f, add: vec3f) -> vec3f { return mix(v, mix(v, vec3f(lum(v)), u.keep.w) * u.keep.rgb + add, u.gain.w); }

@fragment fn fs(i: V) -> @location(0) vec4f {
  let tex = textureSampleBias(colors, rep, i.b.xy, i32(i.l + 0.5), -0.5);
  if (tex.a < u.k.w) { discard; }${masked ? '\n  if (!seenThrough(i.p)) { discard; }' : ''}
  let base = tex.rgb * i.c.rgb;
  let mode = i.c.w;
  let fixed = step(0.5, mode);
  var glows = step(1.5, mode);
  var lamps = textureSampleLevel(lampsT, lin, i.b.zw, 0.0).rgb * u.k.x;
  let sky = textureSampleLevel(skyT, lin, i.b.zw, 0.0).rgb * u.k.y;
  var own = i.d.rgb;
  if (u.eve.y > 0.5 && u.gain.w > 0.0) {
    let more = textureSampleLevel(eveT, lin, mix(i.d.xy, i.b.zw, fixed), 0.0).rgb * u.eve.x;
    lamps = shift(lamps, more);
    own = shift(own, more * ((min(mode, 1.4) - 1.0) / 0.8 + 1.0));
    glows *= mix(1.0, u.gain.w, step(2.5, mode));
  }
  let light = mix(lamps + sky * u.day.rgb, own + u.day.rgb * i.d.w, fixed) + u.k.z;
  let dusk = u.day.w;
  let up = u.gain.x * mix(u.lift.x, u.lift.y, dusk);
  let raw = richer(base * light, u.look.y) * up * mix(u.tint.rgb, u.tone.rgb, dusk);
  let seen = raw * clamp(pow(max(lum(raw) / (up * 0.1), 0.02), u.look.x * mix(1.0, u.tone.w, dusk) - 1.0), 0.2, 3.0);
  return vec4f(mix(seen / (peak(seen) / u.gain.z + 1.0), glow(base), glows), 1.0);
}
@fragment fn soft(i: V) -> @location(0) vec4f {
  let t = textureSample(signT, lin, i.b.xy);${masked ? '\n  if (!seenThrough(i.p)) { discard; }' : ''}
  let a = smoothstep(0.25, 0.8, t.a);
  return vec4f(glow(t.rgb * i.c.rgb) * a, a);
}`;

export const ROOM = room(false);
export const ROOM_BEHIND = room(true);

export const lay = (motion: boolean) =>   `${COMMON}
@group(0) @binding(1) var room: texture_2d<f32>;
@group(0) @binding(2) var roomZ: texture_depth_2d;
@group(0) @binding(3) var z: texture_depth_2d;
@group(0) @binding(4) var g0: texture_2d<f32>;
@group(0) @binding(5) var g1: texture_2d<f32>;
@group(0) @binding(6) var mask: texture_2d<f32>;

fn lin(d: f32) -> f32 { return u.size.w / (d + u.size.z); }
fn ray(p: vec2f) -> vec3f {
  let q = p / u.size.xy * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0) - vec2f(u.right.w, u.up.w);
  return u.fwd.xyz + u.right.xyz * q.x + u.up.xyz * q.y;
}
fn within(s: vec2f, b: vec4f) -> bool { return all(s >= b.xy - 0.02) && all(s <= b.zw + 0.02); }
fn cell(i: i32, s: vec2f) -> vec4f {
  let h = u.win[i].h;
  let st = saturate(s / vec2f(u.win[i].a.w, u.win[i].b.z) * 0.5 + 0.5);
  return textureLoad(mask, vec2i(h.xy + min(floor(st * h.zw), h.zw - 1.0)), 0);
}
fn held(p: vec3f, a: i32, b: i32) -> bool {
  for (var i = a; i < b; i++) { if (all(p >= u.box[i * 2].xyz) && all(p <= u.box[i * 2 + 1].xyz)) { return true; } }
  return false;
}
struct O { @location(0) c: vec4f, ${motion ? '@location(1) m: vec2f,' : ''} };

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy);
  let R = textureLoad(room, q, 0);
  if (R.a <= 0.0) { discard; }
  let fam = u32(round(textureLoad(g0, q, 0).w * 255.0)) - 1u;
  let D = ray(p.xy);
  let z0 = textureLoad(z, q, 0);
  let far = select(lin(z0), 1e9, z0 >= 1.0);
  let near = lin(textureLoad(roomZ, q, 0));
  let pane = (fam == 97u || fam == 98u || fam == 4u) && textureLoad(g1, q, 0).a > 0.5;
  let n = i32(u.at.w);
  let pressing = u.tint.w > 0.5;

  // While stand-ins still stand, as through a fade, what lies where they are taken from counts as one.
  var loose = false;
  if (u.eve.z > 0.5 && !pane) {
    let P = u.eye.xyz + D * far; let nc = i32(u.lift.z);
    loose = held(P, 0, nc) && !held(P, nc, nc + i32(u.lift.w));
  }

  var best = -1; var first = 1e9; var hit = vec2f(0.0); var solid = false; var veil = false; var depth = near;
  for (var i = 0; i < n; i++) {
    let a = u.win[i].a; let b = u.win[i].b;
    let rel = u.eye.xyz - a.xyz;
    let F = frame(b);
    let from_ = dot(rel, F.n); let go = dot(D, F.n);
    if (go > -1e-4 || from_ <= 0.0) { continue; }
    let f = u32(b.w);
    let off = from_ + go * far;
    let g = u.win[i].g;
    if (pane && has(f, ${SOLID | CLEAR}u) && off >= g.x && off <= g.y) {
      let h = rel + D * far;
      let s = spot(F, h);
      if (within(s, u.win[i].e) && (!has(f, ${GRID}u) || cell(i, s).r > 0.5)) { best = i; hit = s; solid = true; veil = true; depth = near; break; }
    }
    if (from_ + go * near >= FRONT) { continue; }
    let d = u.win[i].d;
    let pressed = has(f, ${PRESSED}u);
    let t = (select(0.0, d.z, pressed) - from_) / go;
    if (t >= first) { continue; }
    let h = rel + D * t;
    let s = spot(F, h);
    if (abs(s.x) >= a.w || abs(s.y) >= b.z) { continue; }
    if (pressed) {
      var glass = d.z;
      if (has(f, ${GRID}u)) {
        let c = cell(i, s);
        if (c.g < 0.5) { continue; }
        glass += (c.b * 2.0 - 1.0) * d.w;
      } else if (!within(s, u.win[i].f)) { continue; }
      let x = max(glass - (from_ + go * near) + FRONT, 0.0);
      let t0 = max((glass - u.win[i].c.w - from_) / go, 0.0);
      let t1 = max((glass - u.win[i].c.w - 0.1 - from_) / go, 0.0);
      best = i; first = t - 1e-3 * near; hit = s; veil = true; depth = mix(t0, t1, x / (x + 5.0));
      continue;
    }
    var glazed = false;
    if (has(f, ${SOLID | CLEAR}u)) {
      let hc = rel + D * ((0.5 * (g.z + g.w) - from_) / go);
      let sc = spot(F, hc);
      glazed = within(sc, u.win[i].f) && (!has(f, ${GRID}u) || cell(i, sc).g > 0.5);
    }
    // A window without glass of its own gives way to a glazed one before it or behind it.
    if (!pressing && best >= 0 && veil && !glazed) { continue; }
    best = i; first = select(t, select(1e8, t, glazed), !pressing); hit = s; veil = glazed; depth = near;
  }
  if (best < 0) { discard; }
  let W = u.win[best];
  let N = frame(W.b).n;
  if (!solid && depth >= far) {
    let back = W.d.z - (dot(u.eye.xyz - W.a.xyz, N) + dot(D, N) * far);
    if (!(loose && back > 0.05 && !has(u32(W.b.w), ${PRESSED}u))) { discard; }
  }
  let dusk = u.day.w; let share = u.eye.w;
  let y = saturate(hit.y / (W.b.z - 0.15) * 0.5 + 0.5);
  var c = R.rgb;
  let k = mix(W.d.y, W.d.x, smoothstep(0.1, 0.75, y));
  if (k != 1.0) { c *= mix(k * clamp(pow(max(lum(c) / 0.012, 0.05), max(k - 1.0, 0.0) * 0.08), 0.5, 1.6), 1.0, dusk); }
  if (veil) { c *= mix(1.0, mix(W.c.y, W.c.x, y * y), mix(W.c.z, 1.0, dusk)); }
  // By day the engine's exposure opens shade and flattens it; hold the room's contrast against that.
  let lit = 1.0 - dusk;
  c *= mix(1.0, clamp(pow(max(lum(c) / 0.03, 0.05), 0.25), 0.5, 1.8), lit);
  c *= u.look.w;
  var o: O;
  if (u.eve.w > 0.5) { o.c = vec4f(select(select(vec3f(0.0, 0.0, 0.3), vec3f(0.0, 0.3, 0.0), veil), vec3f(0.3, 0.0, 0.0), solid) + c * 0.5, 1.0); return o; }
  if (!solid) {
    o.c = vec4f(c * share, share);
  } else {
    let g = 1.0 - abs(dot(normalize(D), N));
    let g3 = g * g * g;
    let mirror = mix(u.glass.x, u.glass.y, g3) * mix(1.0, 0.6, dusk);
    let through = u.glass.z * (1.0 - (0.03 + 0.97 * g3 * g));
    o.c = vec4f(c * through * share, (1.0 - mirror) * share);
  }
  ${motion ? `let w = vec4f(u.eye.xyz + D * near, 1.0);
  let m0 = (u.now * w).xyw; let m1 = (u.was * w).xyw;
  o.m = select(vec2f(8.0), clamp((m1.xy / m1.z - m0.xy / m0.z) * vec2f(0.5, -0.5), vec2f(-2.0), vec2f(2.0)), m1.z > 1e-4 && m0.z > 1e-4);` : ''}
  return o;
}`;
