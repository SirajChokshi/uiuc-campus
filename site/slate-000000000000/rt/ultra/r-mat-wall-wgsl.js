// Shading of generated walls. Relief shadows, cavity and joints arrive in the three maps the renderer samples anyway.
const fl = (x) => { const s = String(+(+x).toPrecision(7)); return /[.e]/.test(s) ? s : s + '.0'; };


/** Lookup of round towers and of how open the surroundings are, from the tail of the wall table. */
function setting({ towers: T, open: G }) {
  let f = '';
  if (T) f += /* wgsl */`
/** Whether p lies on one of the round painted towers. */
fn matWallTower(p: vec3f) -> bool {
  let g = floor((p.xz - vec2f(${fl(T.x0)}, ${fl(T.z0)})) / ${fl(T.cell)});
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${fl(T.w)} || g.y >= ${fl(T.h)}) { return false; }
  let head = matWallT[${T.heads}u + u32(g.y) * ${T.w}u + u32(g.x)];
  for (var i = 0u; i < (head & 255u); i++) {
    let q = ${T.at}u + matWallT[${T.list}u + (head >> 8u) + i] * 6u;
    let d = p.xz - vec2f(matWallF(q), matWallF(q + 1u)); let r = matWallF(q + 2u);
    if (dot(d, d) < r * r && p.y > matWallF(q + 3u) && p.y < matWallF(q + 4u)) { return true; }
  }
  return false;
}
`;
  if (G) f += /* wgsl */`
fn matWallOpenAt(i: i32, j: i32) -> f32 {
  let k = u32(clamp(j, 0, ${G.h - 1}) * ${G.w} + clamp(i, 0, ${G.w - 1}));
  return f32((matWallT[${G.at}u + (k >> 2u)] >> ((k & 3u) * 8u)) & 255u) / 255.0;
}
/** 1 among low, scattered buildings, 0 in dense town blocks. */
fn matWallOpen(p: vec2f) -> f32 {
  let g = (p - vec2f(${fl(G.x0)}, ${fl(G.z0)})) / ${fl(G.cell)} - 0.5;
  let c = floor(g); let t = g - c; let i = i32(c.x); let j = i32(c.y);
  return mix(mix(matWallOpenAt(i, j), matWallOpenAt(i + 1, j), t.x), mix(matWallOpenAt(i, j + 1), matWallOpenAt(i + 1, j + 1), t.x), t.y);
}
`;
  return f;
}

const RIBS = /* wgsl */`
/** Metres one pixel covers along and up a surface, worked out from the view so that no mip bias enters. */
fn matWallFoot(N: vec3f, V: vec3f, dist: f32) -> vec2f {
  let R = shU.toWorld[0].xyz; let U = shU.toWorld[1].xyz; let F = -shU.toWorld[2].xyz;
  let w = dist * shU.eye.w * max(dot(V, F), 0.1);
  let nv = dot(N, V); let inv = 1.0 / select(min(nv, -0.04), max(nv, 0.04), nv > 0.0);
  let a = (R - V * (dot(N, R) * inv)) * w; let b = (U - V * (dot(N, U) * inv)) * w;
  let T = shTangent(N); let B = cross(N, T);
  return vec2f(length(vec2f(dot(a, T), dot(b, T))), length(vec2f(dot(a, B), dot(b, B))));
}
/** Share of a wave's contrast left once a pixel covers q of its period: eased early and gone before it can alias. */
fn matWallKeep(q: f32) -> f32 { return exp(-4.0 * q * q) * (1.0 - smoothstep(0.28, 0.46, q)); }
`;

/** Corrugated sheet keeps the maps it came with and gains the wear its vertices lack. */
const sheetWGSL = (on) => /* wgsl */`
fn matWallSheet(s0: Surf) -> Surf {
  var s = s0;
  let m = uMat();
  if (${on('wear')} && m.ok) {
    let N = m.n; let rel = s.pos - shU.eye.xyz; let dist = length(rel);
    let px = dist * shU.eye.w / sqrt(max(abs(dot(rel / max(dist, 1e-4), N)), 0.1));
    let wp = m.uv / m.scale;
    let wall = 1.0 - smoothstep(0.3, 0.6, abs(N.y));
    // Broad uneven fading, and rain streaks running down the ribs.
    let ft = matWallFoot(N, rel / max(dist, 1e-4), dist);
    let broad = shNoise(wp * 0.09, log2(max(max(px, ft.x * 0.6) * 23.0, 1.0)));
    // Streaks are a third of a metre apart; they blur away as a pixel nears that.
    let run = mix(shNoise(wp * vec2f(0.035, 0.06) + broad.r * 0.03, log2(max(max(px * 9.0, ft.x * 12.0), 1.0))).a, 0.5, smoothstep(0.08, 0.25, ft.x));
    // Each sheet, about a metre wide, aged a little differently.
    let id = floor(wp.x / 0.92);
    let one = (matWallU(matWallHash(i32(id), i32(floor(dot(s.pos.xz, N.xz) * 0.5)), 7u)).x - 0.5) * (1.0 - smoothstep(0.12, 0.35, max(px, ft.x)));
    // Splash near the foot, where the mesh counts height from the building's base.
    let foot = select(0.0, 1.0 - smoothstep(0.0, 0.8 + broad.g * 1.6, wp.y), abs(wp.y - s.pos.y) > 0.05) * wall;
    let dirt = saturate(smoothstep(0.4, 0.85, run) * smoothstep(0.25, 0.75, broad.r) * 0.7 * mix(0.4, 1.0, wall) + foot * (0.35 + run * 0.4));
    // The sheet's ribs, 24 to a tile, drawn as the wave its maps hold and filtered over the pixel's width across
    // them. Sampled and deepened, that wave beat against the pixels into moire.
    let keep = matWallKeep(ft.x * 24.0 * abs(m.scale.x));
    let ph = fract(m.uv.x * 24.0) * 6.2831853;
    let T = shTangent(N) * sign(m.scale.x);
    let lean = -cos(ph) * 0.5 * keep;
    let tilt = T * lean;
    s.n = normalize(N + tilt * 1.8);
    let grain = 1.0 + 0.45 * sin(ph) * keep;
    let shade = mix(0.1 * abs(dot(T, shU.sun.xyz)), saturate(-dot(tilt, shU.sun.xyz)) * 0.8, keep);
    s.albedo = m.tint.rgb * grain * (1.0 - shade) * (0.95 + (broad.g - 0.5) * 0.2 + one * 0.14);
    // Where single ribs are lost, the laps between sheets still mark the wall.
    let lap = wp.x / 0.92; let lq = ft.x / 0.92;
    s.albedo *= 1.0 - (matWallLine(fract(lap + 0.5) - 0.5, 0.03, max(lq, 1e-3)) - 0.06) * 0.35 * (1.0 - keep) * (1.0 - smoothstep(0.15, 0.4, lq));
    s.ao = m.tint.a * 0.97;
    s.albedo *= mix(vec3f(1.0), vec3f(0.68, 0.65, 0.6), dirt);
    s.rough += dirt * 0.15 + (broad.g - 0.5) * 0.1;
  }
  return matFit(s, 0u);
}
`;

export const wallWGSL = ({ row, strip, on, towers, open, sheet, clad, calmed }) => /* wgsl */`
var<private> matWallLit: f32 = 1.0;
var<private> matWallCav: f32 = 1.0;

fn matWallF(i: u32) -> f32 { return bitcast<f32>(matWallT[i]); }
fn matWallHash(a: i32, b: i32, c: u32) -> u32 {
  var h = (bitcast<u32>(a) * 0x8da6b343u) ^ (bitcast<u32>(b) * 0xd8163841u) ^ (c * 0xcb1ab31fu);
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; h ^= h >> 15u;
  return h;
}
fn matWallU(h: u32) -> vec3f { return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }

/** Coverage of a line of half width w at distance d, filtered over a pixel. */
fn matWallLine(d: f32, w: f32, px: f32) -> f32 {
  let e = max(w, px * 0.5);
  return (1.0 - smoothstep(e - px * 0.5, e + px * 0.5, abs(d))) * (w / e);
}

/** Pulls loud colours of paint and cladding back toward grey of the same brightness. */
fn matWallMute(c: vec3f) -> vec3f {
  let hi = max(c.r, max(c.g, c.b)); let lo = min(c.r, min(c.g, c.b));
  let ch = (hi - lo) / max(hi, 1e-3);
  let knee = mix(0.12, 0.25, saturate((c.r - max(c.g, c.b)) / max(hi - lo, 1e-3)) * step(c.b, c.g));
  let kept = select(ch, knee + (ch - knee) * 0.35, ch > knee) / max(ch, 1e-3);
  return mix(vec3f(shLum(c)), c, kept);
}

${setting({ towers, open })}${sheet || clad ? RIBS : ''}${sheet ? sheetWGSL(on) : ''}fn matWallShade(s0: Surf, id: u32) -> Surf {
  var s = s0;
  let m = uMat();
  if (!m.ok || !uHas(U_ORM)) { s.rough = 0.8; s.metal = 0.0; return s; }
  let q = id * ${row}u; let head = matWallT[q];
  let cls = head & 255u; let kind = (head >> 8u) & 255u; let rows = (head >> 16u) & 255u;
  let mortar = (head & 0x1000000u) != 0u; let seg = (head & 0x2000000u) != 0u;
  let rough0 = matWallF(q + 5u);
  let N = m.n; let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = rel / max(dist, 1e-4);
  let px = dist * shU.eye.w / sqrt(max(abs(dot(V, N)), 0.1));
  let relief = ${on('relief')};
${clad ? `  let uv = m.uv; var alb = s.albedo; var sb = s.rough; var sa = s.metal; var cav0 = s.ao;
  // Finely ribbed or lapped cladding settles toward its mean before its lines beat against the pixels.
  let cq = ${clad}u + id * 8u; let per = matWallF(cq);
  if (per > 0.0 && abs(N.y) < 0.5) {
    let ft = matWallFoot(N, V, dist); let upw = matWallF(cq + 1u) > 0.5;
    let hold = 1.0 - smoothstep(0.16, 0.4, select(ft.x * abs(m.scale.x), ft.y * abs(m.scale.y), upw) * per);
    alb = mix(m.tint.rgb, alb, hold);
    cav0 = mix(m.tint.a * matWallF(cq + 2u), cav0, hold);
    sa = mix(matWallF(cq + 3u), sa, hold);
    sb = mix(0.6 + matWallF(cq + 4u) / 2.5, sb, hold);
    let lean = cross(N, shTangent(N)) * matWallF(cq + 5u);
    s.n = normalize(mix(N + lean, s.n, hold));
  }
` : '  let uv = m.uv; var alb = s.albedo; let sb = s.rough; let sa = s.metal;\n'}  let tint = m.tint.rgb;

  let cav = saturate(${clad ? 'cav0' : 's.ao'} / max(m.tint.a, 0.02));
  let joint = select(0.0, saturate((0.8 - cav) * 2.6), seg);
  let open = select(cav, mix(min(cav * 1.05, 1.0), 0.62, joint), seg);
  let ao = m.tint.a * open;

  // Near-black masonry is lifted toward what real brick reflects; deep reds keep more of their depth.
  let tl = max(shLum(tint), 0.005);
  let chroma = (max(tint.r, max(tint.g, tint.b)) - min(tint.r, min(tint.g, tint.b))) / max(max(tint.r, max(tint.g, tint.b)), 0.005);
  let grey = 1.0 - smoothstep(0.25, 0.6, chroma);
  let floorL = matWallF(q + 12u) * mix(1.0, 2.2, grey);
  alb *= select(1.0, clamp(floorL / tl, 1.0, 4.0), kind < 2u);
  let dark = select(0.0, (1.0 - smoothstep(0.07, 0.16, tl)) * (0.2 + 0.8 * grey), mortar && kind == 0u);
  let brick = select(0.0, 1.0, mortar && kind == 0u);
  // Dim red brick is lifted toward the brightness of fired clay.
  let red = brick * (1.0 - grey) * (1.0 - smoothstep(0.06, 0.14, tl));
  alb *= max(mix(tl, 0.1, 0.5 * red) / max(tl, floorL), 1.0);
  // Walls keep the chroma of their tint; the class limits of matFit still hold extremes. With qmasonry off, loud
  // tints are pulled back: brick gently, paint and cladding firmly, cool and purple hues most.
  let warmHue = saturate((tint.r - max(tint.g, tint.b)) / max(tint.r - min(tint.g, tint.b), 1e-3)) * step(tint.b, tint.g);
  let knee = ${calmed ? 'select(mix(0.12, 0.2, warmHue), mix(0.15, 0.38, warmHue), kind == 0u)' : '1.0'};
  let calm = select(0.4, 0.35, kind == 0u);
  ${open ? `// In open country brick stands apart against fields and lawns, and keeps more of its fired colour.
  var country = 0.0;
  if (kind == 0u && warmHue > 0.0) { country = matWallOpen(s.pos.xz) * warmHue * (1.0 - grey); }
  let calmC = mix(calm, 0.85, country); let kneeC = mix(knee, 0.55, country);
  let kept = select(chroma, kneeC + (chroma - kneeC) * calmC, chroma > kneeC) / max(chroma, 1e-3);` : 'let kept = select(chroma, knee + (chroma - knee) * calm, chroma > knee) / max(chroma, 1e-3);'}
  alb = mix(vec3f(shLum(alb)), alb, kept);

  let T = shTangent(N);
  let wp = vec2f(dot(s.pos, T) + dot(s.pos.xz, N.xz) * 0.37, s.pos.y);
  let wpm = uv / m.scale;
  var rk = 0.0;
  let course = matWallF(q + 15u);
  let f = (uv.y - matWallF(q + 2u)) * f32(rows);
  if (relief) {
    let vary = matWallF(q + 3u) * 1.15${open ? ' * mix(1.0, 0.6, country)' : ''};
    if (seg) {
      // Each unit takes its own tone from where it sits on the wall, so the pattern never repeats.
      // A unit is three times as long as a course is tall, so along a receding wall it outlasts the course.
      let hv = dist * shU.eye.w / course; let hu = hv / max(abs(dot(V, N)), 0.1) / 3.0;
      let fade = 1.0 - smoothstep(0.7, 1.8, max(hv, hu));
      let r = floor(f);
      let ri = u32(i32(r) - i32(floor(r / f32(rows)) * f32(rows)));
      let b = min(u32(fract(uv.x) * ${fl(strip)}), ${strip - 1}u) + min(ri, rows - 1u) * ${strip}u;
      let e = (matWallT[matWallT[q + 1u] + (b >> 2u)] >> ((b & 3u) * 8u)) & 255u;
      let tile = i32(floor(uv.x)) - i32(e >> 7u);
      let h = matWallU(matWallHash(tile * 128 + i32(e & 127u), i32(r), id));
      // Loose clusters a few units across, and a drift from course to course that outlasts single units.
      let cn = shNoise(wpm * vec2f(0.13, 0.2), log2(max(px * 40.0, 1.0)));
      let cl = cn.g - 0.5;
      let band = (matWallU(matWallHash(i32(floor(r / 3.0)), i32(floor(wpm.x / 2.5)), id + 99u)).x - 0.5) * (1.0 - smoothstep(1.5, 4.0, px / course));
      var t = (h.x - 0.5) * 2.2 + select(0.0, -1.2, h.z > 0.9) + select(0.0, 1.1, h.z < 0.08);
      // Patches of a dozen units, as from one pallet, hold up at grazing views.
      let pj = vec2f(wpm.x / 0.9 + h.y * 0.5 * fade + f32(i32(floor(wpm.y / 0.42)) & 1) * 0.5, wpm.y / 0.42 + h.x * 0.3 * fade);
      let patch_ = (matWallU(matWallHash(i32(floor(pj.x)), i32(floor(pj.y)), id + 31u)).y - 0.5) * (1.0 - smoothstep(0.15, 0.5, px));
      t = t * fade * (1.0 + dark * 0.5) + cl * 1.8 * (1.0 + dark * 0.5) + band * 0.5 + patch_ * (0.6 + dark * 0.8);
      let k = 1.0 - joint;
      let warm = ((fract(h.z * 7.0) - 0.5) * 0.5 * fade + (cn.r - 0.5) * 0.2) * vary * k * (1.0 - grey);
      // Darker units run toward plum, lighter ones toward orange.
      let hue = clamp(t, -1.5, 1.5) * vary * 0.2 * brick * k * (1.0 - grey);
      alb *= max(1.0 + t * vary * k, 0.4) * vec3f(1.0 + warm * 0.6, 1.0 + hue, 1.0 - warm * 0.8);
      rk = (h.y - 0.5) * 0.1 * fade;
    }
    // Relief shadows traced for the fixed sun on each sunlit side.
    let lx = dot(shU.sun.xyz, m.t); let lz = dot(shU.sun.xyz, N);
    let lit = mix(sa, saturate((sb - 0.6) * 2.5), smoothstep(-0.2, 0.2, lx));
    matWallLit = select(1.0, saturate(1.0 - (1.0 - lit) * 1.3), lz > 0.05);
    matWallCav = select(1.0, mix(1.0, open, 0.5), lz > 0.05);
  }
  let pc = dist * shU.eye.w / course;
  if (brick > 0.0) {
    // Bed joints keep reading where the mips have blurred them. They are filtered by the pixel's height on the
    // wall, which stays small at grazing views. Lime mortar stays pale on dark brick.
    let fy = abs(fract(f + 0.5) - 0.5);
    let keep = (1.0 - smoothstep(0.3, 0.7, pc)) * select(0.0, 1.0, relief);
    let far_ = smoothstep(0.05, 0.2, pc);
    let j = max(joint, matWallLine(fy, 0.12, pc) * keep * far_);
    let l = shLum(alb);
    let lime = mix(vec3f(1.12, 0.98, 0.86) * (l * 1.5 + 0.04), vec3f(0.36, 0.35, 0.33), dark);
    let lighter = smoothstep(0.9, 1.3, matWallF(q + 14u));
    alb = mix(alb, min(lime, vec3f(0.4)), j * max(dark * 0.85, lighter * 0.4 * select(0.0, 1.0, relief))${open ? ' * mix(1.0, 0.4, country)' : ''});
    // The lip of each course shades the joint below it.
    alb *= 1.0 - matWallLine(fract(f) - 0.2, 0.1, pc) * keep * (0.38 + 0.05 * dark);
  }
  let rough = rough0 + rk + joint * 0.08;

  if (${on('wear')} && abs(N.y) < 0.3) {
    // Broad drift of tone across the whole wall.
    let nz = shNoise(wp * 0.021, log2(max(px * 5.4, 1.0)));
    alb *= 1.0 + (nz.r - 0.5) * 0.3 * matWallF(q + 7u);
  }
  s.albedo = alb; s.ao = ao; s.rough = rough; s.metal = 0.0;
  return matFit(s, cls);
}

/** Plain painted and metal trim. */
fn matWallPlain(s0: Surf) -> Surf {
  var s = s0;
${sheet ? '  if ((s.param & 256u) != 0u) { return matWallSheet(s); }\n' : ''}  let cls = s.param & 255u;
  ${towers ? 'if ((s.param & 512u) == 0u || !matWallTower(s.pos)) { s.albedo = matWallMute(s.albedo); }' : 's.albedo = matWallMute(s.albedo);'}
  if (${on('wear')}) {
    let N = uMat().n; let T = shTangent(N);
    let dist = distance(s.pos, shU.eye.xyz);
    let wp = select(vec2f(dot(s.pos, T), s.pos.y), s.pos.xz, abs(N.y) > 0.7);
    let nz = shNoise(wp * vec2f(0.35, 0.12), log2(max(dist * shU.eye.w * 90.0, 1.0)));
    s.albedo *= 0.94 + nz.r * 0.12;
    s.rough += (nz.g - 0.5) * 0.16;
    // Dust settles on faces turned up.
    s.albedo = mix(s.albedo, vec3f(0.2, 0.19, 0.17), saturate(N.y) * 0.12 * nz.g);
  }
  // Dark trim is coated metal; only pale trim is bare.
  let anod = cls == MAT_ANODISED; let coated = anod && shLum(s.albedo) < 0.12;
  s.albedo *= select(1.0, 1.6, anod && !coated);
  return matFit(s, select(cls, MAT_ENAMEL, coated));
}
`;

// ---------------------------------------------------------------- uncalmed walls (qmasonry)
// `off=qmasonry` brings back the calming of scan contrast, variation between units and chroma.

const CALMED = { wallScan: 0.7, unit: 0.45, cluster: 0.25, patch: 0.2 };

/** The wall shading, passed through `grade`, which reads its shares from `surf`. */
export function qmShade(P, meta, grade, surf) {
  const calmed = String(P.Q?.get('off') ?? '').split(/[+.,\s]+/).includes('qmasonry') || !!P.app?.off?.has?.('qmasonry');
  const code = wallWGSL({ ...meta, on: P.on, calmed });
  if (!calmed) return grade(P, code);
  const now = { ...surf };
  Object.assign(surf, CALMED);
  try { return grade(P, code); } finally { Object.assign(surf, now); }
}
wallWGSL.qmShade = qmShade;
