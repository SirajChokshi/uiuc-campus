import type { Building, XZ } from '../../../../core/data.ts';
import { centroid } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import { wayBetween, doublesBack } from '../../play-popin/onward.ts';
import type { Setting } from './api.ts';

interface Spot { name: string; at: XZ; setting: Setting; famed: boolean; stop?: Stop | null }

const SHUN = /cemeter|graveyard|burial|infant|yingying|child|daycare|preschool|nursery|elementary|middle school|funeral|hospice|cancer|counsel|crisis|church|chapel|newman|hillel|chabad|temple|mosque|police|jail|court ?house|garage|parking|annex|storage|utility|connector|pavilion|library facility|administration|liquor|tobacco|vape|smoke|cannabis|dispensary|meat|pantry|former |kiln|circle k|\bFSI\b|#|^\d/i;
const GREEK = /fraternity|sorority|\b(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|omega|psi|phi|chi|tau)\b/i;
const FAME: [RegExp, Setting][] = [
  [/music/i, 'arts'], [/library|archives/i, 'library'], [/krannert|foellinger|museum|design|lincoln hall/i, 'arts'],
  [/stadium|state farm|armory|field|huff|recreation/i, 'sports'], [/quad/i, 'green'], [/beckman|siebel|engineering|noyes|observatory|lab/i, 'lab'],
  [/quad|plots|park|arboretum|plaza|japan house|round barns/i, 'green'],
];
const FOOD = new Set(['bakery', 'dessert', 'pizza', 'dining', 'restaurant', 'grocery', 'coffee']);
const TREATS = new Set(['bakery', 'dessert']);
const SHOP = new Set(['books', 'electronics', 'apparel', 'sports', 'convenience']);

function settingOf(b: Building): Setting | null {
  const n = b.name ?? '';
  if (/food service|dining/i.test(n)) return 'food';
  if (b.kind === 'dorm' || (b.kind === 'residential' && /hall|apartments?|lofts?|residences?|commons|court|flats|suites|house|tower/i.test(n))) return 'home';
  if (b.kind === 'library') return 'library';
  if (b.kind === 'stadium' || b.kind === 'arena' || /recreation|gym|huff hall|ice arena|football|athletic/i.test(n)) return 'sports';
  if (b.kind === 'dining' || /dining/i.test(n)) return 'food';
  if (b.kind === 'greenhouse') return 'green';
  if (b.kind !== 'academic') return null;
  if (/music|\barts?\b|theat|dance|auditorium|museum|design|architect|krannert/i.test(n) && !/lab/i.test(n)) return 'arts';
  if (/lab|engineering|science|research|institute|comput/i.test(n)) return 'lab';
  return 'hall';
}
const tidy = (n: string) => n.replace(/ \(.*\)$/, '').replace(/ [–-] .*$/, '').replace(/^University of Illinois /, '');

const atlases = new WeakMap<Roads, Spot[]>();
function atlas(roads: Roads): Spot[] {
  let a = atlases.get(roads);
  if (a) return a;
  const sites = roads.sites, seen = new Set<string>(), out: Spot[] = [];
  const homes = new Set((sites.data.homes ?? []).map((h) => h.buildingId));
  const add = (raw: string, at: XZ, setting: Setting | null, famed: boolean) => {
    const name = tidy(raw);
    if (!setting || name.length < 5 || seen.has(name) || SHUN.test(name) || SOLEMN.test(name) || GREEK.test(name) || !sites.inBounds(at, 40)) return;
    seen.add(name); out.push({ name, at, setting, famed });
  };
  for (const l of sites.landmarks) {
    if (/alma mater|red grange|fountain|bell tower|statue/i.test(l.name)) continue;
    add(l.name, l.at, FAME.find(([re]) => re.test(l.name))?.[1] ?? 'hall', true);
  }
  for (const b of sites.buildings) if (b.name && !homes.has(b.id) && !UNSUITABLE.test(b.name) && b.polygon[0]?.length) add(b.name, centroid(b.polygon[0]), settingOf(b), false);
  for (const s of sites.shops) {
    const n = s.business.name;
    if (n === 'Target') add(n, s.at, 'shop', true);
    else if (!UNSUITABLE.test(n) || s.kind === 'books') add(n, s.at, FOOD.has(s.kind) ? 'food' : SHOP.has(s.kind) ? 'shop' : null, TREATS.has(s.kind));
  }
  atlases.set(roads, (a = out));
  return a;
}

function kerb(roads: Roads, s: Spot): Stop | null {
  if (s.stop === undefined) {
    const ok = (k: Stop | null) => (k && roads.clearOfSorrow(k.center) ? k : null);
    let k = ok(roads.stopAt(s.at, s.famed ? 170 : 110));
    if (!k && s.famed) for (let i = 0; i < 8 && !k; i++) k = ok(roads.stopAt([s.at[0] + Math.cos(i * 0.785) * 110, s.at[1] + Math.sin(i * 0.785) * 110], 90));
    s.stop = k ? { ...k, name: s.name } : null;
  }
  return s.stop && { ...s.stop };
}

export interface Seek {
    want?: readonly Setting[];
  avoid?: readonly XZ[];
    anchor?: XZ;
    came?: XZ;
  rough?: boolean;
  accept?: (s: Stop) => boolean;
    gap?: number;
}

export const settingAt = new WeakMap<Stop, Setting>();

export function seek(roads: Roads, from: XZ, near: number, far: number, rng: Rng, o: Seek = {}): Stop | null {
  const g = roads.sites.graph('car');
  if (g.empty) return null;
  const reach = g.reachFrom(from, far * 1.5 + 200), avoid = o.avoid ?? [], gap = o.gap ?? Math.min(80, Math.max(30, near * 0.5));
  const into = !o.rough && o.came && dist(o.came, from) > 30 ? wayBetween(roads, o.came, from) : null;
  const want = o.want ?? [];
  const pool: { s: Spot; k: number }[] = [];
  for (const s of atlas(roads)) {
    if (s.stop === null) continue;
    const d = dist(s.at, from);
    if (d < near * 0.5 || d > far * 1.05) continue;
    if (avoid.some((a) => dist(a, s.at) < gap)) continue;
    const w = want.indexOf(s.setting);
    let k = rng() * 1.2 + (want.length ? (w < 0 ? 3 : w * 0.4) : 0) - (s.famed ? 0.7 : 0);
    if (o.anchor && dist(o.anchor, from) > 500) k += (dist(s.at, o.anchor) - dist(from, o.anchor)) / 400;
    if (o.came && dist(o.came, from) > 30) {
      const u = [from[0] - o.came[0], from[1] - o.came[1]], v = [s.at[0] - from[0], s.at[1] - from[1]];
      k -= ((u[0] * v[0] + u[1] * v[1]) / ((Math.hypot(u[0], u[1]) * d) || 1)) * 0.8;
    }
    pool.push({ s, k });
  }
  pool.sort((a, b) => a.k - b.k);
  let spare: Stop | null = null, tries = 0, looks = 0;
  for (const { s } of pool) {
    if (tries >= (o.rough ? 2 : 5) || looks > 30) break;
    looks++;
    const d = reach(s.at);
    if (!(d > near * 0.7 && d < far * 1.35)) continue;
    const st = kerb(roads, s);
    if (!st || avoid.some((a) => dist(a, st.lane) < gap) || (o.accept && !o.accept(st))) continue;
    tries++;
    st.leg = o.rough ? d : roads.length(from, st.center);
    if (st.leg > far * 1.4 + 60) continue;
    settingAt.set(st, s.setting);
    if (into) {
      const out = wayBetween(roads, from, st.center);
      if (out && doublesBack(into, out)) { spare ??= st; continue; }
    }
    return st;
  }
  return spare ?? roads.find(from, near, far, rng, { avoid: [...avoid], anchor: o.anchor, rough: o.rough, accept: o.accept }) ?? (!o.accept && avoid.length ? roads.find(from, near, far, rng, { rough: o.rough }) : null);
}
