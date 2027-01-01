// yslab: sidewalks, plain concrete and forecourts laid out and weathered as the game's own ground shader draws them
// (world/realism/ground-shader.ts, world/storefronts/apron-shader.ts).
// - Sidewalks keep the 1.524 m grid. Joints fade with distance as in the game, so far walks don't read as tiles.
// - Plain concrete (drives, service roads, pads) has no grid. The game cuts none there.
// - Forecourts keep the game's 4.4 x 3.7 m pours with thin saw cuts and the grime the game bakes around pumps.
// Grain comes from the road's concrete scan, which shares its source with the game's, and stains from the road's
// stamp atlas. No data and no bindings. `off=yslab` keeps the earlier shading.
import { fl, v3 } from '../shade-gpu.js';

export const TUNE = {
  col: [0.372, 0.347, 0.296], // clean concrete
  walk: 1.06, plain: 0.97,    // brightness of sidewalks and of plain concrete
  tile: 1.7,                  // metres per repeat of the grain
  grain: 1.35,                // contrast of the grain
  relief: 0.35,
  joint: 0.007,               // half width of a sidewalk joint
  marks: 0.7,                 // share of cells holding a stain
  reach: 45,                  // metres within which stains are drawn
};

/** Whether the new shading is wanted. Declares the switch so that `off=yslab` is known. */
export function slabOn(app, Q) {
  const sw = app?.switch?.('yslab');
  return sw ? sw.on : !String(Q?.get('off') ?? '').split(/[+.,\s]/).includes('yslab');
}

/** Whether the bake carries the game's own stains, dirt and gum on paving. */
export const bakedWear = (app) => (app?.layers ?? []).some((l) => l.name === 'u-furn' && (l.materials ?? []).some((m) => m?.name?.startsWith('groundwear:')));

const body = (wear, baked = false) => /* wgsl */`
fn matWalkSlab(s0: Surf, m: UMat, V: vec3f, dist: f32, fp: f32, hi: bool) -> Surf {
  var s = s0;
  let kind = s.param; let walk = kind == 0u; let plain = kind == 1u; let apron = kind == 2u;
  let on = select(0.0, 1.0, ${wear});
  let p = s.pos.xz; let uv = s.uv / m.scale;
  let size = 0.25 / m.scale;
  let q = uv / size; let cell = floor(q); let f = q - cell - 0.5;
  let h = matWalkH(cell + 4096.0);

  // Footprint from distance and view angle, in world and in texture axes.
  let fwd = -V.xz * inverseSqrt(max(dot(V.xz, V.xz), 1e-6));
  let len = fp / max(abs(V.y), 0.03);
  let wx = vec2f(-fwd.y, fwd.x) * fp; let wy = fwd * len;
  let px = sqrt(fp * len); let lod = log2(max(px, 1e-5));
  let T = normalize(m.t); let B = -normalize(m.b);
  let ux = vec2f(dot(wx, T.xz), dot(wx, B.xz)); let uy = vec2f(dot(wy, T.xz), dot(wy, B.xz));
  let ft = max(abs(ux) + abs(uy), vec2f(0.0008));

  // Broad weathering in world space.
  let R = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let n1 = shNoise((R * p) / 23.7, max(lod + 3.4, 0.0));
  var n2 = vec4f(0.5);
  if (hi) { n2 = shNoise(vec2f(p.x * 0.28 + p.y * 0.96, p.y * 0.28 - p.x * 0.96) / 5.3, max(lod + 5.6, 0.0)); }

  // Grain: each slab shows its own patch at a quarter turn; plain concrete runs on unbroken.
  var g = vec4f(0.5);
  var turn = 0u;
  if (hi && px < 0.12) {
    turn = select(u32(h.z * 3.999), 1u, plain);
    let k = ${fl(1 / TUNE.tile)};
    let at = roadTurn(select(uv, p, plain), turn) * k + select(h.xy * 5.3, vec2f(0.0), plain);
    let gx = roadTurn(select(ux, wx, plain), turn) * k; let gy = roadTurn(select(uy, wy, plain), turn) * k;
    g = mix(textureSampleGrad(roadTex, roadSmp, at, roadL_CONC, gx, gy), g, smoothstep(0.06, 0.12, px));
  }
  let grain = (g.z - 0.5) * ${fl(TUNE.grain)};
  let deep = saturate((0.6 - g.w) * 2.5);

  let stain = smoothstep(0.45, 0.9, n1.x * 0.55 + n2.x * 0.45 + deep * 0.06) * 0.9 * on;
  let tint = clamp(m.tint.rgb * 2.0, vec3f(0.6), vec3f(1.3));
  var col = yslabCOL * tint * (1.0 + grain) * mix(0.92, 1.08, n1.y) * mix(1.0, 0.85, stain) * mix(vec3f(1.0), vec3f(1.0, 0.97, 0.92), stain);
  let rough = 0.88; var ao = 1.0; var cav = 1.0;
  var bump = roadUnturn(g.xy * 2.0 - 1.0, turn) * ${fl(TUNE.relief)};
  if (plain) { bump = vec2f(dot(bump, T.xz), dot(bump, B.xz)); col *= ${fl(TUNE.plain)}; }

  var F = vec4f(1.0, 1.0, 1.0, 0.6); var pl = vec2f(9.0, 0.0);
  if (hi) {
    F = matWalkField(p, 1, F);
    if (dist < 60.0) { pl = matWalkPlace(p); }
  }
  let busy = saturate(pl.y - floor(pl.y * 0.5) * 2.0);

  let e = (0.5 - abs(f)) * size; let d = min(e.x, e.y);
  let h2 = fract(h.zxy * vec3f(7.31, 3.17, 5.53) + h.yzx * 1.7);
  var fresh = 0.0;
  if (walk) {
    // Every pour cures to its own shade; a few slabs are replacements.
    fresh = step(0.935, h.y);
    col *= ((h.x - 0.5) * 0.14 + 1.02 + fresh * 0.14) * ${fl(TUNE.walk)};
    bump += (h.xy - 0.5) * 0.012;
  } else if (apron) {
    let strip = matWalkH(vec2f(17.1, cell.y + 512.0));
    fresh = step(0.95, h2.x); let old = step(h2.x, 0.08);
    col *= mix(vec3f(0.985, 1.0, 1.02), vec3f(1.02, 1.0, 0.97), h.y) * ((h.x - 0.5) * 0.11 + (strip.x - 0.5) * 0.08 + 1.02 + fresh * 0.08 - old * 0.06);
    let own = saturate(mix(n1.z, 1.0 - n1.z, step(0.5, h2.z)) * 0.6 + h2.z * 0.4);
    let drift = smoothstep(0.35, 0.75, n1.z * 0.6 + own * 0.4) * (1.0 - fresh) * on;
    col *= mix(vec3f(1.04), vec3f(0.89, 0.88, 0.86), drift);
    let blot = smoothstep(0.66, 0.92, own * 0.4 + n2.y * 0.6 + deep * 0.05) * step(0.6, h2.y) * (1.0 - fresh) * on;
    col *= mix(vec3f(1.0), vec3f(0.8, 0.785, 0.77), blot);
    let rim = (1.0 - smoothstep(0.0, n2.x * 0.3 + 0.1, d + (g.w - 0.5) * 0.1)) * (n1.y * 0.6 + 0.3) * on;
    col *= mix(vec3f(1.0), vec3f(0.84, 0.82, 0.79), saturate(rim));
  }

  // Stains, dirt, gum and, on forecourts, the odd crack: one to a cell at most.
  if (hi && on > 0.0 && dist < ${fl(TUNE.reach)}${baked ? ' && apron' : ''}) {
    let G = select(select(5.0, 4.2, apron), 3.2, walk);
    let mq = select(p, uv, !plain) / G; let mc = floor(mq);
    let r = matWalkH(mc + 911.0 + f32(kind) * 37.0);
    let odds = ${fl(TUNE.marks)} * (0.5 + n1.z) * (1.0 + busy * 0.8) * select(select(0.8, 1.3, apron), 1.0, walk);
    if (r.x < odds) {
      let r2 = fract(r.yzx * vec3f(13.7, 7.9, 5.3));
      let pick = fract(r.x / odds * 3.7 + r2.x);
      let ch = u32(r2.y * 3.999);
      var c = 8u; var k = ch & 1u; var ext = vec2f(1.0); var dark = 0.3; var warm = 0.5; var soft = 1.0;
      if (walk) {
        if (pick < 0.06 + busy * 0.3) { c = 9u; k = ch % 3u; ext = vec2f(1.3); dark = 0.75; warm = 0.0; soft = 0.0; }
        else if (pick < 0.4) { c = 5u; k = 2u; ext = vec2f(0.8 + r2.z * 0.6); dark = 0.4; }
        else { ext = vec2f(1.7, 2.6) * (0.8 + r2.z * 0.4); dark = 0.55; }
      } else if (apron) {
        if (pick < 0.4) { c = 5u; k = ch % 3u; ext = vec2f(1.2 + r2.z); dark = 0.5; warm = 0.2; }
        else if (pick < 0.75) { ext = vec2f(3.2); dark = 0.45; }
        else if (pick < 0.9) { c = 4u; k = 1u; ext = vec2f(1.8); dark = 0.6; warm = 0.0; }
        else { c = 1u; k = 1u + (ch & 1u); ext = vec2f(1.2, 2.6); dark = 0.6; warm = 0.0; soft = 0.0; }
      } else {
        if (pick < 0.35) { c = 5u; k = ch % 3u; ext = vec2f(1.2 + r2.z * 1.0); dark = 0.42; warm = 0.3; }
        else { ext = vec2f(3.8); dark = 0.45; }
      }
      let t4 = u32(r.z * 3.999);
      let span = select(ext, ext.yx, (t4 & 1u) != 0u);
      let o = (r.yz - 0.5) * max(G - span, vec2f(0.0));
      let rel = ((mq - mc - 0.5) * G - o) / span;
      let a = yslabMark(c, k, rel, t4, max(lod + log2(248.0 / max(ext.x, ext.y)), 0.0) + soft) * dark${baked ? ' * select(0.0, 1.0, c == 1u)' : ''} * (1.0 - smoothstep(${fl(TUNE.reach * 0.7)}, ${fl(TUNE.reach)}, dist)) * (0.7 + 0.6 * deep);
      col *= 1.0 - saturate(a) * mix(vec3f(1.0), vec3f(0.95, 1.0, 1.08), warm);
    }
  }

  // Drives between curbs: wheels darken two tracks in from either gutter. The field gives the distance to it.
  if (plain && F.z < 0.95) {
    let in_ = F.z * 4.0 + (n2.x - 0.5) * 0.3;
    let tr = (in_ - vec2f(0.95, 2.55)) / 0.4;
    let w2 = exp(-tr * tr);
    col *= 1.0 - (w2.x + w2.y) * (0.05 + 0.1 * n1.z) * (0.8 + deep * 0.5) * on;
  }

  // Soil from open ground beside the paving, and grime at walls and tree pits.
  let open = F.x * 2.0 + (n2.y - 0.5) * 0.4;
  let fringe = 1.0 - smoothstep(0.0, 0.9, open);
  col = mix(col, vec3f(0.13, 0.115, 0.085), fringe * (n2.x * 0.35 + 0.2) * on);
  let wall = 1.0 - smoothstep(0.2, 1.2, F.y * 3.0 + (n2.x - 0.5) * 0.5);
  let pit = 1.0 - smoothstep(0.0, 0.6, pl.x + (n2.y - 0.5) * 0.3);
  col *= mix(vec3f(1.0), vec3f(0.8, 0.77, 0.73), max(wall, pit) * on);

  if (walk) {
    // Tooled joints between lighter margins. Far off they fade out.
    let wide = max(ft.x, ft.y);
    let blur = max(max(select(ft.y, ft.x, e.x < e.y), wide * 0.1), 0.002);
    let wob = (n2.z - 0.5) * 0.004;
    let hw = ${fl(TUNE.joint)};
    let j = (1.0 - smoothstep(max(hw - blur, 0.0), hw + blur, d + wob)) * sqrt(saturate(0.025 / blur)) * (1.0 - smoothstep(0.12, 0.4, blur));
    let mg = 1.0 - smoothstep(0.045, 0.065, d + wob * 2.5);
    col *= 1.0 + mg * 0.05;
    let lip = (1.0 - smoothstep(vec2f(0.004), vec2f(0.016), e)) * sign(f) * saturate(0.03 / blur);
    bump = bump * (1.0 - mg * 0.6) + lip * 0.5;
    col = mix(col, vec3f(0.07, 0.064, 0.056) * tint, j * 0.9);
    ao = 1.0 - j * 0.5; cav = 1.0 - j * 0.3;
  } else if (apron) {
    // Saw cuts, every fourth a wider sealed one.
    let nr = floor(q + 0.5);
    let sealed = step(fract(nr / 4.0), vec2f(0.1));
    let w = mix(vec2f(0.007), vec2f(0.012), sealed) * (n2.z * 0.6 + 0.7);
    let j = max(yslabCut(e.x, w.x, ft.x), yslabCut(e.y, w.y, ft.y));
    let dark = max(mix(0.65, 0.9, saturate(n1.x * 0.7 + n2.x * 0.5 - 0.1)), select(sealed.y, sealed.x, e.x < e.y));
    col = mix(col, vec3f(0.06, 0.056, 0.05), j * dark);
    ao = 1.0 - j * 0.4; cav = 1.0 - j * 0.3;
    bump += (1.0 - smoothstep(vec2f(0.005), vec2f(0.02), e)) * sign(f) * saturate(0.03 / max(ft.x, ft.y)) * 0.4;
  }
  // Part of the occlusion darkens direct light too.
  s.albedo = col * (ao * 0.3 + 0.7);
  s.n = normalize(m.n + T * bump.x + B * bump.y);
  s.rough = rough; s.ao = ao;
  matCavity = cav; matClass = MAT_SIDEWALK;
  return s;
}

const yslabCOL = ${v3(TUNE.col)};

/** One mark of the road's stamp atlas (4 x 4 cells of 256 texels, 4 of padding), turned by quarter turns. */
fn yslabMark(cell: u32, ch: u32, q: vec2f, turn: u32, lod: f32) -> f32 {
  let uv = roadTurn(q, turn) + 0.5;
  if (any(uv <= vec2f(0.0)) || any(uv >= vec2f(1.0))) { return 0.0; }
  let at = (vec2f(f32(cell & 3u), f32(cell >> 2u)) * 256.0 + 4.0 + uv * 248.0) / 1024.0;
  return textureSampleLevel(roadTex, roadSmp, at, roadL_MASK, clamp(lod, 0.0, 4.0))[ch & 3u];
}
/** Coverage of a saw cut of half width w. It fades with distance, a little slower than its true share of the pixel. */
fn yslabCut(d: f32, w: f32, px: f32) -> f32 {
  let e = max(w, px * 0.5);
  return saturate((e - abs(d)) / px + 0.5) * sqrt(w / e) * (1.0 - smoothstep(0.15, 0.6, px));
}
`;

/** Replaces the slab shading of r-mat's walk shader, after the earlier weathering layers. Needs r-mat's road textures. */
export function slabs(code, wear, baked = false) {
  const a = code.indexOf('fn matWalkSlab('), b = a < 0 ? -1 : code.indexOf('\n}\n', a);
  const far = 's.albedo = matWalkCOL * 0.95;';
  if (b < 0 || !code.includes(far)) { console.warn('yslab: unfamiliar walk shading'); return code; }
  return (code.slice(0, a) + body(wear, baked).trimStart() + code.slice(b + 3)).replace(far, 's.albedo = yslabCOL * 0.97;');
}

/** Applies the replacement to the finished walk part of a district, whose shader holds back direct sun. */
export function withSlabs(P, part) {
  const code = part?.wgsl;
  if (!code || !P.shared?.matRoad || !/\n  shLit = [\d.]+;\n(?:  if [^\n]*\n)*  return s;/.test(code) || !slabOn(P.app, P.Q)) return part;
  // Bit 8 of the road's switches is its wear.
  const wear = code.includes('(u32(shU.sh[1].w) & 8u)') ? '((u32(shU.sh[1].w) & 8u) == 0u)' : 'true';
  return { ...part, wgsl: slabs(code, wear, bakedWear(P.app)) };
}
