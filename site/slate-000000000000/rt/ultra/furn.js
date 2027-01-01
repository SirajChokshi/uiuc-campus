// Ultra street furniture: scanned wear, chipped edges, grounding grime and a lacquer-like sheen.
// Families 112-127, written by bake/furn.mjs.
//   112 painted metal  113 bare metal  114 stone, concrete  115 wood  116 plastic  117 sign sheeting
//   118 lamp lens  119 cloth  120 contact shadow  121 glass
// param: bit 0 vertex colour carries (edge, height/2 m, age) and the emissive slot carries albedo x 4;
//        bit 1 rusts; bits 2-4 wear; bits 5-6 sheen; bit 7 source already weathered; bit 8 tree grate; bits 9-31 unused.
// Without bit 0 the height above ground comes from the baked light map.
//
// Cost switches (cost.js): c-furn-wear drops grime, bleaching and chipping; c-furn-sheen drops the lacquer.
// c-furn-high off (or ?q.furn=low) keeps both without any texture read. c-furn-all off only unpacks albedo.

import { cost } from './cost.js';
import { webpLayers } from './plug.js';

// Gains on sunlight and on sky light for tree grates.
const GRATE = { sun: '0.7', shade: '1.6' };

const wgsl = (C) => /* wgsl */`
var<private> furnSheen: f32 = 0.0;
var<private> furnCoat: f32 = 0.2;

fn furnSurf(s0: Surf) -> Surf {
  var s = s0;
  let fam = s.family & 255u;
  furnSheen = 0.0;
  if (fam < 112u || fam > 127u) { return s; }
  let rel = s.pos - shU.eye.xyz; let dist = length(rel);
  if (fam == 120u) {
    // Contact shadow: darkens what lies beneath, fading with distance. Its texture is white, so this always runs.
    s.alpha *= 1.0 - smoothstep(30.0, 55.0, dist);
    s.albedo = vec3f(0.0); s.emis = vec3f(0.004, 0.0035, 0.003);
    return s;
  }
  let p = s.param;
  var edge = 0.0; var up = 3.0; var age = 0.5;
  if ((p & 1u) != 0u) {
    edge = s.albedo.r; up = s.albedo.g * 2.0; age = s.albedo.b;
    s.albedo = s.emis * 0.25; s.emis = vec3f(0.0);
  }
  if (!${C.on('all')}) { return s; }
  if ((p & 256u) != 0u) { s.rough = max(s.rough, 0.7); return s; }

  let n = normalize(s.n);
  if (fam == 121u) {
    let u = 1.0 - abs(dot(rel / max(dist, 1e-4), n));
    s.alpha = mix(s.alpha, 0.9, u * u * u * u);
    s.rough = 0.06; s.metal = 0.0;
    return s;
  }
  // Keep highlights from sparkling on thin far parts.
  let dn = fwidth(n); let aa = sqrt(saturate(dot(dn, dn) * 0.25));
  var alb = max(s.albedo, vec3f(0.0)); var rough = max(s.rough, aa); var metal = saturate(s.metal); var ao = saturate(s.ao);
  var sheen = f32((p >> 5u) & 3u) / 3.0;

  if (fam == 118u) { sheen = 1.0; rough = min(rough, 0.12); }
  else {
    if (${C.on('wear')}) {
      let high = ${C.on('high')};
      let near = 1.0 - smoothstep(35.0, 90.0, dist);
      if (near > 0.0) {
        if ((p & 1u) == 0u && high && shU.giSize.z > 0.5) {
          // The light map holds ground height about 0.76 m high.
          let st = (s.pos.xz - shU.gi.xy) * shU.gi.zw;
          if (all(st > vec2f(0.0)) && all(st < vec2f(1.0))) { up = max(s.pos.y - (shGiAt(1, st).x - 0.76), 0.0); }
        }
        let wear = f32((p >> 2u) & 7u) / 7.0 * (0.45 + 0.9 * age) * select(1.0, 0.6, (p & 128u) != 0u);
        let g = shGeo;
        let wall = 1.0 - smoothstep(0.55, 0.85, abs(g.y));
        // Grime, streaks, chips and broad patches. Without the read, their averages.
        var A = vec4f(0.52, 0.24, 0.11, 0.5);
        var run = 0.03 * wall; var dust = 0.37;
        if (high) {
          let side = select(vec2f(s.pos.x, -s.pos.y), vec2f(s.pos.z, -s.pos.y), abs(g.x) > abs(g.z));
          let lod = log2(max(max(shPx, dist * shU.eye.w) * 512.0, 1e-3));
          A = textureSampleLevel(furnT, shRep, select(s.pos.xz, side, wall > 0.5) * 0.5, lod);
          let broad = A.a - 0.5;
          rough += broad * 0.16 * near;
          alb *= 1.0 + broad * select(0.14, 0.2, fam == 114u || fam == 115u) * near;
          run = smoothstep(0.55, 0.9, A.g * 1.2) * wall;
          dust = smoothstep(0.35, 0.8, A.r);
        }
        // Sun bleaching on upward faces.
        if (fam == 112u || fam == 116u || fam == 119u || fam == 115u) {
          let bleach = saturate(wear * (0.04 + 0.16 * saturate(g.y)) * (0.5 + A.a)) * select(1.0, 1.6, fam == 115u);
          alb = mix(alb, vec3f(shLum(alb)) * 1.08 + 0.004, saturate(bleach));
          rough += bleach * 0.15;
        }
        // Edges: paint chips to bare metal in patches, metal polishes, stone and wood lighten.
        let e = edge * (1.0 - smoothstep(1.1, 1.8, up)) * (1.0 - smoothstep(15.0, 40.0, dist));
        if (high && e > 0.01) {
          let bite = smoothstep(0.68, 0.82, e * 0.55 + A.b * 0.45 + (A.a - 0.5) * 0.85 + (wear - 0.5) * 0.4);
          if (fam == 112u) {
            let rust = select(0.0, smoothstep(0.5, 0.75, A.r) * age, (p & 2u) != 0u);
            alb = mix(alb, mix(vec3f(0.32, 0.31, 0.30), vec3f(0.13, 0.055, 0.022), rust), bite * 0.42);
            metal = mix(metal, 0.8 - rust * 0.8, bite * 0.6);
            rough = mix(rough, mix(0.3, 0.8, rust), bite);
          } else if (fam == 113u) {
            alb = mix(alb, min(alb * 1.25 + 0.03, vec3f(0.9)), e * 0.4); rough = mix(rough, rough * 0.7, e * 0.5);
          } else if (fam != 117u) {
            alb = mix(alb, alb * 1.2 + 0.01, bite * 0.5);
          }
        }
        // Grime: splash at the foot, rain streaks down the sides, dust on ledges, dirt in crevices.
        let cav = saturate((0.8 - ao) * 2.0);
        let foot = 1.0 - smoothstep(0.0, 0.4 + 0.25 * age, up + (A.r - 0.52) * 0.5 + (A.a - 0.5) * 0.25);
        var dirt = (foot * 0.7 + run * 0.18 + smoothstep(0.7, 0.95, g.y) * dust * 0.14 + cav * 0.18) * wear * 1.2;
        if (fam == 117u) { dirt *= 0.35; }
        dirt = saturate(dirt) * mix(0.6, 1.0, near);
        let soil = mix(vec3f(0.06, 0.052, 0.043), vec3f(0.12, 0.105, 0.088), A.r);
        alb = mix(alb, mix(alb * vec3f(0.6, 0.57, 0.52), soil, 0.45), dirt * 0.75);
        rough = mix(rough, 0.85, dirt * 0.8);
        metal *= 1.0 - dirt * 0.8;
        sheen *= 1.0 - dirt;
        if (high && (p & 2u) != 0u && age > 0.44) {
          let r = smoothstep(0.72, 0.95, A.a * 0.4 + A.r * 0.45 + foot * 0.3 + cav * 0.2 + A.g * 0.2 + A.b * 0.2) * saturate(age * 1.6 - 0.7) * near * 0.7;
          alb = mix(alb, vec3f(0.13, 0.052, 0.02), r * 0.7);
          rough = mix(rough, 0.85, r); metal *= 1.0 - r; sheen *= 1.0 - r;
        }
        // Occlusion where the object meets the ground.
        ao *= mix(0.7, 1.0, smoothstep(0.0, 0.3, up));
      }
    }
    sheen *= 1.0 - smoothstep(0.5, 0.85, rough);
    if (fam == 112u) { rough *= 0.85; }
    if (fam == 117u) { alb *= 1.08; }
  }
  if (${C.on('sheen')}) { furnSheen = sheen; }
  furnCoat = max(mix(0.32, 0.18, sheen), aa);
  s.albedo = clamp(alb, vec3f(0.0), vec3f(1.0)); s.rough = clamp(rough, 0.08, 1.0); s.metal = metal; s.ao = ao;
  return s;
}

/** Weight of the lacquer over paint. */
fn furnWeight(ndv: f32, ao: f32) -> f32 {
  let u = 1.0 - ndv; let u2 = u * u;
  return min((0.07 + 0.93 * u2 * u2) * furnSheen * 1.8, 0.9) * mix(0.6, 1.0, ao);
}
/** Sun glint of the lacquer. */
fn furnGlint(n: vec3f, V: vec3f, E: vec3f) -> vec3f {
  let H = normalize(shU.sun.xyz + V); let nh = saturate(dot(n, H)); let vh = saturate(dot(V, H));
  let r = furnCoat; let a2 = r * r * r * r; let q = nh * nh * (a2 - 1.0) + 1.0;
  let u = 1.0 - vh; let u2 = u * u;
  return E * min((0.04 + 0.96 * u2 * u2 * u) * 0.25 * a2 / (SH_PI * q * q) / max(vh * vh, 0.12), 16.0) * (furnSheen * 1.6);
}
`;
const swap = (c, a, b) => { if (!c.includes(a)) throw new Error('furn: missing ' + a); return c.replace(a, b); };

export default async (ctx) => {
  const { G } = ctx;
  const C = cost(ctx, ['wear', 'sheen']);
  const meta = await (await ctx.get('furn.json')).json();
  const data = meta.webp ? null : new Uint8Array(await new Response((await ctx.get(meta.file)).body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const mips = Math.log2(meta.size) + 1;
  // Only the first layer is read; later layers in older data are skipped.
  let t = null, o = 0;
  if (meta.webp) {
    t = G.tex('furn', meta.size, meta.size, 'rgba8unorm', { mips, usage: 6, keep: true });
    await webpLayers(ctx.app, ctx.device, 'ultra/furn/', meta.webp.slice(0, 1), t.t, { w: meta.size, h: meta.size, mips, bc: false });
  } else for (let m = 0; m < mips; m++) {
    const e = meta.size >> m, n = e * e * 4;
    t = G.upload('furn', meta.size, meta.size, 'rgba8unorm', data.subarray(o, o + n), 1, m, t, mips);
    o += n * meta.layers;
  }
  return C.wrap({
    bindings: [['var furnT: texture_2d<f32>', { texture: {} }, t.view]],
    wgsl: wgsl(C),
    hooks: { surface: 'return furnSurf(s);' },
    patch(c) {
      return swap(c, '  let col = dd + ds + id + is + s.emis;', `  if (fam == 113u && (s.param & 256u) != 0u && ${C.on('all')}) {
    // Tree grates take the light balance of the paving around them, so they neither sink to black in shade nor glare in sun.
    let lam = E * diff / SH_PI;
    dd = lam * ${GRATE.sun} + max(dd + ds - lam * 0.96, vec3f(0.0)) * 0.4; ds = vec3f(0.0);
    id = mix(id, vec3f(shLum(id)), 0.3) * ${GRATE.shade}; is *= 0.5; w *= 0.5;
  }
  if (furnSheen > 0.01) {
    let cw = furnWeight(ndv, ao); let keep = 1.0 - cw * 0.4;
    dd *= keep; id *= keep;
    // The lacquer mirrors the reflection already worked out for this pixel, so it follows whichever plugin lights it.
    is = is * keep + rad * cw;
    if (${C.on('high')}) { if (E.g > 0.0) { ds = ds * keep + furnGlint(n, V, E); } }
    else { ds *= keep + cw / max(shLum(Fm), 0.04); }
    w += vec3f(cw); lobe = mix(lobe, furnCoat, furnSheen * 0.6);
  }
  let col = dd + ds + id + is + s.emis;`);
    },
  });
};
