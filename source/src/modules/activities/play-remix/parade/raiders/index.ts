import { paradeAllows } from '../../../peaceful-missions/jobs/parade.ts';
import { dist } from '../../../graph.ts';
import { kind, type Host, type Incident, type PlanCtx, type Slice, type Spot } from '../api.ts';
import { Balloons } from './balloons.ts';
import { Heist } from './heist.ts';
import type { Plan, Turn } from './kit.ts';
import { Pincer } from './pincer.ts';
import { Prank } from './prank.ts';
import { Swarm } from './swarm.ts';

interface Def { from: number; seconds: number;   enter: [number, number]; make: (h: Host, s: Spot<Plan>) => Incident }

export const RAIDS: Record<string, Def> = {
  scooters: { from: 1, seconds: 16, enter: [50, 110], make: (h, s) => new Swarm(h, s) },
  balloons: { from: 1, seconds: 16, enter: [10, 60], make: (h, s) => new Balloons(h, s) },
  prank: { from: 1, seconds: 16, enter: [-60, -10], make: (h, s) => new Prank(h, s) },
  heist: { from: 2, seconds: 16, enter: [-30, 15], make: (h, s) => new Heist(h, s) },
  pincer: { from: 3, seconds: 16, enter: [20, 70], make: (h, s) => new Pincer(h, s) },
};
const VARIANTS = Object.keys(RAIDS);

export function choose(p: Pick<PlanCtx, 'rng' | 'level' | 'used' | 'variant'>): string {
  if (p.variant && RAIDS[p.variant] && paradeAllows('raid', p.variant)) return p.variant;
  const seen = p.used;
  const open = VARIANTS.filter((v) => RAIDS[v].from <= p.level);
  if (p.level <= 1 && !seen.length) return 'scooters';
  const count = (v: string) => seen.filter((q) => q === v).length;
  const last = seen[seen.length - 1];
  return open.map((v) => ({ v, k: count(v) * 10 + (v === last ? 5 : 0) + p.rng() })).sort((a, b) => a.k - b.k)[0].v;
}

function turn(p: PlanCtx, lo: number, hi: number, len: number, not: (Turn | null)[] = []): Turn | null {
  for (const k of [0.5, 0.1, 0.9, 0.3, 0.7]) {
    const s = lo + (hi - lo) * k;
    if (s < 60 || s > p.path.length - 80) continue;
    const way = p.branch(s, len);
    if (!way || way.length < Math.min(len, 110) * 0.8) continue;
    const j = p.path.project(way.points[0].at, Math.max(0, s - 150), s + 150).s;
    if (j < lo || j > hi || j < 60) continue;
    if (not.some((t) => t && (Math.abs(t.s - j) < 25 || dist(t.way.sample(60).at, way.sample(60).at) < 30))) continue;
    return { way, s: j };
  }
  return null;
}

const raid = kind<Plan>({
  id: 'raid', variants: VARIANTS, raid: true, lead: 0, limit: 40, pairs: false,
  plan(p) {
    const variant = choose(p), d = RAIDS[variant];
    let s = Math.max(p.from, Math.min(150, p.path.length - 200));
    let enter = turn(p, s + d.enter[0], s + d.enter[1] + Math.min(100, Math.max(0, p.to - p.from)), 110);
    if (enter) {
      const want = enter.s - (d.enter[0] + d.enter[1]) / 2;
      s = Math.max(Math.min(p.from, s), Math.min(Math.max(p.to, s), want), 120);
      if (enter.s - s < d.enter[0] - 15 || enter.s - s > d.enter[1] + 25) enter = null;
    }
    const exit = variant === 'heist' ? turn(p, s + 130, s + 280, 260, [enter]) : turn(p, s + 120, s + 300, 140, [enter]);
    const more = variant === 'heist' && !exit ? turn(p, s + 90, s + 340, 200, [enter]) : null;
    const at = p.on(s).at;
    return { s, at, place: p.place(at), variant, seconds: d.seconds, data: { enter, exit, more } };
  },
  make: (h, spot) => (RAIDS[spot.variant] ?? RAIDS.scooters).make(h, spot),
});

export const slice: Slice = { looks: ['balloons', 'waterBalloon', 'waterBalloons', 'trophy'], kinds: [raid] };
