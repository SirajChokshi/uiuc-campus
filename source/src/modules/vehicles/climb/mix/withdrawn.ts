import type { AssetEntry } from '../../../../core/assets.ts';
import { isHifi, texelsHeld, tiersOf } from '../../../../core/hifi.ts';
import { chooseAssets, isRare, KIND_OF, matchAssets, seasonOf, type Role } from '../../assets.ts';

const WITHDRAWN: Record<string, readonly [string, string]> = {
  veh_car_sedan_hybrid: ['veh_car_sedan_fastback', 'hifi/vehicles/veh_car_sedan_hybrid/'],
  veh_car_crossover_electric: ['veh_car_crossover', 'hifi/vehicles/veh_car_crossover_electric/'],
  veh_car_sedan_beater: ['veh_car_sedan_fullsize', 'hifi/vehicles/veh_car_sedan_beater/'],
};

const PLAIN = new Set(['veh_car_sedan_economy', 'veh_car_sedan_electric', 'veh_car_suv_offroad', 'veh_car_hatchback_small', 'veh_car_wagon', 'veh_car_coupe_retro']);

const plain = (e: AssetEntry) => PLAIN.has(e.id) && e.extra?.cabin_spec !== 1;

const WEIGHT: Partial<Record<Role, readonly [number, number]>> = { suv: [34, 30], sedan: [27, 34], pickup: [12, 11], hatchback: [11, 14], van: [7, 5], sports: [2.5, 4] };
const PER = 6, DIMS = 2 * PER;
const zeros = () => new Array<number>(DIMS).fill(0);

const AREAS: number[] = [];
for (let i = -2; i <= 2; i++) for (let j = -2; j <= 4; j++) AREAS.push((((i * 7 + j * 13) % 997) + 997) % 997);

const civic = (e: AssetEntry) => isHifi(e) && !isRare(e) && !seasonOf(e);

function withdrawn(e: AssetEntry) {
  if (!Object.hasOwn(WITHDRAWN, e.id) || e.extra?.cabin_spec === 1) return false;
  const dir = (e.path ?? '').replace(/[^/]*$/, '');
  return !dir || dir === WITHDRAWN[e.id][1];
}

type Lod = NonNullable<AssetEntry['lods']>[number] & { texels_at?: Record<string, number> };

function costOf(e: AssetEntry, maxTex: number): number[] {
  const lods = (e.lods ?? []) as Lod[], all = [...new Set(lods.filter((l) => l.path).map((l) => l.level))].sort((a, b) => a - b);
  const most = maxTex <= 512 ? 60000 : maxTex > 1024 ? 300000 : 200000, lv = tiersOf(e, most, 15000, all);
  const at = (i: number | undefined) => lods.find((l) => l.level === i);
  return [at(lv[0]), at(lv[1] ?? lv[0]), at(lv.at(-1))].flatMap((l, i) => {
    const cap = i ? Math.max(Math.min(maxTex, 256), maxTex >> i) : maxTex;
    return [l?.triangles ?? 0, l ? texelsHeld(l, cap) : 0];
  });
}

interface Kind {
  role: Role; w: readonly [number, number]; own: boolean;
  fine: AssetEntry[];
  fixed: AssetEntry[][];
  picks: AssetEntry[][];
  share: number[];
  had: number[];
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export class Withdrawals {
  private gone = new Map<string, AssetEntry>();
  private heirs = new Set<AssetEntry>();
  private before: AssetEntry[];
  private roles = new Set<Role>();
  private pool: AssetEntry[] | null = null;
  private plans = new Map<string, Map<number, Map<Role, AssetEntry[]>>>();

  constructor(kept: AssetEntry[], heir: Map<string, AssetEntry>) {
    this.before = kept;
    const byId = new Map(kept.map((e) => [e.id, e]));
    for (const e of kept) {
      if (!withdrawn(e)) continue;
      const to = byId.get(WITHDRAWN[e.id][0]);
      if (!to || !civic(to) || withdrawn(to)) continue;
      const roles = (Object.keys(KIND_OF) as Role[]).filter((r) => r !== 'taxi' && matchAssets([e], r).length);
      if (!roles.length || !roles.every((r) => matchAssets([to], r).length)) continue;
      this.gone.set(e.id, to); heir.set(e.id, to); this.heirs.add(to);
      for (const r of roles) this.roles.add(r);
    }
    if (this.gone.size) for (const [id, to] of heir) if (this.gone.has(to.id)) heir.set(id, this.gone.get(to.id)!);
  }

  without(kept: AssetEntry[]) { return this.gone.size ? kept.filter((e) => !this.gone.has(e.id)) : kept; }

  choose(pool: AssetEntry[], role: Role, n: number, area: number, maxTex: number): AssetEntry[] {
    if (!this.roles.size || !(this.roles.has(role) || Object.hasOwn(WEIGHT, role))) return chooseAssets(pool, role, n, area);
    if (this.pool !== pool) { this.pool = pool; this.plans.clear(); }
    const key = `${n}/${maxTex}`;
    let plan = this.plans.get(key);
    if (!plan) this.plans.set(key, (plan = this.plan(pool, n, maxTex)));
    const at = plan.get(area) ?? plan.get(AREAS[area % AREAS.length])!;
    return [...at.get(role)!];
  }

  private plan(pool: AssetEntry[], n: number, maxTex: number) {
    const season = pool.map(seasonOf).find(Boolean), before = this.before.filter((e) => !seasonOf(e) || seasonOf(e) === season);
    const cost = new Map<AssetEntry, number[]>();
    const of = (e: AssetEntry) => { let c = cost.get(e); if (!c) cost.set(e, (c = costOf(e, maxTex))); return c; };
    const put = (t: number[], e: AssetEntry, w: readonly [number, number], k: number) => {
      const c = of(e);
      for (let i = 0; i < PER; i++) { t[i] += c[i] * k * w[0]; t[i + PER] += c[i] * k * w[1]; }
    };
    const add = (t: number[], list: AssetEntry[], w: readonly [number, number], sign = 1) => {
      const common = list.filter((e) => !isRare(e)), use = common.length ? common : list;
      for (const e of use) put(t, e, w, sign / use.length);
    };
    const budget = zeros();
    const kinds: Kind[] = [...new Set([...this.roles, ...(Object.keys(WEIGHT) as Role[])])].map((role) => {
      const own = this.roles.has(role), w = WEIGHT[role] ?? [1, 1], here = matchAssets(pool, role), there = matchAssets(before, role);
      const fine = here.filter(civic);
      const k: Kind = { role, w, own, fine, fixed: [], picks: [], share: fine.map(() => 0), had: fine.map(() => 0) };
      const used = fine.map(() => 0);
      for (const area of AREAS) {
        const was = chooseAssets(there, role, n, area);
        add(budget, was, w);
        const picks = was.filter((e) => fine.includes(e));
        const fixed = was.filter((e) => !fine.includes(e) && !this.gone.has(e.id));
        const count = picks.length + was.filter((e) => this.gone.has(e.id)).length;
        for (const e of picks) k.had[fine.indexOf(e)] += 1 / count / AREAS.length;
        const spare = fine.filter((e) => !picks.includes(e));
        const take = (e: AssetEntry) => { spare.splice(spare.indexOf(e), 1); picks.push(e); };
        for (const e of was) {
          const to = this.gone.get(e.id);
          if (!to || !spare.length) continue;
          const rank = (o: AssetEntry) => (plain(o) ? 2 : 0) + (this.heirs.has(o) ? 1 : 0) + used[fine.indexOf(o)] / AREAS.length;
          take(spare.includes(to) ? to : [...spare].sort((a, b) => rank(a) - rank(b))[0]);
        }
        for (const e of picks) used[fine.indexOf(e)]++;
        k.fixed.push(fixed);
        k.picks.push(picks);
      }
      for (const p of k.picks) for (const e of p) k.share[fine.indexOf(e)] += 1 / p.length / AREAS.length;
      return k;
    });

    const moving = (k: Kind) => k.picks[0].length > 0 && k.picks[0].length < k.fine.length && k.picks.every((p) => p.length === k.picks[0].length);
    const base = zeros(), scale = new Map<Kind, number>();
    for (const k of kinds) {
      let s = 0;
      k.fixed.forEach((f, a) => {
        const all = [...k.picks[a], ...f];
        if (!moving(k)) { add(base, all, k.w); return; }
        const common = all.filter((e) => !isRare(e)).length;
        for (const e of f) if (!isRare(e)) put(base, e, k.w, 1 / common);
        s += k.picks[a].length / common;
      });
      scale.set(k, s);
    }
    const rel = new Map(kinds.filter(moving).map((k) => [k, k.fine.map((e) => {
      const t = zeros(); put(t, e, k.w, scale.get(k)!);
      return t.map((v, i) => (budget[i] ? v / budget[i] : 0));
    })]));
    const still = base.map((v, i) => (budget[i] ? v / budget[i] : 0));
    const start = kinds.map((k) => [...k.share]);
    const total = () => {
      const g = [...still];
      for (const [k, r] of rel) k.share.forEach((x, j) => { for (let i = 0; i < DIMS; i++) g[i] += x * r[j][i]; });
      return g;
    };
    const loss = (g: number[]) => { let t = 0; for (let i = 0; i < DIMS; i++) { const d = g[i] - 0.994; if (d > 0) t += d * d; } return t; };
    for (const [others, lo, hi] of [[false, 0.7, 1.5], [true, 0.6, 1.8], [true, 0.45, 2.5]] as const) {
      const act = kinds.flatMap((k, q) => {
        const r = rel.get(k);
        if (!r || (!k.own && !others)) return [];
        const even = 1 / k.fine.length, s0 = start[q], cap = 1 / k.picks[0].length;
        const top = k.fine.map((e, j) => Math.min(cap, plain(e) ? Math.max(k.had[j], 0.3 * even) : hi * Math.max(s0[j], even)));
        const bot = k.fine.map((_, j) => Math.min(top[j], lo * Math.min(even, s0[j] || even)));
        return [{ k, r, top, bot }];
      });
      let g = total(), l = loss(g);
      for (let step = 0.04; step > 0.0005 && l > 0; step /= 2) {
        for (let pass = 0; pass < 60 && l > 0; pass++) {
          let moved = false;
          for (const { k, r, top, bot } of act) {
            for (let a = 0; a < r.length; a++) for (let b = 0; b < r.length; b++) {
              if (a === b) continue;
              const d = Math.min(step, k.share[a] - bot[a], top[b] - k.share[b]);
              if (d <= 1e-6) continue;
              let t = 0;
              for (let i = 0; i < DIMS; i++) { const v = g[i] + d * (r[b][i] - r[a][i]) - 0.994; if (v > 0) t += v * v; }
              if (t >= l - 1e-12) continue;
              k.share[a] -= d; k.share[b] += d;
              for (let i = 0; i < DIMS; i++) g[i] += d * (r[b][i] - r[a][i]);
              l = t; moved = true;
            }
          }
          if (!moved) break;
        }
      }
      if (Math.max(...g) <= 0.998) break;
    }

    kinds.forEach((k, q) => {
      if (!moving(k) || k.share.every((x, j) => x === start[q][j])) return;
      const m = k.picks[0].length, slots = m * AREAS.length;
      const most = k.fine.map((e, j) => (plain(e) ? Math.max(1, Math.round(Math.max(k.had[j], 0.3 / k.fine.length) * slots)) : AREAS.length));
      const want = k.share.map((x) => x * slots), cnt = want.map((x, j) => Math.min(most[j], Math.floor(x)));
      const order = want.map((_, j) => j).sort((a, b) => (want[b] - cnt[b]) - (want[a] - cnt[a]));
      for (let j = 0, left = slots - sum(cnt); left > 0; j = (j + 1) % order.length) if (cnt[order[j]] < most[order[j]] || (cnt[order[j]] < AREAS.length && cnt.every((c, i) => c >= most[i]))) { cnt[order[j]]++; left--; }
      const left = [...cnt];
      k.picks = AREAS.map((_, a) => {
        const rest = AREAS.length - a;
        const pick = k.fine.map((e, j) => ({ e, j, p: left[j] / rest + (k.picks[a].includes(e) ? 0.5 : 0) }))
          .filter((o) => left[o.j] > 0).sort((x, y) => (left[y.j] >= rest ? 1 : 0) - (left[x.j] >= rest ? 1 : 0) || y.p - x.p).slice(0, m);
        for (const o of pick) left[o.j]--;
        const got = pick.map((o) => o.e);
        for (const e of k.fine) if (got.length < m && !got.includes(e)) got.push(e);
        return got;
      });
    });

    const now = zeros();
    const list = (k: Kind, a: number) => [...k.picks[a], ...k.fixed[a]];
    for (const k of kinds) AREAS.forEach((_, a) => add(now, list(k, a), k.w));
    const over = () => { let s = 0; for (let i = 0; i < DIMS; i++) if (budget[i]) s += (now[i] / budget[i]) ** 16; return s; };
    const done = () => now.every((v, i) => !budget[i] || v <= budget[i] * (1 + 1e-7));
    const uses = new Map<AssetEntry, number>();
    for (const k of kinds) for (const p of k.picks) for (const e of p) uses.set(e, (uses.get(e) ?? 0) + 1);
    const first = new Map(uses);
    for (const [others, floor] of [[false, 0.8], [true, 0.8], [true, 0.6]] as const) {
      for (let round = 0; round < 60 && !done(); round++) {
        let best = over(), swap: [Kind, number, number, AssetEntry] | null = null;
        for (const k of kinds) {
          if (!moving(k) || (!k.own && !others)) continue;
          for (let a = 0; a < AREAS.length; a++) {
            const p = k.picks[a], spare = k.fine.filter((e) => !p.includes(e) && !(plain(e) && (uses.get(e) ?? 0) >= (first.get(e) ?? 0)));
            add(now, list(k, a), k.w, -1);
            for (let i = 0; i < p.length; i++) {
              const old = p[i];
              if ((uses.get(old) ?? 0) - 1 < floor * (first.get(old) ?? 0)) continue;
              for (const e of spare) {
                p[i] = e; add(now, list(k, a), k.w);
                const o = over() * (1 + 0.01 * ((uses.get(e) ?? 0) - (first.get(e) ?? 0)) / AREAS.length);
                add(now, list(k, a), k.w, -1); p[i] = old;
                if (o < best - 1e-9) { best = o; swap = [k, a, i, e]; }
              }
            }
            add(now, list(k, a), k.w);
          }
        }
        if (!swap) break;
        const [k, a, i, e] = swap, old = k.picks[a][i];
        add(now, list(k, a), k.w, -1);
        uses.set(old, uses.get(old)! - 1); uses.set(e, (uses.get(e) ?? 0) + 1);
        k.picks[a][i] = e;
        add(now, list(k, a), k.w);
      }
    }
    return new Map(AREAS.map((area, a) => [area, new Map(kinds.map((k) => [k.role, list(k, a)]))]));
  }
}
