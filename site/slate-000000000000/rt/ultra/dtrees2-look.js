// Keeps sunlit crowns from washing out, most of all far off with the sun behind the eye, and tones bark.
// Edits the leaf shader of r-leaf-light-wgsl.js in place. `?trees=front:0.6,...` tunes it; `?dtrees2=0` turns it off.

import { liveOf } from './yfoliage.js';

export const LOOK2 = {
  front: 0.75,    // share of direct light kept far off with the sun behind the eye
  frontNear: 0.2, // share of that reduction applied up close
  top2: 0.025,    // how soon bright direct light rolls off far away
  farSheen: 0.6,  // sky sheen kept on distant crowns
  farMute: 0.5,   // share kept of the muting of distant sunlit crowns
  bark: 1,        // strength of the bark correction
};

/** Colour gain per bark scan of the tree kit. Oak bark is a neutral, high-contrast grey. */
const BARK = { bark_oak: [0.8, 0.68, 0.56] };
const OTHER = [0.94, 0.9, 0.86];

/** Darkens and warms the bark of a district's trees through their material colour. Bark from live stays as it is. */
export function toneBark(app, k) {
  const L = k.bark > 0 && app.world?.district && app.layers?.find((l) => l.name === 'u-trees');
  if (!L) return;
  const index = L.trees?.lib?.index;
  for (const t of index?.trees ?? []) {
    const live = app.yfoliage !== false && liveOf(t, index);
    if (live) {
      if (!live.bark) continue;
      (t.mats ?? []).forEach((q, i) => {
        const m = L.materials?.[t.m0 + i], key = String(q?.tex?.color ?? '');
        if (!m?.color || !q?.color || q.family === 'foliage' || q.family === 3 || !key || m.color.some((v, j) => v !== q.color[j])) return;
        const g = Array.isArray(live.bark) ? live.bark : BARK[key.replace(/\.c(~\d+)?$/, '')] ?? OTHER;
        L.materials[t.m0 + i] = { ...m, color: [...[0, 1, 2].map((j) => m.color[j] * (1 + ((g[j] ?? 1) - 1) * k.bark)), m.color[3] ?? 1] };
      });
      continue;
    }
    const q = t.mats?.[0], m = L.materials?.[t.m0], key = String(q?.tex?.color ?? '');
    if (!key.startsWith('bark_') || !m?.color || !q.color || m.color.some((v, i) => v !== q.color[i])) continue;
    const g = BARK[key.replace(/\.c$/, '')] ?? OTHER;
    L.materials[t.m0] = { ...m, color: [...g.map((v, i) => m.color[i] * (1 + (v - 1) * k.bark)), m.color[3] ?? 1] };
  }
}

export function look2WGSL(code, K_) {
  const off = 'smoothstep(12.0, 50.0, dist)';
  return code
    .replace('D *= shU.light.rgb * outer;', () => `let dt2Off = ${off};
    let dt2L = shLum(D) * mix(1.0, ${K_('front')}, smoothstep(0.0, 0.9, cvl) * mix(${K_('frontNear')}, 1.0, dt2Off));
    let dt2X = max(dt2L - ${K_('top2')} * 0.5, 0.0) / ${K_('top2')};
    D *= shU.light.rgb * (outer * mix(dt2L, dt2L - ${K_('top2')} * dt2X * dt2X / (1.0 + dt2X), dt2Off) / max(shLum(D), 1e-6));`)
    .replace(/(D = mix\(D, [^;]*?shLum\(D\)\)?, )([^;]*?) \* mute\);/, (_, a, m) => `${a}${m} * mute * ${K_('farMute')});`)
    .replace('let F = (0.03 + 0.12 * u2 * u2) * ', () => `let F = mix(1.0, ${K_('farSheen')}, ${off}) * (0.03 + 0.12 * u2 * u2) * `);
}
