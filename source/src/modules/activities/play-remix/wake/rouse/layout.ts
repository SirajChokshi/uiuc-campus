import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { short, type Atlas } from '../../../packs/story/atlas.ts';
import { segDist } from '../../../packs/story/rules.ts';
import { kit } from '../../../plan.ts';
import type { Scene } from '../contract.ts';
import { WAYS, type Way } from './ways.ts';

export interface Spot {
  way: Way;
  place: string;
  at: XZ;
  runner?: boolean;
}

export interface Ground {
  from: XZ; meet: XZ; spots: Spot[];
  ahead?: XZ;
}

const KINDS = /academic|university|library|dorm|residen|athlet|venue|civic|college|museum/;
const DULL = /annex|garage|parking|church|ministr|vivarium|chiller|public safety|fratern|soror/i;
const FOOD = /burrito|fast|sandwich|chicken|asian|noodles|mediterranean|dessert|restaurant/;

const tidy = (n: string) => short(n).replace(/ Laboratory$/, ' Lab').replace(/ Gymnasium$/, ' Gym').replace(/ Engineering Quad$/, ' Quad');
const off = (p: XZ, yaw: number, r: number): XZ => [p[0] - Math.sin(yaw) * r, p[1] - Math.cos(yaw) * r];

function free(A: Atlas, p: XZ, margin = 1.5) {
  const S = A.sites;
  return S.inBounds(p, 5) && !S.blocked(p, margin) && !S.onRoadway(p);
}

function meetFor({ A, base, leg }: Pick<Scene, 'A' | 'base' | 'leg'>): XZ {
  const curb = leg.from.curb;
  if (dist(base.host, curb) < 22) return base.host;
  return A.beside(curb, 3, kit.yawTo(leg.from.center, curb));
}

interface Named { name: string; at: XZ; kind: string }

function edgeOf(A: Atlas, name: string, p: XZ): XZ | null {
  const ring = (A.sites.data.areas ?? []).find((a) => a.name && a.name.toLowerCase() === name.toLowerCase())?.polygon[0];
  if (!ring?.length) return null;
  const c: XZ = [ring.reduce((t, q) => t + q[0], 0) / ring.length, ring.reduce((t, q) => t + q[1], 0) / ring.length];
  const all = ring.map((q) => [5, 9, 14].map((r) => off(q, kit.yawTo(q, c), r)).find((e) => free(A, e, 2))).filter((e): e is XZ => !!e);
  return all.sort((m, n) => dist(m, p) - dist(n, p))[0] ?? null;
}

function namesNear(A: Atlas, p: XZ, r: number): Named[] {
  const S = A.sites, out: Named[] = [];
  for (const s of S.shops) if (dist(s.at, p) < r) out.push({ name: s.business.name, at: s.at, kind: `shop:${s.kind}` });
  for (const l of S.landmarks) if (dist(l.at, p) < r + 40) out.push({ name: l.name, at: (l.grounds && /quad/i.test(l.name) && edgeOf(A, l.name, p)) || l.at, kind: 'sight' });
  for (const b of S.geo.buildingsNear(p[0], p[1], r)) {
    if (!b.name || DULL.test(b.name) || !KINDS.test(b.kind ?? '')) continue;
    const s = S.building(b, 6, p);
    if (s && dist(s.at, p) < r) out.push({ name: b.name, at: s.at, kind: 'building' });
  }
  return out;
}

const suits = (w: Way, n: Named) => {
  const shop = n.kind.startsWith('shop:') ? n.kind.slice(5) : '';
  if (w.id === 'coffee') return shop === 'coffee' || shop === 'tea';
  if (w.id === 'burrito') return !!shop && FOOD.test(shop);
  return !shop;
};

function clear(A: Atlas, p: XZ): XZ | null {
  if (free(A, p, 2)) return p;
  for (const r of [3, 6, 9]) for (let i = 0; i < 8; i++) { const q = off(p, (i / 8) * Math.PI * 2, r); if (free(A, q, 2) && A.open(p, q)) return q; }
  return null;
}

const cache = new WeakMap<Atlas, Map<string, Ground>>();

export function groundFor(scene: Pick<Scene, 'A' | 'base' | 'leg'>): Ground {
  const { A } = scene, from = scene.base.host, meet = meetFor(scene), key = [from, meet].flat().map(Math.round).join();
  let mine = cache.get(A);
  if (!mine) cache.set(A, (mine = new Map()));
  const had = mine.get(key);
  if (had) return had;

  const trip = dist(from, meet) > 1 ? A.walk(from, meet) : null, len = trip?.length ?? 0, long = len > 60;
  const mid = trip ? trip.sample(len / 2).at : from;
  const names = namesNear(A, mid, 100 + len / 2).filter((n) => n.name !== scene.base.site.name);
  const used = new Set<string>(), spots: Spot[] = [];
  const apart = (p: XZ) => spots.every((s) => dist(s.at, p) > 15);
  const extra = (p: XZ) => dist(from, p) + dist(p, meet) - dist(from, meet);
  const budget = (w: Way) => (long ? 40 : w.far * 2);
  const onward = (w: Way) => (w.id === 'coffee' ? 35 : w.id === 'jog' ? 30 : 18);

  const fit = (w: Way, to: XZ, slack: number): XZ | null => {
    const anchor = trip ? trip.sample(Math.min(len - onward(w), Math.max(Math.min(25, len / 2), trip.project(to).s))).at : from;
    const d = dist(anchor, to), yaw = kit.yawTo(anchor, to);
    const most = long ? budget(w) / 2 + slack : w.far + slack * 0.6;
    for (const k of [1, 0.8, 0.6]) {
      const r = Math.min(Math.max(0, d - 4), most) * k;
      if (d - r > (slack ? 60 : 40)) break;
      const p = clear(A, off(anchor, yaw, r));
      if (!p || dist(p, from) < (long ? 20 : w.near * 0.8) || dist(p, meet) < onward(w) * 0.7) continue;
      const walk = A.walk(from, p).length + A.walk(p, meet).length;
      if (walk > Math.max(len, dist(from, meet)) + budget(w) + slack * 2 + 20 || walk > (dist(from, p) + dist(p, meet)) * 1.8 + 40) continue;
      return p;
    }
    return null;
  };
  const put = (w: Way, place: string, at: XZ, name?: string) => {
    if (name) used.add(name);
    spots.push({ way: w, place, at });
  };
  const tryNamed = (w: Way, n: Named, label: string) => {
    if (used.has(n.name) || extra(n.at) > budget(w) + (label ? 160 : 80)) return false;
    if (w.id === 'coffee' && trip && long && dist(n.at, meet) < 40) {
      const p = [0.5, 0.45, 0.55, 0.4].map((k) => clear(A, trip.sample(len * k).at)).find((q) => q && apart(q));
      if (p) { put(w, label || tidy(n.name), p, n.name); spots[spots.length - 1].runner = true; return true; }
    }
    const p = fit(w, n.at, label ? 25 : 0);
    if (!p || !apart(p)) return false;
    put(w, label || tidy(n.name), p, n.name);
    return true;
  };

  for (const w of WAYS) {
    search: for (const [re, label] of w.places) {
      for (const n of names.filter((q) => re.test(q.name) && suits(w, q)).sort((a, b) => extra(a.at) - extra(b.at))) if (tryNamed(w, n, label)) break search;
    }
  }
  WAYS.forEach((w, i) => {
    if (spots.some((s) => s.way === w)) return;
    const fits = names.filter((n) => (suits(w, n) || n.kind === 'building') && dist(n.at, from) > 25)
      .sort((m, n) => (suits(w, m) ? 0 : 60) + extra(m.at) - ((suits(w, n) ? 0 : 60) + extra(n.at)));
    if (fits.slice(0, 5).some((n) => tryNamed(w, n, ''))) return;
    const anchor = trip && long ? trip.sample(len * (0.25 + 0.1 * i)).at : from;
    let best: XZ | null = null, score = -Infinity;
    for (const r of long ? [18, 12, 26, 6] : [40, 32, 48, 24]) for (let k = 0; k < 16; k++) {
      const p = off(anchor, (k / 16) * Math.PI * 2, r);
      if (!free(A, p, 2) || !A.open(anchor, p)) continue;
      const v = Math.min(50, ...spots.map((s) => dist(s.at, p))) - r * 0.1 - (long ? extra(p) * 0.5 : 0);
      if (v > score) { score = v; best = p; }
    }
    best ??= A.sites.nearby(anchor, 15, 35, i * 1.3);
    const street = A.sites.streetAt(best);
    put(w, street && !spots.some((s) => s.place.includes(tidy(street))) ? `${w.anywhere} on ${tidy(street)}` : w.anywhere, best);
  });
  const g: Ground = { from, meet, spots: WAYS.map((w) => spots.find((s) => s.way === w)!), ahead: trip && long ? trip.sample(30).at : undefined };
  mine.set(key, g);
  return g;
}

export function gatesFor(A: Atlas, from: XZ, spots: readonly Spot[], start?: XZ, onward?: XZ): XZ[] {
  const bearing = spots.map((s) => { const w = A.walk(from, s.at); return kit.yawTo(from, w.sample(Math.min(w.length, 30)).at); });
  let base = Math.atan2(bearing.reduce((t, b) => t + Math.sin(b), 0), bearing.reduce((t, b) => t + Math.cos(b), 0));
  if (onward) base = kit.yawTo(from, onward);
  else if (start && dist(start, from) > 2) { const ahead = kit.yawTo(start, from); base = Math.atan2(Math.sin(base) + Math.sin(ahead) * 1.5, Math.cos(base) + Math.cos(ahead) * 1.5); }
  const rel = (b: number) => Math.atan2(Math.sin(b - base), Math.cos(b - base));
  const order = spots.map((_, i) => i).sort((a, b) => rel(bearing[a]) - rel(bearing[b]));
  const cands: { p: XZ; a: number; r: number }[] = [];
  for (const r of onward ? [12, 16, 20, 24, 9] : [12, 10, 15, 8]) for (let k = 0; k < 48; k++) {
    const a = base + (k / 48) * Math.PI * 2, p = off(from, a, r);
    if (free(A, p, 1.8) && A.open(from, p)) cands.push({ p, a: rel(a), r });
  }
  const out: XZ[] = [], n = spots.length;
  order.forEach((i, j) => {
    const want = (j - (n - 1) / 2) * (onward ? 0.6 : 0.85);
    let best: XZ | null = null, low = Infinity;
    for (const c of cands) {
      if (out.some((q) => q && dist(q, c.p) < 8) || (start && dist(start, c.p) < 7)) continue;
      const v = Math.abs(rel(base + c.a - want)) * 10 + Math.abs(c.r - 12) * (onward ? 0.3 : 0.5) + (onward && Math.abs(c.a) > 1.4 ? 20 : 0)
        + (out.some((q) => q && Math.min(segDist(q, from, c.p), segDist(c.p, from, q)) < 5) ? 30 : 0);
      if (v < low) { low = v; best = c.p; }
    }
    out[i] = best ?? A.sites.nearby(from, 10, 18, base + want);
  });
  return out;
}
