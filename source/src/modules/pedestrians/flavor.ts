import type { Building, Business, Flavor, WorldData } from '../../core/data.ts';
import { centroid } from '../../core/geo.ts';
import type { Weather } from '../render/api.ts';
import { remember, stale, type Topic } from './chatter.ts';
import type { Channel } from './density.ts';
import { LORE, type Gather, type Lore } from './lore.ts';
import { pick, type Rng } from './util.ts';

export const DEFAULT_MONTH = 9;

const HOURS: Record<string, [number, number]> = {
  morning: [7, 11.5], noon: [11, 14], midday: [11, 14], lunch: [11, 14], afternoon: [12, 17.5], day: [8, 18], daytime: [8, 18],
  evening: [17, 21.5], night: [20, 26], late_night: [22.5, 27], latenight: [22.5, 27],
};
const LOCAL: Topic[] = ['campus', 'leisure', 'home', 'shop', 'food', 'sport', 'work'];
const NIGHT: Topic[] = ['night', 'food', 'late', 'home', 'campus'];

export interface Custom {
  id: string;
  name?: string;
  say: string[];
  lore: Lore;
  months?: number[];
  hours?: [number, number];
  topics: readonly Topic[];
  x: number; z: number; r: number;
  building?: Building;
  business?: Business;
  on: boolean;
}

export interface Gathering { custom: Custom; kind: Gather; n: number; x: number; z: number; ch: Channel; building?: Building; business?: Business; shirt?: string }
export interface Quip { text: string; reply?: string; cheer?: boolean }

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const key = (id: string) => id.replace(/^flavor[:/]/, '').toLowerCase();

function within(h: number, [a, b]: [number, number]) {
  const len = (((b - a) % 24) + 24) % 24 || 24, t = (((h - a) % 24) + 24) % 24;
  return t < len;
}

const SKIP = new Set(['holiday-glow', 'illini-comeback', 'cooking-with-chefs']);

function generic(f: Flavor, kind: string, monthly: boolean): Lore | undefined {
  const name = str(f.name).trim();
  if (!name) return undefined;
  if (/slang|saying/.test(kind)) {
    const term = /^["“']([^"”']{2,30})["”']$/.exec(name)?.[1];
    return term ? { say: [`Around here we just say "${term}."`], all: true } : undefined;
  }
  if (!f.at && !f.buildingId && !f.businessId) return undefined;
  if (kind === 'event' && monthly && name.length < 40 && !/[(),:|]/.test(name)) return { r: 300, h: [9, 22], on: ['campus', 'leisure'], say: [`Are you going to ${name} this year?`] };
  if ((kind === 'food' || kind === 'nightlife') && !monthly) return { say: [], gather: kind === 'food' ? 'meet' : 'party', draw: 1.5 };
  if (kind === 'spot' && /meeting (point|spot)|meetup/i.test(str(f.gameplay))) return { say: [], gather: 'meet' };
  return undefined;
}

export class Customs {
  private all: Custom[] = [];
  private byId = new Map<string, Custom>();
  private draws: Custom[] = [];
  gatherings: Gathering[] = [];
  month = DEFAULT_MONTH;
  private hour = 12;

  constructor(data: WorldData) {
    const list = Array.isArray(data.flavor) ? data.flavor : [];
    if (!list.length) return;
    const blds = new Map((data.buildings ?? []).map((b) => [b.id, b])), biz = new Map((data.businesses ?? []).map((b) => [b.id, b]));
    for (const f of list) {
      if (!f || typeof f !== 'object' || (f as { current?: boolean }).current === false) continue;
      const id = key(str(f.id)), kind = str(f.kind).toLowerCase();
      if (this.byId.has(id)) continue;
      const months = Array.isArray(f.months) && f.months.length ? f.months.filter((m) => m >= 1 && m <= 12) : undefined;
      const known = Object.hasOwn(LORE, id) ? LORE[id] : undefined, lore = known ?? (SKIP.has(id) ? undefined : generic(f, kind, !!months && months.length <= 2));
      if (!lore) continue;
      const business = f.businessId ? biz.get(f.businessId) : undefined;
      const bid = f.buildingId ?? business?.buildingId, building = bid ? blds.get(bid) : undefined;
      const at = Array.isArray(f.at) && Number.isFinite(f.at[0]) && Number.isFinite(f.at[1]) ? f.at
        : business?.at ?? (building?.polygon?.[0]?.length ? centroid(building.polygon[0]) : undefined);
      let r = lore.r ?? (at ? 150 : 0);
      if (r > 0 && !at) { if (lore.on) r = 0; else continue; }
      const tod = str(f.timeOfDay).toLowerCase().replace(/[\s-]/g, '_');
      let hours = lore.h ?? (Object.hasOwn(HOURS, tod) ? HOURS[tod] : undefined);
      const late = !!hours && (hours[0] >= 19 || hours[0] < 4);
      if (!hours && r > 0) hours = [7.5, 21.5];
      const topics = lore.on ?? (late || kind === 'nightlife' ? NIGHT : LOCAL);
      const c: Custom = {
        id, name: str(f.name), say: lore.say, lore, months: lore.m ?? months, hours, topics,
        x: at?.[0] ?? 0, z: at?.[1] ?? 0, r, building, business, on: false,
      };
      this.all.push(c); this.byId.set(id, c);
      if (r > 0 && lore.draw) this.draws.push(c);
      if (at && lore.gather) {
        const ch = lore.ch ?? (kind === 'food' ? 'food' : kind === 'nightlife' ? 'night' : lore.gather === 'play' ? 'sport' : 'leisure');
        this.gatherings.push({ custom: c, kind: lore.gather, n: lore.n ?? 1, x: at[0], z: at[1], ch, building, business });
      }
    }
  }

  get any() { return this.all.length > 0; }

  setTime(hour: number, weather: Weather) {
    this.hour = hour;
    for (const c of this.all) {
      const w = c.lore.weather;
      let on = w === 'snow' || w === 'storm' ? weather === w : (!c.months || c.months.includes(this.month)) && (w !== 'clear' || weather === 'clear');
      if (on && c.hours) on = within(hour, c.hours);
      c.on = on;
    }
  }

  private active(id: string) { return !!this.byId.get(id)?.on; }

  get term() { return this.active('summer-lull') ? 0.4 : 1; }

  get nightlife(): number | undefined {
    if (!this.byId.has('bar-close')) return undefined;
    const h = this.hour;
    if (h >= 1 && h < 2) return 0.95;
    if (h >= 2 && h < 3) return 0.15 + 0.95 * (1 - (h - 2)) ** 2;
    return undefined;
  }

  get closing() { return this.byId.has('bar-close') && this.hour >= 2 && this.hour < 2.6; }
  nightBus(x: number, z: number) { return this.close('late-night-bus', x, z); }
  get shelter() { return this.active('storm-season'); }
  get rush() { return this.active('ten-minute-rush') ? 1.4 : 1; }

  private close(id: string, x: number, z: number) {
    const c = this.byId.get(id);
    return !!c?.on && Math.hypot(c.x - x, c.z - z) < c.r;
  }

  draw(x: number, z: number) {
    let v = 0;
    for (const c of this.draws) {
      if (!c.on) continue;
      const R = Math.min(c.r, 200), dx = c.x - x, dz = c.z - z;
      if (dx > R || dx < -R || dz > R || dz < -R) continue;
      const d = (dx * dx + dz * dz) / (R * R);
      if (d < 1) v += c.lore.draw! * (1 - d);
    }
    return v;
  }

  drawnChannel(x: number, z: number): Channel | undefined {
    for (const g of this.gatherings) if (g.custom.on && g.custom.lore.draw && Math.hypot(g.x - x, g.z - z) < 90) return g.ch;
    return undefined;
  }

  quip(rng: Rng, x: number, z: number, topic: Topic, student: boolean, chance: number, social: boolean, at?: Custom, heard?: (t: string) => boolean): Quip | undefined {
    if (!this.all.length) return undefined;
    const closing = topic === 'night' && this.closing;
    const usable = (s: string) => (social || !s.includes('|')) && !stale(s.split('|')[0]) && !heard?.(s.split('|')[0]);
    let c = at && rng() < 0.75 && at.say.some(usable) ? at : undefined;
    if (!c) {
      if (rng() > chance) return undefined;
      let total = 0;
      for (const q of this.all) {
        if (!q.on || (!student && !q.lore.all) || !q.topics.includes(topic)) continue;
        if (q.r && (Math.abs(q.x - x) > q.r || Math.abs(q.z - z) > q.r || Math.hypot(q.x - x, q.z - z) > q.r)) continue;
        if (closing && q.hours && q.hours[0] > 12 && q.hours[0] < 21) continue;
        if (!q.say.some(usable)) continue;
        const w = q.r ? 2 + 250 / Math.max(q.r, 60) : q.lore.cheer ? 0.4 : 1;
        total += w;
        if (rng() * total < w) c = q;
      }
    }
    if (!c) return undefined;
    const [text, reply] = pick(rng, c.say.filter(usable)).split('|');
    remember(text);
    return { text, reply, cheer: c.lore.cheer };
  }
}
