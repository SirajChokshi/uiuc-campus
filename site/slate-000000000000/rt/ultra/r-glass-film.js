// Glass over printed film and posters on modelled storefronts, after the game's signage/kit/glazed.ts.
// The film itself is drawn as before. The baker lays a copy of its faces over it in the blend pass, as family 99
// with bit 8 of `param` set (frame's bake/d-signs-film.mjs). That copy takes the reflection of the shop glass beside it
// and dims the film by the share the glass reflects. It runs through shopsClear, so it adds no trace site.
// ?rglass=0 or ?rfilm=0 leaves such faces as ordinary clear glass.

import { glassOn } from './r-glass-balance.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

/** Bit of a family 99 `param` that marks glass over film. Bits 0-7 hold gloss x 100, bits 9-11 a kind, all drawn alike for now. */
export const FILM_BIT = 256;

export const FILM = {
  /** Face-on reflectance of the game's shop glass at gloss 1, and how early it rises toward grazing. */
  f0: 0.0825, rise: 1.3,
  /** Least alpha, since the blend pass divides the light by it. */
  least: 0.04,
};

const asked = (Q, k) => {
  const v = Q?.get?.(k);
  if (v != null) return v;
  const page = new URLSearchParams(globalThis.location?.search ?? '');
  return page.get(k) ?? new URLSearchParams(page.get('eng') ?? '').get(k);
};

/** Whether any loaded layer holds glass over film. Without it the shader stays as it was. */
export const hasFilm = (layers) => (layers ?? []).some((l) => (l.materials ?? []).some((m) => m?.family === 99 && ((m.param ?? 0) & FILM_BIT) !== 0));

/** Rewrites shopsClear in the shops shader `code`. */
export function filmGlass(ctx, code) {
  if (!glassOn(ctx.Q) || asked(ctx.Q, 'rfilm') === '0' || !hasFilm(ctx.app?.layers)) return code;
  const at = code.indexOf('fn shopsClear('), end = code.indexOf('\n}\n', at);
  if (at < 0 || end < 0) return code;
  const body = code.slice(at, end);
  const shared = /s\.alpha = g\.a; s\.emis = max\(g\.rgb \/ max\(g\.a, 0\.02\), vec3f\(2e-4\)\);/.test(body);
  const own = /s\.emis = max\(shopsMirror\(mirror, F\) \/ max\(a, 0\.02\), vec3f\(2e-4\)\);/.test(body);
  if (!own) { console.warn('r-glass: shopsClear not found for film'); return code; }
  let b = body.replace('fn shopsClear(s0: Surf) -> Surf {', `fn shopsClear(s0: Surf) -> Surf {\n  let rglFilmOn = (s0.param & ${FILM_BIT}u) != 0u;`);
  // Film asks what shop glass mirrors over nothing. Clear glass holds that back up close, so its answer won't do.
  const call = /let g = ([^;]*reflShopClear\([^;]*\));/;
  if (shared && call.test(b)) {
    b = b.replace(call, (_, e) => `var g = vec4f(0.0);
    if (rglFilmOn) { g = rglFilm(reflShop(mirror, vec3f(0.0), max(-dot(V, pn), 0.0), 0u), max(-dot(V, pn), 0.0), s.param); } else { g = ${e}; }`);
  } else {
    b = b.replace(/(s\.emis = max\(shopsMirror\(mirror, F\)[^\n]*\n[^\n]*s\.rough = 0\.05;)/, (_, e) => `${e}
  if (rglFilmOn) { let g = rglFilm(shopsMirror(mirror, F), max(-dot(V, pn), 0.0), s.param); s.alpha = g.a; s.emis = max(g.rgb / g.a, vec3f(2e-4)); }`);
  }
  const K = FILM;
  return code.slice(0, at) + b + code.slice(end) + /* wgsl */`
/** Premultiplied light and alpha of glass over film. m: what shop glass mirrors at this angle. */
fn rglFilm(m: vec3f, cosv: f32, param: u32) -> vec4f {
  let gloss = f32(param & 255u) / 100.0;
  let u = 1.0 - saturate(cosv); let u2 = u * u; let r = min(u2 * u2 * ${fl(K.rise)}, 1.0);
  let f0 = min(${fl(K.f0)} * gloss, 1.0);
  return vec4f(m * mix(gloss, 1.0, r), clamp(f0 + (1.0 - f0) * r, ${fl(K.least)}, 1.0));
}
`;
}
