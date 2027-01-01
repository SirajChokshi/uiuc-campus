
interface P3 { x: number; y: number; z: number }
export interface Stem extends P3 { trunk: number }

const FARTHEST = 7;
const SOFT = 0.35;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function trunkInWay(eye: P3, at: P3, t: Stem) {
  const sx = at.x - eye.x, sz = at.z - eye.z, len = Math.hypot(sx, sz);
  if (len < 0.8 || len > FARTHEST || eye.y < t.y || eye.y - t.y > 6 || Math.abs(at.y - t.y) > 3) return 0;
  const ux = sx / len, uz = sz / len, rx = t.x - eye.x, rz = t.z - eye.z;
  const along = rx * ux + rz * uz, off = Math.abs(rx * uz - rz * ux);
  const bark = Math.max(0.12, t.trunk);
  const wide = bark + 0.3 + 0.15 * Math.min(1, Math.max(0, along / len));
  const between = (1 - smooth(wide, wide + SOFT, off)) * smooth(-0.6, -0.2, along) * (1 - smooth(len - 0.7, len - 0.3, along));
  const close = 1 - smooth(bark + 0.35, bark + 0.35 + SOFT, Math.hypot(rx, rz));
  return Math.max(between, close) * (1 - smooth(FARTHEST - 1, FARTHEST, len));
}

export function worstTrunk<T extends Stem>(eye: P3, at: P3, trees: readonly T[]): { tree: T; k: number } | null {
  let best: { tree: T; k: number } | null = null;
  for (const tree of trees) {
    const k = trunkInWay(eye, at, tree);
    if (k > (best?.k ?? 0)) best = { tree, k };
  }
  return best;
}
