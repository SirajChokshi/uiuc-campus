// Shader hooks of the reflection grid after dark (heroes-4). The emission baked by bake/r-night-refl-emit.mjs
// follows r-night's occupancy and gain. ?rglass=0 leaves the grid's defaults. ?rgl=gain:1.2 tunes.

const f = (v) => { const s = String(+(+v).toFixed(4)); return /[.e]/.test(s) ? s : s + '.0'; };

export const GLOW = {
  /** Gain on mirrored emission. r-night keeps a fifth of what glass shows by day, which this partly makes up. */
  gain: 1.0,
  /** Heights over the ground between which shopfronts give way to upper windows. */
  low: [3.5, 5.5],
  /** Mix of office, home and hall among upper windows. */
  upper: [0.35, 0.5, 0.15],
  /** Share of light that follows occupancy; signs and fixed lights do not. */
  follow: 0.8,
  /** Most the schedule may brighten the baked light. */
  most: 1.15,
};

export async function reflHook(ctx, { emit }) {
  const Q = ctx.Q, E = ctx.shared?.rEnv;
  if (!emit?.meta?.occ || !E?.slot || Q.get('rglass') === '0') return null;
  const K = { ...GLOW };
  for (const kv of (Q.get('rgl') ?? '').split(',')) { const [k, v] = kv.split(':'); if (typeof K[k] === 'number' && v !== undefined && Number.isFinite(+v)) K[k] = +v; }
  const M = emit.meta, S = E.slot('night'), [o, h, , hall] = M.occ;
  const mixU = (a, b, c) => `(${a} * ${f(K.upper[0])} + ${b} * ${f(K.upper[1])} + ${c} * ${f(K.upper[2])})`;
  const up0 = o * K.upper[0] + h * K.upper[1] + hall * K.upper[2];
  // Share of shops open over the evening, fitted to HOURS in r-night-windows-model.js.
  const shop0 = M.closed + (1 - M.closed) * M.open;
  return {
    wgsl: /* wgsl */`
fn rglScale(q: vec3f, night: f32) -> f32 {
  let N0 = ${S.at(0)}; let O = ${S.at(1)}; let N2 = ${S.at(2)};
  // Without r-night's windows the baked light only follows the dusk.
  if (N0.w <= 0.0 || N2.w <= 0.0) { return ${f(K.gain)} * smoothstep(0.1, 0.6, night); }
  let ci = reflCell(vec2i(floor(q.xz / REFL_C)));
  let up = select(1.0, smoothstep(${f(K.low[0])}, ${f(K.low[1])}, q.y - bitcast<f32>(reflB[max(ci, 0)])), ci >= 0);
  let open = max(saturate(0.75 - (N2.z - 20.0) * 0.13), saturate((N2.z - 31.0) * 0.27));
  let shop = (${f(M.closed)} + ${f(1 - M.closed)} * open) * ${f(1 / shop0)};
  let rooms = mix(${mixU('O.x', 'O.y', 'O.w')} * ${f(1 / up0)}, N2.y * ${f(1 / M.busy)}, 0.3);
  let k = mix(1.0, min(mix(shop, rooms, up), ${f(K.most)}), ${f(K.follow)});
  return k * N0.w * N2.w * ${f(K.gain)} * smoothstep(0.1, 0.6, N2.x);
}
`,
    emit: 'if (h.kind > 3 || e.r + e.g + e.b <= 0.0) { return vec3f(0.0); } return e * (rglScale(h.q, h.night) * h.cover);',
    wake: () => (E.live ? Math.max(E.night ?? 0, E.lamps ?? 0) : 0),
  };
}
