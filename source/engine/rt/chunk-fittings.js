

const CHUNK = 256;
const NAME = /^rep\.(-?\d+)_(-?\d+)(q?)\.\d+$/;

export function chunkFittings(layers = [], bases = []) {
  const out = new Map();
  layers.forEach((L, k) => {
    const r = L?.ground?.radii?.[0];
    if (!(r > 0) || !bases[k]) return;
    const reach = Math.round(r + CHUNK * 0.3);
    (L.models ?? []).forEach((m, i) => {
      const at = NAME.exec(m.name ?? '');
      if (at) out.set(bases[k][1] + i, [(+at[1] + 0.5) * CHUNK, (+at[2] + 0.5) * CHUNK, reach, at[3] ? 1 : 0]);
    });
  });
  return out;
}
