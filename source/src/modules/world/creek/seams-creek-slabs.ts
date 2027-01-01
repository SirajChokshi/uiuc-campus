
const SHOWS = 0.03;

export function backShows(ground: (x: number, z: number) => number, x: number, top: number, z: number, out: ArrayLike<number>, hx: number, hz: number) {
  const ox = out[0], oz = out[1];
  for (const u of [-0.8, 0, 0.8]) for (const d of [hz, hz + 0.25]) {
    const px = x - ox * d + oz * u * hx, pz = z - oz * d - ox * u * hx;
    if (!(ground(px, pz) > top - SHOWS)) return true;
  }
  return false;
}
