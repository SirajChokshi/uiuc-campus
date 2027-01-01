import { creep, FREE_AT, OUT_AT, REGROW, SLOW, SOAK } from './rules.ts';
import { caughtTough, cooledFor } from './hard-fire-sim/balance.ts';
import type { Sim } from './sim.ts';

const LAG = 0.6;
const SPARE = 1.0;
const LOSS = 25;
const STEP = 0.2;

type Sort = 'victim' | 'stakes' | 'hazard' | 'spread' | 'flare' | 'surge';
interface Risk {
  sort: Sort;
  at: number;
  src: number[];
  rest: number[];
  left: number;
  again: number;
  need: number;
  weight: number;
  harm: number;
  alts?: { src: number; left: number }[];
}
interface Job { at: number; to: number }
interface Run { loss: number; time: number; first: number; hold: number }

export class Pilot {
  private sim: Sim;
  private choice = -1;
  private until = -1;
  private sig = '';
  private main = -1;
  private tally = 0;
  private hold = 0;

  constructor(sim: Sim) { this.sim = sim; }
  reset() { this.until = -1; }

  pick(keep: number): number {
    const s = this.sim;
    const sig = this.signature();
    if (sig === this.sig && s.t < this.until && s.targetable(this.choice)) return this.choice;
    const cur = this.choice >= 0 && s.targetable(this.choice) ? this.choice : s.targetable(keep) ? keep : -1;
    if (cur >= 0 && cur === this.choice && !s.cells[cur].lit && s.saves + s.setbacks * 100 === this.tally) return cur;
    if (this.hold > s.t && cur === this.choice && s.cells[cur]?.lit) return cur;
    this.tally = s.saves + s.setbacks * 100;
    this.sig = sig; this.until = s.t + 0.2;
    return (this.choice = this.plan(cur, keep));
  }

  private signature() {
    const s = this.sim;
    let g = '';
    for (const c of s.cells) g += c.lit ? '1' : c.embers ? 'e' : '0';
    for (const k of s.chains) g += `,${k.next}`;
    for (const v of s.victims) g += v.state[1];
    for (const h of s.hazards) g += h.state[1];
    for (const k of s.stakes) g += k.state[1];
    return g + (s.saves + s.setbacks * 100);
  }

  private risks(flow: number): Risk[] {
    const s = this.sim, C = s.cells, out: Risk[] = [];
    const harm = (i: number | undefined, heat = 0.9) => (i !== undefined && C[i] && !C[i].lit && !C[i].spec.hazard ? C[i].spec.tough * heat : 0);
    const base = { rest: [] as number[], again: 0, need: 0, weight: 1, harm: 0 };
    for (const v of s.victims) if (s.active(v) && v.blockers.some((b) => C[b].heat > FREE_AT)) out.push({ ...base, sort: 'victim', at: s.blocker(v), src: v.blockers, left: v.clock.left, weight: 1.25 });
    for (const k of s.stakes) if (k.state === 'live' && C[k.at].lit) out.push({ ...base, sort: 'stakes', at: k.at, src: [k.at], left: k.clock.left, harm: harm(k.catches) || s.cost(k.at) * 0.5 + 1 });
    for (const h of s.hazards) if (s.heating(h)) out.push({ ...base, sort: 'hazard', at: h.at, src: [h.source], left: h.clock.left, again: cooledFor(s, h), need: s.cost(h.at) / flow, harm: harm(h.catches) + C[h.source].spec.tough * 0.4 });
    for (const k of s.chains) {
      if (k.next < 0) continue;
      const src = s.feeders(k, k.next), alts = this.alts(k);
      const fresh = k.every / (creep(C[k.from].heat) * s.pace(k, k.from, k.next));
      const rest = [...new Set(alts.map((a) => a.src))].filter((i) => !src.includes(i));
      out.push({ ...base, sort: 'spread', at: k.next, src, rest, alts, left: s.spreadLeft(k), again: k.hold + fresh, need: s.cost(k.next) / flow, harm: caughtTough(C[k.next].spec.tough) });
    }
    for (const f of s.flares) if (C[f.at].embers) out.push({ ...base, sort: 'flare', at: f.at, src: [], left: (1 - C[f.at].warm) * f.after, need: s.cost(f.at) / flow, harm: C[f.at].spec.tough * f.heat });
    for (const g of s.surges) if (C[g.at]?.lit) {
      const k = g.catches.find((i) => !C[i].burned);
      out.push({ ...base, sort: 'surge', at: g.at, src: [g.at], left: g.surge.every - g.surge.t, again: g.surge.every, harm: harm(k, 0.75) + C[g.at].spec.tough * 0.2 });
    }
    return out;
  }

  private alts(k: Sim['chains'][number]) {
    const s = this.sim, C = s.cells, best = new Map<number, { src: number; left: number }>();
    const consider = (from: number, to: number) => {
      const c = C[to];
      if (!C[from]?.lit || !c || to === k.next || c.lit || c.burned || c.pending || c.held || c.soaked > 0 || s.chains.some((q) => q.next === to)) return;
      const left = k.every / (creep(C[from].heat) * s.pace(k, from, to));
      if (left < (best.get(to)?.left ?? Infinity)) best.set(to, { src: from, left });
    };
    if (k.links) for (const e of k.links) consider(e.from, e.to);
    else k.row.forEach((i, j) => { consider(i, k.row[j + 1]); consider(i, k.row[j - 1]); });
    return [...best.values()].sort((a, b) => a.left - b.left).slice(0, 4);
  }

  private plan(cur: number, keep: number): number {
    const s = this.sim, C = s.cells, flow = Math.min(1.5, Math.max(0.5, s.flow));
    const lit = C.filter((c) => c.lit).map((c) => c.i);
    if (!lit.length) { this.main = -1; return -1; }
    const risks = this.risks(flow);
    const cheap = [...lit].sort((a, b) => s.cost(a) - s.cost(b) || a - b);
    if (!risks.length) {
      const stay = lit.includes(this.main) ? this.main : lit.includes(keep) ? keep : -1;
      this.main = stay >= 0 && (stay === this.main || s.cost(stay) < s.cost(cheap[0]) + 1) ? stay : cheap[0];
      return this.main;
    }

    const jobs: Job[] = cheap.map((at) => ({ at, to: 0 }));
    if (risks.length > 1) for (const r of risks) if (r.sort === 'victim') for (const b of r.src) if (C[b].heat > FREE_AT && !jobs.some((j) => j.at === b && j.to)) jobs.push({ at: b, to: FREE_AT });

    const tied = (j: Job) => risks.some((r) => r.src.includes(j.at) || r.rest.includes(j.at)) || (j.at === cur && s.cost(cur) < 4);
    const front = jobs.filter(tied), back = jobs.filter((j) => !tied(j));
    const urgency = (j: Job) => Math.min(...risks.filter((r) => r.src.includes(j.at) || r.rest.includes(j.at)).map((r) => r.left));
    front.sort((a, b) => (urgency(a) === urgency(b) ? 0 : urgency(a) - urgency(b)) || a.to - b.to);

    const orders: Job[][] = [];
    const lead = front.slice(0, 5), tail = [...front.slice(5), ...back].filter((j) => !j.to), depth = lead.length > 4 ? 2 : 3;
    const walk = (done: Job[], left: Job[]) => {
      if (!left.length || done.length === depth) { orders.push([...done, ...left.filter((j) => !j.to), ...tail]); return; }
      for (const j of left) walk([...done, j], left.filter((q) => q !== j && !(q.at === j.at && !j.to)));
    };
    walk([], lead);
    const soft = risks.some((r) => r.sort !== 'victim' && r.sort !== 'stakes');

    const model = new Model(s, risks, flow, cur);
    let best: Run | null = null, bestJob = -1, low = Infinity;
    const judge = (o: Job[], mode: number) => {
      const r = model.run(o, mode), head = o[0]?.at ?? -1;
      let score = r.loss * LOSS + r.time;
      if (head === this.main) score -= 1.5;
      for (const j of o) if (j.to) score += 6;
      if (risks.some((q) => q.sort === 'victim' && q.src.includes(head))) score -= 2;
      if (r.first === cur) score -= 0.6;
      if (score < low - 1e-6) { low = score; best = r; bestJob = head; }
      return { o, score, loss: r.loss };
    };
    const tried = orders.map((o) => judge(o, 0));
    if (soft && tried.every((q) => q.loss > 0)) for (const q of tried.sort((a, b) => a.score - b.score).slice(0, 6)) { judge(q.o, 2); judge(q.o, 1); }
    this.main = bestJob;
    const won = best as Run | null;
    this.hold = won && won.hold > 0 ? s.t + won.hold : 0;
    let pick = won && won.first >= 0 ? won.first : cheap[0];
    if (!s.targetable(pick)) pick = bestJob >= 0 && s.targetable(bestJob) ? bestJob : cheap[0];
    return pick;
  }
}

class Model {
  private heat0: number[]; private tough: number[]; private risks: Risk[]; private flow: number; private cur: number;
  private gap: (a: number, b: number) => number;
  constructor(s: Sim, risks: Risk[], flow: number, cur: number) {
    this.heat0 = s.cells.map((c) => c.heat); this.tough = s.cells.map((c) => c.tough);
    this.risks = risks; this.flow = flow; this.cur = cur;
    const posts = s.cells.map((c) => c.spec.post);
    const spread = posts.some(Boolean);
    this.gap = !spread ? () => LAG : (a, b) => {
      const p = posts[a], q = posts[b];
      const d = p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0;
      return d > 15 ? LAG + 2 + d / 10 : LAG;
    };
  }

  run(order: Job[], mode: number): Run {
    const heat = this.heat0.slice(), T = this.tough, R = this.risks, n = R.length;
    const left = R.map((r) => (r.sort === 'victim' || r.sort === 'stakes' ? Math.max(Math.min(r.left, 0.3), r.left - Math.min(1, r.left * 0.15)) : r.left)), done = R.map(() => false), moved = R.map(() => false);
    const live: number[] = [];
    heat.forEach((h, i) => { if (h > 0) live.push(i); });
    let t = 0, cur = this.cur, loss = 0, harm = 0, first = -1, hold = 0;

    const turned: (number[] | undefined)[] = [], used = R.map(() => 0);
    const srcOf = (k: number) => turned[k] ?? (moved[k] ? R[k].rest : R[k].src);
    const work = (i: number, to: number) => Math.max(0, heat[i] - Math.max(to, OUT_AT)) * T[i] / this.flow;
    const lag = (i: number) => (i === cur ? 0 : this.gap(cur, i));

    const fail = (k: number) => {
      const r = R[k];
      loss += r.weight; harm += r.harm;
      if (r.sort === 'surge') { left[k] = r.again; heat[r.at] = Math.min(1, heat[r.at] + 0.3); } else done[k] = true;
    };
    const check = () => {
      for (let k = 0; k < n; k++) {
        if (done[k]) continue;
        const r = R[k];
        if (r.sort === 'victim') { if (r.src.every((b) => heat[b] <= FREE_AT + 1e-6)) done[k] = true; }
        else if (r.sort === 'flare') { if (!live.some((i) => heat[i] > 0)) done[k] = true; }
        else if (!srcOf(k).some((i) => heat[i] > 0)) {
          const a = r.alts?.find((q, j) => j >= used[k] && heat[q.src] > 0);
          if (a) { turned[k] = [a.src]; left[k] = a.left; } else if (!moved[k] && r.rest.some((i) => heat[i] > 0)) { turned[k] = undefined; moved[k] = true; left[k] = Math.max(left[k], r.again * 0.4); } else done[k] = true;
        }
      }
    };
    const rate = (k: number, on: number) => {
      const r = R[k];
      if (on < 0) return 1;
      switch (r.sort) {
        case 'victim': return r.src.includes(on) ? SLOW.victim : 1;
        case 'stakes': return on === r.at ? SLOW.stakes : 1;
        case 'hazard': return on === r.at ? SLOW.hazard : 1;
        case 'spread': case 'flare': return on === r.at ? 0 : 1;
        case 'surge': return 1;
        default: { const never: never = r.sort; return never; }
      }
    };
    const pass = (dt: number, on: number) => {
      t += dt;
      for (const i of live) if (i !== on && heat[i] > 0) heat[i] = Math.min(1, heat[i] + dt * REGROW);
      if (on >= 0 && heat[on] > 0) { heat[on] -= (dt * this.flow) / T[on]; if (heat[on] < OUT_AT) heat[on] = 0; }
      check();
      for (let k = 0; k < n; k++) {
        if (done[k]) continue;
        left[k] -= dt * rate(k, on);
        if (left[k] > 0) continue;
        if (R[k].sort === 'surge' && on === R[k].at) left[k] = R[k].again; else fail(k);
      }
    };
    const go = (i: number) => {
      if (first < 0) first = i;
      if (i !== cur) { const d = this.gap(cur, i); cur = i; pass(d, -1); }
    };

    const cooled = new Set<number>();
    const hardNeed = (k: number) => {
      const r = R[k];
      let w = 0, m = 0;
      for (const b of r.src) { const x = work(b, r.sort === 'victim' ? FREE_AT : 0); if (x > 0) { w += x; m++; } }
      return { w, used: w * SLOW.victim + LAG * Math.max(0, m - 1) };
    };

    const needOf = (k: number) => (R[k].sort === 'surge' ? 0.4 : cooled.has(k) ? SOAK / this.flow : R[k].need);
    const slowOf = (k: number) => (R[k].sort === 'hazard' ? SLOW.hazard : R[k].sort === 'surge' ? 1 : 0);

    const aside = (job: Job): number => {
      const w = lag(job.at) + work(job.at, job.to);
      let open: number[] | null = null, peak = -1;
      for (let k = 0; k < n; k++) if (!done[k] && R[k].sort === 'surge' && R[k].at === cur && left[k] < 2.5) peak = Math.max(peak, left[k]);
      for (let k = 0; k < n; k++) {
        if (done[k]) continue;
        const r = R[k];
        if (r.sort === 'victim' || r.sort === 'stakes') continue;
        if (left[k] > w + 6 && r.sort !== 'flare') continue;
        const d = lag(r.at), need = needOf(k), src = srcOf(k);
        if (r.sort === 'surge' ? cur === r.at || left[k] < d : left[k] < d + need * slowOf(k) + 0.05) continue;
        if (!job.to && src.length && src.every((i) => i === job.at || heat[i] <= 0) && w + SPARE <= left[k]) continue;
        if (r.sort === 'flare' && !job.to && w + SPARE <= left[k] && live.every((i) => i === job.at || heat[i] <= 0)) continue;
        if (peak >= 0 && r.sort !== 'surge' && left[k] > peak + LAG + need * slowOf(k) + 0.2) continue;
        if (mode === 1) {
          let guarded = false;
          for (let q = 0; q < n; q++) if (!done[q] && (R[q].sort === 'victim' || R[q].sort === 'stakes') && R[q].src.includes(job.at)) {
            const h = hardNeed(q);
            if (h.used <= left[q] && h.used + d + need + LAG + 0.3 > left[q]) guarded = true;
          }
          if (guarded) continue;
        }
        (open ??= []).push(k);
      }
      if (!open) return -1;
      open.sort((x, y) => left[x] - left[y]);
      const k = open[0];
      if (R[k].sort === 'flare' && (cur === R[k].at || (this.cur < 0 && t === 0))) return k;
      if (mode === 2 && R[k].sort !== 'surge' && !cooled.has(k) && left[k] < w + SPARE) return k;
      if (R[k].sort === 'hazard' && !cooled.has(k) && !job.to && R[k].src[0] === job.at && R[k].again > left[k] + 3 && R[k].again > w + 2) return k;
      let start = Infinity;
      for (let j = open.length - 1; j >= 0; j--) {
        const q = open[j], need = needOf(q);
        const own = left[q] - LAG - need * slowOf(q) - SPARE - (R[q].sort === 'surge' ? 0.4 : 0.3);
        start = Math.min(own, start - LAG - need);
      }
      if (start > 0) return -1;
      if (R[k].sort === 'surge' && left[k] > LAG + SPARE + 0.6) return open.find((q) => R[q].sort !== 'surge') ?? -1;
      return k;
    };

    const tend = (k: number) => {
      const r = R[k];
      if (first < 0 && r.sort === 'surge') hold = left[k] + 0.1;
      go(r.at);
      if (done[k]) return;
      if (r.sort === 'surge') { const w = left[k] + 0.05; for (let x = 0; x < w && !done[k]; x += STEP) pass(Math.min(STEP, w - x), r.at); return; }
      const need = needOf(k);
      pass(need, r.at);
      if (done[k]) return;
      cooled.add(k);
      if (r.sort === 'flare') { done[k] = true; return; }
      left[k] = r.again; turned[k] = undefined;
      while (r.alts && used[k] < r.alts.length) {
        const a = r.alts[used[k]++];
        if (heat[a.src] > 0) { turned[k] = [a.src]; left[k] = a.left; break; }
      }
    };

    let guard = 0;
    for (const job of order) {
      while (heat[job.at] > job.to && guard++ < 400 && t < 90) {
        const k = aside(job);
        if (k >= 0) { tend(k); continue; }
        go(job.at);
        let horizon = work(job.at, job.to) + 0.01;
        for (let q = 0; q < n; q++) if (!done[q] && R[q].sort !== 'victim' && R[q].sort !== 'stakes') horizon = Math.min(horizon, Math.max(STEP, left[q] - 2 - 2 * n));
        for (let q = 0; q < n; q++) if (!done[q]) horizon = Math.min(horizon, Math.max(0.05, left[q] + 0.01));
        const before = heat[job.at];
        pass(Math.max(0.02, Math.min(horizon, 1)), job.at);
        if (before === heat[job.at]) break;
      }
    }
    for (const i of live) if (heat[i] > 0) harm += work(i, 0);
    return { loss, time: t + harm, first, hold };
  }
}
