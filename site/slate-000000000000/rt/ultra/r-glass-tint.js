// Tinted landmark glass by day, as `tint` and `follow` of the game's heroes/glass-room.ts colour it.
// Bakers mark such glass of families 97 and 98 with bit 4 of `param` and put the tint in the vertex colour:
// linear factors on red, green and blue divided by RANGE, sRGB-encoded. The material's own colour stays 0.1.
// The tint multiplies all light leaving the pane, after whichever balance composed it.
import { glassOn } from './r-glass-balance.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

/** Bit of `param` that marks tinted glass, largest factor carried, and the grey of the material. */
export const TINTED = 16, RANGE = 4, GREY = 0.1;

/** Whether any loaded layer holds tinted glass. */
export const hasTint = (layers) => (layers ?? []).some((L) => (L.materials ?? []).some((m) => (m?.family === 97 || m?.family === 98) && ((m.param ?? 0) & TINTED)));

/** Rewrites shopsGlass in the shops shader `code`. */
export function tintGlass(ctx, code) {
  if (!glassOn(ctx.Q) || !hasTint(ctx.app?.layers)) return code;
  const at = '  o.uv = s0.uv;\n';
  // The balance's night term, which r-glass-hours.js fills in. Shops code linked to it calls rglAt.
  const night = code.includes('rglAt(ph.y') ? 'rglNight()' : '1.0 - smoothstep(0.1, 0.2, shLum(shU.amb.rgb))';
  if (!code.includes(at) || !code.includes('let a = shopsAsk;')) { console.warn('r-glass: shopsGlass not found'); return code; }
  // s.emis holds no light of the frame. What the stock path mirrors of the sky sits in s.albedo.
  return code.replace(at, () => `  if (s0.family != 33u && (s0.param & ${TINTED}u) != 0u) {
    let t = rglTint(s0.albedo);
    o.emis *= t;
    o.albedo = mix(min(o.albedo * t, vec3f(1.0)), o.albedo, a.frame);
  }
${at}`) + /* wgsl */`
fn rglTint(c: vec3f) -> vec3f {
  let day = max(c, vec3f(0.0)) * ${fl(RANGE / GREY)};
  // After dark the night light carries its own share of the hue.
  return mix(day, vec3f(1.0), ${night});
}
`;
}
