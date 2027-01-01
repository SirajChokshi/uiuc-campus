// What wet ground mirrors: traced on screen, and beyond the screen found in the shelter map and lit by the
// irradiance volume and the sky cube. Lane `pool`.
import { fl } from '../shade-gpu.js';

const SKY = /* wgsl */`
/** Sky mirrored toward R. The cube carries the shapes of cloud; its level is brought to that of the seen dome. */
fn rwpSky(R: vec3f, rough: f32) -> vec3f {
  let dome = rwDome(R);
  let F = rw.u_pool[1];
  if (F.z <= 0.0) { return dome; }
  let up = normalize(vec3f(R.x, max(R.y, 0.2), R.z));
  let c = textureSampleLevel(rwpCube, rwpLin, up, rough * min(F.w, 5.0)).rgb;
  let m = textureSampleLevel(rwpCube, rwpLin, vec3f(0.0, 1.0, 0.0), F.w).rgb;
  let shape = clamp(c / max(shLum(m), 1e-4), vec3f(0.0), vec3f(4.0));
  let seen = shape * shLum(rw.zen.rgb) * rw.u_pool[3].x;
  // Under a closed deck only the brightness of the clouds carries over.
  let held = mix(seen, vec3f(shLum(seen)) * dome / max(shLum(dome), 1e-4), rw.a.x);
  let bolt = rw.light.w * (0.6 + 2.5 * pow(saturate(dot(R, rw.flash.xyz)), 6.0));
  return mix(dome, held * mix(0.85, 1.0, smoothstep(0.0, 0.5, R.y)) + vec3f(0.8, 0.88, 1.0) * bolt * shLum(rw.air.rgb) * 2.0, F.z * smoothstep(0.0, 0.25, R.y) * 0.6);
}

/** Light leaving a wall or crown at q that faces back along R. */
fn rwpBody(q: vec3f, R: vec3f, tree: f32, rise: f32) -> vec3f {
  let back = normalize(vec3f(-R.x, 0.0, -R.z) + vec3f(1e-4, 0.0, 0.0));
  let skyL = rw.light.rgb * rw.k.x;
  let lit = rwpLit(q, back, skyL);
  // Storeys and bays on walls, clumps in crowns.
  let along = dot(q.xz, vec2f(-back.z, back.x));
  let wall = textureSampleLevel(rwpMap, rwpRep, vec2f(along / 40.0, q.y / 30.0), 1.5);
  let floor_ = 0.8 + 0.2 * smoothstep(0.2, 0.5, abs(fract(rise / 3.4) - 0.5) * 2.0);
  let albW = vec3f(0.2, 0.185, 0.17) * (0.65 + 0.7 * wall.a) * floor_;
  let albT = vec3f(0.07, 0.085, 0.06) * (0.6 + 0.8 * wall.r);
  let alb = mix(albW, albT, tree);
  return alb * lit * mix(0.8, 1.15, smoothstep(0.0, 12.0, rise)) * rw.u_pool[2].x;
}
`;

/** Light arriving on a face at q turned toward n. */
export const litWGSL = (gi) => gi ? /* wgsl */`
fn rwpLit(q: vec3f, n: vec3f, skyL: vec3f) -> vec3f {
  if (!giLive()) { return skyL * 0.6; }
  giLocate(q, n, false);
  let g = giRead(n, 0.1);
  // The volume's own light, held near what an even sky gives so that no face goes black.
  let even = skyL * mix(0.35, 0.9, saturate(g.a * 1.6));
  let l = max(shLum(g.rgb), 1e-5); let e = max(shLum(even), 1e-5);
  return mix(even, g.rgb * clamp(l / e, 0.6, 1.6) * e / l, 0.6);
}
` : /* wgsl */`
fn rwpLit(q: vec3f, n: vec3f, skyL: vec3f) -> vec3f { return skyL * 0.6; }
`;

export const TRACE = (steps, gi) => {
  const far = steps < 16 ? 4 : 7, taps = steps < 16 ? 1 : 3;
  return litWGSL(gi) + SKY + /* wgsl */`
fn rwZ(st: vec2f) -> f32 { return textureLoad(srcT, clamp(vec2i(st * vec2f(textureDimensions(srcT))), vec2i(0), vec2i(textureDimensions(srcT)) - 1), 0).a; }
fn thick(z: f32) -> f32 { return 0.8 + z * 0.06; }
fn rwpSrc(st: vec2f) -> vec3f {
  let c = max(textureSampleLevel(srcT, lin, clamp(st, vec2f(0.002), vec2f(0.998)), 0.0).rgb, vec3f(0.0));
  // Bright points are held in, so that one texel cannot flash.
  let cap = mix(1.0 + 8.0 * shLum(rw.light.rgb), 12.0, rw.x.x);
  return c / (1.0 + shLum(c) / cap);
}

/** What lies along R from p beyond what the screen shows. */
fn rwpBeyond(p: vec3f, R: vec3f, rough: f32) -> vec3f {
  let sky = rwpSky(R, rough);
  let open = smoothstep(0.05, 0.6, rwToward(p + vec3f(0.0, 0.3, 0.0), R));
  let flat_ = mix(rw.gnd.rgb * 1.6, sky, open);
  let c0 = rwCover(p + vec3f(0.0, 0.5, 0.0));
  if (c0.w <= 0.0) { return flat_; }
  var t = 2.0; var prev = 0.0; var hit = -1.0; var cv = c0;
  let lobe = 0.03 + rough * rough * 0.8;
  var veil = 0.0;
  for (var k = 0; k < ${far}; k++) {
    let q = p + R * t;
    let c = rwCover(q);
    if (c.w <= 0.0) { break; }
    let rise = c.z - c.y;
    if (rise > 2.0) {
      let under = c.z - q.y;
      veil = max(veil, smoothstep(-lobe * t - 0.5, lobe * t + 0.5, under) * smoothstep(-0.7, 0.5, q.y - c.y));
      if (under > 0.0) { hit = t; cv = c; break; }
    }
    prev = t; t = t * ${fl(steps < 16 ? 2.4 : 1.7)} + 1.0;
  }
  if (hit < 0.0) {
    // Grazing past a roof still dims the sky a little.
    return mix(flat_, mix(sky, mix(sky, rw.gnd.rgb * 1.6, 0.5), max(veil, (1.0 - open) * 0.6)), c0.w);
  }
  // Close in on the face.
  var lo = prev; var hi = hit;
  for (var b = 0; b < ${steps < 16 ? 1 : 2}; b++) {
    let m = (lo + hi) * 0.5; let q = p + R * m; let c = rwCover(q);
    if (c.z - c.y > 2.0 && c.z > q.y) { hi = m; cv = c; } else { lo = m; }
  }
  let q = p + R * hi;
  let foot = rwCover(vec3f(q.x, cv.y + 0.3, q.z) + vec3f(R.x, 0.0, R.z) * 1.5);
  let tree = smoothstep(0.15, 0.4, foot.x);
  let rise = q.y - cv.y;
  var body = rwpBody(q - R * 1.5, R, tree, rise);
  // Where the same wall shows on screen, its colour is borrowed.
  let vq = (shU.view * vec4f(q, 1.0)).xyz;
  if (vq.z < -1.0) {
    let st = toUV(vq); let inn = clamp(st, vec2f(0.03), vec2f(0.97));
    let out_ = length(st - inn);
    let zs = rwZ(inn);
    let same = (1.0 - smoothstep(0.15, 0.4, abs(zs + vq.z) / -vq.z)) * (1.0 - smoothstep(0.0, 0.35, out_));
    if (same > 0.0) {
      let s = (rwpSrc(inn + vec2f(0.01, 0.02)) + rwpSrc(inn - vec2f(0.01, 0.02))) * 0.5;
      body = mix(body, s, same * 0.7);
    }
  }
  // Haze between the water and the face.
  body = mix(body, rw.air.rgb, (1.0 - exp(-rw.b.x * hi)) * rw.air.w);
  // Under a crown the gap below the leaves stays open; a wide lobe sees past the top.
  let gap = tree * (1.0 - smoothstep(1.5, 4.0, rise));
  let solid = (1.0 - gap * 0.7) * mix(1.0, 0.85, tree) * (1.0 - 0.5 * saturate(rough * 1.5) * (1.0 - smoothstep(0.0, lobe * hi * 2.0 + 1.0, cv.z - q.y)));
  return mix(flat_, mix(sky, body, solid), c0.w);
}

@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let s = textureLoad(specT, c, 0);
  if (s.w < 0.004) { return vec4f(0.0); }
  let px = min(c * 2, vec2i(shU.size.xy) - 1); let d = textureLoad(srcT, c, 0).a;
  let p = vpos(uvOf(px), d); let I = normalize(p);
  let nw = normalize(vec3f(s.x, sqrt(max(1.0 - dot(s.xy, s.xy), 0.05)), s.y));
  let n = faceOut(dirV(nw), -I); let R = reflect(I, n);
  let wp = toW(p); let wr = dirW(R);
  let rough = s.z;
  let o = p + n * (d * 0.004 + 0.03);
  let len = select(150.0, min(150.0, (-o.z - 0.15) / max(R.z, 1e-3)), R.z > 1e-3);
  let e = o + R * max(len, 0.0);
  let a = toUV(o); let full = toUV(e) - a;
  let ex = select(a, 1.0 - a, full > vec2f(0.0)) / max(abs(full), vec2f(1e-6));
  let cl = saturate(min(ex.x, ex.y)); let seg = full * cl;
  let w0 = 1.0 / -o.z; let dw = (1.0 / -e.z - w0) * cl;
  // A fixed offset: one that changes each frame crawls in motion.
  let jit = 0.25 + 0.5 * shIgn(vec2f(c));
  var prev = 0.0; var hit = -1.0; var hz = 0.0; var front = true; var tries = 0;
  // A blurred film needs fewer steps than still water.
  let count = select(${steps}, ${(steps * 3) >> 2}, rough > 0.28);
  for (var k = 0; k < count; k++) {
    let q = (f32(k) + jit) / f32(count); let t = q * q * 0.8 + q * 0.2 + 0.004;
    let z = 1.0 / (w0 + dw * min(t, 1.0)); let zs = rwZ(a + seg * min(t, 1.0));
    if (z > zs && zs < 5000.0 && (front || z - zs < thick(zs))) {
      var lo = prev; var hi = min(t, 1.0); hz = zs;
      for (var b = 0; b < 4; b++) { let m = (lo + hi) * 0.5; let zm = rwZ(a + seg * m); if (1.0 / (w0 + dw * m) > zm) { hi = m; hz = zm; } else { lo = m; } }
      if (1.0 / (w0 + dw * hi) - hz < thick(hz) * 2.0) { hit = hi; break; }
      tries++; if (tries > 2) { break; }
    }
    prev = t; front = z <= zs;
  }
  var seen = vec3f(0.0); var conf = 0.0;
  if (hit >= 0.0) {
    let q = a + seg * hit; let trav = length(vpos(q, hz) - o);
    let edge = min(q, 1.0 - q);
    conf = smoothstep(0.0, 0.12, edge.x) * smoothstep(0.0, 0.22, edge.y) * (1.0 - smoothstep(0.15, 0.6, R.z)) * (1.0 - smoothstep(100.0, 150.0, trav));
    // Rough wet ground stretches what it mirrors toward the eye.
    let r = clamp(rough * rough * 1.6 * trav / (d + trav), 0.002, 0.06) * rwNightSpread();
    let asp = shU.size.y * shU.size.z;
    var acc = rwpSrc(q);
    for (var k = 1; k <= ${taps}; k++) {
      let y = f32(k) / ${fl(taps)} * r; let x = (f32(k & 1) - 0.5) * r * 0.6 * asp;
      acc += rwpSrc(q + vec2f(x, y)) + rwpSrc(q - vec2f(x, y));
    }
    seen = acc / ${fl(1 + 2 * taps)};
  }
  var rad = seen;
  if (conf < 0.98) { rad = mix(rwNightFar(rwpBeyond(wp, wr, rough)), seen, conf); }
  return vec4f(rad, d);
}`;
};

export const FILTER = /* wgsl */`
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let c = vec2i(i.pos.xy); let dim = vec2f(textureDimensions(trT)); let hi = vec2i(dim) - 1; let m = textureLoad(trT, c, 0);
  if (m.a <= 0.0) { return m; }
  let sp = textureLoad(specT, c, 0); let r = sp.z;
  // Reach in texels, in proportion to the image so that it holds at any resolution.
  let reach = (1.5 + r * r * 0.1 * dim.y) * rw.u_pool[2].y;
  let tol = 1.0 / (m.a * 0.12 + 0.2);
  var s = vec4f(m.rgb, 1.0);
  let n = select(5, 3, rw.u_pool[0].w > 0.5);
  for (var j = 1; j <= n; j++) {
    let f = f32(j) / f32(n);
    let y = max(f32(j), reach * f * f + f * 1.5);
    let x = (f32(j & 1) * 2.0 - 1.0) * max(1.0, reach * 0.22 * (1.0 - f * 0.5));
    for (var k = -1; k <= 1; k += 2) {
      let o = vec2i(round(vec2f(x, y) * f32(k)));
      let v = textureLoad(trT, clamp(c + o, vec2i(0), hi), 0);
      let w = step(0.001, v.a) * saturate(1.0 - abs(v.a - m.a) * tol) * (1.0 - f * 0.7);
      s += vec4f(v.rgb * w, w);
    }
  }
  for (var k = -1; k <= 1; k += 2) {
    let v = textureLoad(trT, clamp(c + vec2i(k, 0), vec2i(0), hi), 0);
    let w = step(0.001, v.a) * saturate(1.0 - abs(v.a - m.a) * tol) * 0.6;
    s += vec4f(v.rgb * w, w);
  }
  var col = s.rgb / s.w;
  return vec4f(rwNightRefl(col, c, sp, m.a), m.a);
}
`;
