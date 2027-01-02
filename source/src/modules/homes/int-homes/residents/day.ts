import type { XZ } from '../../../../core/data.ts';
import type { HomeFloor, HomeUse, Resident } from '../../../indoorlife/api.ts';
import { shareable } from '../play/shared-seats.ts';
import { ARRIVAL, gap, type Floor } from './floor.ts';
import { APART, crowding, type Eye } from './spacing.ts';

type Doing = 'cook' | 'eat' | 'study' | 'relax' | 'sleep';

const CROWDED = 2.5;

const NONE: ReadonlySet<number> = new Set();

const DAYS: [number, Doing][][] = [
  [[7.5, 'cook'], [10, 'relax'], [15.5, 'study'], [19.5, 'relax'], [23.5, 'sleep']],
  [[8.5, 'eat'], [10, 'study'], [13.5, 'relax'], [16.5, 'study'], [20, 'relax'], [24, 'sleep']],
];

export function doing(n: number, hour: number, floor: HomeFloor): Doing {
  const day = DAYS[n % DAYS.length], t = (((hour - Math.floor(n / DAYS.length) * 0.5) % 24) + 24) % 24;
  let now: Doing = 'sleep';
  for (const [from, d] of day) if (t >= from) now = d;
  if (now !== 'sleep' && t > 11 && floor.busy('kitchen', t) > 1.15) return n % 2 ? 'eat' : 'cook';
  return now;
}

function luck(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; }

export function planDay(F: Floor, mates: string[], home: XZ | null, hour: number, floor: HomeFloor, taken: ReadonlySet<number>, covered: ReadonlySet<number> = NONE, cooks?: (room: number, post: number) => boolean, plates?: (seat: number) => number): Resident[] {
  const out: Resident[] = [], sat = new Set<number>(), stood: XZ[] = [];
  const rooms = (use: HomeUse) => F.spaces.flatMap((s, i) => (s.use === use ? [i] : []));
  const kind = (i: number) => F.pieces[floor.seats[i].item].item.kind;
  const claim = floor.seats.map((s): number => (F.pieces[s.item].mine.length ? 1 : 0));
  const on = new Map<number, number[]>();
  floor.seats.forEach((s, i) => { const l = on.get(s.item); if (l) l.push(i); else on.set(s.item, [i]); });
  for (const [item, l] of on) for (const m of F.pieces[item].mine) {
    const i = l.reduce((a, b) => (gap(m.at, floor.seats[b].at) < gap(m.at, floor.seats[a].at) ? b : a));
    if (gap(m.at, floor.seats[i].at) < 0.6) claim[i] = Math.max(claim[i], m.tv ? 3 : 2);
    if (m.tv) for (const j of l) if (gap(m.at, floor.seats[j].at) < 0.5) claim[j] = 3;
  }
  const arrivals = home && F.arrivals.every((p) => gap(p, home) > 0.2) ? [...F.arrivals, home] : F.arrivals;
  const eyes = F.spaces.map((s): Eye[] => [...arrivals.map((at) => ({ at, weight: 1 })), ...s.ways.map((at) => ({ at, weight: 0.4 }))]);
  const watches = F.pieces.flatMap((q) => q.mine.filter((m) => m.tv).map((m) => m.at));
  const close = floor.seats.map((s) => 3 * Math.max(0, ARRIVAL - Math.min(...arrivals.map((p) => gap(p, s.at)))) + 3 * Math.max(0, APART - Math.min(...watches.map((p) => gap(p, s.at)))));
  const others = () => [...[...sat, ...taken].map((i) => floor.seats[i].at), ...stood];
  const sit = (who: string, r: number, like: (k: string) => boolean, most = 2, near?: XZ, strict = false, meal = false): boolean => {
    let best = -1, low = Infinity;
    const there = others();
    floor.seats.forEach((s, i) => {
      if (s.room !== r || sat.has(i) || taken.has(i) || covered.has(i) || claim[i] > most || (strict && !like(kind(i)))) return;
      if (there.some((o) => gap(o, s.at) < APART)) return;
      const crowd = crowding(F.grid, eyes[r], s.at, there);
      if (strict && !(meal && near) && crowd > CROWDED) return;
      const table = meal ? plates?.(i) ?? 0 : 0;
      if (table === Infinity) return;
      const cost = claim[i] * 3 + (like(kind(i)) ? 0 : 4) + (near ? gap(near, s.at) * (meal ? 2 : 0.3) : 0) + crowd + close[i] + table + luck(`${who}${i}`);
      if (cost < low) { low = cost; best = i; }
    });
    if (best < 0) return most < 2 && shareable(floor.seats, r, (i) => sat.has(i) || taken.has(i)) && sit(who, r, like, 2, near, strict, meal);
    sat.add(best); out.push({ who, room: r, seat: best });
    return true;
  };
  const stand = (who: string, r: number, does: 'stay' | 'roam' = 'stay', pick: (p: XZ, i: number) => number = () => 0) => {
    const posts = F.spaces[r].posts;
    let best = -1, low = Infinity;
    const there = others();
    posts.forEach((q, i) => {
      if ((home && gap(home, q.at) < ARRIVAL) || stood.some((o) => gap(o, q.at) < 1.5) || there.some((o) => gap(o, q.at) < APART)) return;
      const own = pick(q.at, i);
      if (own === Infinity) return;
      const cost = own + crowding(F.grid, eyes[r], q.at, there) + i * 0.01;
      if (cost < low) { low = cost; best = i; }
    });
    if (best < 0) return false;
    stood.push(posts[best].at); out.push({ who, room: r, post: best, does });
    return true;
  };
  const soft = (k: string) => k === 'sofa' || k === 'armchair', hard = (k: string) => !soft(k);
  const any = (list: number[], f: (r: number) => boolean) => list.some(f);

  const living = rooms('living'), kitchen = F.spaces.flatMap((s, i) => (s.use === 'kitchen' && s.room.home ? [i] : []));
  const pillowed = [...covered].some((i) => living.includes(floor.seats[i].room));
  mates.forEach((id, n) => {
    const who = `mate${n}`, bed = F.spaces.findIndex((s) => s.room.id === id);
    const relax = () => any(living, (r) => sit(who, r, soft, 2, undefined, true));
    const linger = () => any(living, (r) => sit(who, r, soft)) || any(living, (r) => stand(who, r));
    const study = () => bed >= 0 && (sit(who, bed, hard) || stand(who, bed));
    const eat = () => {
      const other = out.find((q) => 'seat' in q && q.eats), near = other && 'seat' in other ? floor.seats[other.seat].at : undefined;
      if (!any([...kitchen, ...living], (r) => sit(who, r, hard, 1, near, true, true))) return false;
      const q = out[out.length - 1];
      if ('seat' in q) q.eats = true;
      return true;
    };
    const cook = (second = false) => any(kitchen, (r) => {
      const list = F.spaces[r].cooks;
      if (!list) return stand(who, r);
      return stand(who, r, 'stay', (_, i) => ((cooks && !cooks(r, i)) || (second && !list[i].clear) ? Infinity : -list[i].score));
    });
    const d = doing(n, hour, floor);
    const alone = !out.some((q) => living.includes(q.room));
    const idle = alone && !pillowed ? [relax, linger, study] : [relax, study, linger];
    const cooking = out.some((q) => 'post' in q && kitchen.includes(q.room));
    const tries = {
      cook: cooking ? [eat, () => cook(true), ...idle] : [() => cook(), eat, ...idle], eat: [eat, () => cook(true), ...idle], study: [study, relax, linger], relax: idle, sleep: [],
    }[d];
    tries.some((t) => t());
  });

  const night = hour >= 2 && hour < 7, late = hour >= 0.5 && hour < 7.5;
  for (const r of rooms('lounge')) {
    const s = F.spaces[r], b = floor.busy('lounge', hour), most = s.area > 80 ? 5 : 2;
    let n = night ? 0 : Math.max(1, Math.min(most, Math.round(most * (b - 0.2))));
    const pair = s.posts.findIndex((q) => q.kind === 'pair');
    if (s.area > 80 && n >= 4 && pair >= 0) {
      for (const post of [pair, pair + 1]) { out.push({ who: `${s.room.id}:talk${post}`, room: r, post, does: 'chat', group: r }); stood.push(s.posts[post].at); }
      n -= 2;
    }
    let last: XZ | undefined;
    for (let i = 0; i < n; i++) if (sit(`${s.room.id}:${i}`, r, i % 2 ? hard : soft, 1, i % 2 ? last : undefined)) last = floor.seats[(out[out.length - 1] as { seat: number }).seat].at;
  }
  for (const r of rooms('study')) if (!night && floor.busy('study', hour) > 0.5) for (let i = 0; i < 2; i++) sit(`${F.spaces[r].room.id}:${i}`, r, hard, 1);
  for (const r of rooms('kitchen')) {
    if (F.spaces[r].room.home || night) continue;
    const id = F.spaces[r].room.id, b = floor.busy('kitchen', hour);
    if (b > 0.8) { stand(`${id}:0`, r); if (sit(`${id}:1`, r, hard, 1)) { const q = out[out.length - 1]; if ('seat' in q) q.eats = true; } }
  }
  for (const r of rooms('laundry')) if (!night && floor.busy('laundry', hour) > 0.7) stand(`${F.spaces[r].room.id}:0`, r);
  if (!late) {
    const halls = rooms('corridor').filter((r) => F.spaces[r].posts.length).sort((a, b) => F.spaces[b].area - F.spaces[a].area);
    const most = floor.busy('corridor', hour) > 0.8 ? 3 : 1;
    const first = home ? halls.find((r) => F.spaces[r].posts.some((q) => gap(q.at, home) < 10)) : undefined;
    let n = 0;
    if (first !== undefined && stand('hall:0', first, 'roam', (p) => Math.abs(gap(p, home!) - 6))) n++;
    for (let round = 0; round < 3 && n < most; round++) for (const r of halls) {
      if (n >= most) break;
      if (F.spaces[r].area < 25 * (round + 1)) continue;
      const who = `hall:${n}`, posts = F.spaces[r].posts, aim = posts[Math.floor(luck(F.spaces[r].room.id + who) * posts.length)].at;
      if (stand(who, r, posts.length > 2 ? 'roam' : 'stay', (p) => gap(p, aim) + stood.reduce((c, o) => c + Math.max(0, 20 - gap(o, p)) * 2, 0))) n++;
    }
  }
  return out;
}
