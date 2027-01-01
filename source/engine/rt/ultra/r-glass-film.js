


import { glassOn } from './r-glass-balance.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const FILM_BIT = 256;

export const FILM = {
  f0: 0.0825, rise: 1.3,
  least: 0.04,
};

const asked = (Q, k) => {
  const v = Q?.get?.(k);
  if (v != null) return v;
  const page = new URLSearchParams(globalThis.location?.search ?? '');
  return page.get(k) ?? new URLSearchParams(page.get('eng') ?? '').get(k);
};

export const hasFilm = (layers) => (layers ?? []).some((l) => (l.materials ?? []).some((m) => m?.family === 99 && ((m.param ?? 0) & FILM_BIT) !== 0));

export function filmGlass(ctx, code) {
  if (!glassOn(ctx.Q) || asked(ctx.Q, 'rfilm') === '0' || !hasFilm(ctx.app?.layers)) return code;
  const at = code.indexOf('fn shopsClear('), end = code.indexOf('\n}\n', at);
  if (at < 0 || end < 0) return code;
  const body = code.slice(at, end);
  const shared = /s\.alpha = g\.a; s\.emis = max\(g\.rgb \/ max\(g\.a, 0\.02\), vec3f\(2e-4\)\);/.test(body);
  const own = /s\.emis = max\(shopsMirror\(mirror, F\) \/ max\(a, 0\.02\), vec3f\(2e-4\)\);/.test(body);
  if (!own) { console.warn('r-glass: shopsClear not found for film'); return code; }
  let b = body.replace('fn shopsClear(s0: Surf) -> Surf {', `fn shopsClear(s0: Surf) -> Surf {\n  let rglFilmOn = (s0.param & ${FILM_BIT}u) != 0u;`);
  const call = /let g = ([^;]*reflShopClear\([^;]*\));/;
  if (shared && call.test(b)) {
    b = b.replace(call, (_, e) => `var g = vec4f(0.0);
    if (rglFilmOn) { g = rglFilm(reflShop(mirror, vec3f(0.0), max(-dot(V, pn), 0.0), 0u), max(-dot(V, pn), 0.0), s.param); } else { g = ${e}; }`);
  } else {
    b = b.replace(/(s\.emis = max\(shopsMirror\(mirror, F\)[^\n]*\n[^\n]*s\.rough = 0\.05;)/, (_, e) => `${e}
  if (rglFilmOn) { let g = rglFilm(shopsMirror(mirror, F), max(-dot(V, pn), 0.0), s.param); s.alpha = g.a; s.emis = max(g.rgb / g.a, vec3f(2e-4)); }`);
  }
  const K = FILM;
  return code.slice(0, at) + b + code.slice(end) +  `
/** Premultiplied light and alpha of glass over film. m: what shop glass mirrors at this angle. */
fn rglFilm(m: vec3f, cosv: f32, param: u32) -> vec4f {
  let gloss = f32(param & 255u) / 100.0;
  let u = 1.0 - saturate(cosv); let u2 = u * u; let r = min(u2 * u2 * ${fl(K.rise)}, 1.0);
  let f0 = min(${fl(K.f0)} * gloss, 1.0);
  return vec4f(m * mix(gloss, 1.0, r), clamp(f0 + (1.0 - f0) * r, ${fl(K.least)}, 1.0));
}
`;
}
