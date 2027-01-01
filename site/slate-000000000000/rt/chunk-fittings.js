// Repeated fittings of the ground layer (models named rep.<i>_<j>.<n>, or rep.<i>_<j>q.<n> in quarters) belong to one chunk. The rest of that chunk
// hands over to its middle level by distance from the chunk's centre, or from the centre of each quarter of it, so
// they are measured from there too.

const CHUNK = 256;
const NAME = /^rep\.(-?\d+)_(-?\d+)(q?)\.\d+$/;

/**
 * Model id -> [x, z, reach, quarters]: the centre of its chunk, the least distance at which that chunk leaves its
 * near level, and whether each quarter of the chunk switches on its own.
 */
export function chunkFittings(layers = [], bases = []) {
  const out = new Map();
  layers.forEach((L, k) => {
    const r = L?.ground?.radii?.[0];
    if (!(r > 0) || !bases[k]) return;
    const reach = Math.round(r + CHUNK * 0.3); // fine fittings end well before this
    (L.models ?? []).forEach((m, i) => {
      const at = NAME.exec(m.name ?? '');
      if (at) out.set(bases[k][1] + i, [(+at[1] + 0.5) * CHUNK, (+at[2] + 0.5) * CHUNK, reach, at[3] ? 1 : 0]);
    });
  });
  return out;
}
