// Surface shading of landmarks and storefronts, families 160-165.
// Extra per-texel data rides in channels the stock path already reads: the blue of orm arrives in s.metal and
// the emissive slot, with emissive at 1, arrives in s.emis.
import { CLASSES } from './r-mat-lib.js';
import { HF, DETAIL, D, DSIZE, ROW, BIT, LOOK, SUN, FACINGS, HORIZON } from './r-mat-hero-def.js';

const fl = (x) => { const s = String(+(+x).toPrecision(5)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3f(${a.map(fl).join(', ')})`;

/** The per-class looks, two vec4 each, followed by the rows of the table. */
export function heroTable(table) {
  const head = CLASSES.flatMap((c) => { const l = LOOK[c.name] ?? LOOK.generic; return [D[l[0]], 1 / DETAIL[D[l[0]]][1], l[5], l[6], l[1], l[2], l[3], l[4]]; });
  const out = new Float32Array(head.length + table.byteLength / 4);
  out.set(head); out.set(new Float32Array(table), head.length);
  return out;
}

export function heroWGSL(P, meta, skip = 0) {
  const has = (b) => `((bits & ${BIT[b]}u) != 0u)`;
  return /* wgsl */`
const MATHERO_N = ${fl(DSIZE >> skip)};
const MATHERO_BRICK = ${fl(1 / DETAIL[D.brick][1])};
const MATHERO_WEATHER = ${fl(1 / DETAIL[D.weather][1])};

fn matHeroTap(uv: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(matHeroT, shRep, uv, l, lod); }
fn matHeroLod(px: f32, k: f32) -> f32 { return max(log2(px * k * MATHERO_N), 0.0); }
fn matHeroSat(c: vec3f) -> f32 { let hi = max(c.r, max(c.g, c.b)); return (hi - min(c.r, min(c.g, c.b))) / max(hi, 1e-4); }
fn matHeroGround(p: vec3f) -> f32 {
  let st = (p.xz - shU.gi.xy) * shU.gi.zw;
  if (shU.giSize.z < 0.5 || any(st < vec2f(0.0)) || any(st > vec2f(1.0))) { return shU.sun.w; }
  return shGiAt(1, st).x;
}

/** Eases the chroma of loud surfaces: cream render, orange brick, dyed canvas and vivid paint. */
fn matHeroMute(col: vec3f, c: u32) -> vec3f {
  let l = shLum(col); let s = matHeroSat(col);
  let violet = saturate((min(col.r, col.b) - col.g) / max(max(col.r, col.b), 1e-3) * 3.0);
  var k = 1.0 - 0.3 * smoothstep(0.45, 0.9, s);
  if (c == MAT_STUCCO) { k = 0.68; }
  else if (c == MAT_BRICK) { k = 1.0 - 0.3 * smoothstep(0.5, 0.85, s); }
  else if (c == MAT_CLOTH) { k = 1.0 - 0.4 * smoothstep(0.4, 0.85, s); }
  else if (c >= MAT_STEEL && c <= MAT_IRON) { k = 1.0; }
  k *= 1.0 - 0.35 * violet;
  return max(mix(vec3f(l), col, k), vec3f(0.0));
}
/** Brings a mean colour into the range of class c. */
fn matHeroFit(c0: vec3f, c: u32) -> vec3f {
  let a = matA(c);
  var o = max(c0, vec3f(1e-4));
  let l = max(shLum(o), 1e-4);
  var t = clamp(l, a.x, a.y);
  let s = matHeroSat(o);
  // Vivid exterior paint and dyed cloth run a little deeper than screen colours, and keep their hue.
  if (c == MAT_PAINT || c == MAT_ENAMEL || c == MAT_CLOTH || c == MAT_PANEL) {
    let deep = smoothstep(0.6, 0.9, s);
    let cool = saturate((max(o.g, o.b) - o.r) / max(max(o.g, o.b), 1e-4));
    t = max(t * mix(1.0, mix(0.9, select(0.72, 0.6, c == MAT_CLOTH), cool), deep), a.x);
  }
  o *= t / l;
  return o / max(max(o.r, max(o.g, o.b)), 1.0);
}
fn matHeroMetalClass(c: vec3f) -> u32 {
  let l = shLum(c);
  if (matHeroSat(c) > 0.35 && c.r > c.b && l > 0.2) { return MAT_BRASS; }
  return select(select(select(MAT_IRON, MAT_ANODISED, l > 0.13), MAT_STEEL, l > 0.36), MAT_ALUMINIUM, l > 0.62);
}
/** Mortar beside brick of colour c. Pale or grey brick reads as painted through. k > 0.9 keeps a softer mix. */
fn matHeroMortar(c: vec3f, k: f32) -> vec3f {
  let l = shLum(c);
  let own = smoothstep(0.3, 0.55, matHeroSat(c)) * (1.0 - smoothstep(0.25, 0.4, l));
  // Pale joints against deep faces keep their contrast through the mips.
  let soft = k > 0.9;
  let lime = select(vec3f(0.40, 0.35, 0.29) * clamp(0.8 + l * 2.0, 0.8, 1.3), vec3f(0.32, 0.29, 0.25) * clamp(0.75 + l * 2.0, 0.8, 1.2), soft);
  return mix(c * select(0.55, 0.7, soft), mix(c * select(1.5, 1.6, soft), lime, 0.6), own * select(k, 0.65, soft));
}
/** Which baked relief shadow serves a wall facing N. */
fn matHeroFacing(N: vec3f) -> vec2f {
  if (dot(shU.sun.xyz, ${v3(SUN)}) < 0.97) { return vec2f(0.0); }
  return vec2f(smoothstep(0.93, 0.99, dot(N, ${v3(FACINGS[0])})), smoothstep(0.93, 0.99, dot(N, ${v3(FACINGS[1])})));
}
${meta.horizon ? `/** Share of the current sun that relief hides. Joints run along u and v, so each axis is tested on its own. */
fn matHeroHorizon(m: UMat, h: vec3f, far: vec4f, texel: f32) -> f32 {
  let L = uToTex(m, shU.sun.xyz);
  let z = dot(shU.sun.xyz, m.n);
  if (z <= 0.0) { return 0.0; }
  let run = vec2f(abs(L.x) / max(length(m.t), 1e-4), max(-L.y, 0.0) / max(length(m.b), 1e-4));
  let th = vec2f(z) / (vec2f(z) + run * ${fl(HORIZON.k)});
  let e = vec2f(select(h.z, h.x, L.x < 0.0), h.y);
  let near = saturate((e - th) / ${fl(HORIZON.soft)} + 0.5) * saturate(e * 20.0);
  let avg = far.xz * saturate(1.0 - th / max(far.yw, vec2f(0.05)));
  let o = mix(near, avg, smoothstep(1.5, 6.0, texel));
  return (1.0 - (1.0 - o.x) * (1.0 - o.y)) * smoothstep(0.0, 0.08, z);
}` : ''}

fn matHeroSurface(s0: Surf) -> Surf {
  var s = s0;
  let at = ${CLASSES.length * 2}u + (s.param & 0xffffu) * ${ROW}u;
  let r0 = matHeroU[at]; let r1 = matHeroU[at + 1u]; let r2 = matHeroU[at + 2u];
  var c = u32(r0.x);
  let bits = u32(r0.w);
  let fit = ${P.on('fit')};

  if (s.family == ${HF.sign}u) {
    if (fit) { s.albedo = matHeroFit(s.albedo, c); s.rough = clamp(r2.x + (s.rough - r2.y) * r2.z, 0.2, 0.8); s.metal = 0.0; }
    matClass = c;
    return s;
  }

  let m = uMat();
  let N = m.n;
  let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = rel / max(dist, 1e-3);
  let high = ${P.high};
  let facing = abs(dot(V, N));
  // Footprint from distance, eased at grazing angles so that detail survives along the street.
  let px = max(dist * shU.eye.w / sqrt(max(facing, 0.1)), 1e-4);
  var T = shTangent(N); var B = cross(N, T);
  if (abs(N.y) > 0.75) { T = vec3f(1.0, 0.0, 0.0); B = vec3f(0.0, 0.0, -sign(N.y)); }
  let p = vec2f(dot(s.pos, T), -dot(s.pos, B));
  let wall = 1.0 - smoothstep(0.45, 0.7, abs(N.y));
  let relief = ${P.on('relief')};
  let carried = s.emis;
  s.emis = vec3f(0.0);

  var alb = s.albedo; var rough = s.rough; var metal = 0.0; var ao = s.ao; var n = s.n;
  var look = matHeroU[at + 3u]; var layer = i32(r0.y); var dk = r0.z;
  var cav = 1.0; var lit = 1.0; var cloth = s.family == ${HF.cloth}u; var lined = false;

  if (s.family == ${HF.scan}u || s.family == ${HF.deep}u) {
    let r4 = matHeroU[at + 4u];
    var mort = s.metal; var shade = carried.${meta.horizon ? 'rgb' : 'rg'};
    if (s.family == ${HF.deep}u) {
      if (high && relief && dist < 70.0) {
        // Courses stay crisp along the street with a sharper footprint; close by, four steps of parallax.
        let bias = mix(1.0, 0.6, smoothstep(6.0, 14.0, dist) * (1.0 - smoothstep(50.0, 70.0, dist)));
        var uv = m.uv; var moved = bias < 0.99;
        if (dist < 16.0 && facing < 0.9) {
          let fade = 1.0 - smoothstep(10.0, 16.0, dist);
          let vt = uToTex(m, -V);
          let st = vt.xy / max(vt.z, 0.35) * (r4.x * r4.y * fade * 0.25);
          let g = vec2f(px * r4.y * 2.0, 0.0);
          // One sampling site serves every step, since each site inlines the renderer's texture selection.
          var d = 0.0; var h = 2.0; var prev = 0.0;
          for (var i = 0; i < 5; i++) {
            if (i > 0) {
              if (d >= h) { break; }
              prev = h - d; uv -= st; d += 0.25;
            }
            h = 1.0 - uRaw(U_NORMAL, uv, g, g.yx).z;
          }
          if (d > 0.0) { let after = d - h; uv += st * saturate(after / max(after + prev, 1e-3)); moved = true; }
        }
        if (moved) {
          let dx = m.dx * bias; let dy = m.dy * bias;
          let last = select(3u, 4u, ${has('shade')} && dot(N, shU.sun.xyz) > 0.0);
          for (var k = 0u; k < last; k++) {
            let t = uTex(k, uv, dx, dy);
            if (k == U_COLOR) { alb = t.rgb * m.color.rgb * m.tint.rgb; }
            else if (k == U_NORMAL) { let xy = t.xy * 2.0 - 1.0; n = uToWorld(m, vec3f(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)))); }
            else if (k == U_ORM) { ao = m.tint.a * t.r; rough = m.rough * t.g; mort = t.b; }
            else { shade = t.${meta.horizon ? 'rgb' : 'rg'}; }
          }
        }
      }
    }
    let base = m.color.rgb * m.tint.rgb * 0.5;
    var fitted = base;
    if (fit && ${has('fit')}) { fitted = matHeroFit(base, c); alb *= fitted / max(base, vec3f(1e-4)); }
    rough = clamp(rough, 0.1, 1.0);
    if (${has('mortar')}) {
      let grain = clamp(shLum(alb) / max(shLum(fitted), 1e-4), 0.7, 1.3);
      let mc = matHeroMortar(fitted, r4.z);
      if (r4.z < 0.9) {
        // Faces give back what the joints add, so the wall keeps its mean colour from afar.
        let back = clamp((fitted - mc * 0.25) / 0.75, fitted * 0.5, fitted * 1.3) / max(fitted, vec3f(1e-4));
        alb *= back;
      }
      alb = mix(alb, mc * grain, mort);
      rough = mix(rough, 0.92, mort);
      cav = 1.0 - 0.5 * mort;
    }
${meta.horizon ? `    if (${has('shade')} && relief) { lit = 1.0 - matHeroHorizon(m, shade, matHeroU[at + 5u], px * r4.y * 256.0) * r4.w; }`
    : `    if (${has('shade')} && relief) { lit = 1.0 - dot(vec2f(1.0) - saturate(shade), matHeroFacing(N)) * r4.w; }`}
  } else {
    var base = r1.rgb * m.tint.rgb;
    var brickW = 0.0;
    if (s.family == ${HF.atlas}u) {
      base = alb;
      let r4 = matHeroU[at + 4u];
      if (s.metal > 0.5) { c = matHeroMetalClass(alb); }
      else if (rough > r4.x) { c = u32(r4.y); } else if (rough < r4.z) { c = MAT_ENAMEL; }
      if (${has('regions')}) {
        if (carried.g > 0.5 && carried.r < 0.5) { c = MAT_CLOTH; cloth = true; }
        else if (carried.r > 0.5 && carried.g < 0.5) {
          // Underside of an awning.
          c = MAT_CLOTH; cloth = true; lined = true;
          alb = matHeroU[at + 5u].rgb * clamp(shLum(alb) * 1.2, 0.7, 1.1); base = alb;
        }
      }
      let la = matHeroU[c * 2u];
      layer = i32(la.x); dk = la.y; look *= matHeroU[c * 2u + 1u];
      rough = select(clamp(la.w + (rough - r2.y) * r2.z, 0.1, 1.0), la.w, cloth);
    } else {
      rough = clamp(r2.x + (rough - r2.y) * r2.z, 0.08, 1.0);
      if (${has('overlay')}) { brickW = wall * matHeroU[at + 5u].w; }
    }
    if (${has('cream')}) {
      // Pale cladding takes the cream of fresh render; dark trim on the same strip keeps its colour.
      let l = shLum(base); let w = smoothstep(0.2, 0.35, l) * (1.0 - smoothstep(0.45, 0.6, matHeroSat(base)));
      alb = mix(alb, matHeroU[at + 5u].rgb * clamp(shLum(alb) / max(l, 1e-3), 0.8, 1.1), w);
      ao = mix(ao, max(ao, 0.9), w);
    } else if (fit && !lined && !${has('clean')}) { alb *= matHeroFit(base, c) / max(base, vec3f(1e-4)); }
    metal = matMetal(c, s.metal);
    if (brickW > 0.01) {
      // Scanned courses laid in world space over soft masonry.
      let k = MATHERO_BRICK * matHeroU[at + 5u].z;
      let b = matHeroTap(p * k, ${D.brick}, matHeroLod(px * 0.6, k));
      let mort = 1.0 - smoothstep(0.2, 0.5, b.w);
      alb = mix(alb, mix(alb * (b.z * 2.0), matHeroMortar(alb, 0.7), mort), brickW);
      let xy = b.xy * 2.0 - 1.0;
      n = normalize(mix(n, normalize(N + T * xy.x + B * xy.y), brickW));
      ao *= mix(1.0, 0.65 + 0.35 * b.w, brickW);
      cav = mix(1.0, 1.0 - 0.4 * mort, brickW);
      rough = mix(rough, mix(0.8, 0.92, mort), brickW);
      look = vec4f(look.xy * (1.0 - brickW), look.zw);
    }
  }

  // Weathering: one read.
  let far = select(50.0, 140.0, high);
  if (${P.on('wear')} && look.z > 0.0 && dist < far) {
    let w = matHeroTap(p * MATHERO_WEATHER, ${D.weather}, matHeroLod(px, MATHERO_WEATHER));
    let k = look.z * (1.0 - smoothstep(far * 0.6, far, dist));
    let drift = w.x - 0.5; let blot = w.y - 0.5;
    alb *= (1.0 + drift * 0.3 * k) * (1.0 + vec3f(0.12, 0.02, -0.12) * blot * k);
    var dirt = w.z * 0.24 * wall;
    if (high && wall > 0.0 && s.pos.y < ${meta.foot != null ? `shU.eye.y + ${fl(meta.foot)}` : fl(meta.top)} && dist < 60.0) {
      let h = s.pos.y - matHeroGround(s.pos + N);
      dirt += (1.0 - smoothstep(0.0, 0.4 + w.w * 0.6, h)) * step(-0.6, h) * (0.3 + 0.35 * w.w);
    }
    dirt = saturate(dirt * k);
    alb = mix(alb, alb * vec3f(0.72, 0.66, 0.6), dirt);
    rough = clamp(rough + (blot * 0.14 + dirt * 0.2) * k, 0.08, 1.0);
  }

  // Close detail: one read, and a broad second read on rough masonry in the high tier.
  let reach = select(18.0, 45.0, high);
  if (${P.on('detail')} && dist < reach && (look.x + look.y) > 0.02) {
    let near = (1.0 - smoothstep(reach * 0.5, reach, dist)) * select(1.0, 0.4, N.y < -0.6 && !lined);
    let lod = matHeroLod(px, dk);
    let a = matHeroTap(p * dk, layer, lod);
    let xy = a.xy * 2.0 - 1.0; var tone = a.z * 2.0 - 1.0; let h = a.w;
    if (high && layer <= 1 && look.x > 0.3) {
      tone += (matHeroTap(p * (dk * 0.37) + vec2f(0.37, 0.61), layer, max(lod - 1.4, 0.0)).z * 2.0 - 1.0) * 0.7;
    }
    alb *= max(1.0 + tone * 0.3 * look.x * near, 0.5);
    rough = clamp(rough + (0.55 - h) * 0.4 * look.w * near, 0.08, 1.0);
    // Hollows and faces turned down see less sky.
    let dip = saturate((0.55 - h) * 1.5 - xy.y * 0.6 * wall + 0.08) * look.y * near;
    ao *= 1.0 - dip * 0.45;
    n = normalize(n + (T * xy.x + B * xy.y) * (look.y * 0.7 * near));
  }

  if (cloth) {
    matSheen = 0.06;
    let near = 1.0 - smoothstep(20.0, 50.0, dist);
    if (near > 0.0 && ${P.on('detail')}) {
      // Slack between the ribs of the frame.
      let ph = p.x * (6.2832 / 1.2);
      n = normalize(n + T * cos(ph) * 0.07 * near);
      alb *= 1.0 - 0.07 * (0.5 + 0.5 * sin(ph)) * near;
    }
    let through = saturate(-dot(N, shU.sun.xyz));
    if (through > 0.0 && dist < select(30.0, 80.0, high)) {
      let vis = shVis(s.pos + shU.sun.xyz * 0.6, -(shU.view * vec4f(s.pos, 1.0)).z);
      s.emis = alb * alb / max(shLum(alb), 0.05) * shU.light.rgb * (through * vis * 0.2 / SH_PI);
    }
  } else if (c == MAT_ENAMEL) {
    matCoat = 0.2; matCoatRough = 0.25;
    // Chamfers between the square faces of trim: paint wears thin and catches the light there.
    let q = abs(N); let sq = max(q.x, max(q.y, q.z));
    let edge = (1.0 - smoothstep(0.93, 0.995, sq)) * smoothstep(0.6, 0.7, sq) * (1.0 - smoothstep(25.0, 45.0, dist));
    if (edge > 0.0 && s.family == ${HF.atlas}u && ${P.on('detail')}) {
      alb = mix(alb, min(alb * 1.4 + vec3f(0.015), vec3f(0.85)), edge * 0.6);
      rough = mix(rough, max(rough - 0.14, 0.22), edge);
      ao = mix(ao, 1.0, edge * 0.5);
    }
  }

  // Widen glossy lobes with distance, against shimmer.
  rough = max(rough, min(0.12 + px * 6.0, 0.45));
  if (fit) { alb = matHeroMute(alb, c); }
  matClass = c;
  matCavity = cav;
  shLit *= lit;
  s.albedo = alb; s.rough = rough; s.metal = metal; s.ao = ao; s.n = n;
  return s;
}
`;
}
