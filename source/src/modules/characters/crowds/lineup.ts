import type { Appearance } from '../api.ts';
import { dyeable, inSeason, type Model, type Wardrobe } from '../authored.ts';
import { dresses, likeness, sameShade, seatsOf } from '../kit/cast.ts';
import type { KitLook } from '../kit/format.ts';
import type { Outfit } from '../looks.ts';
import type { Mix } from '../mix.ts';
import { takesUnstated, wantedGender, wears } from '../identity/gender.ts';

export interface Spot { x: number; z: number; on: boolean }
interface Wearer { model: Model; key: string; spot: () => Spot | null; kit?: KitLook }

const WARM = /^(warm|summer|hot)$/;
const GROWN = /elderly|older|senior|retired|parent|business|office|professional|visitor/, FACULTY = /professor|teacher|lecturer|instructor|researcher/;
const tagsOf = (m: Model) => `${m.job} ${m.tags.join(' ')}`;
const APART = 30, BESIDE = 8, NEAR = 15;
const NEARBY = 0.08;
const ENOUGH = 5;

const MIX: Partial<Record<Outfit, number>> = { student: 0.55, casual: 0.27, athlete: 0.1, staff: 0.05, police: 0.03 };

const climate = (m: Model) => (WARM.test(m.season) ? 1.2 : 1);

const featured = new WeakSet<Model>();
const prime = new WeakSet<Model>(), ages = new WeakMap<Model, string>();
const EACH = 0.045;
const YOUNG = 2;
const grown = (m: Model) => {
  const a = ages.get(m) ?? '';
  if (/^(young|young_adult)$/.test(a)) return false;
  return /^(older|elderly|senior|retired)$/.test(a) || GROWN.test(tagsOf(m));
};
const youth = (m: Model) => (/^(young|young_adult|teen|youth)$/.test(ages.get(m) ?? '') ? YOUNG : ages.has(m) || grown(m) ? 1 : (1 + YOUNG) / 2);
const REPLACED = 12;
const SPORT = /jog|hood|sweat|sport|fitness|tshirt|tee|tank|legging/;
const newer = (m: Model) => featured.has(m) || prime.has(m);
interface Offer { m: Model; w: number; part?: number }

export interface Bonus { most: number; each: number; saves: (m: Model) => number }

export function enlist(w: Wardrobe, limit: number, lead: (m: Model) => boolean = () => false, mix?: Mix<Model>, finest: (m: Model) => boolean = () => false, age: (m: Model) => string = () => '', bonus?: Bonus) {
  for (const m of w.models) { if (lead(m)) featured.add(m); if (finest(m)) prime.add(m); const a = age(m); if (a) ages.set(m, a); }
  const able = w.models.filter((m) => !m.kit && MIX[m.role] && inSeason(m.season, w.season) && !/driver|pilot|surgeon/.test(m.job));
  const score = (m: Model) => (prime.has(m) ? 20 : climate(m) - (grown(m) ? 0.3 : 0) + (featured.has(m) ? 10 : 0));
  const by = (Object.keys(MIX) as Outfit[]).map((r) => ({ r, taken: 0, list: able.filter((m) => m.role === r).sort((a, b) => score(b) - score(a) || (a.id < b.id ? -1 : 1)) }));
  for (const m of w.models) if (m.role !== 'player') m.common = false; else mix?.reserve(m);
  let saved = 0;
  let n0 = 0;
  for (const m of w.models) if (m.kit) {
    m.common = true; featured.add(m); prime.delete(m); mix?.take(m.role, m);
    n0 += seatsOf(m.kit);
    const b = by.find((q) => q.r === m.role);
    if (b && mix) b.taken += seatsOf(m.kit);
  }
  for (let n = n0; n < limit || (bonus && n - limit < Math.min(bonus.most, Math.floor(saved / n / bonus.each))); n++) {
    let best: (typeof by)[number] | undefined, low = Infinity;
    if (mix) for (const b of by) b.list = b.list.filter((m) => !mix.has(m));
    for (const b of by) {
      const v = b.taken / MIX[b.r]! / (mix && (b.r === 'student' || b.r === 'casual') && prime.has(b.list[0]) ? 2 : 1);
      if ((mix ? 0 : b.taken) < b.list.length && v < low) { best = b; low = v; }
    }
    if (!best) break;
    if (mix) {
      const top = score(best.list[0]), m = mix.next(best.r, best.list.filter((q) => score(q) === top))!;
      mix.take(best.r, m); best.taken++; m.common = true;
      if (bonus) saved += bonus.saves(m);
    } else { const m = best.list[best.taken++]; m.common = true; if (bonus) saved += bonus.saves(m); }
  }
}

function affinity(role: Outfit, m: Model) {
  if (m.kit) return dresses(m.kit, role) ? 1 : 0;
  const t = tagsOf(m), g = grown(m), top = prime.has(m);
  switch (role) {
    case 'student': return m.role === 'student' ? 1 : m.role === 'casual' ? (g ? (top ? 0.5 : 0.12) : top ? 0.8 : 0.55) : m.role === 'staff' && FACULTY.test(m.job) ? 0.08 : 0;
    case 'casual': return m.role === 'casual' ? (g && !top ? 0.7 : 1) : m.role === 'student' ? (top ? 0.7 : 0.45) : m.role === 'staff' && FACULTY.test(m.job) ? 0.25 : 0;
    case 'athlete': return m.role === 'athlete' ? 1 : m.role === 'student' && !m.backpack && SPORT.test(`${t} ${m.id}`) ? 0.2 : 0;
    default: return m.role === role ? 1 : 0;
  }
}

function favour(pool: Offer[]): Offer[] {
  let best = 0, rest = 0, n = 0, had = 0;
  for (const p of pool) {
    if (!prime.has(p.m)) { rest += p.w; continue; }
    n += p.part!; had += p.w;
    p.w = Math.max(0.8, Math.sqrt(p.w)) * youth(p.m); best += p.w;
  }
  if (!best) return pool;
  const share = rest ? Math.max(had / (had + rest), Math.min(1, n * EACH)) : 1;
  if (share >= 1) pool = pool.filter((p) => prime.has(p.m));
  let left = 0;
  for (const p of pool) if (p.part === undefined) left += (p.w = Math.sqrt(p.w));
  for (const p of pool) p.w = p.part !== undefined ? (4 * p.w * share) / best : (4 * p.w * (1 - share)) / left;
  return pool;
}

export class Lineup {
  private w: Wardrobe;
  private kept = new Map<string, Model>();
  private worn = new Map<number, Wearer>();
  private count = new Map<Model, number>();
  private owed = new Map<Model, number>();
  private pools = new Map<string, Offer[]>();
  readonly renewed: boolean;
  private led: boolean;
  constructor(w: Wardrobe) {
    this.w = w;
    for (const m of w.models) if (m.kit) { featured.add(m); prime.delete(m); }
    this.renewed = w.models.filter((m) => m.common && !m.kit && newer(m) && (m.role === 'student' || m.role === 'casual')).length >= REPLACED;
    this.led = this.renewed || w.models.some((m) => m.common && prime.has(m));
    w.streetStaff = this.renewed ? newer : null;
    if (this.renewed) for (const m of w.models) if (m.common && !newer(m) && (m.role === 'student' || m.role === 'casual' || m.role === 'athlete')) { m.common = false; m.retired = true; }
  }

  private pool(a: Appearance, role: Outfit) {
    const k = `${role}:${a.backpack}:${!!a.shirt}:${!!a.pants}:${wantedGender(a)}:${takesUnstated(a)}`;
    let p = this.pools.get(k);
    if (p) return p;
    p = this.offer(a, role, false);
    if (!p.length && this.renewed) p = this.offer(a, role, true);
    this.pools.set(k, p);
    return p;
  }
  private offer(a: Appearance, role: Outfit, retired: boolean) {
    let p: Offer[] = [];
    const g = wantedGender(a), unstated = takesUnstated(a), able = (m: Model) => wears(m, g, unstated) && (retired ? !!m.retired : m.common && (!this.renewed || newer(m)));
    const own = this.w.models.some((m) => able(m) && (m.role === role || (!!m.kit && dresses(m.kit, role))));
    for (const m of this.w.models) {
      if (!able(m) || !dyeable(m, a, role)) continue;
      let w = affinity(role, m);
      if (this.renewed && role === 'athlete' && !w && m.role === 'casual' && !m.backpack && !grown(m) && SPORT.test(`${tagsOf(m)} ${m.id}`)) w = 0.2;
      if (!own && w && (m.role === 'student' || m.role === 'casual') && role !== 'athlete') w = 1;
      if (role === 'athlete' && !own && !this.renewed && !m.kit) w = 0;
      if (!w) continue;
      const o: Offer = { m, w: w * climate(m) * (newer(m) ? 1.2 : 1) };
      if (prime.has(m)) o.part = Math.min(1, o.w * 1.2);
      if (a.backpack !== undefined && !m.kit && a.backpack !== m.backpack) o.w *= a.backpack ? 0.75 : 0.3;
      p.push(o);
    }
    if (this.led && p.some((o) => newer(o.m))) for (const o of p) if (!newer(o.m)) o.w *= 0.6;
    const kits = p.filter((o) => o.m.kit);
    if (kits.length) p = p.filter((o) => !o.m.kit);
    if (kits.length && p.every((o) => o.m.role === 'staff') && role !== 'staff') p = [];
    if (role !== 'athlete' || this.w.models.some((m) => m.common && m.role === role && prime.has(m) && wears(m, g, unstated))) p = favour(p);
    else for (const o of p) delete o.part;
    if (kits.length) {
      const mass = p.reduce((n, o) => n + o.w, 0), held = p.some((o) => o.part !== undefined);
      for (const o of kits) {
        o.w = mass ? (mass / p.length) * seatsOf(o.m.kit) : 1;
        if (held) o.part = 0; else delete o.part;
        p.push(o);
      }
    }
    return p;
  }

  private name(a: Appearance, key: string) { return `${key}:${!!a.shirt}:${!!a.pants}:${a.backpack}`; }
  private keptFor(a: Appearance, k: string) {
    const g = wantedGender(a), had = this.kept.get(k);
    return !g || (had && wears(had, g, takesUnstated(a))) ? had : this.kept.get(`${k}:${g}`);
  }
  pick(a: Appearance, role: Outfit, r: number, key: string | null): Model | null | undefined {
    if (!key || !MIX[role] || role === 'staff' || role === 'police' || a.skin || a.model || a.occupation) return undefined;
    const had = this.keptFor(a, this.name(a, key));
    if (had) return had;
    const pool = this.pool(a, role);
    let mass = 0;
    for (const p of pool) mass += p.w;
    if (!mass) return undefined;
    const cover = this.renewed ? 1 : Math.min(1, pool.reduce((n, p) => n + (p.m.kit ? Math.max(ENOUGH, seatsOf(p.m.kit)) : 1), 0) / (wantedGender(a) ? ENOUGH / 2 : ENOUGH));
    if (r >= cover) return null;
    let u = (r / cover) * mass, m = pool[pool.length - 1].m;
    for (const p of pool) if ((u -= p.w) <= 0) { m = p.m; break; }
    return m;
  }

  place(owner: number, a: Appearance, role: Outfit, r: number, key: string, model: Model, x: number, z: number, spot: () => Spot | null): Model {
    const g = wantedGender(a), unstated = takesUnstated(a), name = this.name(a, key), had = this.kept.get(name);
    const k = g && had && !wears(had, g, unstated) ? `${name}:${g}` : name;
    this.drop(owner);
    let m = this.kept.get(k);
    if (m && !wears(m, g, unstated)) m = undefined;
    if (!m) {
      const pool = this.pool(a, role);
      m = a.shirt || a.pants || !pool.length ? model : this.spread(pool, wears(model, g, unstated) ? model : pool[0].m, r, key, x, z);
      if (this.kept.size > 4000) this.kept.delete(this.kept.keys().next().value!);
    } else this.kept.delete(k);
    this.kept.set(k, m);
    this.join(owner, key, m, spot);
    return m;
  }
  join(owner: number, key: string, model: Model, spot: () => Spot | null, kit?: KitLook) {
    this.drop(owner);
    this.worn.set(owner, { model, key, spot, kit });
    this.count.set(model, (this.count.get(model) ?? 0) + 1);
  }

  combine(owner: number, key: string, model: Model, x: number, z: number, draw: (variant: number) => KitLook): KitLook {
    const had = this.combos.get(key);
    if (had?.model === model) { this.wear(owner, had.kit); return had.kit; }
    const near: [KitLook, number][] = [];
    for (const [o, w] of this.worn) {
      if (o === owner || w.key === key || !w.kit) continue;
      const s = w.spot();
      if (!s?.on) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < NEAR) near.push([w.kit, (d < BESIDE ? 1 : 0.5 * (1 - d / NEAR)) * (w.model === model ? 1 : 0.5)]);
    }
    let best = draw(0);
    if (near.length) {
      const cost = (k: KitLook) => near.reduce((t, [o, w]) => t + w * (likeness(k, o) ** 2 + 0.3 * sameShade(k, o)), 0);
      let low = cost(best);
      for (let v = 1; v < 6 && low > 0.12; v++) {
        const k = draw(v), c = cost(k) + 0.02;
        if (c < low) { low = c; best = k; }
      }
    }
    if (this.combos.size > 4000) this.combos.delete(this.combos.keys().next().value!);
    this.combos.set(key, { model, kit: best });
    this.wear(owner, best);
    return best;
  }
  private combos = new Map<string, { model: Model; kit: KitLook }>();
  private wear(owner: number, kit: KitLook) { const w = this.worn.get(owner); if (w) w.kit = kit; }

  private back: (() => void)[] = []; private waiting: (() => void)[] = [];
  defer(a: Appearance, key: string, cast: () => void, back = false) { (back || !!this.keptFor(a, this.name(a, key)) ? this.back : this.waiting).push(cast); }
  settle() {
    if (!this.back.length && !this.waiting.length) return;
    const due = this.back.concat(this.waiting); this.back = []; this.waiting = [];
    for (const cast of due) cast();
  }

  private spread(pool: Offer[], first: Model, r: number, key: string, x: number, z: number) {
    if (pool.length < 2) return first;
    const crowd = new Map<Model, number>();
    for (const o of this.worn.values()) {
      if (o.key === key) continue;
      const s = o.spot();
      if (!s?.on) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (!this.led) { if (d < NEAR) crowd.set(o.model, (crowd.get(o.model) ?? 0) + (d < BESIDE ? 1 : 0.25 * (1 - d / NEAR))); }
      else if (d < APART) crowd.set(o.model, (crowd.get(o.model) ?? 0) + (d < BESIDE ? 1 : NEARBY * (1 - (d - BESIDE) / (APART - BESIDE) * 0.6)));
    }
    let mass = 0;
    for (const p of pool) mass += p.w;
    const total = Math.max(20, this.worn.size), held = pool.some((p) => p.part !== undefined);
    if (held) for (const p of pool) this.owe(p.m, p.w / mass);
    let best = first, top = -Infinity;
    pool.forEach((p, i) => {
      const n = this.count.get(p.m) ?? 0, due = p.w / mass;

      const twins = (crowd.get(p.m) ?? 0) / (p.m.kit ? seatsOf(p.m.kit) * 2 : 1);
      const whim = (p.m === first ? 0.6 : (((r * 9973 + i * 0.618034) % 1) * 0.5)) * 2 - twins * 20;
      const v = held ? 1.2 * (this.owed.get(p.m) ?? 0) + whim
        : Math.log(p.w) + whim - Math.max(0, n / total - (p.m.kit ? due : Math.min(0.07, due))) * 60;
      if (v > top) { top = v; best = p.m; }
    });
    if (held) this.owe(best, -1);
    return best;
  }

  private owe(m: Model, d: number) { this.owed.set(m, Math.max(-8, Math.min(8, (this.owed.get(m) ?? 0) + d))); }

  owns(a: Appearance, role: Outfit, m: Model | null) { return !!m && !a.skin && !a.model && !a.occupation && (role === 'student' || role === 'casual' || role === 'athlete'); }

  drop(owner: number) {
    const o = this.worn.get(owner);
    if (!o) return;
    this.worn.delete(owner); this.count.set(o.model, this.count.get(o.model)! - 1);
  }
}
