import type { XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { MenuItem } from '../../hud/api.ts';
import { isOpen, parseHours, type Hours } from '../../signage/hours.ts';
import { CATALOGS, FOOD, SNACKS, type ShopKind } from '../goods.ts';
import { dist } from '../graph.ts';
import type { Shop } from '../sites.ts';

const REACH = 500;
const ALL_DAY: Hours = [[0, 24]];
const LIKELY: Partial<Record<ShopKind, number>> = { convenience: 3, fast: 3, pizza: 2.5, sandwich: 2, chicken: 2, burrito: 2, restaurant: 1, noodles: 1, asian: 1 };

export function hourText(t: number) {
  const m = Math.round((((t % 24) + 24) % 24) * 60) % 1440, h = Math.floor(m / 60), mm = m % 60;
  return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
const span = (h: Hours) => h.reduce((n, [a, b]) => n + b - a, 0);
const until = (from: number, to: number) => (((to - from) % 24) + 24) % 24;

interface Entry { s: Shop; hours?: Hours;   late?: boolean }

const OWNER = new WeakMap<Shop, Timetable>();
export const promptFor = (g: Shop[], open: string) => (g[0] && OWNER.get(g[0])?.closed(g)) || open;
const usual = (g: Shop[]) => (g.length > 1 ? `Browse ${g.length} shops` : `${CATALOGS[g[0].kind].verb} ${g[0].business.name}`);
export const admit = (list: Shop[], extra: MenuItem[]) => (list[0] && OWNER.get(list[0])?.admit(list, extra)) || list;
export function servingNow(shops: readonly Shop[] | undefined, at: (now: number) => number) {
  const t = shops?.[0] && OWNER.get(shops[0]);
  return t ? t.serving(at) : undefined;
}
export const shopStatus = (shops: readonly Shop[] | undefined, id: string) => (shops?.[0] ? OWNER.get(shops[0])?.status(id) : undefined);

const VERBS = [...new Set(['Browse ', ...Object.values(CATALOGS).map((c) => `${c.verb} `)])];

export interface TimetableHost {
  hour(): number;
  prompts?: { add(i: Interaction): () => void };
  sent(): boolean;
  menu(title: string, items: MenuItem[]): void;
  guide(s: Shop): void;
  lore(s: Shop, back: () => void): MenuItem[];
}

export class Timetable {
  private all = new Map<string, Entry>();
  private of = new Map<Shop, Entry>();
  private host: TimetableHost;

  constructor(shops: readonly Shop[], host: TimetableHost) {
    this.host = host;
    for (const s of shops) {
      const e: Entry = { s, hours: parseHours(s.business.hours) };
      this.all.set(s.business.id, e); this.of.set(s, e); OWNER.set(s, this);
    }
    this.cover();
    const P = host.prompts, add = P?.add.bind(P);
    if (P && add) P.add = (i) => {
      const l = i.label, g = typeof l === 'string' && typeof i.at === 'function' ? this.doorway(l, i.at) : undefined;
      if (g) i.label = () => promptFor(g, l as string);
      return add(i);
    };
  }

  private doorway(label: string, at: () => { x: number; z: number }) {
    if (!VERBS.some((v) => label.startsWith(v))) return undefined;
    const { x, z } = at(), near = [...this.of.keys()].filter((s) => dist(s.at, [x, z]) < 3.5);
    const one = near.find((s) => usual([s]) === label);
    return one ? [one] : near.length > 1 && /^Browse \d+ shops$/.test(label) ? near : undefined;
  }

  private cover() {
    const list = [...this.of.values()], eats = list.filter((e) => SNACKS.has(e.s.kind));
    const always = (e: Entry) => !e.hours || span(e.hours) >= 24;
    const kept: XZ[] = eats.filter(always).map((e) => e.s.at);
    const score = (e: Entry) => (LIKELY[e.s.kind] ?? 0) + span(e.hours!) / 4 + (e.hours!.some(([, b]) => b >= 23) ? 2 : 0);
    const pool = eats.filter((e) => !always(e) && (LIKELY[e.s.kind] || FOOD.has(e.s.kind))).map((e) => ({ e, v: score(e) }));
    for (const { s } of list) {
      if (kept.some((p) => dist(p, s.at) <= REACH)) continue;
      let best: Entry | undefined, top = -Infinity;
      for (const { e, v } of pool) {
        const d = dist(e.s.at, s.at);
        if (d <= REACH * 0.7 && v - d / 150 > top) { top = v - d / 150; best = e; }
      }
      if (best) { best.hours = ALL_DAY; best.late = true; kept.push(best.s.at); }
    }
  }

  private serves(e: Entry | undefined) { return !e?.hours || this.host.sent() || isOpen(e.hours, this.host.hour()); }
  open(s: Shop) { return this.serves(this.of.get(s)); }
  serving(at: (now: number) => number) {
    const t = at(this.host.hour());
    return (id: string) => { const h = this.all.get(id)?.hours; return !h || isOpen(h, t); };
  }

  private reopens(e: Entry) {
    const t = this.host.hour();
    return e.hours!.map(([a]) => a).reduce((a, b) => (until(t, b) < until(t, a) ? b : a));
  }
  private shut(e: Entry) { return `Closed, opens ${hourText(this.reopens(e))}`; }

  status(id: string): string | undefined {
    const e = this.all.get(id), t = this.host.hour();
    if (!e?.hours) return undefined;
    if (e.late) return 'Open now · Late-night counter open 24 hours';
    if (span(e.hours) >= 24) return 'Open now';
    if (!isOpen(e.hours, t)) return this.shut(e);
    const end = e.hours.find((h) => isOpen([h], t))![1];
    return `Open now · Closes ${hourText(end)}`;
  }

  closed(g: readonly Shop[]) {
    if (!g.length || g.some((s) => this.open(s))) return '';
    if (g.length > 1) return `Browse ${g.length} shops (closed)`;
    return `${g[0].business.name}: ${this.shut(this.of.get(g[0])!).replace('C', 'c')}`;
  }

  nearest(at: XZ) {
    let best: Shop | undefined;
    for (const e of this.of.values()) if (SNACKS.has(e.s.kind) && this.serves(e) && (!best || dist(e.s.at, at) < dist(best.at, at))) best = e.s;
    return best;
  }

  admit(list: Shop[], extra: MenuItem[]): Shop[] {
    const open = list.filter((s) => this.open(s));
    if (open.length || !list.length) return open;
    const s = list[0], back = () => { this.admit(list, extra); }, near = this.nearest(s.at);
    const items: MenuItem[] = list.slice(0, 6).map((q) => ({ label: list.length > 1 ? `${q.business.name}: ${this.shut(this.of.get(q)!)}` : this.shut(this.of.get(q)!), disabled: true, run() {} }));
    if (near) items.push({ label: `Find food at ${near.business.name}`, detail: 'Open now · Set waypoint', run: () => this.host.guide(near) });
    if (list.length === 1) items.push(...this.host.lore(s, back));
    this.host.menu(list.length > 1 ? 'Closed' : s.business.name, [...items, ...extra, { label: 'Leave', run() {} }]);
    return [];
  }
}
