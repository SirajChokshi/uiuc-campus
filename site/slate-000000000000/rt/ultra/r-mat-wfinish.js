// r-mat part `wfinish`: daytime finishes of hand-built storefronts and fine-slat blinds.
// The building baker marks materials with `"wfinish": "soft" | "boards" | "walk" | "slats"`. The mark is carried to
// the shader in spare bits of `param`, so families and flags, and with them the surveys made offline, stay as they are.
// No data and no textures of its own; noise comes from the renderer's shared tile.
// Switch c-r-mat-wfinish: off draws these faces as unmarked ones.
import { layerSig } from '../mips.js';

const KIND = { soft: 1, boards: 2, walk: 3, slats: 4 };
/** Bits 24-30 of param: a tag no other material of these families uses, over the kind. */
const TAG = 0x5f000000, MASK = 0x7f000000;
const famOf = (m) => (typeof m.family === 'number' ? m.family & 255 : !m.family || m.family === 'standard' ? 0 : -1);
const isWall = (f) => f >= 145 && f <= 149;

/** Marks the materials in place. Returns what was marked. */
export function mark(layers, plan) {
  const out = { count: 0, kinds: new Set(), walls: new Set(), plain: false, undo: [] };
  for (const L of layers ?? []) {
    const M = L.materials ?? [], before = out.count;
    const P = plan?.layers?.[L.name], sig = P && M.some((m) => m?.wfinish) ? layerSig(L) : null;
    for (let i = 0; i < M.length; i++) {
      const m = M[i], k = m?.wfinish && KIND[m.wfinish];
      if (!k) continue;
      const f = famOf(m), p = (m.param ?? 0) >>> 0;
      if (p >= 0x10000 || (m.flags ?? 0) & (4 | 64 | 128)) continue;
      if (isWall(f)) { if (k !== KIND.soft) continue; out.walls.add(f); out.undo.push([M, i, m]); }
      else if (f === 0) { if (k === KIND.soft && !((m.tex?.color ?? -1) >= 0)) continue; out.plain = true; }
      else continue;
      M[i] = { ...m, param: (p | TAG | (k << 20)) >>> 0 };
      out.kinds.add(k); out.count++;
    }
    // A mip plan made for this layer still holds.
    if (sig && out.count > before) for (const q of [P, P.over]) if (q?.sig === sig) q.sig = layerSig(L);
  }
  return out;
}

const SOFT = /* wgsl */`
/** Thick paint fills the joints: 45% of the contrast, 30% of the relief and 60% of the cavity stay. Scans average to the tint. */
fn matFinSoft(s0: Surf, mean: vec3f) -> Surf {
  var s = s0;
  let m = uMat();
  if (!m.ok) { return s; }
  s.albedo = mix(mean, s.albedo, 0.45);
  s.n = normalize(mix(m.n, s.n, 0.3));
  s.ao = mix(max(m.tint.a, s.ao), s.ao, 0.6);
  return s;
}
`;

const WALL = (on) => /* wgsl */`
/** A generated wall, softened after its own shading. */
fn matFinWall(s: Surf, id: u32) -> Surf {
  let i = id & 0xffffu;
  var o = matWallShade(s, i);
  if (id >= ${TAG}u && ${on}) {
    // The mean the wall shading gives this tint: the tint's brightness, in the hue that shading left once the
    // scan's own deviation is taken out. This follows whatever colour grading the wall shading applies.
    let t = max(uMat().tint.rgb, vec3f(1e-3));
    let raw = max(s.albedo, vec3f(1e-3)); let got = max(o.albedo, vec3f(1e-3));
    let grade = clamp((got / shLum(got)) / (raw / shLum(raw)), vec3f(0.5), vec3f(2.0));
    let g = t * grade; let t2 = g * (shLum(t) / shLum(g));
    o = matFinSoft(o, matAlbedo(matClass, t2));
    matWallLit = mix(1.0, matWallLit, 0.3);
    matWallCav = mix(1.0, matWallCav, 0.3);
  }
  return o;
}
`;

const HELP = /* wgsl */`
/** Falls from 1 at a to 0 at b. */
fn matFinDown(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(b, a, x); }
/** Coverage of a line hw wide either side of each whole step of c, held to a pixel wide and faded before lines merge. */
fn matFinJoint(c: f32, f: f32, hw: f32) -> f32 {
  let d = abs(fract(c + 0.5) - 0.5); let w = max(f * 0.5, hw);
  return saturate((w - d) / f + 0.5) * max(hw / w, 0.55) * matFinDown(0.5, 0.2, f);
}
/** Broad, medium and streaked noise at the contrast the finishes were drawn with. */
fn matFinNoise(p: vec2f, lod: f32, s: f32) -> vec3f {
  let n = shNoise(p, max(lod + log2(s), 0.0)).rga - 0.5;
  return n * vec3f(0.5, 0.5, 0.67) + vec3f(0.5, 0.5, 0.527);
}
`;

const BOARDS = /* wgsl */`
/** Upright 14 cm boards; u counts metres from the first joint, v up from the ground. */
fn matFinBoards(s0: Surf, m: UMat, uv: vec2f, foot: vec2f, lod: f32, high: bool) -> Surf {
  var s = s0;
  let c = uv.x / 0.14; let i = floor(c); let f = foot.x / 0.14; let seen = matFinDown(0.6, 0.2, f);
  let h = shHash(vec2f(i, 3.7));
  let q = uv + vec2f(h.x * 7.1, h.y * 5.3);
  let grain = matFinNoise(q * vec2f(3.2, 0.3), lod, 1.5);
  var broad = 0.5;
  if (high) { broad = matFinNoise(q * vec2f(0.7, 0.09), lod, 0.4).x; }
  let each = mix(vec3f(1.0), mix(vec3f(0.9, 0.86, 0.84), vec3f(1.05, 1.08, 1.06), h.x), seen);
  let streak = mix(vec3f(0.88, 0.83, 0.8), vec3f(1.06, 1.09, 1.06), smoothstep(0.34, 0.66, (grain.z + grain.y) * 0.5));
  let wood = min(s.albedo * each * streak * ((broad - 0.5) * 0.6 + 1.0), vec3f(0.85));
  let groove = matFinJoint(c, f, 0.05); let x = fract(c) - 0.5;
  let lean = smoothstep(0.36, 0.5, abs(x)) * sign(x) * 0.5 * seen;
  // Splash at the foot.
  let soil = 1.0 - matFinDown(0.9, 0.1, uv.y) * 0.25;
  s.albedo = wood * mix(vec3f(1.0), vec3f(0.58, 0.5, 0.45), groove) * soil;
  s.n = normalize(m.n + m.t * (lean + (grain.y - 0.5) * 0.15));
  s.rough = 0.62 + grain.x * 0.12; s.metal = 0.0;
  matCavity = 1.0 - groove * 0.4;
  return matFit(s, MAT_PAINT);
}
`;

const WALK = /* wgsl */`
/** Broom-finished walk in 1.8 m slabs; u runs along it, v out from the wall. */
fn matFinWalk(s0: Surf, m: UMat, uv: vec2f, foot: vec2f, lod: f32, high: bool) -> Surf {
  var s = s0;
  let c = uv.x / 1.8; let f = foot.x / 1.8;
  let h = shHash(vec2f(floor(c), 5.1)).x;
  let broad = matFinNoise(uv * 0.35, lod, 0.35);
  let fine = matFinNoise(uv * 3.7 + 0.37, lod, 3.7);
  var grit = vec3f(0.5); var stain = 0.0;
  if (high) {
    grit = matFinNoise(uv * 9.3 + 0.71, lod, 9.3);
    stain = smoothstep(0.6, 0.72, matFinNoise(uv * 0.8 + 0.53, lod, 0.8).x) * 0.14;
  }
  // Broom marks run across the walk.
  let broom = matFinNoise(vec2f(uv.x * 5.0, uv.y * 0.3), lod, 3.0).z;
  let k = (0.97 + h * 0.06) * (1.0 + (broad.x - 0.5) * 0.2) * (1.0 + (fine.y - 0.5) * 0.22) * (1.0 + (grit.y - 0.5) * 0.6) * (1.0 + (broom - 0.5) * 0.1);
  let edge = matFinDown(0.5, -0.1, uv.y) * 0.14;
  let cut = matFinJoint(c, f, 0.006 / 1.8) * smoothstep(-0.1, 0.0, uv.y);
  s.albedo = s.albedo * (k * (1.0 - stain) * (1.0 - edge) * (1.0 - cut * 0.45));
  let T = shTangent(m.n);
  s.n = normalize(m.n + T * ((grit.x - 0.5) * 0.5) + cross(m.n, T) * ((fine.x - 0.5) * 0.35));
  s.rough = 0.9; s.metal = 0.0;
  matCavity = 1.0 - cut * 0.4;
  return matFit(s, MAT_SIDEWALK);
}
`;

const SLATS = /* wgsl */`
fn matFinPulses(x: f32) -> f32 { return floor(x) * 0.01 + min(fract(x), 0.01); }
fn matFinUnder(x: f32, at: f32, w: f32) -> f32 { return saturate((at - x) / w + 0.5); }
/** Fine-slat blind; u from its middle, v up from its foot, extra its height in millimetres. */
fn matFinSlats(s0: Surf, m: UMat, uv: vec2f, foot: vec2f) -> Surf {
  var s = s0;
  let x = uv.x; let y = uv.y; let H = select(f32(s.extra) * 0.001, 100.0, s.extra == 0u);
  let wx = max(foot.x, 2e-4); let wy = max(foot.y, 2e-4);
  let soft = min(s.albedo, vec3f(0.78)); let base = mix(vec3f(shLum(soft)), soft, 0.85);
  let c = (H - y) / 0.025; let seen = matFinDown(0.5, 0.2, wy / 0.025);
  let phase = fract(c) * 6.2831853; let wave = cos(phase) * seen;
  let cx = x / 0.6 + 0.5; let cw = max(wx / 0.6, 0.002);
  let cord = saturate((matFinPulses(cx + cw * 0.5) - matFinPulses(cx - cw * 0.5)) / cw) * matFinDown(0.012, 0.004, wx);
  let slats = (1.0 + wave * 0.3) * (1.0 - cord * 0.2);
  let head = min(H * 0.15, 0.04); let low = min(H * 0.1, 0.025);
  let top = matFinUnder(H - y, head, wy); let rail = max(top, matFinUnder(y, low, wy));
  let below = mix(0.72, 1.0, smoothstep(0.0, 0.12, H - y - head));
  let lip = mix(0.7, 1.08, matFinUnder(-y, -0.006, wy));
  s.albedo = base * mix(slats * below, mix(lip, 1.05, top), rail);
  s.rough = 0.6; s.metal = 0.0;
  // m.b runs down the texture, against v.
  s.n = normalize(m.n - m.b * ((sin(phase) * 0.2 + 0.1) * seen * (1.0 - rail)));
  return matFit(s, MAT_PLASTIC);
}
`;

function wgsl(K, on, high) {
  const has = (k) => K.kinds.has(KIND[k]);
  let w = has('soft') ? SOFT : '';
  if (!K.plain) return w;
  const drawn = has('boards') || has('walk') || has('slats');
  if (drawn) w += HELP;
  if (has('boards')) w += BOARDS;
  if (has('walk')) w += WALK;
  if (has('slats')) w += SLATS;
  const cases = [
    has('soft') && `if (k == 1u) { return matFinSoft(s, m.tint.rgb); }`,
    has('boards') && `if (k == 2u) { return matFinBoards(s, m, uv, foot, lod, high); }`,
    has('walk') && `if (k == 3u) { return matFinWalk(s, m, uv, foot, lod, high); }`,
    has('slats') && `if (k == 4u) { return matFinSlats(s, m, uv, foot); }`,
  ].filter(Boolean).join('\n  ');
  return w + /* wgsl */`
fn matFinSurf(s: Surf) -> Surf {
  if (!${on}) { return s; }
  let k = (s.param >> 20u) & 15u;
  let m = uMat();
  if (!m.ok) { return s; }
  ${drawn ? `let sc = select(m.scale, vec2f(1.0), abs(m.scale) < vec2f(1e-6));
  let uv = m.uv / sc; let dx = m.dx / sc; let dy = m.dy / sc;
  let foot = max(abs(dx) + abs(dy), vec2f(1e-4));
  let lod = log2(max(max(length(dx), length(dy)) * 256.0, 1.0));
  let high = ${high};` : ''}
  ${cases}
  return s;
}
`;
}

export default async (P) => {
  const K = mark(P.app.layers, P.app.mipsPlan);
  if (!K.count) return null;
  let walls = K.walls.size > 0;
  return {
    wgsl: wgsl(K, P.on(), P.high),
    ...(K.plain && { hooks: { surface: `if (s.family != 0u || (s.param & ${MASK}u) != ${TAG}u) { return s; }\nreturn matFinSurf(s);` } }),
    ...(walls && {
      patch(code) {
        // Generated walls take their surface index from param; hand it on without the mark.
        const at = /matWallShade\((\w+), ([^;]*\bs\.param\b[^;]*)\);/;
        if (at.test(code)) return code.replace(at, 'matFinWall($1, $2);') + WALL(P.on());
        console.warn('r-mat: wfinish found no wall shading; walls left unsoftened');
        for (const [M, i, m] of K.undo) M[i] = m;
        walls = false;
        return code;
      },
    }),
    stats: () => ({ changed: K.count, walls }),
  };
};
