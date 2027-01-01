// Calms the colour of crowns at every distance, in one stage.
// Where r-leaf-light-wgsl.js already eases distant crowns (`mute`, `muteSky`), that stage is given a share up close.
// Where it has none, the same stage is added, so that colour is never muted twice.
// `crownCalm` is the one control: 0 leaves the leaf shader exactly as it was. Set CROWN_CALM to 0 to drop it for good,
// or pass ?trees=crownCalm:0.

import { liveOf } from './yfoliage.js';

export const MUTE = { mute: 0.38, muteSky: 0.2, muteDeep: 0.4, muteFrom: 15.0, muteTo: 50.0 };
/** Share of the distant muting that near crowns get. */
export const CROWN_CALM = 0;
// Sunlit crowns ease toward a warm grey, which keeps luminance.
const WARM = 'vec3f(1.2, 0.97, 0.72)';

export const withMute = (K) => ({ ...MUTE, ...K, crownCalm: CROWN_CALM });

export function muteWGSL(code, K_, k) {
  if (!(k.crownCalm > 0)) return code;
  const ramp = `let mute = mix(${K_('crownCalm')}, 1.0, smoothstep(${K_('muteFrom')}, ${K_('muteTo')}, dist));`;
  const sun = `D = mix(D, ${WARM} * shLum(D), ${K_('mute')} * mute);`;
  const own = /let mute = smoothstep\([^;]*\);/;
  if (own.test(code)) return code.replace(own, () => ramp).replace('D = mix(D, vec3f(shLum(D)),', () => `D = mix(D, ${WARM} * shLum(D),`);
  const away = /let away = [^;]*;/, hold = /D = mix\(D, D \* (vec3f\([^)]*\)), hold\)/, lit = /D \*= shU\.light\.rgb \* outer;/, sky = /var I = E \* [^;]*;/;
  if (![away, hold, lit, sky].every((r) => r.test(code))) return code;
  return code
    .replace(away, (m) => `${m}\n  ${ramp}`)
    .replace(hold, (_, t) => `let held = D * ${t};\n    let eased = held + (vec3f(shLum(held)) * D / max(dl, 1e-6) - held) * (${K_('muteDeep')} * mute);\n    D = mix(D, eased, hold)`)
    .replace(lit, (m) => `${m}\n    ${sun}`)
    .replace(sky, (m) => `${m}\n  I = mix(I, vec3f(shLum(I)), ${K_('muteSky')} * mute);`);
}

/**
 * Marks broadleaf crowns of a district's trees for `leafShape`, as bake/dtrees-place.mjs does, so that the marks
 * also reach coded layers that generators cannot rewrite. Materials marked already stay as they are, and so do
 * trees taken from live, which keep live's own shaping.
 */
export function shapeCrowns(app) {
  const L = app.world?.district && app.layers?.find((l) => l.name === 'u-trees');
  if (!L) return;
  const mark = (m) => ((m?.param ?? 0) >>> 20) & 15;
  const index = L.trees?.lib?.index;
  for (const t of index?.trees ?? []) {
    const live = app.yfoliage !== false && liveOf(t, index); if (live && !live.shape) continue;
    const leaf = t.leaf && !/pine|spruce|cypress/.test(t.sp) && t.mats?.find((q) => mark(q) === 10); if (!leaf) continue;
    t.mats.forEach((q, i) => {
      const m = L.materials[t.m0 + i]; if (!q || !m || (m.param ?? 0) !== (q.param ?? 0) || (q.param ?? 0) & 32) return;
      if (mark(m) !== 10 && (m.param || m.family !== q.family || !((m.flags ?? 0) & 128))) return;
      const param = mark(m) === 10 ? (m.param | 32) >>> 0 : ((0xb << 20) | ((leaf.param >>> 24) << 24)) >>> 0;
      L.materials[t.m0 + i] = { ...m, param, flags: (m.flags ?? 0) | 128 };
    });
  }
}
