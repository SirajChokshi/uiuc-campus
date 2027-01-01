import type { Mark } from './spray-data.ts';
import { MIRROR } from './spray-mirror-wgsl.ts';
import { COMMON } from './spray-wgsl.ts';

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : v.toFixed(5));

function bar(m: Extract<Mark, { bar: number[] }>) {
  const [ax, az, bx, bz] = m.bar, l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
  const side = m.step ? `v - clamp(floor(v / ${f(m.step[2])} + 0.5), 0.0, ${f(m.step[3] - 1)}) * ${f(m.step[2])}` : 'v';
  const s = m.step ? [m.step[0], m.step[1]] : [-dz, dx];
  return `{ let q = at - vec2f(${f((ax + bx) / 2)}, ${f((az + bz) / 2)}); let v = dot(q, vec2f(${f(s[0])}, ${f(s[1])})); d = min(d, box(vec2f(dot(q, vec2f(${f(dx)}, ${f(dz)})), ${side}), vec2f(${f(l / 2)}, ${f(m.width / 2)}))); }`;
}
const mark = (m: Mark) => ('loop' in m
  ? `d = min(d, abs(box(at - vec2f(${f(m.loop[0])}, ${f(m.loop[1])}), vec2f(${f(m.loop[2] - m.loop[4])}, ${f(m.loop[3] - m.loop[4])})) - ${f(m.loop[4])}) - ${f(m.width / 2)});`
  : bar(m));

export const basinCode = (steps: number, rich: boolean, marks: Mark[][]) =>   `${COMMON}
@group(0) @binding(5) var src: texture_2d<f32>;
@group(0) @binding(6) var Z: texture_2d<f32>;
@group(0) @binding(7) var edgeS: sampler;
@group(0) @binding(8) var W: texture_2d<f32>;
@group(0) @binding(9) var F: texture_2d<f32>;
${MIRROR}
const RINGS = 4.0;
const FROTH = vec3f(0.6, 0.63, 0.65);
struct I { @location(0) w: vec3f, @location(1) a: vec4f, @location(2) b: vec4f, @location(3) c: vec4f };
struct O { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) a: vec4f, @location(2) @interpolate(flat) b: vec4f, @location(3) @interpolate(flat) c: vec4f };

@vertex fn vs(i: I) -> O {
  var o: O; o.p = i.w - u.eye.xyz; o.pos = u.toClip * vec4f(o.p, 1.0); o.a = i.a; o.b = i.b; o.c = i.c; return o;
}
fn hash2(c: vec2f) -> f32 { return fract(sin(dot(c, vec2f(127.1, 311.7))) * 43758.5453); }
fn box(p: vec2f, h: vec2f) -> f32 { let e = abs(p) - h; return length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0); }
fn paint(bed: vec3f, code: f32, at: vec2f, fw: f32) -> vec3f {
  var d = 1e3; let w = max(fw, 0.004);
${marks.map((l, i) => `  if (abs(code - ${f(i + 1)}) < 0.5) {\n    ${l.map(mark).join('\n    ')}\n  }`).join('\n')}
  return mix(bed, vec3f(0.08, 0.27, 0.68), saturate(0.5 - d / w) * min(0.08 / w, 1.0));
}
struct L { s: vec2f, t: vec4f };
fn layer(p: vec2f, gx: vec2f, gy: vec2f, size: f32, turn: f32, mv: vec2f) -> L {
  let co = cos(turn); let si = sin(turn); let R = mat2x2f(co / size, -si / size, si / size, co / size);
  let t = textureSampleGrad(W, tile, R * p + fract(mv), R * gx, R * gy); let g = t.xy * 2.0 - 1.0;
  return L(vec2f(g.x * co - g.y * si, g.x * si + g.y * co), t);
}
fn grid(q: vec2f, fw: f32, size: f32, width: f32) -> f32 {
  let d = (0.5 - abs(fract(q / size) - 0.5)) * size; let w = max(fw, 0.002);
  let l = saturate((width / 2.0 - d) / w + 0.5) * min(width / w, 1.0);
  return mix(max(l.x, l.y), 2.0 * width / size, ss(size * 0.15, size * 0.5, w));
}
fn nz(q: vec2f, sc: vec2f, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(Z, tile, q, gx / sc, gy / sc); }

@fragment fn fs(o: O) -> @location(0) vec4f {
  var floors = array<vec4f, 4>(vec4f(0.17, 0.18, 0.17, 0.5), vec4f(0.075, 0.085, 0.09, 0.6), vec4f(0.55, 0.95, 1.0, 0.25), vec4f(0.11, 0.11, 0.095, 0.4));
  var absorbs = array<vec4f, 4>(vec4f(1.5, 0.85, 0.8, 0.07), vec4f(1.6, 1.0, 1.0, 0.07), vec4f(0.8, 0.08, 0.03, 0.05), vec4f(2.6, 1.8, 1.8, 0.075));
  var bodies = array<vec4f, 4>(vec4f(0.02, 0.04, 0.045, 0.0), vec4f(0.012, 0.022, 0.028, 0.0), vec4f(0.03, 0.4, 0.5, 1.0), vec4f(0.015, 0.025, 0.028, 0.0));
  let look = i32(o.c.y + 0.01); let code = floor(fract(o.c.y + 0.01) * 10.0);
  let fl = floors[look]; let ab = absorbs[look]; let bd = bodies[look]; let pool = bd.w;
  let p = o.a.xy; let st = o.a.zw; let per = o.b.zw; let co = o.b.x; let si = o.b.y;
  let toWorld = mat2x2f(co, -si, si, co); let toModel = transpose(toWorld);
  let gx = dpdx(p); let gy = dpdy(p); let fw = max(length(gx), length(gy));
  let dist = length(o.p); let V = -o.p / dist; let time = u.eye.w;
  let depth = o.c.x; let flow = o.c.zw; let speed = length(flow); let runs = ss(0.02, 0.1, speed);
  let here = textureSampleLevel(F, edgeS, st, 0.0); let off = max(here.x, 0.0);
  let grain = nz(p / 3.7, vec2f(3.7), gx, gy);

  let w1 = layer(p, gx, gy, 3.4, 0.5, vec2f(0.03, 0.01) * time); let w2 = layer(p, gx, gy, 1.45, 2.4, vec2f(0.06, -0.02) * time);
  var slope = w1.s * mix(0.4, 0.75, pool) + w2.s * 0.7;
  ${rich ? 'slope += layer(p, gx, gy, 0.62, -1.0, vec2f(0.11, 0.04) * time).s * mix(0.55, 0.2, ss(6.0, 30.0, dist));' : ''}
  slope *= ab.w * mix(0.7, 1.2, ss(0.3, 0.7, grain.x)) * mix(0.75, 1.3, saturate(u.back.w)) * (1.0 - runs);

  var carried = vec4f(0.5);
  if (runs > 0.0) {
    let dir = flow / speed; let side = vec2f(-dir.y, dir.x);
    let R = transpose(mat2x2f(side, dir)); let q = R * p; let fx = R * gx; let fy = R * gy; let go = time * speed;
    let s1 = vec2f(1.2, 1.4); let s2 = vec2f(0.6, 0.7); let s3 = vec2f(1.3, 1.1); let s4 = vec2f(1.0, 2.2);
    let a = textureSampleGrad(W, tile, (q - vec2f(0.0, go)) / s1, fx / s1, fy / s1).xy;
    let c = textureSampleGrad(W, tile, (q - vec2f(0.0, go * 1.25)) / s2 + vec2f(0.37, 0.259), fx / s2, fy / s2).xy;
    let s = textureSampleGrad(W, tile, (q - vec2f(0.0, go * 0.08)) / s3 + vec2f(0.71, 0.497), fx / s3, fy / s3).xy;
    let g = (a + c * 0.8 + s * 0.6 - 1.2) * 2.0;
    carried = nz((q - vec2f(0.0, go)) / s4 + vec2f(0.2, 0.14), s4, fx, fy);
    slope += (side * g.x + dir * g.y) * ab.w * mix(0.5, 1.0, ss(0.0, 0.15, off)) * runs;
  }

  var foam = 0.0;
  let away = length(here.yz); let beyond = away - here.w; let reach = min(here.w * 3.0 + 0.5, RINGS);
  if (here.w > 0.01 && beyond < reach) {
    let dir = here.yz / max(away, 1e-3); let k = exp(-max(beyond, 0.0) / (reach * 0.35)) * (1.0 - ss(reach * 0.7, reach, beyond));
    let wv = sin(away * 34.0 - time * 11.0 + grain.y * 7.0) + sin(away * 21.0 - time * 8.0 + grain.x * 9.0) * 0.6;
    slope += dir * wv * k * (1.0 - ss(0.03, 0.1, fw)) * 0.07 + w2.s * k * 0.08;
    let ch = nz(p / 0.6 + (w2.t.xy - 0.5) * 0.12 + vec2f(0.05, 0.03) * time, vec2f(0.6), gx, gy);
    let amt = (1.0 - ss(-here.w, 0.06, beyond)) * mix(0.45, 0.8, grain.y);
    foam = ss(1.0 - amt - 0.15, 1.5 - amt, ch.z * 0.7 + ch.w * 0.3) * ss(0.02, 0.4, amt) * 0.45;
  }
  foam = max(foam, ss(0.62, 0.9, carried.w * carried.x * 1.3) * runs * 0.3);
  ${rich ? `if (u.wet.x > 0.01 && dist < 30.0) {
    let fade = (1.0 - ss(10.0, 30.0, dist)) * u.wet.x;
    for (var i = 0; i < 2; i++) {
      let g = p * select(2.2, 3.3, i == 1) + select(0.0, 17.3, i == 1); let cell = floor(g); let h = vec2f(hash2(cell), hash2(cell + 5.3));
      let ph = fract(time * 1.1 + h.x); let v = fract(g) - 0.5 - (h - 0.5) * 0.3; let r = length(v) + 1e-4; let x = r - ph * 0.35;
      slope += v / r * sin(x * 45.0) * exp(x * x * -180.0) * (1.0 - ph) * fade * 0.3;
    }
  }` : ''}

  let sw = toWorld * slope; let nW = normalize(vec3f(-sw.x, 1.0, -sw.y)); let facing = saturate(dot(nW, V));
  let Fr = mix(min(pow(1.0 - facing, 4.2) * 0.9 + 0.035, 0.8), min(pow(1.0 - facing, 5.0) * 0.98 + 0.02, 0.8), pool);

  let bend = mix(0.3, mix(1.3, 0.8, pool), ss(depth * 0.3, depth * 2.5, off));
  let D = refract(-V, normalize(vec3f(-sw.x * bend, 1.0, -sw.y * bend)), 0.75);
  let down = max(-D.y, 0.3); let Dm = toModel * D.xz * mix(1.0, 0.6, pool);
  var run = depth / down; var hit = 0.0;
  ${rich ? `let pace = max(length(Dm), 1e-3);
  if (off < run * pace) {
    var a = 0.0; var c = run;
    for (var i = 0; i < 6; i++) {
      let left = textureSampleLevel(F, edgeS, st + Dm * a * per, 0.0).x;
      if (left < 0.01) { c = a + 0.05; a = max(a - 0.05, 0.0); hit = 1.0; break; }
      a += max(left, 0.04) / pace;
      if (a >= run) { break; }
    }
    if (hit > 0.5) {
      for (var i = 0; i < 3; i++) { let m = (a + c) * 0.5; if (textureSampleLevel(F, edgeS, st + Dm * m * per, 0.0).x < 0.0) { c = m; } else { a = m; } }
      run = a;
    }
  }` : ''}
  let shift = Dm * run; let at = p + shift; let under = run * down;
  let mottle = nz(at / 1.9, vec2f(1.9), gx, gy);
  let each = mix(hash2(floor(at / fl.w)), 0.5, ss(fl.w * 0.2, fl.w * 0.6, fw));
  let grout = ${rich ? 'grid(at, fw, fl.w, 0.012)' : '0.0'};
  let vary = mix(mottle.x * 0.4 + mottle.y * 0.2 + each * 0.16 + 0.62, mottle.x * 0.12 + 0.94, pool);
  let area = sqrt(abs(gx.x * gy.y - gx.y * gy.x));
  var bed = paint(fl.rgb * vary * (1.0 - grout * mix(0.2, 0.1, pool)), code, at, max(area * 1.5, fw * 0.5));
  var dim = 1.0;
  ${rich ? `let face = mix(fl.rgb * 0.95, vec3f(0.08, 0.28, 0.55), (1.0 - ss(0.08, 0.12, under)) * pool);
  let corner = mix(ss(0.0, depth, textureSampleLevel(F, edgeS, st + shift * per, 0.0).x), ss(0.0, depth * 0.7, depth - under), hit);
  bed = mix(bed, face, hit) * mix(mix(0.7, 0.9, pool), 1.0, corner);
  dim = mix(1.0, mix(0.6, 0.85, pool), hit);` : ''}
  let keep = exp(-ab.rgb * (run + under * 0.8));
  let seen = mix(bd.rgb, bed, keep);

  let day = ss(-0.1, 0.1, u.sky.x);
  let size = mix(1.6, 4.2, pool);
  let shown = ss(0.0, 0.1, u.sky.x) * (1.0 - ss(0.012, 0.035, area / size)) * (1.0 - hit);
  var caus = 0.0;
  if (shown > 0.01) {
    let cq = (at - flow * time * 0.6) / size; let cx = gx / size * 1.3; let cy = gy / size * 1.3;
    let c1 = layer(cq, cx, cy, 1.0, 0.9, vec2f(0.03, 0.012) * time).t.w;
    let c2 = ${rich ? 'layer(cq, cx, cy, 0.73, -0.7, vec2f(-0.028, 0.02) * time).t.w' : 'w2.t.w'};
    caus = (min(c1, c2) * 2.6 + max(c1, c2) * 0.4 - 0.4) * mix(0.6, 1.15, grain.x) * shown;
  }
  let bright = ss(0.0, 0.3, u.sky.x) * (1.0 - saturate(u.wet.x));
  let gSun = mix(1.0, mix(0.21, ${rich ? '0.5' : '0.45'}, day), pool); let gSky = mix(1.0, mix(0.21, ${rich ? 'mix(0.85, 1.4, bright)' : '0.75'}, day), pool);
  let sheen = dot(sw, V.xz) * 3.0 + (carried.y - 0.5) * 0.5 * runs;
  let alb = seen * gSky * clamp(caus * mix(0.1, 0.18, pool) + sheen * mix(1.0, 1.8, pool) + 1.0, 0.7, 1.4);

  let up = saturate(u.sun.y); let sun = u.light.rgb * open(o.p + vec3f(0.0, 0.05, 0.0)); let local = lamps(o.p);
  let sunlit = seen * dim * gSun;
  var c = (sun * up * (sunlit + bed * keep * caus * mix(0.5, ${rich ? '0.7' : '0.25'}, pool)) + local * 0.5 * sunlit) / PI * (1.0 - Fr) * (1.0 - foam);
  c += u.amb.rgb * alb * (1.0 - Fr) * (1.0 - foam);
  c += ((sun * (up * 0.7 + 0.3)) / PI + u.amb.rgb) * FROTH * foam;
  let H = normalize(V + u.sun.xyz); let nh = max(dot(nW, H), 0.0); let a2 = 0.0004;
  let spec = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)) * 0.25 * (0.03 + 0.97 * pow(1.0 - saturate(dot(V, H)), 5.0));
  c += min(sun * spec * 0.6, vec3f(4.0)) * (1.0 - foam);

  let R0 = reflect(-V, nW); let R = normalize(vec3f(R0.x, max(R0.y, 0.015), R0.z));
  // Off screen, low rays in a courtyard mostly meet walls and trees.
  let walls = u.amb.rgb * 0.35 + u.light.rgb * 0.03;
  var refl = mix(walls, skyward(o.p, R), mix(0.45, 0.9, ss(0.1, 0.6, R.y)));
  ${steps ? `if (dist < 120.0) {
    let Rm = normalize(mix(R, vec3f(-V.x, V.y, -V.z), 0.4));
    let h = trace(o.p, Rm, 0.1, ${f(Math.pow(1200, 1 / steps))}, ${steps});
    if (h.z > 0.0) {
      let sm = vec2f(0.0, clamp(h.z * 0.04 + 1.0, 1.0, 3.5) * 0.004);
      refl = mix(refl, clamp(scene(h.xy) * 0.5 + scene(h.xy + sm) * 0.25 + scene(h.xy - sm) * 0.25, vec3f(0.0), vec3f(12.0)), edgeOf(h.xy));
    }
  }` : ''}
  c += refl * Fr * (1.0 - foam);
  return vec4f(haze(max(c, vec3f(0.0)), dist), 1.0);
}
`;
