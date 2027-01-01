import { partAllowed, storyStepAllowed } from '../../peaceful-story/gate.ts';
import { friendly } from '../../peaceful-story/words.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Atlas, Stop } from '../../packs/story/atlas.ts';
import { kit } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { footing } from './footing.ts';
import { CREW, type CrewId, type Ledger, type Member, type Outcome, type Rank, type Variant } from './contract.ts';

export interface Post { who: CrewId; stop: Stop; spot: XZ; variant: Variant }
export type Posts = Record<CrewId, Post>;

export interface Forced { order?: CrewId[]; variants?: string[]; seed?: number; pick?: 'bold' | 'safe' }
export const forced: Forced = {};
export function readForced(search: string): Forced {
  const q = new URLSearchParams(search), out: Forced = {};
  const order = (q.get('finale') ?? '').split(',').filter((c): c is CrewId => (CREW as readonly string[]).includes(c));
  if (order.length) out.order = order;
  if (q.get('fvar')) out.variants = q.get('fvar')!.split(',');
  if (q.get('fseed')) out.seed = Number(q.get('fseed')) || 1;
  const pick = q.get('fpick');
  if (pick === 'bold' || pick === 'safe') out.pick = pick;
  return out;
}

export const PERKS = { arloTime: 6, beaCue: 2, salEase: 1 } as const;

export const hostOf = (l: Ledger): CrewId | undefined => l.done[0]?.who;
export const leftOf = (l: Ledger): CrewId[] => CREW.filter((c) => !l.done.some((o) => o.who === c));
export const ridersOf = (l: Ledger): CrewId[] => l.done.slice(0, 2).map((o) => o.who);
export const heatFor = (rank: Rank, host?: CrewId) => Math.max(0, rank - (host === 'sal' && rank > 0 ? PERKS.salEase : 0));
export const meanScore = (l: Ledger) => (l.done.length ? l.done.reduce((t, o) => t + o.score, 0) / l.done.length : 0.6);
export const copyLedger = (l: Ledger): Ledger => ({ seed: l.seed, done: l.done.map((o) => ({ ...o })), ...(l.arrival ? { arrival: { ...l.arrival } } : {}) });

export function fillTo(l: Ledger, n: number, posts: Posts) {
  const want = [...(forced.order ?? []), ...CREW];
  for (const who of want) {
    if (l.done.length >= n) break;
    if (l.done.some((o) => o.who === who)) continue;
    l.done.push({ who, variant: posts[who].variant.id, rank: l.done.length as Rank, score: 0.6, ...(forced.pick ? { choice: forced.pick } : {}) } satisfies Outcome);
  }
}

const ORDERS: number[][] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
export function rounds(from: XZ, at: XZ[], to: XZ, d: (a: XZ, b: XZ) => number = dist) {
  const all = ORDERS.map((o) => d(from, at[o[0]]) + d(at[o[0]], at[o[1]]) + d(at[o[1]], at[o[2]]) + d(at[o[2]], to));
  return { best: Math.min(...all), worst: Math.max(...all) };
}

function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const named = new WeakMap<Atlas, Map<string, Stop | null>>();
function stopFor(A: Atlas, n: string | RegExp) {
  let m = named.get(A);
  if (!m) named.set(A, (m = new Map()));
  const k = String(n);
  if (!m.has(k)) m.set(k, A.stopFor(n));
  return m.get(k)!;
}

export function spotBy(A: Atlas, s: Stop): XZ {
  const out = kit.yawTo(s.center, s.curb), F = footing(A.sites);
  for (const turn of [0, 0.7, -0.7, 1.2, -1.2]) for (const d of [9, 6, 12, 4]) {
    const q = A.sites.nearby(s.curb, d, d + 3, out + turn);
    if (dist(q, s.curb) < d + 8 && !A.sites.onRoadway(q) && A.open(s.curb, q) && F.clear(s.curb, q)) return q;
  }
  return [4, -8, 12, -16].map((d) => A.along(s, d, 3)).find((q) => F.clear(s.curb, q)) ?? s.curb;
}

const WAITING: Variant = { id: 'waiting', title: 'Ready to go', onFoot: false, places: [], plea: ['Text from Junie: Ready when you are!', 'Text from Junie: Ready when you are!', 'Text from Junie: Ready when you are!'], par: () => 5, play: () => [] };

export function layOut(A: Atlas, from: Stop, gate: Stop, members: Member[], seed: number, want: Forced = forced): Posts {
  const rng = rngFrom(`finale${seed}`), k = A.k;
  const variants = members.map((m) => {
    const ok = m.variants.filter((v) => partAllowed(`finale:${v.id}`) && storyStepAllowed(v.title, 'story-5')), list = ok.length ? ok : [WAITING];
    const v = list.find((q) => want.variants?.includes(q.id)) ?? list[Math.floor(rng() * list.length)];
    return friendly(v.title) === v.title ? v : { ...v, title: friendly(v.title) };
  });
  const span = dist(from.center, gate.center), mid: XZ = [(from.center[0] + gate.center[0]) / 2, (from.center[1] + gate.center[1]) / 2];
  const F = footing(A.sites);
  const fits = (s: Stop) => F.gap(s.curb, 30) > 25 && dist(s.center, from.center) > 170 * k && dist(s.center, gate.center) > 280 * k && (!A.big || dist(s.center, gate.center) < 760) && dist(s.center, mid) < Math.max(620 * k, span * 0.8);
  const spare = shuffle(A.stopsNear(mid, Math.max(650 * k, span)), rng);
  const pools = members.map((m, i) => {
    const own = shuffle(variants[i].places ?? [], rng).concat(shuffle(m.places, rng)).map((n) => stopFor(A, n)).filter((s): s is Stop => !!s && fits(s));
    const list: Stop[] = [];
    for (const s of [...own.slice(0, 6), ...(own.length >= 3 ? [] : spare.filter((q) => !/Catholic|Church|Chapel|Newman Center/i.test(q.name)))]) if (list.length < (own.length >= 3 ? 6 : 7) && (own.includes(s) || fits(s)) && list.every((o) => dist(o.center, s.center) > 80 * k)) list.push(s);
    return { list, own: new Set(own), bias: list.map(() => rng() * 11) };
  });
  const tries: { at: Stop[]; cost: number }[] = [];
  const ideal = Math.max(1150 * k, span * 1.6);
  for (const [i, a] of pools[0].list.entries()) for (const [j, b] of pools[1].list.entries()) for (const [n, c] of pools[2].list.entries()) {
    const at = [a.center, b.center, c.center];
    const gap = Math.min(dist(at[0], at[1]), dist(at[1], at[2]), dist(at[0], at[2]));
    if (gap < 180 * k) continue;
    const r = rounds(from.center, at, gate.center);
    const cost = Math.abs(r.best - ideal) / 70 + (r.worst - r.best) / 100 - gap / 250 + (i + j + n) * 0.3 + pools[0].bias[i] + pools[1].bias[j] + pools[2].bias[n]
      + [a, b, c].reduce((t, s, q) => t + (pools[q].own.has(s) || !pools[q].own.size ? 0 : 3), 0);
    tries.push({ at: [a, b, c], cost });
  }
  const ok = new Map<Stop, boolean>();
  const reach = (s: Stop) => {
    let r = ok.get(s);
    if (r === undefined) {
      const l = A.join(from, s), h = l && A.join(s, gate);
      ok.set(s, (r = !!l && !!h && l.path.length < dist(from.center, s.center) * 3 + 400 && h.path.length < dist(s.center, gate.center) * 3 + 400));
    }
    return r;
  };
  tries.sort((x, y) => x.cost - y.cost);
  const roads = new Map<string, number>();
  const road = (a: Stop, b: Stop) => {
    const k = `${a.center}|${b.center}`;
    let d = roads.get(k);
    if (d === undefined) roads.set(k, (d = A.join(a, b)?.path.length ?? 5000));
    return d;
  };
  let stops: Stop[] | null = null, low = Infinity, seen = 0;
  for (const t of tries.slice(0, 80)) {
    if (seen >= 12) break;
    if (!t.at.every(reach)) continue;
    seen++;
    const by = new Map<XZ, Stop>([[from.center, from], [gate.center, gate], ...t.at.map((q) => [q.center, q] as [XZ, Stop])]);
    const r = rounds(from.center, t.at.map((q) => q.center), gate.center, (a, b) => road(by.get(a)!, by.get(b)!));
    const home = Math.max(...t.at.map((q) => road(q, gate)));
    const cost = t.cost + Math.max(0, r.best - ideal * 1.3) / 45 + (r.worst - r.best) / 200 + Math.max(0, home - 850 * k) / 40;
    if (cost < low) { low = cost; stops = t.at; }
  }
  if (!stops) {
    stops = [];
    const turn = rng() * 6.28;
    for (let i = 0; stops.length < 3 && i < 40; i++) {
      const a = turn + i * 2.1, r = (260 + (i >> 2) * 40) * k, p: XZ = [mid[0] + Math.cos(a) * r, mid[1] + Math.sin(a) * r];
      const s = spare.find((q) => dist(q.center, p) < 200 * k && stops!.every((o) => dist(o.center, q.center) > 120 * k)) ?? A.anyStop(p, '');
      if (stops.some((o) => dist(o.center, s.center) < 100 * k) || dist(s.center, from.center) < 100 * k || dist(s.center, gate.center) < 120 * k) continue;
      stops.push(s.name ? s : { ...s, name: A.nameNear(s.center) });
    }
    while (stops.length < 3) { const p: XZ = [mid[0] + 150 * (stops.length - 1), mid[1] + 200]; const s = A.anyStop(p, ''); stops.push({ ...s, name: A.nameNear(s.center) }); }
  }
  return Object.fromEntries(members.map((m, i) => [m.who, { who: m.who, stop: stops![i], spot: spotBy(A, stops![i]), variant: variants[i] }])) as Posts;
}
