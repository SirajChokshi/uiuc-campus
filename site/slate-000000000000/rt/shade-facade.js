// Painted windows of the facade family and architectural glass, after buildings/material.ts and materials/glazing.ts.

export const FACADE = /* wgsl */`
// Handed from surface() to light() within one invocation.
var<private> shGeo: vec3f;
var<private> shHasGeo: bool;
var<private> shLit: f32 = 1.0;
var<private> shPx: f32 = 0.0;

fn shHash(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
fn shNoise(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(shNoiseT, shRep, uv, lod); }
fn shTangent(n: vec3f) -> vec3f {
  let h = length(n.xz);
  return select(vec3f(1.0, 0.0, 0.0), vec3f(n.z, 0.0, -n.x) / max(h, 0.05), h > 0.05);
}
fn shStyle(i: u32, k: u32) -> vec4f { return textureLoad(shStyleT, vec2u((i & 127u) * 8u + k, i >> 7u), 0); }
/** Metres one pixel covers on a wall. */
fn shFoot(v: vec3f, dist: f32, n: vec3f) -> f32 {
  if (shPx > 0.0) { return max(shPx, 1e-4); }
  let facing = max(abs(dot(v, n)), 0.12);
  return max(dist * shU.eye.w / sqrt(facing * max(facing, 0.3)), 1e-4);
}

struct ShWin {
  cell: vec2f, size: vec2f, kind: u32, bits: u32,
  recess: f32, grid: vec2f, grp: f32, trim: vec3f, frame: vec3f, fw: f32,
  seed: f32, lit: f32, room: f32, band: f32, glass: vec3f, shutter: vec3f, accent: vec3f, lift: f32, drop: f32,
};
// bits as in buildings/style.ts: 1 sill, 2 lintel, 4 keystone, 8 surround, 16 shutters, 32 spandrel, 64 transom, 128 rail.
/** The size the style row gives an opening, where size is that rounded to fifteenths of the cell. */
fn shWinSize(size: vec2f, cell: vec2f, a: vec4f, bay: f32, grp: f32, cont: bool) -> vec2f {
  if (bay <= 0.05 || a.x <= 0.05 || a.y <= 0.0 || a.z <= 0.0) { return size; }
  let parts = ceil(bay / 25.5);
  let own = vec2f(select(min(a.y, bay), bay, cont) / bay, min(a.z / a.x, 1.0)) * cell;
  let gaps = select(0.0, 0.24 * grp / parts, grp > 1.0 && !cont);
  let near = abs(own - size) <= cell / 30.0 + vec2f(0.01 + gaps, 0.01);
  return select(size, max(own, vec2f(0.2)), near);
}
fn shWin(param: u32, extra: u32) -> ShWin {
  var w: ShWin;
  w.cell = max(vec2f(f32(param & 255u), f32((param >> 8u) & 255u)) * 0.1, vec2f(0.5));
  w.size = max(vec2f(f32((param >> 16u) & 15u), f32((param >> 20u) & 15u)) / 15.0 * w.cell, vec2f(0.2));
  w.kind = (param >> 24u) & 7u;
  let t = param >> 27u;
  w.bits = (t & 3u) | ((t & 4u) << 1u) | ((t & 8u) << 1u) | ((t & 16u) << 1u);
  if (extra > 0u && f32(extra) <= shU.giSize.w) {
    let i = extra - 1u;
    let s0 = shStyle(i, 0u); let s1 = shStyle(i, 1u); let s2 = shStyle(i, 2u); let s3 = shStyle(i, 3u);
    let s4 = shStyle(i, 4u); let s5 = shStyle(i, 5u); let s6 = shStyle(i, 6u); let s7 = shStyle(i, 7u);
    w.recess = clamp(s1.y, 0.0, 0.8); w.grid = clamp(s1.zw, vec2f(1.0), vec2f(12.0));
    w.trim = s2.rgb; w.bits |= u32(max(s2.w, 0.0)) & (4u | 64u | 128u | 2048u | 4096u);
    w.frame = s3.rgb; w.fw = select(clamp(s3.w, 0.02, 0.2), 0.05, s3.w <= 0.0);
    w.seed = s4.x; w.lit = s4.y; w.room = s4.z; w.band = s4.w;
    w.glass = s5.rgb; w.grp = clamp(round(s5.w), 1.0, 8.0);
    w.shutter = s6.rgb; w.lift = s6.w; w.accent = s7.rgb;
    w.drop = (s0.w + s0.z * 0.5 - s0.x * 0.5) * w.cell.y / max(s0.x, 0.5);
    // The baker took the gaps between grouped windows out of the width.
    if (w.grp > 1.0 && w.kind != 3u && w.kind != 4u) { w.size.x = min(w.size.x + 0.24 * w.grp, w.cell.x); }
    w.size = shWinSize(w.size, w.cell, s0, s7.w, w.grp, (w.kind == 3u || w.kind == 4u) && w.lift > -1.5);
    return w;
  }
  let h = shHash(vec2f(f32(param >> 16u), f32(extra) * 0.37 + 3.1));
  w.recess = select(0.2, 0.06, w.kind == 4u); w.grp = 1.0; w.fw = 0.05;
  w.grid = vec2f(clamp(round(w.size.x / 0.8), 1.0, 4.0), select(1.0, 2.0, w.size.y > 1.3));
  w.trim = vec3f(0.6, 0.55, 0.45); w.frame = select(vec3f(0.05, 0.045, 0.04), vec3f(0.7, 0.68, 0.62), h.x > 0.5);
  w.seed = h.y * 100.0; w.lit = 0.4; w.room = select(0.0, 1.0, w.cell.y < 3.4);
  w.glass = vec3f(0.034, 0.05, 0.05); w.shutter = vec3f(0.02, 0.05, 0.03); w.accent = vec3f(0.1, 0.03, 0.03);
  return w;
}

/** Signed distance to an opening, negative inside. */
fn shOpen(p: vec2f, h: vec2f, kind: u32, cont: f32) -> f32 {
  let ax = abs(p.x); let side = ax - h.x - cont * 100.0; let bot = -p.y - h.y;
  if (kind == 1u) {
    let rise = min(h.x, h.y * 0.9); let R = (h.x * h.x + rise * rise) / (rise * 2.0);
    return max(max(side, bot), select(-100.0, length(vec2f(p.x, p.y - (h.y - R))) - R, p.y > h.y - rise));
  }
  if (kind == 2u) {
    let R = h.x * 1.7; let sp = max(h.y - h.x * 1.55, 0.0);
    return max(max(side, bot), select(-100.0, length(vec2f(ax + R - h.x, p.y - sp)) - R, p.y > sp));
  }
  if (kind == 7u) { return (length(p / h) - 1.0) * min(h.x, h.y); }
  return max(side, abs(p.y) - h.y);
}
fn shCov(d: f32, aa: f32) -> f32 { return saturate(0.5 - d / aa); }
fn shRect(p: vec2f, x0: f32, x1: f32, y0: f32, y1: f32, aa: f32) -> f32 { return shCov(max(max(x0 - p.x, p.x - x1), max(y0 - p.y, p.y - y1)), aa); }

fn shF0(tint: vec3f, coat: f32) -> vec3f {
  let l = max(shLum(tint), 0.004);
  let hue = clamp(tint / l, vec3f(0.5), vec3f(1.8));
  return min(mix(vec3f(1.0), hue, mix(0.35, 0.6, coat)) * mix(0.12, 0.17, coat) * clamp(sqrt(l / 0.05), 0.85, 1.35), vec3f(0.4));
}
fn shSkyFill() -> vec3f { return mix(vec3f(shLum(shU.amb.rgb)), shU.amb.rgb, 0.55); }

struct ShGlass { col: vec3f, rough: f32, emis: vec3f, ao: f32, n: vec3f };

/** A street 128 m long and 32 m tall standing opposite: rgb albedo times coverage, a coverage. */
fn shStreet(x: f32, y: f32, tall: f32, lod: f32) -> vec4f {
  let t = textureSampleLevel(shStreetT, shWrap, vec2f(fract(x / 128.0), 1.0 - clamp(y / (tall * 32.0), 0.01, 0.99)), min(lod, 4.0));
  return vec4f(t.rgb / (shLum(t.rgb) + 0.62) * t.a, t.a);
}
fn shSum(x: f32, f: f32) -> f32 { let c = floor(x); return c * f + clamp(x - c - (0.5 - f * 0.5), 0.0, f); }
/** Share of a footprint w wide covered by openings of width f centred in each unit cell. */
fn shCover(x: f32, f: f32, w: f32) -> f32 { return (shSum(x + w * 0.5, f) - shSum(x - w * 0.5, f)) / w; }
/** Distance to the nearest glazing bar, negative on one. */
fn shBars(p: vec2f, h: vec2f, dg: f32, grid: vec2f, fw: f32, bits: u32, cont: f32) -> f32 {
  let inner = (p + h) / (h * 2.0);
  let l = abs(fract(inner * grid + 0.5) - 0.5) * h * 2.0 / grid;
  let bar = select(select(fw * 0.6, fw * 0.35, grid.x * grid.y > 6.0), fw, cont > 0.5);
  var fd = min(min(select(-dg - fw * 1.3, 10.0, (bits & 4096u) != 0u), l.x - bar * 0.6), select(10.0, l.y - bar * 0.6, grid.y > 1.5));
  if ((bits & 128u) != 0u) { fd = min(fd, abs(p.y) - fw * 0.7); }
  if ((bits & 64u) != 0u) { fd = min(fd, abs(p.y - (h.y - min(h.y * 0.5, 0.6))) - fw * 0.7); }
  return fd;
}

fn shGlaze(P: vec3f, V: vec3f, dist: f32, N: vec3f, T: vec3f, B: vec3f, f0c: vec3f, coat: f32, at: vec2f, size: vec2f, rid: vec2f, seed: f32, px: f32, edge: f32, sunIn: f32, room: f32, lit: f32, fac: vec2f, height: f32) -> ShGlass {
  let so = fract(vec2f(seed * 0.1371, seed * 0.2913)) * 97.0;
  let b = shHash(so + 11.3); let r1 = shHash(rid + so); let r2 = shHash(rid * 1.37 + so.yx + 23.7);
  let home = select(0.0, 1.0, room > 0.5 && room < 1.5);
  let open = step(1.5, room);
  let panes = vec2f(max(1.0, floor(size.x / 0.9 + 0.5)), clamp(round(size.y / 1.2), 1.0, 3.0));
  let psize = size / panes; let pc = (at + size * 0.5) / psize;
  let pid = clamp(floor(pc), vec2f(0.0), panes - 1.0); let pl = saturate(pc - pid) * 2.0 - 1.0;
  let ph = shHash(pid + rid * 7.7 + so.yx + 3.3);
  let nz = shNoise(fac / 3.0 + so, log2(max(px * 85.0, 1.0)));
  let keep = 1.0 - smoothstep(0.08, 0.3, px / min(psize.x, psize.y));
  let tilt = ((mix(r2.yz, ph.xy, 0.45) - 0.5) * mix(0.05, 0.025, coat) + pl * (ph.z - 0.5) * mix(0.015, 0.035, coat) + (nz.r - 0.5) * mix(0.006, 0.003, coat)) * keep;
  let pn = normalize(N + T * tilt.x + B * tilt.y);
  let grime = 0.5 * mix(1.0, 0.6, coat) * (ph.z * 0.8 + 0.6);
  let above = (pl.y + 1.0) * psize.y * 0.5;
  let dirt = clamp(grime * ((1.0 - smoothstep(0.0, 0.07, edge)) * (nz.g * 0.7 + 0.3) * 0.5 + (1.0 - smoothstep(0.0, 0.3, above)) * nz.g * 0.6
    + smoothstep(0.6, 1.0, nz.a) * smoothstep(0.4, 0.8, nz.g) * (1.0 - smoothstep(0.0, 1.2, size.y * 0.5 - at.y)) * 0.3 + nz.r * 0.08), 0.0, 0.8);

  let u1 = 1.0 - max(-dot(V, pn), 0.0); let u2 = u1 * u1; let u4 = u2 * u2;
  let F0 = f0c * (ph.y * 0.3 + 0.85) * mix(1.0, 0.6, dirt);
  let fres = mix(F0, vec3f(1.0), min(u4 * 1.5, 1.0)); let fr5 = u4 * u1;
  let R = reflect(V, pn);
  let along = mix(26.0, 36.0, b.x) / max(dot(R, N), 0.35);
  let sy = max(height, 0.5) + R.y * along;
  let sx = dot(P, T) + dot(R, T) * along + dot(N, vec3f(37.0, 0.0, 91.0)) + b.z * 128.0;
  let refl = shStreet(sx, sy, mix(0.95, 1.4, fract(b.y * 5.3)), log2(max(px * (along / max(dist, 1.0) + 1.0) * 12.0, 1.0)) + 0.5);
  let ground = 1.0 - smoothstep(-0.3, 0.3, sy);
  let block = max(refl.a, ground);
  let sky = shSkyFill(); let key = shU.light.rgb;
  let opp = sky * 1.4 + key * (max(-dot(shU.sun.xyz, N), 0.0) * 0.25 + 0.06);
  let groundC = mix(vec3f(0.16, 0.155, 0.15), vec3f(0.1, 0.13, 0.06), smoothstep(0.45, 0.6, nz.r * 0.3 + b.x * 0.6));
  let seen = refl.rgb;
  let scene = mix(mix(vec3f(shLum(seen)), seen, 0.6), groundC, ground) * opp;
  let cl = shNoise(R.xz / (max(R.y, 0.0) + 0.25) * 0.6, 0.5);
  let cloud = smoothstep(0.58, 0.72, cl.r * 0.6 + cl.g * 0.3 + cl.b * 0.1) * smoothstep(0.05, 0.25, R.y) * (1.0 - block) * 0.6;
  let mirror = (scene + (vec3f(shLum(sky)) * 2.6 + key * 0.2) * cloud) * fres;

  // Behind the glass: dim depth and a trace of daytime lamps.
  let u = saturate(at / size + 0.5);
  let e = min(min(u.x, 1.0 - u.x) * size.x, min(u.y, 1.0 - u.y) * size.y);
  let rim = mix(0.7, 1.0, smoothstep(0.0, max(px * 2.0, 0.3), e));
  let day = sky * 0.06 * mix(1.35, 0.65, u.y) * mix(0.7, 1.3, r1.z) * rim;
  let on = step(r1.y, saturate(lit * 1.3)) * mix(mix(0.8, 0.15, home), 1.0, open) * 0.06;
  let shown = step(fract(rid.x * 0.7549 + rid.y * 0.5698 + b.z + r2.x * 0.35), mix(0.5, 0.75, open));
  let ld = length((u - vec2f(fract(r2.y * 7.13), 0.8)) * vec2f(clamp(size.x / size.y, 0.8, 1.8), 1.0));
  let nearL = saturate(1.0 - ld / 1.3);
  let lamp = vec3f(1.0, 0.8, 0.6) * 0.5 * mix(0.08, 0.8, shown) * mix(0.08, 1.0, nearL * (nearL * 0.6 + 0.4)) * rim * on;
  let trans = vec3f(0.94, 1.0, 0.98) * mix(0.8, 0.36, coat);
  let passed = (day + lamp) * trans * (1.0 - shLum(fres)) * (1.0 - dirt * 0.6);
  let dust = vec3f(0.5, 0.47, 0.42) * (sky * 0.9 + key * sunIn * 0.25) * dirt * 0.35;
  return ShGlass(saturate((fres - fr5) / max(1.0 - fr5, 0.05)), mix(ph.x * 0.04 + 0.07, 0.4, dirt) + (1.0 - keep) * 0.06,
    passed + mirror + dust, (1.0 - block) * (1.0 - cloud * 0.6), pn);
}

fn shPaint(s: ptr<function, Surf>, m: f32, c: vec3f, N: vec3f) {
  (*s).albedo = mix((*s).albedo, c, m); (*s).n = mix((*s).n, N, m); (*s).rough = mix((*s).rough, 0.85, m);
  (*s).metal *= 1.0 - m; (*s).ao = mix((*s).ao, 1.0, m);
}

fn shFacade(s0: Surf) -> Surf {
  var s = s0;
  let w = shWin(s.param, s.extra);
  let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = rel / max(dist, 1e-4);
  let N = shGeo;
  let T = shTangent(N); let B = cross(N, T);
  let px = shFoot(V, dist, N); let aa = px * 1.5;
  let cont = select(0.0, 1.0, (w.kind == 3u || w.kind == 4u) && w.lift > -1.5);
  let coat = select(0.0, 1.0, w.kind == 4u);
  let park = w.kind == 6u;
  let id = floor(s.uv / w.cell); let q = s.uv - id * w.cell;
  let grp = select(w.grp, 1.0, cont > 0.5);
  let gw = w.size.x / grp; let gx = q.x - (w.cell.x - w.size.x) * 0.5;
  let gi = clamp(floor(gx / gw), 0.0, grp - 1.0);
  let h = vec2f(max(gw * 0.5 - select(0.0, 0.12, grp > 1.5), 0.05), w.size.y * 0.5);
  let gc = q - w.cell * 0.5;
  let c = vec2f(gx - (gi + 0.5) * gw, gc.y);
  let ghw = w.size.x * 0.5 + cont * 100.0;
  let d0 = shOpen(c, h, w.kind, cont);
  let near = 1.0 - smoothstep(0.06, 0.25, px);
  let farK = smoothstep(0.15, 0.45, px / min(gw, w.size.y));
  let wp = vec2f(dot(s.pos, T), dot(s.pos, B)) * 0.043;
  let nz = shNoise(wp, log2(max(px * 11.0, 1.0)));
  let wall = s.albedo;
  s.albedo *= nz.r * 0.16 + 0.92;
  let trimC = min(w.trim, vec3f(0.72)) * (nz.g * 0.2 + 0.88);
  let sunT = vec3f(dot(shU.sun.xyz, T), dot(shU.sun.xyz, B), dot(shU.sun.xyz, N));
  let under = -h.y;
  let room = (w.cell.y - w.size.y) * 0.5;
  var lit = 1.0;

  if (farK < 0.999) {
    // Weathering below sills.
    let below = saturate(1.0 - (under - c.y) / 1.4) * step(c.y, under) * step(abs(gc.x), ghw);
    s.albedo *= 1.0 - below * nz.b * 0.25 * (1.0 - cont);
    if (w.band > 0.01) {
      let y = fract((q.y + w.drop) / w.cell.y) * w.cell.y;
      shPaint(&s, shCov(y - w.band, aa) * (1.0 - farK), trimC, N);
    }
    if ((w.bits & 32u) != 0u) { shPaint(&s, shCov(abs(gc.x) - ghw, aa), w.accent * (nz.g * 0.2 + 0.85), N); }
    if ((w.bits & 16u) != 0u) {
      let sw = min(min(ghw * 0.9, 0.5), (w.cell.x - w.size.x) * 0.5 - 0.15);
      if (sw > 0.05) { shPaint(&s, shRect(vec2f(abs(gc.x), gc.y), ghw + 0.11, ghw + 0.11 + sw, under, h.y, aa), w.shutter * mix(1.0, step(0.5, fract(gc.y * 12.0)) * 0.3 + 0.8, near), N); }
    }
    if ((w.bits & 8u) != 0u) { shPaint(&s, shCov(d0 - select(0.2, 0.11, w.kind == 0u), aa), trimC, N); }
    // Trim standing proud of the wall throws a short shadow down it.
    let lean = sunT.xy / max(sunT.z, 0.15);
    if ((w.bits & 2u) != 0u) {
      let lx = ghw + 0.1; let lh = min(0.24, room);
      let sq = gc + lean * 0.08;
      lit *= 1.0 - shRect(sq, -lx, lx, h.y, h.y + lh, aa) * 0.8;
      shPaint(&s, shRect(gc, -lx, lx, h.y + 0.02, h.y + lh, aa), trimC, N);
    }
    if ((w.bits & 4u) != 0u) {
      let ky = c.y - h.y; let kw = ky * 0.25 + 0.11;
      shPaint(&s, shCov(max(abs(c.x) - kw, max(-ky - 0.12, ky - min(0.34, room - 0.04))), aa), trimC * 1.1, N);
    }
    if ((w.bits & 1u) != 0u) {
      let sx = ghw + 0.1; let sq = gc + lean * 0.1;
      lit *= 1.0 - shRect(sq, -sx, sx, under - 0.13, under, aa) * 0.8;
      s.ao *= 1.0 - 0.3 * shRect(gc, -sx, sx, under - 0.3, under - 0.12, aa + 0.1);
      shPaint(&s, shRect(gc, -sx, sx, under - 0.13, under, aa), trimC * 1.05, N);
    }
    if (w.kind == 5u) {
      shPaint(&s, shRect(gc, -ghw, ghw, -w.cell.y * 0.5, under, aa), w.accent, N);
      shPaint(&s, shRect(gc, -ghw, ghw, h.y + 0.12, min(w.cell.y * 0.5 - 0.05, h.y + 1.12), aa), w.accent * 0.9, N);
    }
    if (coat > 0.5 && cont > 0.5 && (w.bits & 2048u) == 0u) {
      shPaint(&s, max(shCov(h.x - abs(c.x) - w.fw, aa), shCov(w.cell.y * 0.5 - abs(gc.y) - w.fw, aa)), w.frame, N);
    }
  }

  let vt = vec3f(dot(V, T), dot(V, B), max(-dot(V, N), 0.08));
  let slope = vt.xy / vt.z;
  let open = shCov(d0, aa);
  let fw2 = clamp(vec2f(px) / w.cell, vec2f(1e-3), vec2f(1.0));
  let avg = shCover(s.uv.x / w.cell.x, select(w.size.x / w.cell.x, 1.0, cont > 0.5), fw2.x) * shCover(s.uv.y / w.cell.y, w.size.y / w.cell.y, fw2.y);
  let f0c = shF0(w.glass, coat);
  var g = ShGlass(vec3f(0.0), 0.1, vec3f(0.0), 1.0, N);
  var gm = 0.0; var gl = 1.0;
  if (open > 0.001 && farK < 0.999) {
    let p = c + slope * w.recess;
    let dg = shOpen(p, h, w.kind, cont);
    let glassM = shCov(dg, aa);
    let sideX = step(abs(p.y) - h.y, abs(p.x) - h.x - cont * 100.0);
    var rn = mix(-B * sign(slope.y), -T * sign(slope.x), sideX);
    if (w.kind == 7u) { let rd = normalize(p / h + 1e-4); rn = -(T * rd.x + B * rd.y); }
    let revC = min(mix(wall, w.trim, select(0.15, 0.8, (w.bits & 8u) != 0u)), vec3f(0.75)) * 0.8;
    let rimD = -dg - w.fw * 1.3;
    let fd = shBars(p, h, dg, w.grid, w.fw, w.bits, cont);
    let frameM = select(shCov(fd, aa) * mix(0.4, 1.0, near), 0.0, park || (w.bits & 2048u) != 0u);
    let sh = select(1.0, shCov(shOpen(p + sunT.xy / max(sunT.z, 0.1) * w.recess, h, w.kind, cont), aa), sunT.z > 0.02);
    if (park) {
      let depthK = saturate(0.5 + p.y / w.size.y);
      g = ShGlass(mix(revC, vec3f(0.03), glassM), mix(0.85, 0.9, glassM), shSkyFill() * 0.02 * (1.0 - depthK) * glassM, mix(0.6, 0.3, glassM), mix(rn, N, glassM));
      gl = mix(1.0, 0.2, glassM);
    } else {
      let span = max(1.0, floor(select(3.4, 6.0, cont > 0.5) / w.cell.x + 0.5));
      let rid = vec2f(floor(s.uv.x / (w.cell.x * span)), id.y);
      let at = select(p, vec2f(fract(s.uv.x / (w.cell.x * span)) * w.cell.x * span - w.cell.x * span * 0.5, p.y), cont > 0.5);
      let size = vec2f(select(h.x * 2.0, w.cell.x * span, cont > 0.5), w.size.y);
      let z = shGlaze(s.pos, V, dist, N, T, B, f0c, coat, at, size, rid, w.seed, px, max(min(-fd, rimD), 0.0), max(sunT.z, 0.0) * sh, w.room, w.lit, s.uv + slope * w.recess, s.pos.y - shU.sun.w);
      let clear = glassM * (1.0 - frameM);
      g = ShGlass(mix(revC, mix(z.col, min(w.frame, vec3f(0.7)), frameM), glassM), mix(0.85, mix(z.rough, 0.6, frameM), glassM), z.emis * clear,
        mix(0.6, mix(z.ao, 1.0, frameM), glassM), mix(rn, mix(z.n, N, frameM), glassM));
      gm = clear; gl = mix(1.0, sh, glassM);
    }
  }
  let m = mix(open, avg, farK);
  let farCol = select(f0c * 0.8, vec3f(0.04), park);
  let farE = select(shSkyFill() * 0.06 * mix(0.8, 0.36, coat), vec3f(0.0), park);
  s.albedo = min(mix(s.albedo, mix(g.col, farCol, farK), m), vec3f(0.85));
  s.emis += mix(g.emis, farE, farK) * m;
  s.rough = mix(s.rough, mix(g.rough, select(0.25, 0.9, park), farK), m);
  s.metal = mix(s.metal, mix(gm, select(1.0, 0.0, park), farK), m);
  s.ao = mix(s.ao, mix(g.ao, 0.7, farK), m);
  s.n = normalize(mix(s.n, mix(g.n, N, farK), m) + N * 1e-3);
  shLit = mix(mix(lit, 1.0, farK), mix(gl, 1.0, farK), m);
  shGeo = N; shHasGeo = true;
  return s;
}

/** Modelled panes: the same glazing, with the bars the game paints on them. */
fn shPane(s0: Surf) -> Surf {
  var s = s0;
  let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = rel / max(dist, 1e-4);
  let N = shGeo; let T = shTangent(N); let B = cross(N, T);
  let px = shFoot(V, dist, N);
  var cell = vec2f(3.2, 3.6); var h = vec2f(1.6, 1.8); var mid = vec2f(1.6, 1.8);
  var seed = 17.0; var coat = 0.0; var room = 0.0; var lit = 0.4; var frameM = 0.0; var frameC = vec3f(0.0); var edge = 0.5; var sh = 1.0;
  var uv = select(s.uv, vec2f(dot(s.pos, T), s.pos.y), all(s.uv == vec2f(0.0)));
  var styled = false; var grid = vec2f(1.0); var fw = 0.05; var bits = 0u; var grp = 1.0; var cont = 0.0; var recess = 0.0; var kind = 0u; var ww = 1.6;
  if (s.extra > 0u && f32(s.extra) <= shU.giSize.w) {
    let i = s.extra - 1u; let a = shStyle(i, 0u); let b = shStyle(i, 1u); let c = shStyle(i, 4u); let bay = shStyle(i, 7u).w;
    seed = c.x; lit = c.y; room = c.z; coat = select(0.0, 1.0, abs(b.x - 5.0) < 0.5);
    let lift = shStyle(i, 6u).w;
    if (bay > 0.05 && a.x > 0.5 && a.y > 0.1 && a.z > 0.1) {
      styled = true; cell = vec2f(bay, a.x); ww = a.y; h = a.yz * 0.5; mid = vec2f(bay * 0.5, a.w + a.z * 0.5);
      kind = u32(clamp(round(b.x) - 1.0, 0.0, 7.0)); recess = clamp(b.y, 0.0, 0.8); grid = clamp(b.zw, vec2f(1.0), vec2f(12.0));
      bits = u32(max(shStyle(i, 2u).w, 0.0)); grp = clamp(round(shStyle(i, 5u).w), 1.0, 8.0);
      let fr = shStyle(i, 3u); frameC = min(fr.rgb, vec3f(0.7)); fw = clamp(fr.w, 0.02, 0.2);
      cont = select(0.0, 1.0, (kind == 3u || kind == 4u) && lift > -1.5);
    }
  }
  let id = floor(uv / cell); let q = uv - id * cell;
  var p = q - mid;
  if (styled) {
    if (grp > 1.0 && cont < 0.5) { let gw = ww / grp; let gx = q.x - (cell.x - ww) * 0.5; p.x = gx - (clamp(floor(gx / gw), 0.0, grp - 1.0) + 0.5) * gw; h.x = max(gw * 0.5 - 0.12, 0.05); }
    let dg = shOpen(p, h, kind, cont);
    if (dg < 0.1) {
      let fd = shBars(p, h, dg, grid, fw, bits, cont); let aa = px * 1.5;
      edge = max(min(-fd, -dg - fw * 1.3), 0.0);
      let setBack = (bits & 512u) != 0u;
      if ((bits & 2048u) == 0u && (!setBack || (bits & 1024u) != 0u)) { frameM = shCov(fd, aa) * mix(0.4, 1.0, 1.0 - smoothstep(0.06, 0.25, px)); }
      let sunT = vec3f(dot(shU.sun.xyz, T), dot(shU.sun.xyz, B), dot(shU.sun.xyz, N));
      if (sunT.z > 0.02) { sh = shCov(shOpen(p + sunT.xy / max(sunT.z, 0.1) * recess, h, kind, cont) - 0.012, aa); }
    } else { p = clamp(p, -h, h); }
  }
  let z = shGlaze(s.pos, V, dist, N, T, B, s.albedo, coat, p, h * 2.0, id, seed, px, edge, max(dot(shU.sun.xyz, N), 0.0) * sh, room, lit, uv, s.pos.y - shU.sun.w);
  let farK = smoothstep(0.15, 0.45, px / min(h.x, h.y) * 0.5);
  frameM *= 1.0 - farK;
  s.albedo = mix(mix(z.col, s.albedo * 0.8, farK), frameC, frameM); s.rough = mix(mix(z.rough, 0.25, farK), 0.6, frameM);
  s.metal *= 1.0 - frameM;
  s.emis += mix(z.emis, shSkyFill() * 0.045, farK) * (1.0 - frameM); s.ao *= mix(mix(z.ao, 0.7, farK), 1.0, frameM);
  s.n = normalize(mix(z.n, N, max(farK, frameM)));
  shLit = mix(sh, 1.0, farK);
  shGeo = N; shHasGeo = true;
  return s;
}

// Call once per fragment, in uniform control flow or under diagnostic(off, derivative_uniformity).
fn surface(s: Surf) -> Surf {
  let fam = s.family & 255u;
  // The face's own plane, for shadow bias and window layout, free of normal-map relief.
  let dx = dpdx(s.pos); let dy = dpdy(s.pos);
  let c = cross(dx, dy); let l = length(c);
  let n = normalize(s.n);
  shGeo = n; shHasGeo = true;
  if (l > 1e-14) {
    let g = c / l * select(1.0, -1.0, dot(c, n) < 0.0);
    // On curved bodies the smooth normal serves better than facets.
    shGeo = select(g, n, fam >= 6u && dot(g, n) > 0.8);
    shPx = max(length(dx), length(dy));
  }
  if (fam == 1u && s.param != 0u) { return shFacade(s); }
  if (fam == 4u && s.metal > 0.5 && s.alpha > 0.99 && abs(s.n.y) < 0.7) { return shPane(s); }
  if (fam == 4u && s.alpha < 0.99) {
    // Blended glass: reflections stay whole while the body lets light through.
    var g = s; let V = normalize(s.pos - shU.eye.xyz);
    let u = 1.0 - abs(dot(V, normalize(s.n))); let u2 = u * u;
    g.alpha = mix(s.alpha, 1.0, u2 * u2 * u * 0.8);
    return g;
  }
  return s;
}
`;

// qfar: painted windows as the old engine drew them. Exact sizes come from the style row, each axis is filtered by
// its own footprint (buildings/popin/match-grid.ts) and painted trim stays at every distance.
// ?off=qfar leaves FACADE as it is above.
const QFAR = [
  [`  seed: f32, lit: f32, room: f32, band: f32, glass: vec3f, shutter: vec3f, accent: vec3f, lift: f32, drop: f32,
`,
  `  seed: f32, lit: f32, room: f32, band: f32, glass: vec3f, shutter: vec3f, accent: vec3f, lift: f32, drop: f32,
  run: f32, gap: f32, sill: f32, above: f32, styled: bool,
`],
  [`  w.bits = (t & 3u) | ((t & 4u) << 1u) | ((t & 8u) << 1u) | ((t & 16u) << 1u);
`,
  `  w.bits = (t & 3u) | ((t & 4u) << 1u) | ((t & 8u) << 1u) | ((t & 16u) << 1u);
  w.run = w.size.x; w.gap = 0.12; w.sill = (w.cell.y - w.size.y) * 0.5; w.above = w.sill;
`],
  [`    w.recess = clamp(s1.y, 0.0, 0.8); w.grid = clamp(s1.zw, vec2f(1.0), vec2f(12.0));
    w.trim = s2.rgb; w.bits |= u32(max(s2.w, 0.0)) & (4u | 64u | 128u | 2048u | 4096u);
`,
  `    w.recess = clamp(s1.y, 0.0, 0.8); w.grid = clamp(s1.zw, vec2f(1.0), vec2f(64.0));
    w.trim = s2.rgb; w.bits |= u32(max(s2.w, 0.0)) & (255u | 2048u | 4096u | 8192u | 16384u);
`],
  [`    if (w.grp > 1.0 && w.kind != 3u && w.kind != 4u) { w.size.x = min(w.size.x + 0.24 * w.grp, w.cell.x); }
`,
  `    if (w.grp > 1.0 && w.kind != 3u && w.kind != 4u) { w.size.x = min(w.size.x + 0.24 * w.grp, w.cell.x); }
    w.run = w.size.x;
    // The row keeps the exact sizes that param rounds to fifteenths. The baker scaled uv to the rounded cell.
    let bay = s7.w;
    if (bay > 0.05 && s0.x > 0.5 && s0.y > 0.1 && s0.z > 0.1) {
      let parts = ceil(bay / 25.5); let b0 = bay / parts;
      if (abs(b0 - w.cell.x) < 0.25 * b0 + 0.06 && abs(s0.x - w.cell.y) < 0.25 * s0.x + 0.06) {
        let k = w.cell / vec2f(b0, s0.x);
        let cont = (w.kind == 3u || w.kind == 4u) && w.lift > -1.5;
        let ww = select(min(s0.y, bay), s0.y, cont) / parts;
        w.gap = max(0.12, floor(floor(max(-s3.w, 0.0) + 0.5) / 64.0) / 100.0) * k.x;
        w.run = ww * k.x;
        w.size = vec2f(select(w.run, w.cell.x, cont), min(s0.z, s0.x) * k.y);
        w.sill = max(s0.w, 0.0) * k.y; w.above = max(s0.x - s0.w - s0.z, 0.0) * k.y;
        w.styled = true;
      }
    }
`],
  [`    passed + mirror + dust, (1.0 - block) * (1.0 - cloud * 0.6), pn);
}

`,
  `    passed + mirror + dust, (1.0 - block) * (1.0 - cloud * 0.6), pn);
}

// ---- qfar: the filter of buildings/popin/match-grid.ts. Each axis is filtered by its own footprint, so that
// storeys stay apart on walls seen at a slant, and single windows hold on longer.
/** Metres one pixel covers along and up the wall. */
fn shFoot2(rel: vec3f, V: vec3f, N: vec3f, T: vec3f, B: vec3f, px: f32) -> vec2f {
  let vn = dot(V, N); let k = 1.0 / select(vn, -0.05, abs(vn) < 0.05);
  let r = shU.toWorld[0].xyz; let u = shU.toWorld[1].xyz;
  let dx = r - V * (dot(r, N) * k); let dy = u - V * (dot(u, N) * k);
  let f = vec2f(length(vec2f(dot(dx, T), dot(dy, T))), length(vec2f(dot(dx, B), dot(dy, B))));
  return max(f * (px / max(max(length(dx), length(dy)), 1e-4)), vec2f(1e-4));
}
/** Opened length up to x of a row: in every period, count slots of pitch, each open over [from, from + width]. */
fn shRowSum(x: f32, period: f32, pitch: f32, count: f32, from_: f32, width: f32) -> f32 {
  let k = floor(x / period); let t = clamp(x - k * period, 0.0, pitch * count);
  let j = min(floor(t / pitch), count - 1.0);
  return k * width * count + j * width + clamp(t - j * pitch - from_, 0.0, width);
}
fn shRow(x: f32, f: f32, period: f32, pitch: f32, count: f32, from_: f32, width: f32) -> f32 {
  let h = f * 0.5;
  return saturate((shRowSum(x + h, period, pitch, count, from_, width) - shRowSum(x - h, period, pitch, count, from_, width)) / f);
}
/** Share of a footprint f wide around x that lies in [a, b]. */
fn shSpan(x: f32, a: f32, b: f32, f: f32) -> f32 { return saturate((min(x + f * 0.5, b) - max(x - f * 0.5, a)) / f); }
fn shBox(p: vec2f, x0: f32, x1: f32, y0: f32, y1: f32, f: vec2f) -> f32 { return shSpan(p.x, x0, x1, f.x) * shSpan(p.y, y0, y1, f.y); }
/** The same for a stretch repeated every period. */
fn shRepeat(x: f32, a: f32, b: f32, period: f32, f: f32) -> f32 {
  let w = clamp(b - a, 0.0, period);
  return shRow(x - a, min(f, period), period, period, 1.0, 0.0, w);
}

`],
  [`  let grp = select(w.grp, 1.0, cont > 0.5);
  let gw = w.size.x / grp; let gx = q.x - (w.cell.x - w.size.x) * 0.5;
  let gi = clamp(floor(gx / gw), 0.0, grp - 1.0);
  let h = vec2f(max(gw * 0.5 - select(0.0, 0.12, grp > 1.5), 0.05), w.size.y * 0.5);
`,
  `  let grp = select(w.grp, 1.0, cont > 0.5 && !w.styled);
  let gw = w.run / grp; let gx = q.x - (w.cell.x - w.run) * 0.5;
  let gi = clamp(floor(gx / gw), 0.0, grp - 1.0);
  let gap = select(0.0, w.gap, grp > 1.5);
  let h = vec2f(max(gw * 0.5 - gap, 0.05), w.size.y * 0.5);
`],
  [`  let farK = smoothstep(0.15, 0.45, px / min(gw, w.size.y));
`,
  `  let vt = vec3f(dot(V, T), dot(V, B), max(-dot(V, N), 0.08));
  let slope = vt.xy / vt.z;
  let curved = w.kind == 1u || w.kind == 2u || w.kind == 7u;
  let painted = w.lift < 0.01;
  let foot = shFoot2(rel, V, N, T, B, px);
  // Widen as cells near two pixels, against moire; a full period leaves their mean.
  let ff = min(foot * mix(vec2f(1.15), vec2f(2.0), smoothstep(vec2f(0.25), vec2f(0.5), foot / w.cell)), w.cell);
  let lapse = smoothstep(260.0, 420.0, dist);
  let later = max(smoothstep(0.25, 0.5, max(select(foot.x / w.cell.x, foot.x / max(w.cell.x, 4.0), cont > 0.5), foot.y / w.cell.y)), lapse);
  let far0 = smoothstep(0.15, 0.45, px / min(gw, w.size.y));
  let farK = select(far0, min(far0, later), painted);
`],
  [`  let room = (w.cell.y - w.size.y) * 0.5;
  var lit = 1.0;

  if (farK < 0.999) {
    // Weathering below sills.
    let below = saturate(1.0 - (under - c.y) / 1.4) * step(c.y, under) * step(abs(gc.x), ghw);
    s.albedo *= 1.0 - below * nz.b * 0.25 * (1.0 - cont);
    if (w.band > 0.01) {
      let y = fract((q.y + w.drop) / w.cell.y) * w.cell.y;
      shPaint(&s, shCov(y - w.band, aa) * (1.0 - farK), trimC, N);
    }
    if ((w.bits & 32u) != 0u) { shPaint(&s, shCov(abs(gc.x) - ghw, aa), w.accent * (nz.g * 0.2 + 0.85), N); }
    if ((w.bits & 16u) != 0u) {
      let sw = min(min(ghw * 0.9, 0.5), (w.cell.x - w.size.x) * 0.5 - 0.15);
      if (sw > 0.05) { shPaint(&s, shRect(vec2f(abs(gc.x), gc.y), ghw + 0.11, ghw + 0.11 + sw, under, h.y, aa), w.shutter * mix(1.0, step(0.5, fract(gc.y * 12.0)) * 0.3 + 0.8, near), N); }
    }
    if ((w.bits & 8u) != 0u) { shPaint(&s, shCov(d0 - select(0.2, 0.11, w.kind == 0u), aa), trimC, N); }
    // Trim standing proud of the wall throws a short shadow down it.
    let lean = sunT.xy / max(sunT.z, 0.15);
    if ((w.bits & 2u) != 0u) {
      let lx = ghw + 0.1; let lh = min(0.24, room);
      let sq = gc + lean * 0.08;
      lit *= 1.0 - shRect(sq, -lx, lx, h.y, h.y + lh, aa) * 0.8;
      shPaint(&s, shRect(gc, -lx, lx, h.y + 0.02, h.y + lh, aa), trimC, N);
    }
    if ((w.bits & 4u) != 0u) {
      let ky = c.y - h.y; let kw = ky * 0.25 + 0.11;
      shPaint(&s, shCov(max(abs(c.x) - kw, max(-ky - 0.12, ky - min(0.34, room - 0.04))), aa), trimC * 1.1, N);
    }
    if ((w.bits & 1u) != 0u) {
      let sx = ghw + 0.1; let sq = gc + lean * 0.1;
      lit *= 1.0 - shRect(sq, -sx, sx, under - 0.13, under, aa) * 0.8;
      s.ao *= 1.0 - 0.3 * shRect(gc, -sx, sx, under - 0.3, under - 0.12, aa + 0.1);
      shPaint(&s, shRect(gc, -sx, sx, under - 0.13, under, aa), trimC * 1.05, N);
    }
    if (w.kind == 5u) {
      shPaint(&s, shRect(gc, -ghw, ghw, -w.cell.y * 0.5, under, aa), w.accent, N);
      shPaint(&s, shRect(gc, -ghw, ghw, h.y + 0.12, min(w.cell.y * 0.5 - 0.05, h.y + 1.12), aa), w.accent * 0.9, N);
    }
    if (coat > 0.5 && cont > 0.5 && (w.bits & 2048u) == 0u) {
      shPaint(&s, max(shCov(h.x - abs(c.x) - w.fw, aa), shCov(w.cell.y * 0.5 - abs(gc.y) - w.fw, aa)), w.frame, N);
    }
  }

  let vt = vec3f(dot(V, T), dot(V, B), max(-dot(V, N), 0.08));
  let slope = vt.xy / vt.z;
  let open = shCov(d0, aa);
  let fw2 = clamp(vec2f(px) / w.cell, vec2f(1e-3), vec2f(1.0));
  let avg = shCover(s.uv.x / w.cell.x, select(w.size.x / w.cell.x, 1.0, cont > 0.5), fw2.x) * shCover(s.uv.y / w.cell.y, w.size.y / w.cell.y, fw2.y);
`,
  `  var lit = 1.0;

  // Painted trim stays at every distance.
  let below = saturate(1.0 - (under - c.y) / 1.4) * step(c.y, under) * step(abs(gc.x), ghw);
  s.albedo *= 1.0 - below * nz.b * 0.25 * (1.0 - cont) * (1.0 - farK);
  let floorY = fract((q.y + w.drop) / w.cell.y) * w.cell.y;
  if (w.band > 0.01) {
    shPaint(&s, shRepeat(floorY, 0.0, w.band, w.cell.y, ff.y), trimC, N);
    s.albedo *= 1.0 - shRepeat(floorY, w.cell.y - 0.12, w.cell.y, w.cell.y, ff.y) * 0.3 * near;
  }
  let pier = (w.cell.x - w.size.x) * 0.5;
  if ((w.bits & 32u) != 0u) {
    let widen = select(0.0, max(gap, min(0.11, pier - 0.02 + gap)) - gap, (w.bits & 16384u) != 0u && (w.bits & 8u) != 0u && cont < 0.5);
    shPaint(&s, select(shRepeat(gc.x, -ghw - widen, ghw + widen, w.cell.x, ff.x), 1.0, cont > 0.5), w.accent * (nz.g * 0.2 + 0.85), N);
  }
  if ((w.bits & 16u) != 0u) {
    let sw = min(min(ghw * 0.9, 0.5), pier - 0.15);
    if (sw > 0.05) { shPaint(&s, shBox(vec2f(abs(gc.x), gc.y), ghw + 0.11, ghw + 0.11 + sw, under, h.y, ff), w.shutter * mix(1.0, step(0.5, fract(gc.y * 12.0)) * 0.3 + 0.8, near), N); }
  }
  if ((w.bits & 8u) != 0u) {
    let sw = select(select(0.2, min(0.2, h.x * 0.25), w.kind == 7u), 0.11, w.kind == 0u);
    let box = select(shBox(c, -h.x - sw, h.x + sw, under - sw, h.y + sw, ff), shSpan(gc.y, under - sw, h.y + sw, ff.y), cont > 0.5);
    shPaint(&s, select(box, shCov(d0 - sw, aa), curved), trimC, N);
  }
  // Trim standing proud of the wall throws a short shadow down it.
  let lean = sunT.xy / max(sunT.z, 0.15);
  if ((w.bits & 2u) != 0u) {
    let lx = ghw + 0.14; let lh = max(min(0.26, w.above - 0.04), 0.04);
    let sq = gc + lean * 0.08;
    lit *= 1.0 - shBox(sq, -lx, lx, h.y, h.y + lh, ff) * 0.8;
    shPaint(&s, shBox(gc, -lx, lx, h.y + 0.04, h.y + lh, ff), trimC, N);
  }
  if ((w.bits & 4u) != 0u) {
    let ky = c.y - h.y; let kw = ky * 0.25 + 0.11;
    shPaint(&s, shCov(max(abs(c.x) - kw, max(-ky - 0.12, ky - min(0.34, w.above - 0.04))), aa), trimC * 1.1, N);
  }
  if ((w.bits & 1u) != 0u) {
    let sx = ghw + 0.1; let sq = gc + lean * 0.1;
    lit *= 1.0 - shBox(sq, -sx, sx, under - 0.13, under, ff) * 0.8;
    s.ao *= 1.0 - 0.3 * shBox(gc, -sx, sx, under - 0.3, under - 0.12, ff + vec2f(0.1));
    shPaint(&s, shBox(gc, -sx, sx, under - 0.13, under, ff), trimC * 1.05, N);
  }
  if (w.kind == 5u) {
    // Bulkhead down to the floor and sign band over the opening, measured from the storey line.
    let across = shRepeat(gc.x, -ghw, ghw, w.cell.x, ff.x);
    let head = w.sill + w.size.y;
    shPaint(&s, across * shRepeat(floorY, 0.0, w.sill, w.cell.y, ff.y), w.accent, N);
    shPaint(&s, across * shRepeat(floorY, head + 0.12, min(w.cell.y - 0.15, head + 1.12), w.cell.y, ff.y), w.accent * 0.9, N);
  }
  if (coat > 0.5 && cont > 0.5 && (w.bits & 2048u) == 0u) {
    shPaint(&s, max(shCov(h.x - abs(c.x) - w.fw, ff.x), shCov(floorY - w.fw, ff.y)), w.frame, N);
  }

  var recess = w.recess;
  var like = 0.0; var weight = 0.0; var gOpen = 0.0; var gSeen = 1.0; var gSide = 0.0;
  if (painted) {
    // Painted openings take the depth of the openings modelled in their place.
    let light = h.x * 2.0;
    let allGlass = coat > 0.5 && w.lift > -0.5 && (w.bits & 32u) == 0u;
    let carves = !allGlass && (cont > 0.5 || w.cell.x >= w.run + 0.08) && light >= 0.3 && w.size.y >= 0.3 && w.sill >= 0.04 && w.above >= 0.04;
    like = select(0.0, smoothstep(20.0, 50.0, dist), carves);
    let deep = select(select(clamp(recess + 0.02, 0.16, 0.6), max(0.14, recess), coat > 0.5), min(0.6, recess * 1.2), park);
    recess = mix(recess, deep, like);
    let shift = slope * recess;
    let back = max(-shift, vec2f(0.0));
    let left = max(vec2f(light, w.size.y) - abs(shift), vec2f(0.0));
    let from0 = (gw - light) * 0.5;
    let ax = select(shRow(gx, ff.x, w.cell.x, gw, grp, from0, light), 1.0, cont > 0.5);
    let ay = shRow(gc.y + h.y, ff.y, w.cell.y, w.cell.y, 1.0, 0.0, w.size.y);
    let bx = select(shRow(gx, ff.x, w.cell.x, gw, grp, from0 + back.x, left.x), 1.0, cont > 0.5);
    let by = shRow(gc.y + h.y, ff.y, w.cell.y, w.cell.y, 1.0, back.y, left.y);
    // Share of its box that a curved opening fills.
    let fill = select(select(select(1.0, 1.0 - min(h.x * 1.55, h.y) * 0.3 / w.size.y, w.kind == 2u), 1.0 - min(h.x, h.y * 0.9) * 0.215 / w.size.y, w.kind == 1u), 0.785, w.kind == 7u);
    let both = max(ax * ay, 1e-4);
    gOpen = ax * ay * fill;
    gSeen = saturate(bx * by / both);
    let jamb = (ax - bx) * ay;
    gSide = saturate(jamb / max(jamb + (ay - by) * bx, 1e-4));
    // Curved heads keep their own outline while it is resolved.
    weight = select(1.0, smoothstep(0.08, 0.25, max(foot.x / gw, foot.y / w.size.y)), curved);
  }
  let open = mix(shCov(d0, aa), gOpen, weight);
  let fw2 = clamp(vec2f(px) / w.cell, vec2f(1e-3), vec2f(1.0));
  let avg0 = shCover(s.uv.x / w.cell.x, select(w.size.x / w.cell.x, 1.0, cont > 0.5), fw2.x) * shCover(s.uv.y / w.cell.y, w.size.y / w.cell.y, fw2.y);
  let avg = mix(avg0, gOpen * gSeen, weight * (1.0 - lapse));
`],
  [`    let p = c + slope * w.recess;
    let dg = shOpen(p, h, w.kind, cont);
    let glassM = shCov(dg, aa);
    let sideX = step(abs(p.y) - h.y, abs(p.x) - h.x - cont * 100.0);
    var rn = mix(-B * sign(slope.y), -T * sign(slope.x), sideX);
    if (w.kind == 7u) { let rd = normalize(p / h + 1e-4); rn = -(T * rd.x + B * rd.y); }
`,
  `    var p = c + slope * recess;
    let dg0 = shOpen(p, h, w.kind, cont);
    let glassM = mix(shCov(dg0, aa), gSeen, weight);
    let sideX = mix(step(abs(p.y) - h.y, abs(p.x) - h.x - cont * 100.0), gSide, weight);
    var rn = normalize(mix(-B * sign(slope.y + 1e-5), -T * sign(slope.x + 1e-5), sideX) + N * 1e-3);
    if (w.kind == 7u) { let rd = normalize(p / h + 1e-4); rn = -(T * rd.x + B * rd.y); }
    if (weight > 0.0 && !curved) {
      // The glass seen from beside an opening belongs to that opening.
      let inside = vec2f(select(clamp(p.x, -h.x, h.x), p.x, cont > 0.5), clamp(p.y, -h.y, h.y));
      p = mix(p, inside, weight);
    }
    let dg = shOpen(p, h, w.kind, cont);
`],
  [`    let sh = select(1.0, shCov(shOpen(p + sunT.xy / max(sunT.z, 0.1) * w.recess, h, w.kind, cont), aa), sunT.z > 0.02);
`,
  `    let sh = select(1.0, shCov(shOpen(p + sunT.xy / max(sunT.z, 0.1) * recess, h, w.kind, cont), aa), sunT.z > 0.02);
`],
  [`      let z = shGlaze(s.pos, V, dist, N, T, B, f0c, coat, at, size, rid, w.seed, px, max(min(-fd, rimD), 0.0), max(sunT.z, 0.0) * sh, w.room, w.lit, s.uv + slope * w.recess, s.pos.y - shU.sun.w);
`,
  `      let z = shGlaze(s.pos, V, dist, N, T, B, f0c, coat, at, size, rid, w.seed, px, max(min(-fd, rimD), 0.0), max(sunT.z, 0.0) * sh, w.room, w.lit, s.uv + slope * recess, s.pos.y - shU.sun.w);
`],
  [`      gm = clear; gl = mix(1.0, sh, glassM);
    }
`,
  `      gm = clear; gl = mix(1.0, sh, glassM);
    }
    // The occlusion baked into modelled glass.
    g.col *= mix(1.0, 0.91, like); g.ao *= mix(1.0, 0.85, like); g.emis *= mix(1.0, 0.96, like);
`],
  [`      kind = u32(clamp(round(b.x) - 1.0, 0.0, 7.0)); recess = clamp(b.y, 0.0, 0.8); grid = clamp(b.zw, vec2f(1.0), vec2f(12.0));
`,
  `      kind = u32(clamp(round(b.x) - 1.0, 0.0, 7.0)); recess = clamp(b.y, 0.0, 0.8); grid = clamp(b.zw, vec2f(1.0), vec2f(64.0));
`],
  [`    if (grp > 1.0 && cont < 0.5) { let gw = ww / grp; let gx = q.x - (cell.x - ww) * 0.5; p.x = gx - (clamp(floor(gx / gw), 0.0, grp - 1.0) + 0.5) * gw; h.x = max(gw * 0.5 - 0.12, 0.05); }
`,
  `    if (grp > 1.0) { let gw = ww / grp; let gx = q.x - (cell.x - ww) * 0.5; p.x = gx - (clamp(floor(gx / gw), 0.0, grp - 1.0) + 0.5) * gw; h.x = max(gw * 0.5 - 0.12, 0.05); }
`],
];

/** FACADE with qfar's painted windows. Code that has another shape is left as it is. */
export function qfarFacade(code) {
  if (!QFAR.every(([a]) => code.includes(a))) return code;
  const out = QFAR.reduce((c, [a, b]) => c.replace(a, () => b), code);
  // Where another fix already sized these windows, it keeps only the ones left unstyled here.
  return out.replace(/    w.size = (shWinSize\([^\n]*\));/, (_, call) => `    w.size = select(${call}, w.size, w.styled);`);
}
