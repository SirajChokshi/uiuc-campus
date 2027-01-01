import type { Outfit } from './looks.ts';

const CROWD: Partial<Record<Outfit, [share: number, each: number]>> = {
  student: [0.6, 0.18], casual: [0.28, 0.18], police: [0.1, 0.8], staff: [0.04, 0.45], athlete: [0.04, 0.45],
};

export function seatByShare<T>(roles: { role: Outfit; looks: T[] }[], limit: number, fine: (t: T) => boolean): Set<T> {
  const out = new Set<T>(), open = roles.map(({ role, looks }) => ({ looks: looks.filter(fine), n: 0, c: CROWD[role] ?? [0.03, 0.45] }));
  const gain = ({ n, c: [share, each] }: (typeof open)[number]) => share * (Math.max(0, Math.min(each, 0.85 - n * each)) + 0.02 / (n + 1));
  while (out.size < limit) {
    const best = open.filter((o) => o.n < o.looks.length).sort((a, b) => gain(b) - gain(a))[0];
    if (!best) break;
    out.add(best.looks[best.n++]);
  }
  return out;
}
