import { daySky, daySkyWGSL } from './r-daygrade-sky.js';
// r-sky: a precomputed photographic sky for 15:45 (clouds of an 8K panorama over a physical atmosphere), the
// environment cube that matches it, the colour of sunlight and aerial perspective. Baked by bake/r-sky.py; at
// runtime the sky is one texture read plus the sun disc.
// ?rskyair=<k> scales the density of the air, ?rskygain=<k> the brightness of the visible sky,
// ?rskyadapt=<k> how far the visible sky counters auto exposure (0 holds it fixed).
// The panorama is equally sharp in every direction. The low tier loads it at half size.
import { K } from '../shade-calib.js';
import { fl, v3 } from '../shade-gpu.js';
import { cost } from './r-cost.js';

/**
 * Aerial perspective, in the form an air view volume stores: `col * tr + added`. The code below reads only shU,
 * shAirT, shWrap and shPath, and changes slowly enough for 32 slices spaced by the square root of distance.
 */
const AIR = {
  ext: 0.0002,   // extinction per metre at street level
  onset: 200,     // metres over which the near and middle distance stay clear
  height: 400,    // scale height in metres
};
/** Open sky as seen, a little deeper than the light it casts. Clouds and the cube are untouched. */
const DEEP = { chroma: 0.12, level: 0.93 };
/** The sun disc, 0.7 degrees across. */
const DISC = { radius: 0.0061, gain: 1.8, glare: 0.5 };
/**
 * Auto exposure opens by two stops or more in the shaded canyon and would bleach the sky. The visible dome, which
 * lights nothing, gives back most of that swing around `pivot` stops, easing toward `most` stops either way.
 */
const ADAPT = { pivot: 0.7, share: 0.85, most: 3.6 };

async function inflate(res) {
  return new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
function halves(b) {
  const n = b.length >> 1, o = new Uint16Array(n);
  for (let i = 0; i < n; i++) o[i] = (b[i] << 8) | b[n + i];
  return o;
}

const knob = (Q, k) => { const v = parseFloat(Q.get(k)); return Number.isFinite(v) && v >= 0 ? v : 1; };
const v2 = (a, b) => `vec2f(${fl(a)}, ${fl(b)})`;

/** Stops by which the visible sky is moved for the exposure `ev`. */
const offsetWGSL = (adapt, on) => /* wgsl */`
fn rskyOffset(ev: vec4f) -> f32 {
  if (ev.w < 0.5 || !${on}) { return 0.0; }
  let o = (${fl(ADAPT.pivot)} - (ev.x - shU.post.z)) * ${fl(ADAPT.share * adapt / ADAPT.most)}; let o2 = o * o;
  return ${fl(ADAPT.most)} * o * inverseSqrt(sqrt(1.0 + o2 * o2));
}`;

function domeWGSL(M, disc, aureole, gain, adapt, slot, keep, C) {
  const R = DISC.radius, Dt = M.detail, [k0, stops] = M.code;
  // The low tier holds the base panorama alone.
  const B = M.pano ? null : C.low ? { ...M.base, x: 0, y: 0 } : M.base, size = M.pano ? '' : C.low ? v2(B.w, B.h) : v2(M.w, M.h);
  const whole = M.pano ? '' : `textureSampleLevel(skyT, lin, (${v2(B.x, B.y)} + vec2f(u, 1.0 - e) * ${v2(B.w, B.h)}) / ${size}, 0.0).rgb`;
  const edge = M.pano ? M.pano.pad / M.w : 0, lean = M.pano?.lean ?? 0;
  // Older data holds one sharp window over a coarser panorama.
  const pick = M.pano ? `var c = textureSampleLevel(skyT, lin, vec2f(${fl(edge)} + u * ${fl(1 - 2 * edge)}, 1.0 - e * (${fl(1 / (1 - lean))} - ${fl(lean / (1 - lean))} * e * e)), 0.0).rgb;`
    : C.low ? `var c = ${whole};` : `let w = vec2f((u - 0.5) / ${fl(Dt.span)} + 0.5, 1.0 - e / ${fl(Dt.top)});
  let rim = min(min(w.x, 1.0 - w.x) * 2.0, w.y);
  var c: vec3f;
  if (rim > 0.0 && ${C.on('high')}) {
    c = textureSampleLevel(skyT, lin, (${v2(Dt.x, Dt.y)} + w * ${v2(Dt.w, Dt.h)}) / ${size}, 0.0).rgb;
    if (rim < 0.06) { c = mix(${whole}, c, rim / 0.06); }
  } else { c = ${whole}; }`;
  return /* wgsl */`
@group(0) @binding(${slot}) var<uniform> rskyEv: vec4f;
${C.bind(0, slot + 1)}
${offsetWGSL(adapt, C.on('adapt'))}
// The panorama rides in the skyT slot, with margins that wrap around.
fn rskyAt(d: vec3f) -> vec3f {
  let u = fract(atan2(d.z, d.x + 1e-7) / 6.2831853); let e = asin(saturate(d.y)) / 1.5707963;
  ${pick}
  c = ${fl(k0)} * (exp2(c * ${fl(stops)}) - 1.0);
  let l = shLum(c); let b = smoothstep(0.3, 1.0, (c.b - c.r) / max(l, 1e-4));
  ${M.day ? daySkyWGSL(M) : `return max(l + (c - l) * (1.0 + ${fl(DEEP.chroma)} * b), vec3f(0.0)) * (1.0 - ${fl(1 - DEEP.level)} * b);`}
}
fn rskySun(d: vec3f) -> vec3f {
  let cs = dot(d, SUN);
  if (cs < 0.985) { return vec3f(0.0); }
  let ang = length(cross(d, SUN)); let r = ang / ${fl(R)}; let aa = max(shU.eye.w / ${fl(R)}, 0.03);
  let cover = saturate((1.0 - r) / (aa * 1.5) + 0.5);
  let limb = pow(vec3f(max(sqrt(saturate(1.0 - r * r)), 0.05)), vec3f(0.45, 0.55, 0.7));
  let fade = 1.0 - smoothstep(0.08, 0.17, ang);
  let glare = (1.4 / (1.0 + r * r * 0.5) + 0.06 / (1.0 + r * r * 0.015)) * fade;
  const open = ${fl(M.open ?? 1)};
  return ${v3(disc.map((x) => x * DISC.gain))} * limb * cover * open + ${v3(aureole.map((x) => x * DISC.glare))} * glare * mix(0.5, 1.0, open);
}
fn dome(d: vec3f) -> vec3f {
  // Keeps the baseline's other sky bindings in the layout.
  let kept = ${keep};
  if (!${C.on('all')}) { return ${v3(M.horizon)} + kept; }
  let c = rskyAt(d) * (${fl(gain)} * exp2(rskyOffset(rskyEv)));
  // Below the horizon the haze darkens toward distant ground.
  let low = 1.0 - smoothstep(-0.25, 0.0, d.y);
  return mix(c, c * vec3f(0.6, 0.62, 0.64), low) + rskySun(d) + kept;
}`;
}

export default async (ctx) => (ctx = daySky(ctx), rskyMake(ctx));
const rskyMake = async (ctx) => {
  const { device: d, G, Q, app } = ctx;
  let M, sky, env, air;
  const C = cost(ctx, ['adapt']);
  try {
    M = await (await ctx.get('sky.json')).json();
    if (!M.pano && !M.detail) throw new Error('sky data of an older version');
    const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, B = M.base;
    const open = (b) => (!C.low ? createImageBitmap(b, o) : M.pano ? createImageBitmap(b, { ...o, resizeWidth: M.w >> 1, resizeHeight: M.h >> 1, resizeQuality: 'medium' }) : createImageBitmap(b, B.x, B.y, B.w, B.h, o));
    [sky, env, air] = await Promise.all([
      ctx.get('sky.webp').then(async (r) => open(await r.blob())),
      ...['env.bin', 'air.bin'].map(async (f) => halves(await inflate(await ctx.get(f)))),
    ]);
  } catch (e) { console.warn('r-sky: no baked sky, keeping the baseline', e?.message ?? e); return null; }
  // The bake holds for one sun only.
  const s = Array.from(app.frame.sun ?? K.sun), sl = Math.hypot(...s) || 1;
  if ((s[0] * M.sun[0] + s[1] * M.sun[1] + s[2] * M.sun[2]) / sl < 0.999) { console.warn('r-sky: baked for another sun, keeping the baseline'); sky.close(); return null; }

  const size = [sky.width, sky.height];
  const skyT = d.createTexture({ label: 'rsky.sky', size, format: 'rgba8unorm', usage: 0x16 });
  d.queue.copyExternalImageToTexture({ source: sky }, { texture: skyT }, size);
  sky.close();
  G.bytes += size[0] * size[1] * 4;
  const skyView = skyT.createView();

  const cubeT = d.createTexture({ label: 'rsky.env', size: [M.cube, M.cube, 6], format: 'rgba16float', mipLevelCount: M.mips, usage: 6 });
  for (let m = 0, o = 0; m < M.mips; m++) {
    const n = M.cube >> m, len = n * n * 24;
    d.queue.writeTexture({ texture: cubeT, mipLevel: m }, env.subarray(o, o + len), { bytesPerRow: n * 8, rowsPerImage: n }, [n, n, 6]);
    o += len; G.bytes += len * 2;
  }
  const cube = cubeT.createView({ dimension: 'cube' });
  const airT = G.upload('rsky.air', M.air[0], M.air[1], 'rgba16float', air);
  ctx.shared.rSky = { cube, source: { meta: M, sky: skyView, size, cube: cubeT, cubeData: env, air: airT.t, airData: air } }; // for r-env-sky
  // The exposure of the frame before, kept here so that tools which clear `ctx.exposure` between frames keep it.
  const ev = d.createBuffer({ label: 'rsky.ev', size: 16, usage: 0x48 });

  // Sunlight and mean sky radiance of the bake, following whatever scale world.env sets.
  const E = app.world.env ?? {};
  const light = M.light.map((v, i) => v * (E.light ?? K.light)[i] / K.light[i]), amb = M.ambient.map((v, i) => v * (E.ambient ?? K.ambient)[i] / K.ambient[i]);
  const k = light.map((v, i) => v / K.light[i]);
  const disc = K.sunDisc.map((v, i) => v * k[i]), aureole = K.aureole.map((v, i) => v * k[i]);
  const gain = knob(Q, 'rskygain'), ext = AIR.ext * knob(Q, 'rskyair'), adapt = knob(Q, 'rskyadapt');

  const swapped = new Map();
  const swapDome = (label, code) => {
    const at = code.indexOf('fn dome(d: vec3f) -> vec3f {'), end = code.indexOf('\n}', at);
    const photo = code.includes('var pano:');
    if (at < 0 || end < 0 || !(photo || code.includes('var noiseT:'))) throw new Error(`r-sky: no dome in ${label}`);
    const slot = 1 + Math.max(...[...code.matchAll(/@binding\((\d+)\)/g)].map((m) => +m[1]));
    const keep = `textureSampleLevel(${photo ? 'pano, wrap' : 'noiseT, rep'}, vec2f(0.5), 0.0).rgb * 0.0`;
    swapped.set(label, slot);
    return code.slice(0, at) + domeWGSL(M, disc, aureole, gain, adapt, slot, keep, C) + code.slice(end + 2);
  };
  let hooked = false;

  return C.wrap({
    override: { shEnv: cube, shAirT: airT.view },
    setup({ env: base, G: inner, U, AT }) {
      U.set(light, AT.light); U.set(amb, AT.amb);
      // Diffuse sky light of the baseline follows the same level and tint.
      const was = [0, 1, 2].map((i) => (E.ambient ?? K.ambient)[i]);
      for (let j = 0; j < 9; j++) for (let i = 0; i < 3; i++) U[AT.sh + j * 4 + i] *= amb[i] / was[i];
      // The composite and the baseline's reflections read these from `env`, which `override` does not reach.
      base.sky.view = skyView;
      base.cube.view = cube;
      // Edited here rather than through `passes`, which would claim the composite from other plugins and keep the
      // engine from drawing the sky in place when nothing else is composited.
      const pass = inner.pass.bind(inner);
      inner.pass = (label, code, ...rest) => {
        // Passes derived from the composite later carry the same dome.
        const had = /@binding\((\d+)\) var<uniform> rskyEv/.exec(code);
        if (had) swapped.set(label, +had[1]);
        else if (label === 'composite' || label === 'sky') code = swapDome(label, code);
        return pass(label, code, ...rest);
      };
      const bind = inner.bind.bind(inner);
      inner.bind = (P, list) => {
        const slot = swapped.get(P.label);
        if (slot === undefined) return bind(P, list);
        const more = list.slice(); more[slot] = ev; more[slot + 1] = C.buffer;
        return bind(P, more);
      };
    },
    resize() {
      if (hooked || !ctx.exposure) return;
      hooked = true;
      const S = ctx.shade, end = S.end;
      S.end = (enc, f, target) => { end(enc, f, target); enc.copyBufferToBuffer(ctx.exposure, 0, ev, 0, 16); };
    },
    // The body is swapped in place: other plugins look for the call by its name.
    patch(code) {
      const at = code.indexOf('fn shThrough(v: vec3f, dist: f32) -> f32 {'), end = code.indexOf('\n}', at);
      if (at < 0 || end < 0) throw new Error('r-sky: no shThrough');
      return code.slice(0, at) + `fn shThrough(v: vec3f, dist: f32) -> f32 {
  let q = dist * dist; let len = dist * q / (q + ${fl(AIR.onset ** 2)});
  return exp(-${fl(ext)} * shPath(shU.eye.y - shU.sun.w, v.y, len, ${fl(AIR.height)}));
}` + code.slice(end + 2);
    },
    // Through the hook, so that plugins with lighting of their own that call shAir get the same air.
    hooks: {
      air: /* wgsl */`
  let d = v / max(dist, 1e-4);
  let az = atan2(d.z, d.x + 1e-6) / 6.2831853 + 0.5; let el = sqrt(asin(saturate(d.y)) / 1.5707963);
  let c = textureSampleLevel(shAirT, shWrap, vec2f(az, el * (23.0 / 24.0) + 0.5 / 24.0), 0.0).rgb;
  let tr = shThrough(v, dist);
  return col * tr + c * (1.0 - tr);`,
    },
    stats: () => ({ sky: size.join('x'), cube: M.cube }),
  });
};
