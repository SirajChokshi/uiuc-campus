import type { Business, WorldData } from '../../core/data.ts';
import { boundsOf, centroid, ringArea } from '../../core/geo.ts';
import type { Weather } from '../render/api.ts';
import { Customs } from './flavor.ts';
import type { WEdge } from './network.ts';
import { Field } from './people-pdata/field.ts';
import { Shape, cellKey, clamp, type Sample } from './util.ts';

export const CH = { campus: 0, leisure: 1, home: 2, shop: 3, food: 4, night: 5, work: 6, sport: 7 } as const;
export type Channel = keyof typeof CH;
const N = 8;

const CURVES: number[][] = [
  [.03, .02, .01, .01, .01, .01, .03, .15, .55, .85, 1.0, 1.0, 1.0, 1.0, .95, .9, .8, .6, .4, .3, .25, .18, .1, .05],
  [.02, .01, .01, 0, 0, 0, .03, .1, .2, .35, .5, .7, .95, 1.0, 1.0, 1.0, .95, .85, .7, .5, .3, .18, .1, .05],
  [.25, .15, .08, .04, .03, .03, .06, .25, .55, .6, .55, .6, .7, .65, .6, .65, .75, .85, .9, .9, .85, .75, .6, .4],
  [.03, .02, .01, .01, .01, .01, .03, .1, .25, .4, .6, .8, 1.0, .95, .85, .85, .9, .95, .9, .75, .55, .35, .15, .06],
  [.35, .3, .15, .03, .02, .02, .05, .2, .4, .4, .4, .7, 1.0, .9, .55, .45, .5, .75, 1.0, 1.0, .85, .7, .55, .45],
  [1.0, .95, .6, .1, .02, .01, .01, .01, .01, .01, .02, .03, .05, .05, .05, .06, .1, .15, .2, .3, .45, .7, .9, 1.0],
  [.01, .01, .01, .01, .01, .02, .05, .3, .8, .8, .5, .6, 1.0, .8, .5, .5, .7, .9, .4, .15, .08, .05, .03, .02],
  [.01, 0, 0, 0, 0, .02, .2, .4, .4, .35, .35, .4, .5, .45, .5, .7, .9, 1.0, 1.0, .9, .7, .45, .2, .05],
];

export const WEATHER: Record<Weather, number> = { clear: 1, cloudy: 0.95, overcast: 0.85, fog: 0.75, snow: 0.6, rain: 0.5, storm: 0.25 };

export function curve(ch: number, hour: number) {
  const h = ((hour % 24) + 24) % 24, i = Math.floor(h), c = CURVES[ch];
  return c[i] + (c[(i + 1) % 24] - c[i]) * (h - i);
}

export function classRush(hour: number) {
  if (hour < 7.8 || hour > 17.2) return 0;
  const m = (hour % 1) * 60, d = m > 30 ? m - 55 : m + 5;
  return clamp(1 - Math.abs(d) / 7, 0, 1);
}

export function businessChannel(b: Business): Channel {
  const c = `${b.category ?? ''}`.toLowerCase().replace(/[_-]/g, ' ');
  if (/\b(bar|pub|tavern|nightclub)\b/.test(`${b.subcategory ?? ''}`.toLowerCase().replace(/-/g, ' ')) && !/juice|coffee|salad|nail/.test(b.subcategory ?? '')) return 'night';
  if (/\b(bar|bars|pub|gastropub|nightclub|night club|club|tavern|brewery|brewpub|taproom|lounge|nightlife|biergarten|karaoke|cocktails?|saloon)\b/.test(c) && !/juice|coffee|salad|nail|golf/.test(c)) return 'night';
  if (/apartment|housing|lodging|residence/.test(c)) return 'home';
  if (/restaurant|cafe|coffee|food|pizza|bakery|\btea\b|boba|ice cream|dessert|diner|grill|burger|sandwich|donut|juice|eatery|dining|asian/.test(c)) return 'food';
  if (/gym|fitness|sport|recreation|yoga/.test(c)) return 'sport';
  if (/office|bank|financ|insurance|lawyer|clinic|dentist|doctor|health|agency|estate|cowork|company|management|\bauto\b|service|civic|fuel/.test(c)) return 'work';
  if (/theat|cinema|music|venue|entertainment|bowling|arcade/.test(c)) return 'food';
  return 'shop';
}

const BUILDING: Record<string, [Channel, number]> = {
  academic: ['campus', 1], university: ['campus', 1], college: ['campus', 1], library: ['campus', 1], school: ['campus', 0.6],
  union: ['leisure', 1.2], dining: ['food', 1], dorm: ['home', 1.2], dormitory: ['home', 1.2], residential: ['home', 0.6],
  apartments: ['home', 0.7], house: ['home', 0.25], commercial: ['shop', 0.5], retail: ['shop', 0.6], office: ['work', 0.8],
  industrial: ['work', 0.3], hospital: ['work', 0.6], stadium: ['sport', 0.4], arena: ['sport', 0.5], recreation: ['sport', 1],
  gym: ['sport', 1], sports: ['sport', 1], religious: ['home', 0.3], civic: ['work', 0.5], public: ['work', 0.5], museum: ['shop', 0.5],
  research: ['campus', 0.6], administrative: ['work', 0.8], residence_hall: ['home', 1.2], fraternity: ['home', 0.8], greek_house: ['home', 0.8],
  townhouse: ['home', 0.25], detached: ['home', 0.25], mixed_use: ['shop', 0.7], restaurant_bar: ['food', 0.8], restaurant: ['food', 0.6],
  fast_food: ['food', 0.6], cafe: ['food', 0.6], bar: ['night', 1], cultural: ['shop', 0.5], arts_centre: ['shop', 0.5], theatre: ['food', 0.5],
  athletics: ['sport', 0.8], sports_centre: ['sport', 1], medical: ['work', 0.5], clinic: ['work', 0.4], church: ['home', 0.3],
  place_of_worship: ['home', 0.3], social_centre: ['leisure', 0.5], train_station: ['shop', 0.8],
  parking: ['work', 0.15], transit: ['shop', 0.8], hotel: ['shop', 0.4],
};

const WEIGHT = [8, 7, 2, 4.5, 4.5, 8, 2, 1.8];
const CELL = 32;
const mid: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export class Demand {
  private cells = new Field(N);
  readonly now = new Float32Array(N);
  rush = 0;
  weather = 1;
  hour = 12;
  readonly customs: Customs;

  constructor(data: WorldData) {
    this.customs = new Customs(data);
    const campus = new Field(1);
    for (const b of data.buildings ?? []) {
      if (!b.polygon?.[0]?.length) continue;
      let spec = BUILDING[b.kind?.toLowerCase()];
      if (b.name && /\bunion\b|student cent/i.test(b.name) && !/credit|bookstore|warehouse/i.test(b.name)) spec = ['leisure', 1.5];
      else if (b.name && /recreation|activities and/i.test(b.name)) spec = ['sport', 1.2];
      if (!spec) continue;
      const area = Math.abs(ringArea(b.polygon[0])), bb = boundsOf(b.polygon[0]), [cx, cz] = centroid(b.polygon[0]);
      const w = spec[1] * clamp(Math.sqrt(area) / 45, 0.15, 1.6) * clamp(0.7 + (b.levels || 2) * 0.1, 0.8, 1.6);
      const r = Math.max(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2;
      this.splat(cx, cz, CH[spec[0]], w, r + 90);
      if (spec[0] === 'campus' || b.kind === 'dorm') this.mark(campus, cx, cz, r + 120);
      if (b.landmark) this.splat(cx, cz, CH.leisure, 0.6, r + 60);
    }
    for (const a of data.areas ?? []) {
      if (!a.polygon?.[0]?.length) continue;
      const quad = /quad/i.test(a.name ?? '') || /quad/i.test(a.tags?.kind ?? '');
      const ch: Channel | null = quad ? 'leisure' : a.kind === 'plaza' ? 'leisure' : a.kind === 'park' || a.kind === 'garden' ? 'leisure'
        : a.kind === 'grass' ? 'leisure' : a.kind === 'pitch' || a.kind === 'track' ? 'sport' : null;
      if (!ch) continue;
      const bb = boundsOf(a.polygon[0]);
      const small = bb.maxX - bb.minX < CELL * 1.5 && bb.maxZ - bb.minZ < CELL * 1.5, shape = small ? null : new Shape(a.polygon), k = CH[ch];
      this.cells.cover(Math.floor(bb.minX / CELL), Math.floor(bb.minZ / CELL), Math.floor(bb.maxX / CELL), Math.floor(bb.maxZ / CELL));
      for (let i = Math.floor(bb.minX / CELL); i <= Math.floor(bb.maxX / CELL); i++)
        for (let j = Math.floor(bb.minZ / CELL); j <= Math.floor(bb.maxZ / CELL); j++) {
          const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
          if (shape && !shape.has(x, z)) continue;
          const onCampus = campus.find(i, j) >= 0;
          const w = quad ? 2.2 : a.kind === 'plaza' ? 1.4 : a.kind === 'grass' ? (onCampus ? 0.7 : 0.05) : ch === 'sport' ? 0.5 : onCampus ? 0.9 : 0.5;
          const o = this.cells.claim(i, j), c = this.cells.data;
          c[o + k] += w;
          if (quad) c[o + CH.campus] += 1.2;
        }
    }
    for (const b of data.businesses ?? []) {
      if (!b.at) continue;
      const ch = businessChannel(b), k = b.storefront === 'interior' || b.storefront === 'upper_floor' ? 0.4 : 1;
      this.splat(b.at[0], b.at[1], CH[ch], k * (ch === 'night' ? 1.6 : ch === 'food' ? 0.6 : ch === 'work' || ch === 'home' ? 0.15 : 0.4), ch === 'night' ? 130 : 90);
    }
    for (const s of data.transit?.stops ?? []) this.splat(s.at[0], s.at[1], CH.shop, 0.12, 50);
    for (const p of data.places ?? []) {
      if (!p.at) continue;
      const k = `${p.kind} ${p.name}`.toLowerCase();
      if (/quad/.test(k)) { this.splat(p.at[0], p.at[1], CH.leisure, 1.5, 140); this.splat(p.at[0], p.at[1], CH.campus, 1, 140); }
      else if (/frat|greek/.test(k)) this.splat(p.at[0], p.at[1], CH.night, 0.8, 160);
      else if (/campustown|downtown/.test(k)) { this.splat(p.at[0], p.at[1], CH.food, 0.6, 250); this.splat(p.at[0], p.at[1], CH.night, 0.25, 250); }
      else if (/landmark|attraction|plaza|monument/.test(k)) this.splat(p.at[0], p.at[1], CH.leisure, 0.6, 90);
    }
    this.cells.seal();
  }

  private mark(set: Field, x: number, z: number, r: number) {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    set.cover(i0, j0, i1, j1);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) set.claim(i, j);
  }
  private splat(x: number, z: number, ch: number, w: number, r: number) {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL), far = r * r * 1.0001 + 1e-6;
    this.cells.cover(i0, j0, i1, j1);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const dx = (i + 0.5) * CELL - x, dz = (j + 0.5) * CELL - z;
        if (dx * dx + dz * dz > far) continue;
        const d = Math.hypot(dx, dz) / r;
        if (d < 1) { const o = this.cells.claim(i, j); this.cells.data[o + ch] += w * (1 - d * d); }
      }
  }

  setTime(hour: number, weather: Weather = 'clear') {
    this.hour = hour;
    this.rush = classRush(hour);
    this.weather = WEATHER[weather] ?? 1;
    for (let c = 0; c < N; c++) this.now[c] = curve(c, hour);
    const c = this.customs;
    c.setTime(hour, weather);
    this.now[CH.campus] *= 0.8 + this.rush * 0.9 * c.rush;
    if (c.term < 1) for (const k of [CH.campus, CH.home, CH.night, CH.food, CH.sport]) this.now[k] *= k === CH.campus ? c.term : 0.4 + 0.6 * c.term;
    const night = c.nightlife;
    if (night !== undefined) this.now[CH.night] = night * (0.4 + 0.6 * c.term);
    this.now[CH.leisure] *= this.weather;
    this.now[CH.sport] *= this.weather;
  }

  lawn() {
    if (this.weather < 0.8) return 0;
    const m = this.customs.month, season = m === 12 || m <= 2 ? 0 : m === 3 || m === 11 ? 0.35 : m === 10 ? 0.85 : 1;
    const h = this.hour, day = h < 9.5 || h > 20.5 ? 0 : Math.min(1, (h - 9.5) / 2.5, (20.5 - h) / 1.5);
    return season * day * this.weather ** 4;
  }

  mix(x: number, z: number): Float32Array {
    const out = new Float32Array(N), o = this.cells.find(Math.floor(x / CELL), Math.floor(z / CELL)), c = this.cells.data;
    if (o >= 0) for (let i = 0; i < N; i++) out[i] = 1.5 * (1 - Math.exp(-c[o + i] / 1.5));
    return out;
  }

  level(m: Float32Array) {
    let v = 0.12 + 0.9 * this.now[CH.home];
    for (let i = 0; i < N; i++) v += m[i] * this.now[i] * WEIGHT[i];
    return v * this.weather;
  }

  survey(edges: WEdge[]) {
    for (const e of edges) {
      if (e.kind === 'crossing' || e.kind === 'link') continue;
      const n = Math.max(1, Math.round(e.len / 10));
      for (let i = 0; i < n; i++) {
        const q = e.line.sample((e.len * (i + 0.5)) / n, mid), k = cellKey(Math.floor(q.x / 64), Math.floor(q.z / 64));
        this.cover.set(k, (this.cover.get(k) ?? 0) + e.len / n);
      }
    }
  }
  private cover = new Map<number, number>();

  edge(e: WEdge) {
    if (!e.demand) {
      const q = e.line.sample(e.len / 2), i = Math.floor(q.x / 64), j = Math.floor(q.z / 64);
      e.demand = this.mix(q.x, q.z);
      let cover = 0;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) cover += this.cover.get(cellKey(i + u, j + v)) ?? 0;
      const k = e.kind === 'path' ? 0.8 + Math.min(e.hw, 2.5) * 0.35 : e.kind === 'cycle' ? 0.3 : e.kind === 'steps' ? 0.6 : 1;
      e.share = k * clamp(Math.pow(700 / Math.max(cover, 1), 0.7), 0.35, 1.5);
    }
    let v = this.level(e.demand);
    if (this.customs.any) { const q = e.line.sample(e.len / 2, mid); v += this.customs.draw(q.x, q.z) * this.weather; }
    return v * e.share!;
  }

  dominant(m: Float32Array): Channel {
    let best: Channel = 'home', v = 0.05;
    for (const k of Object.keys(CH) as Channel[]) { const s = m[CH[k]] * this.now[CH[k]]; if (s > v) { v = s; best = k; } }
    return best;
  }
}
