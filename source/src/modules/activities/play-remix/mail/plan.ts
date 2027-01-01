import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Ground } from '../../packs/errands/places.ts';
import { shuffle } from '../../packs/errands/rules.ts';
import { roamWhy, shortLink } from '../../play-fix/errands/mail.ts';
import type { Site } from '../../sites.ts';
import { BULKY, CHAINS, FEUDS, HELPERS, PEOPLE, residentAt, ROAM_WHY, RUSH, SIGNED, type Helper, type Who } from './cast.ts';
import { press, schedule, solve, type Kind, type Parcel, type Spec } from './rules.ts';

export interface Spot { at: XZ; name: string; site?: Site;   who?: Who; helper?: Helper; cart?: boolean }
export interface Label { what: string; thanks: string; tag: string }
export interface Layout { spec: Spec; spots: Spot[]; labels: Label[]; why: string; roam: Record<number, string> }

const one = <T>(l: readonly T[], rng: () => number) => l[Math.floor(rng() * l.length)];

export function layOut(g: Ground, post: XZ, kind: Kind, n: number, rng: () => number): Layout | null {
  const rough = n < 0, far = g.m(kind === 'bag' ? 170 : kind === 'feud' ? 190 : 250);
  const sites = g.ring(post, 6, g.m(70), far, g.m(far < g.m(200) ? 60 : 75), rng, rough);
  if (sites.length < 4) return null;
  sites.sort((a, b) => dist(a.at, post) - dist(b.at, post));
  const crew = shuffle(PEOPLE, rng), helpers = shuffle(HELPERS, rng);
  const spots: Spot[] = [{ at: post, name: 'the mail post' }], labels: Label[] = [], parcels: Parcel[] = [], roam: Record<number, string> = {};
  const free = [...sites];
  const take = (score: (s: Site) => number = () => rng()) => { free.sort((a, b) => score(a) - score(b)); return free.shift(); };
  const add = (s: Site, extra: Partial<Spot> = {}) => spots.push({ at: s.at, name: s.name, site: s, ...extra }) - 1;
  const door = (s = take()) => add(s!, { who: residentAt(crew, s!.name) });
  const help = (s: Site, cart = false) => add(s, { helper: helpers.shift(), cart });
  const send = (to: number, o: Partial<Parcel> = {}, l?: { what: string; thanks: string }, tag = '') => {
    const who = spots[to].who!;
    parcels.push({ to, from: -1, size: 1, due: 0, ...o }); labels.push({ what: l?.what ?? who.what, thanks: l?.thanks ?? who.thanks, tag });
    return parcels.length - 1;
  };
  const spec: Spec = { kind, parcels, cap: 9, legs: [], leads: [], plan: [], ideal: 0, limit: 0 };
  const tight: number[] = [];
  let why = '';

  const roamer = (k: number) => {
    const a = take((s) => Math.abs(dist(s.at, post) - g.m(150 + k * 40)) + rng() * 60)!;
    const b = take((s) => Math.abs(dist(s.at, a.at) - g.m(130)) - dist(s.at, post) * 0.3)!;
    const i = send(door(a), { roams: { dest: add(b), leave: 2 + k * 14, speed: 1.7 } }, undefined, 'on the move');
    roam[i] = roamWhy(one(ROAM_WHY, rng), b.name);
    return i;
  };
  const chain = (len: number) => {
    const c = one(CHAINS, rng), steps = len === 3 ? c.steps : [{ ...c.steps[0], thanks: shortLink(c.steps[0].what, c.steps[0].thanks) }, c.steps[2]];
    const by = [...free].sort((a, b) => dist(a.at, post) - dist(b.at, post));
    const order = len === 3 ? [by[1], by[0], by[by.length - 1]] : [by[Math.min(2, by.length - 1)], by[0]];
    let prev: number | undefined;
    order.forEach((s, k) => { free.splice(free.indexOf(s), 1); prev = send(door(s), { after: prev }, steps[k], `#${k + 1}`); });
    why = c.why;
  };
  const feud = () => {
    const f = one(FEUDS, rng);
    const a = send(door(take((s) => Math.abs(dist(s.at, post) - g.m(130)) + rng() * 60)), {}, { what: f.a, thanks: f.thanksA }, 'feud');
    const src = take((s) => dist(s.at, post))!;
    const from = help(src, true);
    const b = send(door(take((s) => Math.abs(dist(s.at, src.at) - g.m(120)))), { from, feud: a }, { what: f.b, thanks: f.thanksB }, 'feud');
    parcels[a].feud = b;
    why = f.why;
  };
  const lost = (decoy: boolean) => {
    const home = take((s) => dist(s.at, post) + rng() * 60)!;
    spec.leads.push(help(home));
    if (decoy && free.length > 3) {
      spec.decoy = help(take((s) => Math.abs(dist(s.at, home.at) - g.m(100)))!);
      spec.sure = help(take((s) => Math.abs(dist(s.at, post) - g.m(170)) - dist(s.at, home.at) * 0.5)!);
      spec.leads.push(spec.sure);
      spec.lucky = rng() < 0.5;
    }
    const last = spots[spec.decoy ?? spec.leads[0]].at;
    return send(door(take((s) => Math.abs(dist(s.at, last) - g.m(120)) + rng() * 40)), { lost: true }, one(SIGNED, rng), 'signature');
  };

  switch (kind) {
    case 'movers': roamer(0); roamer(1); send(door()); break;
    case 'chain': chain(3); tight.push(send(door(), {}, one(RUSH, rng), 'rush')); break;
    case 'feud': feud(); send(door()); break;
    case 'bag': {
      const src = take((s) => dist(s.at, post))!, from = help(src, true), big = shuffle(BULKY, rng);
      spec.cap = 3;
      send(door(), { from, size: 2 }, big[0], '2 slots');
      send(door(), { from, size: 2 }, big[1], '2 slots');
      send(door(), { from }, undefined, '1 slot');
      if (free.length) send(door(), { from }, undefined, '1 slot');
      break;
    }
    case 'signature': {
      lost(free.length >= 5);
      send(door());
      if (spec.decoy === undefined) send(door());
      break;
    }
    case 'mixed': {
      const mix = Math.floor(rng() * 3);
      if (mix === 0) { feud(); roamer(0); }
      else if (mix === 1) { chain(2); roamer(0); }
      else { lost(false); roamer(0); }
      break;
    }
    default: { const never: never = kind; return never; }
  }

  spec.legs = spots.map((a) => {
    const walk = rough ? undefined : g.sites.graph('walk').reachFrom(a.at, 1200);
    return spots.map((b) => (a === b ? 0 : g.len(a.at, b.at, rough, walk?.(b.at))));
  });
  for (const i of tight) parcels[i].due = Math.ceil((spec.legs[0][parcels[i].to] / 7.5) * 1.6 + 25);
  for (const p of parcels) if (!p.due) p.due = 1e9;
  const lucky = spec.lucky; spec.lucky = false;
  const best = solve(spec, undefined, 0, 0, tight.length > 0);
  if (!best.plan.length) return null;
  spec.plan = best.plan;
  schedule(spec, Math.max(0, n), tight);
  if (!rough) {
    const r = press(spec, Math.max(0, n), tight);
    for (const i of tight) if (i !== r) labels[i].tag = '';
    if (r >= 0 && !labels[r].tag) labels[r].tag = 'rush';
  }
  if (lucky) { spec.lucky = true; spec.plan = solve(spec, undefined, 0, 0, parcels.some((p) => p.rush)).plan; }
  return { spec, spots, labels, why, roam };
}
