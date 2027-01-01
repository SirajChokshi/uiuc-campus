import type { Area, Bounds, Building, XZ } from '../../../../../core/data.ts';
import { boundsOf, centroid, inPolygon, ringArea } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';
import type { Sites } from '../../../sites.ts';

export interface Ground { name: string; area: Area; box: Bounds; size: number;   pull: number; named: boolean }

const SHUN = /church|chapel|funeral|hospital|police|jail|school\b|health|medical|carle|hillel|newman|chabad|catholic|jewish|ministry|memorial|red grange|morrow|observatory|fountain|archives|museum|japan house|round barns|private|undergraduate|transit|playground|tigers|prairie|legacy|peace|counsel|crisis|rehab|women|safe|shelter|fire|veteran|fraternity|sorority|\b(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|sigma|omega|psi|phi|chi|tau)\b|&| and /i;
const SHORT: [RegExp, string][] = [
  [/Krannert Center.*/, 'Krannert Center'], [/John Bardeen.*/, 'Bardeen Quad'], [/Siebel Center for Computer Science/, 'Siebel Center'],
  [/Grainger Engineering Library.*/, 'Grainger Library'], [/Beckman Institute.*/, 'the Beckman Institute'], [/Beckman Quadrangle/, 'Beckman Quad'],
  [/University of Illinois Arboretum/, 'the Arboretum'], [/McFarland.*/, 'McFarland Bell Tower'], [/Noyes Lab.*/, 'Noyes Lab'],
  [/Business Instructional Facility/, 'the Business Instructional Facility'], [/^Armory$/, 'the Armory'],
];

export const fit = (n: string | undefined): n is string => !!n && n.length > 3 && !SHUN.test(n) && !UNSUITABLE.test(n) && !SOLEMN.test(n) && !/^\d|^building\b|parking|garage|lot\b/i.test(n);
export function tidy(n: string) {
  for (const [re, s] of SHORT) if (re.test(n)) return s;
  return n.replace(/ Quadrangle$/, ' Quad');
}
export const street = (n: string) => n.replace(/^(North|South|East|West) /, '').replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Drive$/, ' Dr').replace(/ Road$/, ' Rd');

const made = new WeakMap<Sites, Ground[]>();

export function groundsOf(sites: Sites): Ground[] {
  let g = made.get(sites);
  if (g) return g;
  g = [];
  const b = sites.data.manifest.bounds, least = b.maxX - b.minX > 2000 ? 2500 : 600;
  for (const a of sites.data.areas ?? []) {
    if (!a?.polygon?.[0] || a.polygon[0].length < 3 || !/^(park|grass|plaza)$/.test(a.kind)) continue;
    if (a.name && (!fit(a.name) || /garden/i.test(a.name))) continue;
    if (/cemeter/i.test(a.tags?.landuse ?? '')) continue;
    const size = Math.abs(ringArea(a.polygon[0]));
    if (size < (a.name ? 800 : least)) continue;
    const name = a.name ? tidy(a.name) : '';
    if (name.length > 28) continue;
    const pull = /quad/i.test(name) ? 1.5 : name ? 1.1 : a.kind === 'plaza' ? 0.3 : 0.5;
    g.push({ name, area: a, box: boundsOf(a.polygon[0]), size, pull, named: !!name });
  }
  made.set(sites, g);
  return g;
}

export const groundsNear = (sites: Sites, p: XZ, r: number) => groundsOf(sites).filter(({ box: b }) => p[0] > b.minX - r && p[0] < b.maxX + r && p[1] > b.minZ - r && p[1] < b.maxZ + r);

export function groundAt(list: readonly Ground[], p: XZ): Ground | undefined {
  let best: Ground | undefined;
  for (const g of list) {
    const b = g.box;
    if (p[0] < b.minX || p[0] > b.maxX || p[1] < b.minZ || p[1] > b.maxZ || (best && best.pull >= g.pull)) continue;
    if (inPolygon(g.area.polygon, p[0], p[1])) best = g;
  }
  return best;
}

const NOTABLE = /academic|library|dorm|arena|dining|office|other/;
const notable = (b: Building) => NOTABLE.test(b.kind ?? '') && fit(b.name) && tidy(b.name).length <= 28;

export function nameFor(sites: Sites, p: XZ, near: readonly Ground[] = groundsNear(sites, p, 40)): string {
  const g = groundAt(near, p);
  if (g?.named) return g.name;
  let close: Ground | undefined, cd = 30;
  for (const q of near) if (q.named) for (const v of q.area.polygon[0]) { const d = dist(v, p); if (d < cd) { cd = d; close = q; } }
  if (close) return close.name;
  const sight = sites.landmarks.filter((l) => !l.grounds && fit(l.name) && tidy(l.name).length <= 28 && dist(l.at, p) < 70).sort((a, b) => dist(a.at, p) - dist(b.at, p))[0];
  let by = sight ? tidy(sight.name) : '';
  if (!by) {
    let bd = 90;
    for (const b of sites.geo.buildingsNear(p[0], p[1], 70)) {
      if (!notable(b)) continue;
      const d = dist(centroid(b.polygon[0]), p);
      if (d < bd) { bd = d; by = tidy(b.name!); }
    }
  }
  if (by) return g ? `${g.area.kind === 'plaza' ? 'the plaza' : 'the lawn'} by ${by}` : by;
  const s = sites.streetAt(p);
  if (s && fit(s)) return g ? `${g.area.kind === 'plaza' ? 'the plaza' : 'the lawn'} off ${street(s)}` : street(s);
  return g ? 'the open lawn' : 'the next block';
}
