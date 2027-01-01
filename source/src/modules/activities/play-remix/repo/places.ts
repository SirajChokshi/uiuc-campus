import type { Building, XZ } from '../../../../core/data.ts';
import { FOOD } from '../../goods.ts';
import { dist } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import { kit } from '../../plan.ts';
import { isCarRoad, type Site, type Sites } from '../../sites.ts';
import type { Atlas, Place, PlaceAsk, Rng, Setting } from './contract.ts';

const ODD = /hospital|clinic|police|sheriff|funeral|church|chapel|cemeter|preschool|daycare|child|jail|court ?house|safe house|shelter|counsel|crisis|rehab|therap|animal|veterin|dairy|beef|swine|poultry|horse|farm|barn|nuclear|radiation|reactor|fire service|connector|trailer|annex|storage|garage|parking|auto|motor|tire|u-haul|dispensar|cannabis|smoke|vape|liquor|tobacco|tattoo|pawn|bank|credit union|atm\b|ymca|hillel|newman|chabad|ministry|ministr|temple|mosque|synagogue|islamic|jewish|christian|catholic|lutheran|wesley|mckinley|interfaith|native american|american indian|indigenous|cultural|la casa|bruce d|women|lgbt|gender|veteran|disabilit|asian american|african american|latina|wildlife|koinonia|academy|wolfe school|growth chamber|usda|agronomy|pest management|pollinatarium|food service|development building|food truck|foundation|channing|st\.? john|saint|st\.? mary|parish|congregation|fellowship|bahai|hindu|buddh|sikh|bell tower|observatory|japan house|morrow plots|round barns|alma mater|red grange|fountain|[\d/]\s*[NSEW]?\s*$|#/i;
const GREEK = /fraternity|sorority|\b(alpha|beta|gamma|delta|epsilon|zeta|theta|iota|kappa|lambda|sigma|omega|psi|phi|chi|tau)\b/i;
const KINDS = /dorm|residen|apartment|academic|university|college|library|stadium|arena|athlet|commercial|retail|office|dining|cultur|venue|civic|mixed/;

export function settingOf(name: string, kind = ''): Setting {
  if (/library/i.test(name) || kind === 'library') return 'library';
  if (kind === 'dining' || /dining/i.test(name)) return 'food';
  if (/dorm|residen|apartment|house/.test(kind)) {
    if (GREEK.test(name) && !/^delta apartments/i.test(name)) return 'greek';
    return kind === 'dorm' || /residence hall/i.test(name) ? 'dorm' : 'home';
  }
  if (/stadium|arena|athlet/.test(kind) || /stadium|arena|gym|recreation|field house|^armory$|state farm center|huff hall|fitness|illinois field|basketball|football|golf|track and/i.test(name)) return 'sport';
  if (/museum|theat|performing|\bart\b|arts|music|dance|krannert|foellinger|auditorium|design|studio|gallery|lincoln hall/i.test(name)) return 'arts';
  if (/lab|engineer|science|research|institute|comput|chem|physic|siebel|beckman|everitt|talbot|loomis|materials|coordinated|astronomy/i.test(name)) return 'lab';
  if (/academic|university|college/.test(kind)) return 'class';
  if (/office/.test(kind)) return 'office';
  return 'shop';
}

interface Cand { name: string; setting: Setting; at: XZ; known: boolean; site(): Site | null; place?: Place | null }

const tidy = (n: string) => n.replace(/\s*\(.*\)\s*$/, '').trim();

class Book {
  cands: Cand[] = [];
  sites: Sites;
  constructor(sites: Sites) {
    this.sites = sites;
    const seen = new Set<string>();
    const add = (name: string, setting: Setting, at: XZ, known: boolean, site: () => Site | null) => {
      const n = tidy(name), k = n.toLowerCase();
      if (!n || n.length < 4 || n.length > 44 || seen.has(k) || ODD.test(n) || SOLEMN.test(n) || !sites.inBounds(at, 40)) return;
      if (!known && UNSUITABLE.test(n)) return;
      seen.add(k);
      this.cands.push({ name: n, setting, at, known, site });
    };
    for (const l of sites.landmarks) {
      const b = l.buildingId ? sites.geo.buildings.get(l.buildingId) : undefined;
      add(l.name, l.grounds && !/field/i.test(l.name) ? 'green' : settingOf(l.name, b?.kind ?? 'academic'), l.at, true, () => l);
    }
    for (const s of sites.shops) {
      const k = s.kind as string;
      if (/clinic|pharmacy|bar|salon/.test(k)) continue;
      const setting: Setting = /coffee|tea|bakery|dessert/.test(k) ? 'cafe' : FOOD.has(s.kind) || k === 'dining' ? 'food' : k === 'gym' ? 'sport' : 'shop';
      add(s.business.name, setting, s.at, false, () => sites.shopSite(s));
    }
    for (const b of sites.buildings as Building[]) {
      if (!b.name || !KINDS.test(b.kind ?? '') || !b.polygon?.[0]?.length) continue;
      if (/commercial|retail|mixed/.test(b.kind) && sites.shops.length > 50) continue;
      add(b.name, settingOf(b.name, b.kind), b.polygon[0][0], false, () => sites.building(b));
    }
  }
  place(c: Cand): Place | null {
    if (c.place !== undefined) return c.place;
    const s = c.site(), k = s && this.sites.curb(s.at, 130);
    c.place = s && k && this.sites.inBounds(k.lane, 30)
      ? { name: c.name, setting: c.setting, at: s.at, lane: k.lane, center: k.center, curb: k.curb, yaw: k.yaw, street: k.street, oneway: k.oneway, known: c.known }
      : null;
    return c.place;
  }
}

const books = new WeakMap<Sites, Book>();
const reaches = new WeakMap<Lot, (p: XZ) => number>();

export function atlasFor(sites: Sites, lot: Lot, rough = false): Atlas {
  let book = books.get(sites);
  if (!book) books.set(sites, (book = new Book(sites)));
  const B = book, b = sites.data.manifest.bounds, area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
  const big = area > 4e6, scale = big ? 1 : 0.6;
  const reach = () => {
    let r = reaches.get(lot);
    if (!r) reaches.set(lot, (r = sites.graph('legal').reachFrom(lot.at, 5000)));
    return r;
  };
  const fits = (p: Place | null): p is Place => !!p && dist(p.lane, lot.at) > (big ? 180 : 110) && (rough || reach()(p.lane) < 4500);

  const choose = (pool: Cand[], like: readonly Setting[] | undefined, rng: Rng, ok: (p: Place) => boolean, tries = 14, lean?: (c: Cand) => number): Place | null => {
    const rank = (c: Cand) => { const i = like ? like.indexOf(c.setting) : -1; return (i < 0 ? 0 : 1.6 - i * 0.25) + (c.known ? 0.5 : 0) + (c.setting === 'office' ? -0.8 : 0) + (lean?.(c) ?? 0) + rng() * 1.4; };
    const order = pool.map((c) => ({ c, r: rank(c) })).sort((x, y) => y.r - x.r);
    let n = 0;
    for (const { c } of order) {
      if (++n > tries) break;
      const p = B.place(c);
      if (fits(p) && ok(p)) return p;
    }
    return null;
  };

  const roadside = (from: XZ, lo: number, hi: number, rng: Rng, ok: (p: Place) => boolean): Place | null => {
    const a0 = rng() * 6.28;
    for (let i = 0; i < 16; i++) {
      const a = a0 + i * 2.4, d = lo + (hi - lo) * ((i * 0.37) % 1), q: XZ = [from[0] + Math.cos(a) * d, from[1] + Math.sin(a) * d];
      if (!sites.inBounds(q, 30) || !sites.geo.nearestRoad(q[0], q[1], 80, isCarRoad)) continue;
      const k = sites.curb(q, 100);
      if (!k) continue;
      const p: Place = { name: k.street || 'the corner', setting: 'home', at: k.curb, lane: k.lane, center: k.center, curb: k.curb, yaw: k.yaw, street: k.street, oneway: k.oneway, known: false };
      if (fits(p) && ok(p)) return p;
    }
    return null;
  };

  return {
    sites, big, scale,
    find(ask: PlaceAsk, rng) {
      const gap = (ask.gap ?? 120) * scale, lo = ask.near * scale, hi = ask.far * scale;
      const clear = (q: XZ) => (ask.avoid ?? []).every((a) => dist(a, q) >= gap);
      const ok = (p: Place) => clear(p.lane) && dist(p.lane, ask.from) >= lo * 0.6 && (!ask.ok || ask.ok(p));
      const walk = big && ask.far <= 200, lean = walk ? (c: Cand) => (-0.6 * (dist(c.at, ask.from) - lo)) / (hi - lo || 1) : undefined;
      for (const [l, h] of [[lo, hi], [lo * 0.7, hi * 1.6]]) {
        let pool = B.cands.filter((c) => { const d = dist(c.at, ask.from); return d >= l && d <= h + 60 && clear(c.at); });
        if (ask.strict && ask.like) pool = pool.filter((c) => ask.like!.includes(c.setting));
        const p = choose(pool, ask.like, rng, walk ? (q) => dist(q.lane, ask.from) <= h + 40 && ok(q) : ok, 14, lean);
        if (p) return p;
      }
      return ask.strict ? null : roadside(ask.from, lo, hi, rng, ok);
    },
    detour(a, z, rng, o = {}) {
      const D = dist(a, z), lo = (o.lo ?? 80) * scale, hi = (o.hi ?? 320) * scale, [t0, t1] = o.along ?? [0.2, 0.75];
      const good = (q: XZ) => {
        const da = dist(a, q), dz = dist(q, z), extra = da + dz - D, t = da / (da + dz || 1);
        return extra >= lo && extra <= hi && t >= t0 && t <= t1 && (o.avoid ?? []).every((v) => dist(v, q) > 120 * scale);
      };
      const pool = B.cands.filter((c) => good(c.at));
      return choose(pool, o.like, rng, (p) => good(p.lane)) ?? (big ? null : roadside([(a[0] + z[0]) / 2, (a[1] + z[1]) / 2], 60, 260, rng, (p) => good(p.lane)));
    },
    nameNear(p) {
      let best: Cand | undefined, low = 160;
      for (const c of B.cands) { const d = dist(c.at, p) - (c.known ? 50 : 0); if (d < low) { low = d; best = c; } }
      return best?.name ?? sites.streetAt(p) ?? 'the next block';
    },
    drive: (a, z) => kit.along(sites, 'legal', a, z, rough),
  };
}
