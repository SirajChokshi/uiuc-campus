import { lerp, noise, smooth } from '../util.ts';
import type { Piece } from './water-site.ts';

export const SPECIES = { reed: 0, cattail: 1, sedge: 2, rush: 3, iris: 4, prairie: 5, bloom: 6 };
export const SPECIES_COUNT = 7;

export const detailReach = (k: number) => (k === SPECIES.bloom ? 0.6 : k === SPECIES.prairie ? 0.4 : k <= SPECIES.cattail ? 0.7 : k === SPECIES.rush ? 0.6 : 0.5);

interface Plot {
  spot: (o: number) => [number, number, number, number];
  clear: (x: number, z: number, o: number, r: number) => boolean;
  R: () => number;
  L: number; room: number; density: number; stony: number;
}

export function plantShore(plants: number[], p: Piece, q: Plot) {
  const b = p.body, { R, L, room, density, spot, clear } = q, mx = (p.ax + p.bx) / 2, mz = (p.az + p.bz) / 2;
  const flowing = !!b.flow, garden = b.kind === 'garden', creek = b.kind === 'creek';
  const count = (n: number) => Math.floor(n * L * density + R());
  const put = (kind: number, o: number, size: number, sink = 0.05) => {
    if (o >= 0 && room < 0.3) return;
    const [x, y, z, wy] = spot(o);
    if (clear(x, z, o, kind === SPECIES.sedge ? 0.25 : 0.4)) plants.push(x, y - sink, z, R() * 6.28, size, 1, kind, R(), wy);
  };
  const mid = () => (R() + R()) / 2;
  const deep = Math.min(flowing ? 1.2 : 2.6, b.width * (flowing ? 0.16 : 0.28));
  const back = Math.min(room + 0.6, 2.2);

  const from = creek || garden ? 0.55 : 0.45;
  const stand = smooth(from - 0.05, from + 0.15, noise(mx / 17, mz / 17, 53) + (noise(mx / 4, mz / 4, 54) - 0.5) * 0.3 - q.stony * 0.25);
  if (stand > 0.02) {
    const kind = noise(mx / 21, mz / 21, 65) > 0.62 ? SPECIES.rush : !creek && noise(mx / 30, mz / 30, 55) > 0.5 ? SPECIES.cattail : SPECIES.reed;
    const reach = deep * (0.4 + 0.6 * stand) * (kind === SPECIES.reed ? 0.7 : 1);
    for (let k = count(3.5 * stand); k > 0; k--) {
      const t = mid(), o = lerp(-reach, back * (kind === SPECIES.reed ? 0.9 : 0.5), t);
      const core = (1 - Math.abs(t - 0.45) * 1.2) * stand, r = R();
      if (r < 0.15 && o >= 0) put(SPECIES.sedge, o, 0.9 + R() * 0.4);
      else put(r < 0.25 ? SPECIES.rush : kind, o, (0.7 + R() * 0.4) * (0.85 + 0.25 * core) * (creek ? 0.85 : 1), 0.06);
    }
  }

  const f0 = garden ? 0.5 : flowing ? 0.72 : 0.66;
  const flags = smooth(f0, f0 + 0.18, noise(mx / 9, mz / 9, 61) + (noise(mx / 3.7, mz / 3.7, 111) - 0.5) * 0.35);
  for (let k = count(1.2 * flags); k > 0; k--) put(SPECIES.iris, lerp(-Math.min(0.8, deep), Math.min(back, 0.9), mid()), 0.75 + R() * 0.45);

  const tufts = smooth(0.25, 0.7, noise(mx / 7, mz / 7, 56));
  const rushy = smooth(0.5, 0.7, noise(mx / 12, mz / 12, 63));
  for (let k = count((0.8 + 2.6 * tufts) * (1.15 - q.stony * 0.6)); k > 0; k--) {
    const o = Math.max(room, 1) * (R() ** 1.5) - 0.12;
    if (R() < rushy * 0.6) put(SPECIES.rush, o - 0.3, 0.5 + R() * 0.3);
    else put(SPECIES.sedge, Math.max(o, 0), 0.75 + R() * 0.55);
  }
}
