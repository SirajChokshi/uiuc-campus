// Upper windows of generated buildings (families 33 and 34) and painted windows (1, 4) by day.
// Mirrored sky and sunlit rooms behind the glass made such panes read as blank white. Bright mirrored light is
// held down here while dim light passes, and less sunlight reaches what lies behind the glass.
// Storefronts, landmark glass (98) and coated curtain walls stay as they are. ?rupper=0 turns this off.
const rlgOn = (Q) => {
  const page = new URLSearchParams(globalThis.location?.search ?? '');
  return (Q?.get?.('rupper') ?? page.get('rupper') ?? new URLSearchParams(page.get('eng') ?? '').get('rupper')) !== '0';
};

const fl = (x) => { const s = String(+(+x).toPrecision(5)); return /[.e]/.test(s) ? s : s + '.0'; };

export const UPPER = {
  /** Low windows (shops path): share of mirrored sky kept. */
  sky: 0.4,
  /** Share kept of light above a threshold, in units of the sky's radiance, for low and for other windows. */
  low: 0.7, lowFrom: 0.2, high: 0.55, highFrom: 0.15,
  /** Other windows: gain on mirrored light, share of sunlight spread behind them, gain on blinds. */
  gain: 0.75, sun: 0.15, cloth: 0.5,
  /** Painted windows: share kept of the traced reflection and of their own mirrored street. */
  paintF: 0.35, paint: 0.5,
};

const KNOB = (n) => fl(UPPER[n]);
const DAY = (ctx) => (ctx.shared?.rEnv ? 'select(smoothstep(0.1, 0.18, shLum(shU.amb.rgb)), 1.0 - smoothstep(0.12, 0.6, shU.env[1].w), shU.env[11].w > 0.5)' : 'smoothstep(0.1, 0.18, shLum(shU.amb.rgb))');

const hold = /* wgsl */`
/** Light above a threshold keeps a share of the excess. */
fn rlgUpperHold(c: vec3f, at: f32, keep: f32, w: f32) -> vec3f {
  let l = max(shLum(c), 1e-5); let t = at * shLum(shU.amb.rgb);
  return c * mix(1.0, (min(l, t) + max(l - t, 0.0) * keep) / l, w);
}
`;
const named = (c, p) => c.replaceAll('rlgUpper', p);
const swap = (c, a, b) => { if (typeof a === 'string' ? !c.includes(a) : c.search(a) < 0) throw new Error(String(a)); return c.replace(a, b); };

/** Low windows of generated buildings, which the shops path shades. */
export function upperShops(ctx, code) {
  if (!rlgOn(ctx.Q, 'upper')) return code;
  try {
    // Homes' tall ground-floor windows are no storefronts.
    let c = swap(code, 'R.kind = select(8u, 3u, low);', 'R.kind = select(8u, 3u, low); rlgUpperOn = vec2f(select(0.0, 1.0, !coat && (!low || (K.w > 0.5 && K.w < 1.5))), 0.0);');
    // The call keeps its shape for later rewrites.
    c = swap(c, 's.emis = reflShop(refl.col * tint, inside, cosv, select(0u, 1u, upper)) * (1.0 - frame); }',
      `let rlgW = rlgUpperOn.x * (1.0 - rglNight());
    let rlgS = mix(1.0, ${KNOB('sky')}, rlgW * (1.0 - rglHit.x) * rglHit.z);
    s.emis = reflShop(refl.col * tint * rlgS, inside, cosv, select(0u, 1u, upper)) * (1.0 - frame); }
    if (shopsShared() && reflShopOn() && rlgUpperOn.x > 0.0) { s.emis = rlgUpperHold(s.emis, ${KNOB('lowFrom')}, ${KNOB('low')}, 1.0 - rglNight()); }`);
    return named(c + 'var<private> rlgUpperOn: vec2f;\n' + hold, 'rlgUpperA');
  } catch { return code; }
}

/** Other windows of generated buildings and those r-dayfront adds. */
export function upperFacade(ctx, code) {
  if (!rlgOn(ctx.Q, 'upper')) return code;
  try {
    let c = swap(code, '  let fill = (E + S * 0.7) * g.gain;', `  let rlgW = select(${DAY(ctx)}, 0.0, coat || g.use_ == 2u);
  col = rlgUpperHold(col * mix(1.0, ${KNOB('gain')}, rlgW), ${KNOB('highFrom')}, ${KNOB('high')}, rlgW);
  let rlgC = mix(1.0, ${KNOB('cloth')}, rlgW);
  let fill = mix((E + S * 0.7) * g.gain, (E + S * ${KNOB('sun')}) * min(g.gain, 1.0), rlgW);`);
    c = swap(c, /(REFL_G_CLOTH \* [\d.]+) \* \(E/g, '$1 * rlgC * (E');
    if (c.includes('inside = mix(reflGRoom(')) c = swap(c, 'inside = mix(reflGRoom(g, d, fill * dim, S * dim, Lt, lamp, mean), cv.rgb, cv.a);', 'inside = mix(reflGRoom(g, d, fill * dim, S * (dim * mix(1.0, 0.4, rlgW)), Lt, lamp, mean), cv.rgb * rlgC, cv.a);');
    return named(c + hold, 'rlgUpperB');
  } catch { return code; }
}

/** Painted windows of the baseline, which mirror the traced surroundings over a street of their own. */
export function upperBase(code) {
  if (!rlgOn(null, 'upper')) return code;
  try {
    const c = swap(code, 'let fres = mix(F0, vec3f(1.0), rglRise(1.0 - u1));', `let rlgK = smoothstep(0.1, 0.18, shLum(shU.amb.rgb)) * (1.0 - coat) * (1.0 - open);
  let fres = mix(F0, vec3f(1.0), rglRise(1.0 - u1));`);
    // Occlusion scales the whole lobe of the stock lighting, its rise toward grazing included.
    return swap(c, 'passed + mirror + dust, (1.0 - block) * (1.0 - cloud * 0.6), pn);',
      `passed + (mirror + dust) * mix(1.0, ${KNOB('paint')}, rlgK), (1.0 - block) * (1.0 - cloud * 0.6) * mix(1.0, ${KNOB('paintF')}, rlgK), pn);`);
  } catch { return code; }
}
