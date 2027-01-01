import type { Area, Building, XZ } from '../../../../core/data.ts';
import { centroid, inPolygon, isDrivable, ringArea } from '../../../../core/geo.ts';
import { anyOf } from '../../fire-scout/quick.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { gist, sentences, type Almanac, type Lore } from '../../lore.ts';
import type { Activity } from '../../plan.ts';
import { isWalkable, type Site, type Sites } from '../../sites.ts';
import { AUTHORED } from './riddles.ts';
import { along, bearing, compassWord, gap, nearestOnRing, shuffle } from './rules.ts';

export interface Quiz { q: string; right: string; wrong: [string, string] }
export interface Fact { text: string; lore?: string; riddle?: string; hint?: string; quiz?: Quiz; seen?: boolean; hours?: [number, number] }
export interface Sight { key: string; name: string; at: XZ; site: Site; facts: Fact[]; building?: Building; ring?: XZ[] }

const DULL = /annex|connector|pavilion$|\bwing\b|#|,|\d|gatehouse|nuclear|radiation|safety|services|admin|records|research house/i;
const PUBLIC = /^(academic|university|college|library|dining|arena|museum|cultur)/;
const LIGHT = /Places|History|Traditions|sport|Sounds|Events/;
const SKIP = /police|died|lost in the|grave|ghost|kidn|murder|death|injur|cancer|hospital|bar\b|bars\b|beer|Theft|theft|tornado|closures|insecurity|fire|church|jewish|muslim|christian/i;

export function known(b: Building, field: string) {
  const p = b.provenance;
  if (!p) return false;
  if (p.status === 'verified' || p.status === 'fixture') return true;
  if (p.overridden?.some((k) => k === field || k.startsWith(`${field}.`))) return true;
  return Array.isArray(p.inferred) && p.inferred.length > 0 && !p.inferred.includes(field);
}
export const yearOf = (b: Building) => (b.yearBuilt && b.yearBuilt > 1800 && known(b, 'yearBuilt') ? b.yearBuilt : undefined);
const STYLES: Record<string, string> = { georgian_revival: 'Georgian Revival', neoclassical: 'neoclassical', gothic_revival: 'Gothic Revival', tudor_revival: 'Tudor Revival', romanesque_revival: 'Romanesque Revival', beaux_arts: 'Beaux-Arts', brutalist: 'Brutalist', modernist: 'mid-century modernist', colonial_revival: 'Colonial Revival', second_empire: 'Second Empire', art_deco: 'Art Deco', italianate: 'Italianate' };
export const styleOf = (b: Building) => (b.style && known(b, 'style') ? STYLES[b.style] : undefined);

export const tidy = (name: string) => name.replace(/^University of Illinois /, '').replace('McFarland Memorial Bell Tower', 'McFarland Bell Tower');

export const the = (n: string) => (!/^the /i.test(n) && /(Building|Center|Centre|Observatory|Library|Quad|Quadrangle|Plots|Plaza|Museum|Institute|Union|Armory|Arena|Facility|Stadium|Tower|Grove|Garden)$|^Armory$|Center for |Institute (of|for) /.test(n) ? `the ${n}` : n);

export function yearQuiz(name: string, y: number, rng: () => number): Quiz {
  const offs = shuffle([-60, -35, -20, 25, 40, 55].filter((o) => y + o < 2024), rng);
  return { q: `When was ${name} built?`, right: String(y), wrong: [String(y + offs[0]), String(y + offs[1])] };
}

export class Gazetteer {
  readonly sites: Sites;
  readonly big: boolean;
  readonly lore?: Almanac;
  readonly taken: XZ[];
  private cache?: Sight[];
  private greens: (p: XZ) => boolean;
  private off: (p: XZ) => boolean;

  constructor(sites: Sites, big: boolean, lore: Almanac | undefined, existing: readonly Activity[]) {
    this.sites = sites; this.big = big; this.lore = lore;
    this.taken = existing.filter((a) => !a.themed && a.kind !== 'intro').map((a) => a.at);
    const areas = (sites.data.areas ?? []).filter((a) => a.polygon?.[0]?.length > 2);
    this.greens = anyOf(areas.filter((a) => /^(grass|park|wood)$/.test(a.kind) && !UNSUITABLE.test(a.name ?? '')).map((a: Area) => a.polygon));
    this.off = anyOf(areas.filter((a) => /^(parking|garden|pitch|track|field)$/.test(a.kind)).map((a) => a.polygon));
  }

  free(p: XZ, m = 1.5) { return !this.sites.blocked(p, m) && !this.sites.onRoadway(p); }
  walkable(a: XZ, b: XZ) { return this.sites.clearLine(a, b) && !this.sites.fenced(a, b); }
  lawn(p: XZ) { return this.greens(p); }
  awkward(p: XZ) { return this.off(p); }
  reachable(p: XZ) {
    if (this.sites.graph('walk').empty) return true;
    const h = this.sites.geo.nearestRoad(p[0], p[1], 60, isWalkable);
    return !!h && this.walkable(p, [h.x, h.z]);
  }
  spot(p: XZ, r = 12, m = 1.5): XZ | null {
    for (let i = 0; i < 40; i++) {
      const q = i ? along(p, i * 137.5, r * Math.sqrt(i / 40)) : p;
      if (this.free(q, m)) return q;
    }
    return null;
  }
  marker(p: XZ): XZ {
    const base = this.sites.outsideVista(p), doors = this.sites.geo.buildingsNear(base[0], base[1], 110).flatMap((b) => this.sites.entrances(b).map((e) => e.at));
    let best = base;
    const shops = this.sites.shops.filter((s) => gap(s.at, base) < 110).map((s) => s.at);
    find: for (const strict of [true, false]) for (let i = 0; i < 200; i++) {
      const q = i ? along(base, i * 137.5, 4 + i * 0.45) : base;
      if (this.taken.some((t) => gap(t, q) < 22) || this.sites.inVista(q)) continue;
      if (strict && (doors.some((d) => gap(d, q) < 7) || shops.some((s) => gap(s, q) < 8) || this.awkward(q))) continue;
      if (this.free(q, 2) && this.reachable(q)) { best = q; break find; }
    }
    this.taken.push(best);
    return best;
  }
  anchor(re: RegExp, fallback: XZ): XZ { return this.sites.landmarks.find((l) => l.known && re.test(l.name))?.at ?? fallback; }

  private beside(s: Site): XZ {
    const ground = this.raised(s);
    const q = this.outside(ground);
    return this.sites.drops.in(q, 1) ? this.sites.open(q) : q;
  }
  private raised(s: Site): Site {
    return this.sites.drops.in(s.at, 1) ? { ...s, at: this.sites.open(s.at) } : s;
  }
  private outside(s: Site): XZ {
    const b = s.buildingId ? this.sites.geo.buildings.get(s.buildingId) : undefined;
    if (!b && gap(s.at, s.center) > 5 && this.sites.drops.in(s.center)) return s.at;
    if (!b) return (s.grounds || gap(s.at, s.center) > 5 ? this.spot(s.at, 8) : this.spot(along(s.center, bearing(s.center, s.at), 6), 8)) ?? s.at;
    const doors = this.sites.entrances(b).map((e) => e.at);
    for (let i = 0; i < 30; i++) {
      const q = i ? along(s.at, i * 137.5, 2 + i * 0.4) : s.at;
      if (this.free(q, 1.5) && doors.every((d) => gap(d, q) > 6) && this.walkable(q, s.at)) return q;
    }
    return s.at;
  }

   
  get sights(): Sight[] {
    if (this.cache) return this.cache;
    const out: Sight[] = [], { sites } = this;
    const add = (site: Site, fact?: Fact) => {
      let g = out.find((o) => (site.buildingId && o.site.buildingId === site.buildingId) || o.key === site.id || (o.name === tidy(site.name)));
      if (!g) {
        const b = site.buildingId ? sites.geo.buildings.get(site.buildingId) : undefined;
        g = { key: site.id, name: tidy(site.name), at: this.beside(site), site: this.raised(site), facts: [], building: b, ring: b?.polygon[0] };
        out.push(g);
      }
      if (fact && !g.facts.some((f) => f.text === fact.text || (f.lore && f.lore === fact.lore))) g.facts.push(fact);
      return g;
    };
    const marks = sites.landmarks.filter((l) => l.known || !/residence|apartment/i.test(l.name));
    for (const l of marks) add(l);
    const byId = new Map<string, Lore>((this.lore?.placed ?? []).map((l) => [l.id, l]));
    for (const a of AUTHORED) {
      const l = byId.get(a.id);
      if (!l?.site || !a.needs.test(l.text)) continue;
      let site = l.site;
      if (a.near) {
        const p = (sites.data.props ?? []).find((q) => q.name && a.near!.test(q.name) && gap(q.at, site.center) < 400);
        if (!p) continue;
        const at = this.spot(along(p.at, bearing(p.at, site.center), 5), 6);
        if (!at) continue;
        site = { id: p.id, name: p.name!, at, center: p.at, size: 4 };
      }
      const name = site.buildingId ? sites.geo.buildings.get(site.buildingId)?.name : undefined;
      add(name && site.name.includes(',') ? { ...site, name } : site, { text: l.text, lore: l.id, riddle: a.riddle, hint: a.hint, seen: a.seen, hours: l.hours, quiz: a.quiz && { q: a.quiz[0], right: a.quiz[1], wrong: [a.quiz[2], a.quiz[3]] } });
    }
    for (const g of out) {
      for (const l of this.lore?.about(g.site) ?? []) if (!l.shop && LIGHT.test(l.group) && !SKIP.test(`${l.name} ${l.text}`)) add(g.site, { text: l.text, lore: l.id, hours: l.hours });
      if (!g.facts.length && g.site.fact && !SKIP.test(g.site.fact)) add(g.site, { text: g.site.fact });
    }
    return (this.cache = out);
  }

  halls(p: XZ, r: number): Sight[] {
    const out: Sight[] = [];
    const list = this.sites.geo.buildingsNear(p[0], p[1], r).filter((b) => b.name && PUBLIC.test(b.kind) && !DULL.test(b.name) && !UNSUITABLE.test(b.name) && !SOLEMN.test(b.name) && Math.abs(ringArea(b.polygon[0])) > 250)
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const b of list) {
      if (b.kind === 'underground' || (b as { underground?: unknown }).underground) continue;
      const have = this.sights.find((g) => g.site.buildingId === b.id);
      if (have) { if (!out.includes(have)) out.push(have); continue; }
      const site = this.sites.building(b, 9);
      if (!site || gap(site.at, p) > r || out.some((o) => o.name === tidy(site.name))) continue;
      out.push({ key: b.id, name: tidy(site.name), at: this.beside(site), site: this.raised(site), facts: [], building: b, ring: b.polygon[0] });
    }
    return out;
  }

  quizFor(g: Sight, rng: () => number, used?: Set<string>): Fact {
    const ready = g.facts.filter((f) => f.quiz && !used?.has(f.quiz.q));
    if (ready.length) { const f = ready[Math.floor(rng() * ready.length)]; used?.add(f.quiz!.q); return f; }
    const b = g.building, y = b && yearOf(b);
    if (y) return { text: `${g.name} was built in ${y}.`, quiz: yearQuiz(g.name, y, rng) };
    const other = this.sights.filter((o) => o !== g && gap(o.site.center, g.site.center) > 60).sort((m, n) => gap(m.site.center, g.site.center) - gap(n.site.center, g.site.center))[0];
    if (other) {
      const w = compassWord(bearing(g.site.center, other.site.center)), opp = compassWord(bearing(other.site.center, g.site.center)), side = compassWord(bearing(g.site.center, other.site.center) + 90);
      return { ...(g.facts[0] ?? {}), text: `${g.facts[0] ? `${gist(g.facts[0].text)} ` : ''}${other.name} lies to the ${w} of ${g.name}.`, quiz: { q: `Which way is ${other.name} from here?`, right: `To the ${w}`, wrong: [`To the ${opp}`, `To the ${side}`] } };
    }
    return { text: `This is ${g.name}.` };
  }

  about(g: Sight) { return g.facts[0] ? gist(g.facts[0].text) : `This is ${g.name}.`; }
}

export function cluesAmong(set: Sight[], rng: () => number): Map<Sight, Fact> {
  const out = new Map<Sight, Fact>(), used = new Set<string>();
  const blds = set.filter((g) => g.building);
  const once = (g: Sight, kind: string, f: Fact) => { if (!out.has(g) && !used.has(kind)) { out.set(g, f); used.add(kind); } };
  for (const g of set) { const r = g.facts.filter((f) => f.riddle); if (r.length) out.set(g, r[Math.floor(rng() * r.length)]); }
  if (blds.length < 3) return out;
  const c: XZ = [blds.reduce((s, g) => s + g.site.center[0], 0) / blds.length, blds.reduce((s, g) => s + g.site.center[1], 0) / blds.length];
  const top = (f: (b: Building, g: Sight) => number | undefined, margin: number) => {
    const v = blds.map((g) => ({ g, v: f(g.building!, g) }));
    if (v.some((x) => x.v === undefined)) return undefined;
    const s = (v as { g: Sight; v: number }[]).sort((a, b) => b.v - a.v);
    return s[0].v - s[1].v >= margin ? s[0] : undefined;
  };
  const looks = (g: Sight) => `Of the marked buildings, look ${compassWord(bearing(c, g.site.center))} of their middle.`;
  const make = (x: { g: Sight } | undefined, kind: string, riddle: string, text: (g: Sight) => string) => x && once(x.g, kind, { riddle, text: text(x.g), hint: looks(x.g) });
  const old = top((b) => { const y = yearOf(b); return y && -y; }, 3);
  make(old, 'age', 'Find the oldest of the marked buildings.', (g) => `${g.name} dates to ${-old!.v}, earlier than any other on the list.`);
  make(top((b) => (known(b, 'levels') ? b.levels : undefined), 1), 'tall', 'Find the marked building with the most floors.', (g) => `${g.name} has ${g.building!.levels} floors, more than any other on the list.`);
  for (const [mat, word] of [[/glass/, 'walls of glass'], [/concrete/, 'walls of bare concrete'], [/sandstone|limestone|^stone/, 'walls of stone']] as const) {
    const m = blds.filter((g) => mat.test(g.building!.facade?.material ?? ''));
    if (m.length === 1 && known(m[0].building!, 'facade')) make({ g: m[0] }, 'walls', `Find the only marked building with ${word}.`, (g) => `${g.name} is the one with ${word}.`);
  }
  const domes = blds.filter((g) => /dome|mansard|round/.test(g.building!.roof?.shape ?? ''));
  for (const shape of ['dome', 'mansard', 'round']) {
    const m = domes.filter((g) => g.building!.roof.shape === shape);
    const word = shape === 'dome' ? 'a domed roof' : shape === 'mansard' ? 'a steep mansard roof' : 'a rounded, barrel-shaped roof';
    if (m.length === 1 && known(m[0].building!, 'roof')) make({ g: m[0] }, 'roof', `Find the only marked building with ${word}.`, (g) => `${g.name} carries ${word}.`);
  }
  const ext: [string, [number, number], string][] = [['north', [0, -1], 'farthest north'], ['south', [0, 1], 'farthest south'], ['east', [1, 0], 'where the sun rises, farthest east'], ['west', [-1, 0], 'toward the sunset, farthest west']];
  for (const [k, [x, z], w] of shuffle(ext, rng)) make(top((_b, g) => g.site.center[0] * x + g.site.center[1] * z, 25), k, `Find the marked building that stands ${w}.`, (g) => `${g.name} is the one farthest ${k}.`);
  make(top((b) => Math.abs(ringArea(b.polygon[0])) / 1000, 0.4), 'wide', 'Find the marked building that covers the most ground.', (g) => `${g.name} has the largest footprint on the list.`);
  return out;
}

export function describeSpot(sites: Sites, p: XZ): string | undefined {
  let best: { b: Building; d: number; e: XZ } | undefined;
  for (const b of sites.geo.buildingsNear(p[0], p[1], 45)) {
    if (!b.name || /^(underground|canopy|skybridge|utility|parking)$/.test(b.kind) || DULL.test(b.name) || UNSUITABLE.test(b.name) || (b as { underground?: unknown }).underground || /house|residential|commercial|religious/.test(b.kind) && b.height < 12) continue;
    const e = nearestOnRing(b.polygon[0], p);
    if (e.d > 40 || (best && e.d > best.d)) continue;
    const mid: XZ = [(p[0] + e.at[0] * 3) / 4, (p[1] + e.at[1] * 3) / 4];
    if (sites.clearLine(p, mid)) best = { b, d: e.d, e: e.at };
  }
  if (best) {
    const c = centroid(best.b.polygon[0]), deg = bearing(c, p);
    const corner = Math.abs(((deg % 90) + 90) % 90 - 45) < 12;
    return corner ? `Off the ${compassWord(deg)} corner of ${the(tidy(best.b.name!))}` : `On the ${compassWord(Math.round(deg / 90) * 90)} side of ${the(tidy(best.b.name!))}`;
  }
  const a = (sites.data.areas ?? []).find((q) => q.name && /^(park|grass|wood|plaza)$/.test(q.kind) && !UNSUITABLE.test(q.name) && q.polygon?.[0] && inPolygon(q.polygon, p[0], p[1]));
  if (a) return `In ${the(tidy(a.name!))}`;
  const r = sites.geo.nearestRoad(p[0], p[1], 50, (q) => !!q.name && isDrivable(q) && q.kind !== 'service');
  return r ? `Just ${compassWord(bearing([r.x, r.z], p))} of ${r.road.name}` : undefined;
}

export const brief = (t: string) => { const g = gist(t); return g.length > 230 ? sentences(g)[0] : g; };
