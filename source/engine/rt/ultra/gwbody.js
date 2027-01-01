





import { fl } from '../shade-gpu.js';

export const BODY = {
  low: 1.6,
  high: 1.0,
  knee: 0.7,
  scene: 1.3,
  seen: 1.0,
  rich: 1.4,
  seenRich: 1.3,
  adapt: 0.9,
  near: 0.85,
  far: 2.0,
  steep: 0.3,
  flat: 0.05,
  sun: 0.8,
  most: 0.07,
  calm: 0.6,
  closed: 0.5,
  fill: 1.3,
};

const ADAPT = { pivot: 0.7, share: 0.85, most: 3.6 };
const EV_AT = 80, EASE_AT = 96;
let now = null;
const K = (n) => fl(BODY[n]);
const pick = (was, mine) => `select(${was}, ${mine}, ${now.on})`;

export function useBody(app, ctx, on) {
  now = null;
  if (!on || ctx.Q.get('gwbody') === '0') return null;
  const meta = ctx.shared?.rSky?.source?.meta;
  const num = (n) => { const v = parseFloat(ctx.Q.get(n)); return Number.isFinite(v) && v >= 0 ? v : 1; };
  const eases = !!meta && (app?.switch?.('c-r-sky-adapt')?.fns?.length ?? 0) > 0;
  now = { on, traced: false, graded: !!meta?.day, share: eases ? ADAPT.share * num('rskyadapt') : 0, gain: meta ? num('rskygain') : 1 };
  return now;
}

export function bodyBytes(n) {
  if (!now) return n;
  now.traced = true;
  return EASE_AT + 16;
}

export function easing(B, shared, out) {
  let pivot = ADAPT.pivot, share = B.share;
  const E = shared?.rEnv, live = shared?.rEnvSky?.share ?? 0;
  if (share > 0 && E && live > 0) {
    pivot += (E.exposure || 0) * 0.5 * live;
    share *= 1 + ((1 - 0.6 * (E.night || 0)) * (1 - 0.85 * (E.deck || 0)) - 1) * live;
  }
  out[0] = pivot; out[1] = share * BODY.adapt;
}

const EASE = new Float32Array(4);
export function bodyFrame(ctx, enc, ubuf) {
  if (!now?.traced) return;
  easing(now, ctx.shared, EASE);
  ctx.device.queue.writeBuffer(ubuf, EASE_AT, EASE);
  if (ctx.exposure) enc.copyBufferToBuffer(ctx.exposure, 0, ubuf, EV_AT, 16);
}

export function bodyTrace(src) {
  if (!now) return src;
  return src.replace(/(seen = sat\(c, [^;]* \* )(\(1\.0 - turf \* [\d.]+\));/, (_, a, b) => `${a}${b} * mix(1.0, ${pick('1.0', K('scene'))}, day);`)
    .replace(/(out \+= vec4f\(sat\(c, mix\(1\.0, )([\d.]+)(, day\)\) \* mix\(1\.0, [\d.]+ \* )([\d.]+)(, day\))/,
    (_, a, rich, b, seen, c) => `${a}${pick(rich, fl(rich * BODY.seenRich))}${b}${pick(seen, K('seen'))}${c}`);
}

export function bodyPatch(r) {
  if (!now || !r) return r;
  const U = 'struct Wpond2U { m: mat4x4f, k: vec4f };';
  const over = 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return wpond2Over(wpondGrid(R, rad)); }';
  const alone = 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return wpondGrid(R, rad); }';
  let code = r.code;
  if (now.traced) code = code.replace(U, () => 'struct Wpond2U { m: mat4x4f, k: vec4f, ev: vec4f, e: vec4f };');
  const at = code.includes(over) ? over : code.includes(alone) ? alone : null;
  if (!at) return { ...r, code };
  const g = now.gain * (now.graded ? 1 : 0.7);
  const ease = now.traced ? `  let ev = wpond2U.ev;
  let ease = select(1.0, exp2(clamp((wpond2U.e.x - (ev.x - shU.post.z)) * wpond2U.e.y, -${fl(ADAPT.most)}, 1.0)), ev.w > 0.5);
` : '  let ease = 1.0;\n';
  const fn = `fn gwbodySky(R: vec3f, c: vec3f) -> vec3f {
  if (!${now.on}) { return c; }
${ease}  let y = abs(R.y);
  var m = wlandSat(c, ${fl(BODY.rich / 0.8)}) * (mix(${fl(BODY.low * g)}, ${fl(BODY.high * g)}, smoothstep(0.05, 0.3, y)) / mix(2.5, 1.0, smoothstep(0.2, 0.7, y)) * ease);
  m /= 1.0 + max(shLum(m) - ${K('knee')}, 0.0) / ${fl(BODY.knee * 2)};
  // Scenery the grid found is darker than sky and keeps its level.
  return mix(c, m, wlandDay() * smoothstep(0.12, 0.4, shLum(c)));
}
`;
  const mine = at === over ? 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return wpond2Over(gwbodySky(R, wpondGrid(R, rad))); }'
    : 'fn wlandMirror(R: vec3f, rad: vec3f) -> vec3f { return gwbodySky(R, wpondGrid(R, rad)); }';
  return { ...r, code: code.replace(at, () => fn + mine) };
}

export function bodyLight(src) {
  if (!now) return src;
  const sun = /let lit = mix\(s\.albedo, (.+?) \* body \* \(ease \* ([\d.]+)\), day\);/;
  if (!sun.test(src)) return src;
  return src
    .replace(/(let F = min\(wlandFresnel\(seen\) \* )(mix\(([\d.]+), ([\d.]+), smoothstep\(([\d.]+), ([\d.]+), dist\)\))/,
      (_, a, was) => `${a}mix(${was}, mix(${K('far')}, ${K('near')}, smoothstep(${K('flat')}, ${K('steep')}, V.y)), select(0.0, day, ${now.on}))`)
    .replace(sun, (_, c, was) => `var sc = ${c};
  if (${now.on}) {
    // Sunlight spreads through the column. Under trees, where little sky light arrives, flecks fade.
    let open = mix(${K('closed')}, 1.0, smoothstep(0.3, 0.7, shLum(irr) / max(shLum(shU.amb.rgb) * SH_PI, 1e-3)));
    sc = wlandSat(sc, ${K('calm')}) * (min(1.0, ${K('most')} / max(shLum(sc), 1e-4)) * ${K('sun')} * open / ${was});
  }
  let lit = mix(s.albedo, sc * body * (ease * ${was}), day);`)
    .replace(/(let fill = wlandSat\(irr, [\d.]+\) \* mix\([\d.]+, )([\d.]+)/, (_, a, was) => a + pick(was, K('fill')));
}
