// wflow: moving water, after the game's Ultra surface (world/realism/water-leap.ts, water-flow-leap.ts,
// water-channel-ultra.ts). Wind ripples travel over still water; running water carries swells downstream in two
// crossing phases and breaks into foam where authored reaches say so.
//
// The current comes from water materials marked with bit 18 of param (wflow-ask.md): uv is the current in m/s,
// vertex alpha a quarter of the ripple gain, extra bit 0 an authored reach. Unmarked water only ripples.
// The clock rides in the unused w of shU.sh[8].
import { fl } from '../shade-gpu.js';
import { AT } from '../shade-common.js';
import { flowWanted, canMark, markFlow } from './wflow2-taa.js';

export const FLOW = {
  still: 1.0,   // strength of wind ripples
  run: 1.3,     // strength of ripples on running water
  foam: 1.0,
};

export const MARK = 0x40000;
const CYCLE = 3.6, PERIOD = CYCLE * 256; // seconds; every motion repeats after PERIOD
const CLOCK = AT.sh + 8 * 4 + 3;
const WIND = [Math.SQRT1_2, -Math.SQRT1_2]; // the game's usual breeze

/** Body colour the baker gives each kind (d-ground-mats.mjs), to read white water back out of the tint. */
const BODY = [0.052, 0.058, 0.042, 0.041, 0.052, 0.16, 0.044];

/** Keeps the clock in the lighting uniforms. It is the clock of tree wind, so whatever holds or sets that holds
 * water too. `?wflowt=<s>` holds water alone. */
export function clock(ctx, on) {
  const held = ctx.Q.has('wflowt') ? +ctx.Q.get('wflowt') : null;
  const state = (ctx.shared.wflow = { t: held });
  return (enc, f) => {
    if (!ctx.U || !on()) return;
    const now = state.t ?? ctx.engine?.tune?.time ?? f.t ?? 0;
    ctx.U[CLOCK] = ((now % PERIOD) + PERIOD) % PERIOD;
    ctx.device.queue.writeBuffer(ctx.ubuf, CLOCK * 4, ctx.U, CLOCK, 1);
  };
}

const layer = (size, turn, w) => {
  const c = Math.cos(turn), s = Math.sin(turn), h = [WIND[0] * c - WIND[1] * s, WIND[0] * s + WIND[1] * c];
  // Each cascade travels at the speed of its waves on deep water, rounded to whole tiles per period.
  const v = Math.sqrt((9.81 * size) / 6 / (2 * Math.PI)) * 0.6;
  const rate = Math.max(1, Math.round((v * PERIOD) / size)) / PERIOD;
  return `wflowLayer(p, gx, gy, vec2f(${fl(h[0])}, ${fl(h[1])}), ${fl(1 / size)}, fract(time * ${rate.toPrecision(9)})) * ${fl(w)}`;
};

export function flowWGSL(on, K = (n) => fl(FLOW[n]), low = false) {
  return /* wgsl */`
var<private> wflowFoam: f32;
var<private> wflowClump: f32;
fn wflowIs(s: Surf) -> bool {
  if ((s.family & 255u) != 2u) { return false; }
  if ((s.param & 255u) != 7u) { return false; }
  let k = (s.param >> 8u) & 255u;
  return k >= 1u && k <= 7u && k != 6u;
}
/** Tilt of the baked ripples laid inv tiles a metre, in world axes. */
fn wflowLayer(p: vec2f, gx: vec2f, gy: vec2f, h: vec2f, inv: f32, shift: f32) -> vec2f {
  let m = mat2x2f(h.x, -h.y, h.y, h.x) * inv;
  let g = uBump(U_NORMAL, m * p - vec2f(shift, 0.0), m * gx, m * gy).xy;
  return vec2f(g.x * h.x - g.y * h.y, g.x * h.y + g.y * h.x);
}
fn wflowTap(q: vec2f, gx: vec2f, gy: vec2f, inv: f32) -> vec2f { return uBump(U_NORMAL, q * inv, gx * inv, gy * inv).xy; }
fn wflowBody(k: u32) -> f32 {
  switch k { ${BODY.map((b, i) => `case ${i + 1}u: { return ${fl(b)}; }`).join(' ')} default: { return 0.05; } }
}
/** Tilt of the moving surface. \`still\` scales wind ripples. Leaves the share of foam in wflowFoam. */
fn wflowTilt(s: Surf, dist: f32, gust: vec2f, still: f32) -> vec2f {
  let time = shU.sh[8].w;
  let m = uMat();
  let p = s.pos.xz;
  // Softened so that ripples bend reflections without scattering single pixels.
  let foot = max(length(m.px), length(m.py));
  let soft = max(1.0, 0.05 / max(foot, 1e-3));
  let gx = m.px.xz * soft; let gy = m.py.xz * soft;
  let k = (s.param >> 8u) & 255u;
  let marked = (s.param & ${MARK}u) != 0u;
  var flow = vec2f(0.0); var gain = 1.0; var authored = false;
  if (marked) { flow = s.uv / m.scale; gain = s.ao * 4.0; authored = (s.extra & 1u) != 0u; }
  let speed = length(flow);
  let moving = smoothstep(0.02, 0.12, speed);
  var t = vec2f(0.0);
  if (moving < 1.0) {
    var w = ${layer(6.7, 0.2, 0.8)};
    ${low ? '' : `if (${on('high')}) { w += ${layer(17.0, -0.45, 0.6)}; }`}
    t = w * (still * ${K('still')} * (1.0 - moving));
  }
  wflowFoam = 0.0;
  if (moving > 0.0) {
    let riffle = select(smoothstep(0.4, 0.8, speed), smoothstep(0.9, 2.2, gain), authored);
    let run = select(mix(0.65, 1.5, riffle), gain * mix(0.65, 0.8, riffle), authored);
    // Two phases carry the surface downstream and cross over, each cycle starting elsewhere.
    let ph = time / ${fl(CYCLE)} + gust.y * 3.0;
    var go = flow * ${fl(CYCLE * 2)};
    go *= min(${fl(2.8)} / max(length(go), 1e-3), 1.0);
    let fa = fract(ph); let fb = fract(ph + 0.5);
    let na = floor(ph) % 64.0; let nb = floor(ph + 0.5) % 64.0;
    let ja = fract(vec2f(na * 0.7548777, na * 0.5698403)); let jb = fract(vec2f(nb * 0.7548777, nb * 0.5698403) + 0.305);
    let qa = p - go * (fa - 0.5); let qb = p - go * (fb - 0.5);
    let wa = smoothstep(0.0, 1.0, 1.0 - abs(fa * 2.0 - 1.0));
    let even = inverseSqrt(wa * wa * 2.0 - wa * 2.0 + 1.0);
    let ia = 1.0 / 7.0;
    var r = mix(wflowTap(qb + jb * 7.0, gx, gy, ia), wflowTap(qa + ja * 7.0, gx, gy, ia), wa) * even;
    ${low ? '' : `if (${on('high')} && foot < 0.3) {
      let ib = 1.0 / 3.1;
      r += mix(wflowTap(qb.yx + jb * 3.1, gx.yx, gy.yx, ib), wflowTap(qa.yx + ja * 3.1, gx.yx, gy.yx, ib), wa).yx * (even * mix(0.45, 0.8, riffle) * (1.0 - smoothstep(0.1, 0.3, foot)));
    }`}
    let dir = flow / max(speed, 1e-3);
    r -= dir * (dot(r, dir) * 0.3);
    t += r * (run * moving * ${K('run')} * mix(0.75, 0.4, smoothstep(8.0, 80.0, dist)));
    if (authored) {
      let f0 = saturate((s.albedo.g / wflowBody(k) - 1.0) / 3.0) * ${K('foam')};
      if (f0 > 0.03) {
        // Streaks drawn out along the nearest of four fixed axes.
        let ax = round(atan2(dir.y, dir.x) / 0.7853982) * 0.7853982;
        let A = vec2f(cos(ax), sin(ax)); let B = vec2f(-A.y, A.x);
        let lod = max(log2(max(foot, 0.005) * 90.0), 0.0);
        let sc = vec2f(0.2, 0.6);
        let ua = vec2f(dot(qa, A), dot(qa, B)) * sc + ja; let ub = vec2f(dot(qb, A), dot(qb, B)) * sc + jb;
        let n = mix(shNoise(ub, lod), shNoise(ua, lod), wa);
        let grain = (n.g * 0.55 + n.b * 0.45 - 0.5) * 1.8 * even + 0.5;
        // Thin white water gathers in patches that hold their place over the bed.
        let hold = smoothstep(0.4, 0.7, shNoise(p / 17.3 + vec2f(0.37, 0.11), 1.0).g);
        let churn = smoothstep(0.58, 0.72, f0);
        let f = mix(min(f0 * mix(0.7, hold * 1.3 + 0.3, smoothstep(0.15, 0.35, f0)), 0.7), min(f0 * 1.05, 1.0), churn);
        let lace = smoothstep(0.25, 0.75, (n.b - 0.5) * even + 0.5);
        let threads = smoothstep(0.8 - f, 1.3 - f, grain) * (lace * 0.55 + 0.45) * mix(0.6, 1.0, smoothstep(0.1, 0.45, f));
        let sheet = smoothstep(0.45, 0.8, f) * churn * (lace * 0.2 + grain * 0.2 + 0.5);
        wflowFoam = saturate(max(threads, sheet)) * smoothstep(0.03, 0.2, f) * 0.85;
        wflowClump = 0.6 + 0.5 * smoothstep(0.3, 0.7, n.r);
      }
    }
  }
  return t;
}
`;
}

/** Gusts as wland reads them, and a normal that turns no facet away from the eye. */
const NORMAL = /* wgsl */`
fn wflowGust(p: vec2f) -> vec2f { return shNoise(vec2f(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) / 110.0, 1.0).rg; }
fn wflowNormal(t0: vec2f, V: vec3f) -> vec3f {
  let t = t0 / (1.0 + length(t0) / (max(V.y, 0.02) * 0.6));
  return normalize(vec3f(t.x, 1.0, t.y));
}`;

/** 0 without moving water, 1 with it, 2 when some of it carries its current. Pools (kind 6) stay still. */
export function flows(app) {
  let r = 0;
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) {
    const p = (m?.param ?? 0) >>> 0, k = (p >> 8) & 255;
    if (m && (m.family === 'ground' || m.family === 2) && (p & 255) === 7 && k >= 1 && k <= 7 && k !== 6) r = Math.max(r, p & MARK ? 2 : 1);
  }
  return r;
}
/** Adds moving water after wland's plugin. `own` is true when wland shades still water. */
export function installFlow(app, ctx, plugs, C, { own, low, pond = false }) {
  const has = ctx.Q.get('wflow') === '0' ? 0 : flows(app);
  if (!has) return false;
  const marked = has === 2;
  const gate = `wflowIs(s) && ${C.on('flow')}`;
  const short = flowWanted(app, ctx.Q) && plugs.some((q) => q.name === 'r-taa');
  const state = { flow: marked, on: false, short: false };
  const p = C.wrap({
    scenery: true,
    wgsl: flowWGSL(C.on, undefined, low) + NORMAL + /* wgsl */`
fn wflowSurface(s: Surf) -> Surf {
  var o = s;
  let m = uMat();
  let marked = (s.param & ${MARK}u) != 0u;
  let rel = shU.eye.xyz - s.pos; let dist = length(rel); let V = rel / max(dist, 1e-3);
  ${own ? `var gust = wlandGust;
  if (!(wlandIsWater(s) && ${C.on('water')})) { gust = wflowGust(s.pos.xz); }` : 'let gust = wflowGust(s.pos.xz);'}
  let still = mix(0.7, 0.35, smoothstep(8.0, 80.0, dist)) * (1.0 + 0.55 * (smoothstep(0.25, 0.75, gust.x) * 2.0 - 1.0));
  ${pond ? `let kept = wlandIsWater(s) && ${C.on('water')};
  var t = vec2f(0.0); wflowFoam = 0.0;
  if (!kept || (marked && dot(s.uv, s.uv) > 0.0)) { t = wflowTilt(s, dist, gust, still); }` : 'let t = wflowTilt(s, dist, gust, still);'}
  if (marked) {
    // The body beneath white water keeps its own colour.
    let k = (s.param >> 8u) & 255u;
    o.albedo = s.albedo * (wflowBody(k) / max(s.albedo.g, wflowBody(k)));
    o.ao = 1.0;
  }
  if (!m.ok || !uHas(U_NORMAL)) { return o; }
  ${pond ? `// Still water keeps the surface wpond gave it.
  if (kept && !(marked && length(s.uv / m.scale) > 0.02)) { return o; }` : ''}
  o.n = wflowNormal(t * (1.0 - 0.8 * wflowFoam), V);
  o.rough = 0.1;
  return o;
}
`,
    hooks: { surface: `if (${gate}) { return wflowSurface(s); }\nreturn s;` },
    patch(code) {
      const col = '  let col = dd + ds + id + is + s.emis;';
      if (!code.includes(col)) return code;
      state.on = true;
      if (short && canMark(code)) { code = markFlow(code, gate); state.short = true; }
      if (!marked) return code;
      return code.replace(col, `  if (${gate}) {
    if (wflowFoam > 0.0) {
      // Foam scatters the light of the whole sky, so by day it stays white in shade.
      let top = vec3f(0.5, 0.53, 0.53) * (wflowClump / SH_PI);
      let day = smoothstep(-0.1, 0.15, shU.sun.y);
      let lit = E / max(dot(n, shU.sun.xyz), 0.05) * saturate(shU.sun.y);
      let sky = mix(vec3f(shLum(amb.irr)), amb.irr, 0.4) * (1.0 + 0.6 * day);
      dd = mix(dd + ds, top * lit, wflowFoam); ds = vec3f(0.0);
      id = mix(id, top * sky, wflowFoam);
      is *= 1.0 - wflowFoam; w *= 1.0 - wflowFoam;
    }
  }
${col}`);
    },
    begin: clock(ctx, () => C.is('flow')),
    stats: () => state,
  });
  plugs.push({ ...p, name: 'wflow', sw: app.switch?.('u-wflow') ?? { on: true } });
  return true;
}
