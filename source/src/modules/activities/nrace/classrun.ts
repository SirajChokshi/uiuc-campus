import type { XZ } from '../../../core/data.ts';
import { dist, Path } from '../graph.ts';
import { kit, type Plan, type Step } from '../plan.ts';
import { isClassroom, namesOf, pick, type Site, type Sites } from '../sites.ts';

export const RUN_FAR = 400;
const RUN_MOST = 470;
const ENOUGH = 4;
const RIDES = 5, RIDE_FAR = 780;
const REST = 3;
const CLASS = /^(academic|university|college|classroom|education|educational|lecture)/;
const ASKED = /^Get to your lecture in (.*?)(?: \(([A-Z]{2,5})\))?$/;
const TOLD = /^Lecture’s about to start in .*?\.( This campus gives you just [^.]* between classes\.)? Hold Shift and run!$/;

export function rideClock(metres: number) {
  const d = Math.max(60, metres - 17);
  return { limit: Math.ceil(d / 8 + 8), par: d / 11 + 3, slow: d / 9 + 5 };
}

export function rideWay(sites: Sites, a: XZ, b: XZ): Path | null {
  const g = sites.graph('bike');
  if (g.empty) return null;
  const ids = g.tree(g.nearest(a), dist(a, b) * 1.8 + 250).pathTo(g.nearest(b));
  if (ids.length < 2) return null;
  const way = g.toPath(ids);
  const pts = way.points.map((q) => q.at);
  const look = Math.min(way.length / 2, 40), s0 = way.project(a, 0, look).s, s1 = way.project(b, way.length - look, way.length).s;
  const mid = [way.sample(s0).at, ...pts.filter((_, i) => way.s[i] > s0 + 0.5 && way.s[i] < s1 - 0.5), way.sample(s1).at];
  const out: XZ[] = [a];
  for (const p of mid) if (dist(p, out[out.length - 1]) > 1) out.push(p);
  if (out.length > 1 && dist(out[out.length - 1], b) <= 1) out.pop();
  out.push(b);
  return new Path(out.map((at) => ({ at, width: 2 })));
}

export function mount(sites: Sites, way: Path): { at: XZ; yaw: number } {
  const free = (s: number) => {
    const p = way.sample(s).at, q = way.sample(s + 6).at, m = way.sample(s + 3).at;
    return !sites.blocked(p, 1) && !sites.blocked(m, 0.7) && !sites.blocked(q, 0.7) && sites.clearLine(p, q) && !sites.fenced(p, q);
  };
  const on = Math.min(way.s[1] ?? 0, 40);
  for (let s = on; s <= Math.min(on + 50, way.length - 20); s += 2) if (free(s)) { const at = way.sample(s).at; return { at, yaw: kit.yawTo(at, way.sample(s + 8).at) }; }
  const at = sites.open(way.sample(0).at, 40, 1.5);
  return { at, yaw: kit.yawTo(at, way.sample(30).at) };
}

export interface ClassRun { step: Step; moved: boolean;   ride?: { length: number; vehicle: NonNullable<Plan['vehicle']>;   carried: boolean } }

interface Choice { hall: Site; ride: boolean }

export class ClassRuns {
  private sites: Sites;
  private real: boolean;
  private recent: string[] = [];
  private chosen = new Map<string, Choice>();
  private nicks?: Map<string, [string, string]>;

  constructor(sites: Sites) {
    this.sites = sites;
    this.real = sites.buildings.filter(isClassroom).length >= 5;
  }

  pool(from: XZ): { halls: Site[]; ride: boolean } {
    const S = this.sites, names = new Set<string>();
    const all = S.buildingsAround(from, 100, 800, CLASS, 80, isClassroom).filter((s) => dist(s.at, from) >= 100 && !names.has(s.name) && !!names.add(s.name));
    const close = all.filter((s) => dist(s.at, from) < RUN_MOST), walk = close.length >= 2 ? S.graph('walk').reachFrom(from, RUN_MOST + 60) : () => Infinity;
    const runs = close.map((s) => ({ s, len: Math.max(dist(s.at, from), walk(s.at)) })).filter((c) => c.len <= RUN_MOST).sort((m, n) => m.len - n.len);
    const near = runs.filter((c) => c.len <= RUN_FAR);
    if (near.length >= ENOUGH || (near.length >= 2 && runs.length >= ENOUGH)) return { halls: (near.length >= ENOUGH ? near : runs.slice(0, ENOUGH)).slice(0, 10).map((c) => c.s), ride: false };
    const ride = S.graph('bike').reachFrom(from, 1300);
    const far = all.map((s) => ({ s, len: ride(s.at) })).filter((c) => c.len >= 300 && Number.isFinite(c.len)).sort((m, n) => m.len - n.len);
    const first = far[0]?.len ?? 0, most = Math.max(Math.min(RIDE_FAR, first + 260), Math.min(first + 200, far[ENOUGH - 1]?.len ?? Infinity));
    const halls = far.filter((c) => c.len <= most).slice(0, RIDES).map((c) => c.s);
    return halls.length > near.length ? { halls, ride: true } : { halls: near.map((c) => c.s), ride: false };
  }

  choose(p: Plan, from: XZ, n: number, rng: () => number): ClassRun | undefined {
    const s = p.steps[0], was = s.site, asked = ASKED.exec(s.text), told = s.intro && TOLD.exec(s.intro[1]);
    if (!this.real || !was || !asked || !told || p.vehicle) return undefined;
    const key = `${n}:${Math.round(from[0])},${Math.round(from[1])}:${rng()}`;
    let c = this.chosen.get(key);
    if (!c) {
      const { halls, ride } = this.pool(from);
      if (!halls.length) return undefined;
      const rested = this.recent.slice(0, Math.min(REST, Math.max(1, halls.length - 2), halls.length - 1)), fresh = halls.filter((h) => !rested.includes(h.name));
      const kept = !ride && n === 0 ? fresh.find((h) => h.id === was.id) : undefined;
      c = { hall: kept ?? (ride && n === 0 && !this.recent.length ? fresh[0] : pick(fresh, rng)), ride };
      if (this.chosen.size > 30) this.chosen.delete(this.chosen.keys().next().value!);
      this.chosen.set(key, c);
      this.recent = [c.hall.name, ...this.recent.filter((q) => q !== c!.hall.name)].slice(0, REST);
    }
    const { hall } = c, bell = told[1] ?? '';
    let step = s;
    if (hall.id !== was.id) {
      const nick = this.nick(hall), lore = [...(bell && s.lore?.[0] ? [s.lore[0]] : []), ...(nick ? [nick[1]] : [])];
      step = { ...s, at: hall.at, site: hall, lore, text: `Get to your lecture in ${nick ? `${hall.name} (${nick[0]})` : hall.name}`,
        intro: [s.intro![0], `Lecture’s about to start in ${nick?.[0] ?? hall.name}.${bell} Hold Shift and run!`] };
    }
    const moved = step !== s, way = c.ride ? rideWay(this.sites, from, hall.at) : null;
    if (!way) return { step, moved };
    const { at, yaw } = mount(this.sites, way);
    return { step, moved, ride: { length: way.length - way.project(at).s, vehicle: { kind: 'bike', at, yaw, seat: true }, carried: !!this.sites.solidAt(from[0], from[1]) } };
  }

  private nick(hall: Site) {
    if (!this.nicks) {
      const called = new Map<string, [string, string]>();
      this.nicks = new Map();
      for (const f of Array.isArray(this.sites.data.flavor) ? this.sites.data.flavor : []) {
        if (typeof f?.description !== 'string' || f.provenance?.status === 'inferred') continue;
        for (const m of f.description.matchAll(/"([A-Z]{2,5})" for the ([A-Z][\w ]+)/g)) called.set(m[2].trim().toLowerCase(), [m[1], f.id]);
        for (const m of f.description.matchAll(/the ([A-Z][\w ]+?), known as ([A-Z]{2,5})\b/g)) called.set(m[1].toLowerCase(), [m[2], f.id]);
      }
      if (called.size) for (const b of this.sites.buildings) { const k = isClassroom(b) && namesOf(b).map((q) => called.get(q)).find(Boolean); if (k) this.nicks.set(b.id, k); }
    }
    return hall.buildingId ? this.nicks.get(hall.buildingId) : undefined;
  }
}
