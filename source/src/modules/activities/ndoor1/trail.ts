import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable, ringArea } from '../../../core/geo.ts';
import { the, yearOf, type Fact, type Gazetteer, type Sight } from '../packs/explore/gazetteer.ts';
import { along, bearing, gap, nearestOnRing, shuffle, turn } from '../packs/explore/rules.ts';
import { isWalkable } from '../sites.ts';
import { wordplayFor } from './wordplay.ts';

export type ClueKind = 'words' | 'compass' | 'near' | 'between' | 'across' | 'size';
export interface Ref { name: string; at: XZ; g?: Sight }
export interface Clue {
  g: Sight; f: Fact; kind: ClueKind;
  options: Sight[];
  refs: Ref[];
  street?: string;
  why: string;
}
export interface Trail { start: XZ; clues: Clue[]; seed: number; before: string[] }

const SKIP = /cultur|jewish|foundation|ymca|veteran|doctoral|kiln|bioprocess|nevada|wolfe|government|labor &|latina|senior design|chemical &|research house|plaza$|wood engineering/i;
const short = (n: string) => n.replace(/^The /, '').replace(/ \(.*\)$/, '').replace('Sousa Archives and Center for American Music', 'Sousa Archives').replace('John Bardeen Engineering Quadrangle', 'Bardeen Quad');

function deskSpot(G: Gazetteer, g: Sight): XZ | undefined {
  const geo = G.sites.geo, h = geo.nearestRoad(g.at[0], g.at[1], 45, (r) => isWalkable(r) && !isDrivable(r) && !r.bridge && r.kind !== 'steps');
  if (!h) return G.reachable(g.at) ? g.at : undefined;
  const doors = g.building ? G.sites.entrances(g.building).map((e) => e.at) : [], foot: XZ = [h.x, h.z];
  const side = bearing(foot, g.site.center), off = h.road.width / 2 + 1.6;
  let spare: XZ | undefined;
  for (let i = 0; i < 24; i++) {
    const q = along(foot, side + (i % 2 ? 1 : -1) * ((i >> 1) % 6) * 30, off + (i >= 12 ? 2 : 0));
    if (!G.free(q, 1.5) || !G.walkable(foot, q) || doors.some((d) => gap(d, q) <= 5) || Math.abs(geo.height(q[0], q[1]) - geo.height(foot[0], foot[1])) >= 0.8) continue;
    if (!G.awkward(q) && G.sites.fenceNear(q, 3) >= 3) return q;
    spare ??= q;
  }
  if (spare) return spare;
  return G.free(foot, 0.5) ? foot : undefined;
}

const pools = new WeakMap<Gazetteer, Map<string, Sight[]>>();
export function placesNear(G: Gazetteer, start: XZ, range: number): Sight[] {
  let m = pools.get(G);
  if (!m) pools.set(G, (m = new Map()));
  const key = `${Math.round(start[0])},${Math.round(start[1])},${range}`;
  let out = m.get(key);
  if (out) return out;
  const reach = G.sites.graph('walk').reachFrom(start, range * 2.2);
  const all = [...G.sights.filter((g) => gap(g.at, start) < range && (g.site.known || wordplayFor(g.name))), ...G.halls(start, range)];
  out = [];
  for (const g of all) {
    const name = short(g.name);
    if (SKIP.test(g.name) || name.length > 34 || gap(g.at, start) > range || reach(g.at) > range * 2.2) continue;
    if (out.some((o) => o.key === g.key || o.name === name)) continue;
    const at = deskSpot(G, g);
    if (at) out.push({ ...g, name, at });
  }
  m.set(key, out);
  return out;
}

const mid = (g: Sight) => g.site.center;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const WINDS: [string, number, string][] = [
  ['north', 0, 'Follow the compass needle. Of these places, I stand farthest that way.'],
  ['east', 90, 'Of these places, I’m the first to greet the sunrise.'],
  ['south', 180, 'Go the opposite way to a compass needle. Of these places, I lie farthest along.'],
  ['west', 270, 'Chase the sunset. Of these places, I lie closest to where it goes down.'],
];
const AXES: Record<number, XZ> = { 0: [0, -1], 90: [1, 0], 180: [0, 1], 270: [-1, 0] };

type Draft = Omit<Clue, 'g' | 'f'> & { riddle: string; hint: string };
type Rng = () => number;

function choose(g: Sight, others: Sight[], want: number, rng: Rng, fits: (o: Sight) => boolean = () => true): Sight[] | undefined {
  const out = [g];
  const ranked = others.map((o) => ({ o, c: gap(o.at, g.at) + rng() * 140 - (o.site.known ? 25 : 0) })).sort((a, b) => a.c - b.c);
  for (const { o } of ranked) {
    if (out.length >= want) break;
    if (out.every((q) => gap(q.at, o.at) > 45 && gap(mid(q), mid(o)) > 40) && fits(o)) out.push(o);
  }
  return out.length >= 3 ? out : undefined;
}
const beats = (g: Sight, o: Sight, score: (p: XZ) => number, margin: number) => score(g.at) - score(o.at) >= margin && score(mid(g)) - score(mid(o)) >= margin;
const broad = (g: Sight) => !g.ring && g.site.size >= 25;

function compassClue(g: Sight, others: Sight[], want: number, rng: Rng): Draft | undefined {
  for (const [w, deg, riddle] of shuffle(WINDS, rng)) {
    const [x, z] = AXES[deg], options = choose(g, others, want, rng, (o) => beats(g, o, (p) => p[0] * x + p[1] * z, 40));
    if (options) return { kind: 'compass', options, refs: [], riddle, hint: `Look for the one farthest ${w}.`, why: `${cap(the(g.name))} lies farthest ${w} of the choices.` };
  }
}

const refsNear = (g: Sight, pool: Sight[], r: number, rng: Rng) => pool.filter((q) => q !== g && !broad(q) && gap(mid(q), mid(g)) > 35 && gap(mid(q), mid(g)) < r)
  .map((q) => ({ q, c: rng() * 2 + (q.site.known ? 0 : 1) })).sort((a, b) => a.c - b.c).map((e) => e.q);

function nearClue(g: Sight, others: Sight[], pool: Sight[], want: number, rng: Rng): Draft | undefined {
  for (const r of refsNear(g, pool, 150, rng)) {
    const c = mid(r), edge = (p: XZ) => (r.ring ? nearestOnRing(r.ring, p).d : gap(p, c));
    const options = choose(g, others, want, rng, (o) => o !== r && beats(g, o, (p) => -gap(p, c), 40) && edge(o.at) > edge(g.at) + 25);
    if (!options) continue;
    const n = the(r.name);
    return { kind: 'near', options, refs: [{ name: r.name, at: c, g: r }], riddle: `Of these places, I’m the closest neighbour of ${n}.`, hint: `Find ${n} on your sketch and take the nearest choice.`, why: `${cap(the(g.name))} is the closest of the choices to ${n}.` };
  }
}

function betweenClue(g: Sight, others: Sight[], pool: Sight[], want: number, rng: Rng): Draft | undefined {
  const c = mid(g), refs = refsNear(g, pool, 220, rng).filter((r) => gap(mid(r), c) > 60).slice(0, 10);
  for (const a of refs) for (const b of refs) {
    if (a === b || Math.abs(turn(bearing(c, mid(a)), bearing(c, mid(b)))) < 150) continue;
    const A = mid(a), B = mid(b), off = (p: XZ) => gap(p, A) + gap(p, B) - gap(A, B);
    if (off(c) > 12 || off(g.at) > 22) continue;
    const options = choose(g, others, want, rng, (o) => o !== a && o !== b && gap(mid(o), A) > 40 && gap(mid(o), B) > 40 && beats(g, o, (p) => -off(p), 40));
    if (options) return { kind: 'between', options, refs: [a, b].map((r) => ({ name: r.name, at: mid(r), g: r })), riddle: `Draw a line from ${the(a.name)} to ${the(b.name)}. I sit right along it.`, hint: `Join ${the(a.name)} and ${the(b.name)} on your sketch.`, why: `${cap(the(g.name))} sits between ${the(a.name)} and ${the(b.name)}.` };
  }
}

const streetOf = (r: Road) => (r.name ?? '').replace(/^(North|South|East|West) /, '');
const mainRoad = (r: Road) => isDrivable(r) && r.kind !== 'service' && r.kind !== 'busway' && (r.name?.length ?? 0) > 4;
const crosses = (a: XZ, b: XZ, c: XZ, d: XZ) => {
  const s = (p: XZ, q: XZ, r: XZ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};

function acrossClue(G: Gazetteer, g: Sight, others: Sight[], from: XZ, want: number, rng: Rng): Draft | undefined {
  const geo = G.sites.geo, half: XZ = [(from[0] + g.at[0]) / 2, (from[1] + g.at[1]) / 2];
  const segs = geo.roadsNear(half[0], half[1], gap(from, g.at) / 2 + 5, mainRoad).filter((h) => crosses(from, g.at, h.road.points[h.seg], h.road.points[h.seg + 1]));
  for (const h of segs) {
    const street = streetOf(h.road), o: XZ = [h.x, h.z];
    const side = (p: XZ) => (p[0] - o[0]) * -h.dz + (p[1] - o[1]) * h.dx, run = (p: XZ) => (p[0] - o[0]) * h.dx + (p[1] - o[1]) * h.dz;
    const ends = geo.roadsNear(o[0], o[1], 300, (r) => streetOf(r) === street).flatMap((q) => [q.road.points[q.seg], q.road.points[q.seg + 1]]).filter((p) => Math.abs(side(p)) < 20).map(run);
    const lo = Math.min(...ends) - 30, hi = Math.max(...ends) + 30, mine = Math.sign(side(g.at));
    const on = (p: XZ, s: number) => side(p) * s > 12 && run(p) > lo && run(p) < hi;
    if (hi - lo < 200 || !on(from, -mine) || !on(g.at, mine) || !on(mid(g), mine)) continue;
    const options = choose(g, others, want, rng, (q) => on(q.at, -mine) && on(mid(q), -mine));
    if (options) return { kind: 'across', options, refs: [], street, riddle: `Cross ${street} from where you picked up this clue. I’m the only one of these on the other side.`, hint: `The answer is across ${street} from where you got the clue.`, why: `${cap(the(g.name))} is the only choice across ${street}.` };
  }
}

function sizeClue(g: Sight, others: Sight[], want: number, rng: Rng): Draft | undefined {
  if (!g.ring) return;
  const area = (o: Sight) => Math.abs(ringArea(o.ring!));
  const options = choose(g, others, want, rng, (o) => !!o.ring && area(g) > area(o) * 2);
  if (options) return { kind: 'size', options, refs: [], riddle: 'Seen from above, I cover more ground than any of the others.', hint: 'Pick the largest shape on your sketch.', why: `${cap(the(g.name))} has the largest footprint of the choices.` };
}

function wordClue(g: Sight, others: Sight[], want: number, rng: Rng): Draft | undefined {
  const w = wordplayFor(g.name), options = w && choose(g, others, want, rng, (o) => !w.also?.test(o.name));
  if (w && options) return { kind: 'words', options, refs: [], riddle: w.riddles[Math.floor(rng() * w.riddles.length)], hint: w.hint, why: '' };
}

function told(g: Sight, kind: ClueKind, why: string, rng: Rng): Fact {
  const w = wordplayFor(g.name), facts = g.facts.filter((f) => f.lore);
  const f = (kind === 'words' && facts.find((q) => q.lore === w?.lore)) || facts[Math.floor(rng() * facts.length)] || g.facts[0];
  if (f) return { text: f.text, lore: f.lore };
  const y = g.building && yearOf(g.building);
  return { text: why || (y ? `${g.name} was built in ${y}.` : `You found ${the(g.name)}.`) };
}

const recent = new WeakMap<Gazetteer, { seed: number; before: string[]; after: string[] }>();
export function remember(G: Gazetteer, t: Trail) { recent.set(G, { seed: t.seed, before: t.before, after: [...t.clues.map((c) => c.g.key), ...t.before].slice(0, 12) }); }

const MAPS: ClueKind[] = ['near', 'across', 'between', 'compass', 'size'];

function attempt(G: Gazetteer, pool: Sight[], start: XZ, rng: Rng, loose: number, past: string[]) {
  const stale = (g: Sight) => { const i = past.indexOf(g.key); return i < 0 ? 0 : i < 4 ? 160 : 80; };
  const clues: Clue[] = [], used = new Map<ClueKind, number>();
  const heading = rng() * 360, wordy = past.length && rng() < 0.5 ? [1, 3] : [0, rng() < 0.5 ? 2 : 3];
  let cur = start, prev: XZ | undefined;
  for (let i = 0; i < 4; i++) {
    const lo = 50 / loose, hi = (i ? 160 : 140) * loose, want = i < 2 ? 3 : 4;
    const marks = pool.filter((q) => gap(q.at, cur) > 40);
    const maps = shuffle(MAPS, rng).filter((k) => !used.has(k));
    const kinds: ClueKind[] = wordy.includes(i) ? ['words', ...maps] : [...maps, 'words'];
    const cost = (g: Sight) => {
      const d = gap(cur, g.at), b = bearing(cur, g.at);
      return Math.abs(d - 105) * 0.4 + (prev && Math.abs(turn(bearing(prev, cur), b)) > 120 ? 90 : 0) + Math.abs(turn(heading, bearing(start, g.at))) * 0.8
        + stale(g) + (g.site.known ? -25 : 0) + rng() * 70;
    };
    const cands = pool.filter((g) => { const d = gap(cur, g.at); return d >= lo && d <= hi && clues.every((c) => gap(c.g.at, g.at) > 40); })
      .map((g) => ({ g, c: cost(g) })).sort((a, b) => a.c - b.c).map((q) => q.g);
    let made: Clue | undefined;
    search: for (const kind of kinds) {
      if (kind === 'words' && (used.get(kind) ?? 0) >= 2) continue;
      const list = kind === 'words' ? cands.filter((g) => wordplayFor(g.name) && (!past.slice(0, 4).includes(g.key) || kind === kinds[kinds.length - 1])) : cands.filter((g) => !broad(g));
      for (const g of list.slice(0, 6)) {
        const others = pool.filter((o) => o !== g && (kind === 'words' || !broad(o)) && gap(cur, o.at) > 35 && gap(cur, o.at) < 190 * loose && gap(o.at, g.at) < 200 * loose);
        const d = kind === 'words' ? wordClue(g, others, want, rng) : kind === 'compass' ? compassClue(g, others, want, rng) : kind === 'near' ? nearClue(g, others, marks, want, rng)
          : kind === 'between' ? betweenClue(g, others, marks, want, rng) : kind === 'across' ? acrossClue(G, g, others, cur, want, rng) : sizeClue(g, others, want, rng);
        if (!d) continue;
        const { riddle, hint, ...rest } = d;
        made = { ...rest, g, options: shuffle(d.options, rng), f: { ...told(g, kind, d.why, rng), riddle, hint, seen: true } };
        break search;
      }
    }
    if (!made) break;
    used.set(made.kind, (used.get(made.kind) ?? 0) + 1);
    clues.push(made); prev = cur; cur = made.g.at;
  }
  if (clues.length < (loose > 1 ? 3 : 4)) return null;
  return { start, clues };
}

export function layTrail(G: Gazetteer, start: XZ, rng: Rng): Trail | null {
  const pool = placesNear(G, start, 480);
  if (pool.length < 6) return null;
  const seed = rng(), was = recent.get(G), before = !was ? [] : was.seed === seed ? was.before : was.after;
  for (const loose of [1, 1, 1.4, 2]) { const t = attempt(G, pool, start, rng, loose, before); if (t) return { ...t, seed, before }; }
  return null;
}
