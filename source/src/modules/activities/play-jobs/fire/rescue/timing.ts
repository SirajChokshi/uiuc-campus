import { hardness, mix } from '../../../packs/jobs/rules.ts';
import type { Recipe } from '../api.ts';
import { FREE_AT, Sim } from '../sim/sim.ts';

export interface Job { what: 'victim' | 'stakes' | 'hazard' | 'chain'; n: number; more?: number }

export interface After { who: number; stakes: number; window: number }

const LONG = 300, DT = 0.1, LAG = 0.8;
const FLOW = 0.92;

export const grace = (level: number) => mix(6, 3.8, hardness(level));

function clocks(r: Recipe, set: (j: Job, now: number) => number): Recipe {
  const out: Recipe = { ...r };
  if (r.victims) out.victims = r.victims.map((v, n) => ({ ...v, fuse: set({ what: 'victim', n }, v.fuse) }));
  if (r.stakes) out.stakes = r.stakes.map((v, n) => ({ ...v, fuse: set({ what: 'stakes', n }, v.fuse) }));
  if (r.hazards) out.hazards = r.hazards.map((v, n) => ({ ...v, fuse: set({ what: 'hazard', n }, v.fuse) }));
  if (r.chains) out.chains = r.chains.map((v, n) => ({ ...v, every: set({ what: 'chain', n }, v.every) }));
  return out;
}

function used(s: Sim, j: Job): number {
  switch (j.what) {
    case 'victim': { const v = s.victims[j.n]; return v.state === 'trapped' ? v.clock.full - v.clock.left : -1; }
    case 'stakes': { const v = s.stakes[j.n]; return v.state === 'live' ? v.clock.full - v.clock.left : -1; }
    case 'hazard': { const v = s.hazards[j.n]; return v.state === 'live' ? v.clock.full - v.clock.left : -1; }
    case 'chain': { const k = s.chains[j.n]; return k.next < 0 ? -1 : s.cells[k.next].warm * k.every; }
    default: { const never: never = j.what; return never; }
  }
}

function target(s: Sim, j: Job, on: number): number {
  switch (j.what) {
    case 'victim': {
      const b = s.victims[j.n].blockers;
      return b.includes(on) && s.cells[on].heat > FREE_AT - 0.1 ? on : b.reduce((x, y) => (s.cells[y].heat > s.cells[x].heat ? y : x));
    }
    case 'stakes': return s.stakes[j.n].at;
    case 'hazard': return s.hazards[j.n].source;
    case 'chain': return s.chains[j.n].next;
    default: { const never: never = j.what; return never; }
  }
}

function rehearse(r: Recipe, jobs: Job[], level: number): number[] {
  const s = new Sim(clocks(r, () => LONG), level), out: number[] = [];
  let on = -1;
  for (const j of jobs) {
    let spent = Math.max(0, used(s, j)), wait = 0;
    for (let k = 0; k < 400; k++) {
      const u = used(s, j);
      if (u < 0) break;
      spent = u;
      const want = target(s, j, on);
      if (want !== on) { on = want; wait = LAG; }
      wait -= DT;
      if (wait <= 0) s.spray(on, DT, FLOW);
      s.tick(DT, wait <= 0 ? on : -1);
      s.take();
    }
    out.push(spent);
  }
  return out;
}

export function lureBites(r: Recipe, level: number): boolean {
  const s = new Sim(r, level);
  let on = -1, wait = 0;
  while (!s.over && s.t < 60 && !s.setbacks) {
    const want = on >= 0 && s.cells[on].lit ? on : s.cells.find((c) => c.lit)?.i ?? -1;
    if (want !== on) { on = want; wait = 0.6; }
    wait -= DT;
    if (wait <= 0) s.spray(on, DT, 1.2);
    s.tick(DT, wait <= 0 ? on : -1);
    s.take();
  }
  return s.setbacks > 0;
}

const tenth = (t: number) => Math.round(t * 10) / 10;

export function timeIt(r: Recipe, jobs: Job[], level: number, most = 12): Recipe {
  const g = grace(level);
  let out = r;
  for (let round = 0; ; round++) {
    const spent = rehearse(out, jobs, level), set = new Map<string, number>();
    let last = 0;
    jobs.forEach((j, i) => {
      last = Math.max(spent[i] + g + (j.more ?? 0), last ? last + 2 : 0);
      set.set(j.what + j.n, tenth(last));
    });
    out = clocks(out, (j, now) => set.get(j.what + j.n) ?? now);
    const lure = out.spots[0];
    if (round >= 7 || lure.tough >= most || lureBites(out, level)) return out;
    out = { ...out, spots: [{ ...lure, tough: Math.min(most, lure.tough + 0.8) }, ...out.spots.slice(1)] };
  }
}

export function timeSwitch(r: Recipe, level: number): Recipe {
  const v = r.victims![0], st = r.stakes![0], b = r.spots[v.blockers[0]], c = r.spots[st.at];
  const [need] = rehearse(r, [{ what: 'victim', n: 0 }], level);
  const fuse = tenth(need + grace(level));
  const rest = (FREE_AT - 0.06) * b.tough, settle = LAG + (((c.lit ?? 1) - 0.06) * c.tough * 0.5) / FLOW;
  const window = tenth(settle + rest * mix(0.62, 0.5, hardness(level)));
  const after: After = { who: 0, stakes: 0, window };
  return { ...clocks(r, (j) => (j.what === 'victim' ? fuse : tenth(fuse + window))), extra: { ...r.extra, after } };
}

export function holdUntil(s: Sim, a: After): () => boolean {
  const v = s.victims[a.who], st = s.stakes[a.stakes];
  let waiting = !!v && !!st?.clock;
  return () => {
    if (!waiting) return false;
    if (st.state !== 'live') { waiting = false; return false; }
    if (v.state === 'trapped') { st.clock.left = Math.max(st.clock.left, v.clock.left + a.window, a.window); return false; }
    waiting = false;
    st.clock.full = st.clock.left = a.window;
    return true;
  };
}
