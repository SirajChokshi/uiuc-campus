import type { Gender } from '../../../characters/api.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Path } from '../../graph.ts';
import { placeName, type Hub, type Network } from '../../packs/veo/hubs.ts';
import { rngFrom, type Sites } from '../../sites.ts';
import { courseFor, destinations, detourOn, type Course, type Detour, type Way } from './courses.ts';
import { CROWDS, ERRANDS, fill, friendNamer, type Errand, type Kind } from './errands.ts';
import { creditFor, errandAt, isKind, parFor } from './rules.ts';
import { groupOf, nthNamed } from '../persona.ts';

export interface Branch { way: Way; label: string; busy: boolean;   par?: number;   from: number; to: number; detour?: Detour }
export interface Stop { branch: number; at: XZ; s: number; friend: string; gender?: Gender; role?: string; what: string; ask: string; thanks: string; icon: NonNullable<Errand['stops']>[number]['icon']; must: boolean; credit: number }
export interface Card { branch: number; at: XZ; s: number }
export interface Setup {
  errand: Errand; course: Course; kind: Kind;
    branches: Branch[];
  crowds: [number, number][]; crowd: (typeof CROWDS)[number];
  stops: Stop[]; cards: Card[];   deck: number;
    rival: number;
  par: number; hard: number; seed: string;
}

export class Atlas {
  readonly net: Network; readonly big: boolean;
  private first: { from: Hub; to: Hub; path: Path };
  private list: { to: Hub; path: Path }[] | null = null;
  private made = new Map<number, Course>();
  private trips = new Map<string, Detour | null>();
  constructor(net: Network, big: boolean, first: { from: Hub; to: Hub; path: Path }) { this.net = net; this.big = big; this.first = first; }
  get count() { return this.all().length; }
  private all() { return (this.list ??= [this.first, ...destinations(this.net, this.big, this.first, 5)]); }
  course(i: number) {
    const l = this.all(), k = ((i % l.length) + l.length) % l.length;
    let c = this.made.get(k);
    if (!c) this.made.set(k, (c = courseFor(this.net.sites, l[k].to, l[k].path)));
    return c;
  }
  forked(i: number) {
    for (let k = 0; k < this.count; k++) { const c = this.course(i + k); if (c.quiet && c.crowds.length) return c; }
    return this.course(i);
  }
  trippable(i: number) {
    for (let k = 0; k < Math.min(3, this.count); k++) { const c = this.course(i + k); if (this.trip(c, false, 0.25, 0.7)) return c; }
    return this.course(i);
  }
  trip(c: Course, quiet: boolean, lo: number, hi: number, avoid: XZ[] = []) {
    const w = quiet ? c.quiet : c.fast;
    if (!w) return null;
    const key = `${c.to.name}:${quiet}:${lo}:${hi}`;
    if (!this.trips.has(key)) this.trips.set(key, detourOn(this.net.sites, w, lo, hi, rngFrom(key), avoid));
    return this.trips.get(key)!;
  }
}

const beside = (w: Way, s: number, r: number): XZ => { const q = w.path.sample(s); return [q.at[0] - q.dz * r, q.at[1] + q.dx * r]; };
const open = (sites: Sites, w: Way, s: number, r: number): XZ => {
  const c = w.path.sample(s).at;
  for (const k of [r, -r, r / 2, 0]) { const q = beside(w, s, k); if (!sites.blocked(q, 0.6) && sites.clearLine(c, q) && !sites.fenced(c, q)) return q; }
  return c;
};

export function parse(q: string | null | undefined): { kind: Kind; course?: number; round?: number } | null {
  const [kind, c, r] = (q ?? '').split(':');
  if (!isKind(kind)) return null;
  return { kind, course: c ? Number(c) || 0 : undefined, round: r ? Number(r) || 0 : undefined };
}

export function setupFor(atlas: Atlas, n: number, forced?: ReturnType<typeof parse>): Setup {
  const turn = Math.max(0, Math.floor(n) || 0);
  let errand = errandAt(turn);
  if (forced) { const of = ERRANDS.filter((e) => e.kind === forced.kind); errand = of[(forced.round ?? Math.floor(turn / 6)) % of.length]; }
  const at = forced?.course ?? turn + Math.floor(turn / 6), seed = `${errand.title}:${at}`;
  const rng = rngFrom(seed), sites = atlas.net.sites, hard = Math.min(1, turn / 10);
  const course = errand.kind === 'detour' ? atlas.trippable(at) : atlas.forked(at);
  const f0 = Math.floor(rng() * 1000), friend = (i: number, place: string) => nthNamed(friendNamer, i, f0, { role: 'friend', group: groupOf(place, false) });
  const crowd = CROWDS[(turn + Math.floor(rng() * CROWDS.length)) % CROWDS.length];
  const fast: Branch = { way: course.fast, label: 'Busy shortcut', busy: true, from: course.fork[0], to: course.join[0] };
  const quiet: Branch | null = course.quiet ? { way: course.quiet, label: 'Quiet way', busy: false, from: course.fork[1], to: course.join[1] } : null;
  const S: Setup = { errand, course, kind: errand.kind, branches: quiet ? [fast, quiet] : [fast], crowds: course.crowds, crowd, stops: [], cards: [], deck: 0, rival: 0, par: 0, hard, seed };
  const stop = (i: number, branch: number, p: XZ, s: number, name: string, must: boolean, credit: number): Stop => {
    const d = errand.stops![i], { name: f, gender, role } = friend(i, name);
    return { branch, at: p, s, friend: f, gender, role, what: d.what, ask: fill(d.ask, name, f), thanks: d.thanks, icon: d.icon, must, credit };
  };
  const via = (d: Detour, label: string): Branch => ({ way: d.way, label, busy: false, from: d.from, to: d.to, detour: d });
  const plain: Branch = { ...fast, label: 'Straight there', busy: false };
  let par = parFor(S.kind, course.fast.par, course.crowds.length, !!quiet);

  const sideTrip = (share: number) => {
    const d = atlas.trip(course, false, 0.25, 0.7);
    S.crowds = [];
    par = parFor(S.kind, course.fast.par);
    if (!d) { S.branches = [plain]; return false; }
    S.branches = [{ ...plain, from: d.from, to: d.to - d.extra }, via(d, 'Detour')];
    S.stops = [stop(0, 1, d.stop, d.s, d.name, false, creditFor(d.extra, share))];
    return true;
  };

  switch (S.kind) {
    case 'fragile': break;
    case 'rival': S.rival = quiet && rng() < 0.5 ? 1 : 0; break;
    case 'melt': {
      if (!quiet) { sideTrip(0.5); break; }
      const d = atlas.trip(course, true, 0.3, 0.7);
      if (d && d.extra < 100 && d.from > course.fork[1] - 5 && d.to < course.join[1] + d.extra + 5) {
        S.branches = [fast, { ...via(d, 'Quiet way'), from: course.fork[1], to: course.join[1] + d.extra }];
        S.stops = [stop(0, 1, d.stop, d.s, d.name, false, 0)];
      } else {
        const s = (quiet.from + quiet.to) / 2;
        S.stops = [stop(0, 1, quiet.way.path.sample(s).at, s, placeName(sites, quiet.way.path.sample(s).at) || 'the quiet way', false, 0)];
      }
      break;
    }
    case 'detour': sideTrip(0.8); break;
    case 'relay': {
      if (quiet) {
        const mid = fast.from + (fast.to - fast.from) * 0.55, b = quiet.from + (quiet.to - quiet.from) * 0.5;
        const a = [0, 30, -30, 60, -60, 90, -90].map((o) => mid + o).find((s) => s > fast.from + 30 && s < fast.to - 20 && S.crowds.every(([x, y]) => s < x - 12 || s > y + 12)) ?? mid;
        const pa = fast.way.path.sample(a).at, pb = quiet.way.path.sample(b).at;
        S.stops = [stop(0, 0, pa, a, placeName(sites, pa) || 'the shortcut', true, 0), stop(1, 1, pb, b, placeName(sites, pb) || 'the long way', true, 0)];
      } else if (sideTrip(1)) {
        S.stops[0].must = true; S.branches = [S.branches[1]]; S.stops[0].branch = 0; par += S.stops[0].credit;
      } else {
        const s = course.fast.path.length / 2, p = course.fast.path.sample(s).at;
        S.stops = [stop(0, 0, p, s, placeName(sites, p) || 'the corner', true, 0)];
      }
      break;
    }
    case 'scatter': {
      const L = course.fast.path.length, n = Math.max(5, Math.min(10, Math.round(L / 90)));
      S.deck = n;
      S.branches.forEach((b, i) => {
        const len = b.way.path.length;
        for (let k = 0; k < n; k++) {
          const s = len * (0.12 + (0.76 * k) / (n - 1));
          S.cards.push({ branch: i, s, at: open(sites, b.way, s, (k % 2 ? 1 : -1) * (b.busy ? 2.6 : 1.8)) });
        }
      });
      break;
    }
    default: { const never: never = S.kind; return never; }
  }
  if (!S.branches.some((b) => b.busy)) S.crowds = [];
  S.par = Math.round(par);
  if (S.branches.length > 1 && S.branches[0].busy) { S.branches[0].par = S.par; S.branches[1].par = parFor(S.kind, S.branches[1].way.par); }
  return S;
}
