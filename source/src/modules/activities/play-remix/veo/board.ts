import { firstName, type Gender, nameFor } from '../../../characters/api.ts';
import { dist } from '../../graph.ts';
import type { Setting } from './api.ts';
import type { Campus, Stop } from './ground.ts';
import { castGender, drawNamed, groupOf, groupRole, type Namer } from '../persona.ts';

export type DemandKind = 'rush' | 'order' | 'surge';
export type Shape = 'bell' | 'peak' | 'twin' | 'chain';
export const SHAPES: Shape[] = ['bell', 'peak', 'twin', 'chain'];
export const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

export interface Demand {
  kind: DemandKind;
  stop: Stop;
  due: number;
  floor: number;
  tip: number;
  from: number;
  until: number;
  who: string;
  event: string;
}

export type Leg = (a: number, b: number) => number;
export interface Plan3 { shape: Shape; demands: Demand[]; par: number; safe: number[]; bold: number[] }
export interface Board extends Plan3 { home: Stop; leg: Leg }

export const OVERHEAD = 10;
export const FADE = 18;
export const NAMES = ['Priya', 'Marcus', 'Lena', 'Theo', 'Imani', 'Owen', 'Sofia', 'Dev', 'Nadia', 'Wes', 'Jules', 'Sam'];
export const riderNamer: Namer = (g, s, used) => firstName(g, s, NAMES.filter((n) => !used.has(n)));
export const riderName = (g: Gender, n: string) => nameFor(g, n, n, NAMES);
export const hubRole = (stop: Stop) => groupRole(stop.setting === 'sport' ? 'player' : 'rider', groupOf(stop.setting === 'sport' || stop.setting === 'dorm' ? stop.name : null, stop.setting === 'sport'));

const EVENTS: Record<Setting, string[]> = {
  class: ['class lets out', 'the exam ends', 'the lecture ends', 'office hours end'],
  library: ['study group ends', 'the quiet floor closes'],
  dorm: ['the dinner rush starts', 'the floor meeting ends', 'brunch lets out'],
  sport: ['pickup games end', 'spin class ends', 'practice lets out'],
  arts: ['rehearsal ends', 'the recital lets out'],
  other: ['the meeting lets out', 'the tour wraps up'],
};
const LOCAL: [RegExp, string][] = [
  [/noyes|chemistry/i, 'chem lab lets out'], [/mumford|turner|agricultur|bevier/i, 'crop science lets out'], [/lincoln/i, 'the rhetoric seminar ends'],
  [/foellinger/i, 'the big lecture ends'], [/band/i, 'marching practice ends'], [/freer/i, 'yoga class ends'], [/architecture|buell/i, 'studio critique ends'],
  [/psychology/i, 'the psych study ends'], [/wohler|business|wymer/i, 'the case competition ends'], [/english/i, 'poetry workshop ends'], [/animal/i, 'the dairy lecture ends'],
];
export const eventAt = (stop: Stop, rng: () => number) => {
  const own = LOCAL.find(([re]) => re.test(stop.name));
  return own && rng() < 0.6 ? own[1] : pick(EVENTS[stop.setting], rng);
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const pick = <T>(l: readonly T[], rng: () => number) => l[Math.floor(rng() * l.length)];

export function schedule(leg: Leg, order: number[]) {
  let t = 0, at = -1;
  const out = [0, 0, 0];
  for (const h of order) { t += leg(at, h) + OVERHEAD; at = h; out[h] = t; }
  return out;
}
const total = (leg: Leg, order: number[]) => Math.max(...schedule(leg, order));

export const hubCredit = (d: Demand, t: number) => 1 - (1 - d.floor) * clamp((t - d.due) / FADE);
export const tipped = (d: Demand, t: number) => d.tip > 0 && t >= d.from && t <= d.until;

export const legScore = (hub: number, bike: number) => 0.3 * (clamp(hub) + clamp(bike)) + 0.4 * Math.min(clamp(hub), clamp(bike));
export const shiftScore = (legs: number[]) => (legs.length ? legs.reduce((a, b) => a + b, 0) / legs.length : 0);

const between = (easy: number, hard: number) => Math.round(Math.max(easy + 9 + easy * 0.08, Math.min(easy * 1.2 + 14, hard - 6 - (hard - OVERHEAD) * 0.1)));
const roomy = (t: number) => Math.round(t * 1.12 + 12);

export function demands(shape: Shape, stops: Stop[], leg: Leg, rng: () => number): Plan3 {
  const draw = rng(), who = drawNamed(riderNamer, draw, { role: 'rider' }).name;
  const swap = (o: number[]) => (shape === 'peak' ? { bold: [o[0], o[2], o[1]], key: o[1] } : shape === 'chain' ? { bold: [o[2], o[0], o[1]], key: o[0] } : { bold: [o[1], o[0], o[2]], key: o[0] });
  const ranked = ORDERS.map((o) => {
    const { bold, key } = swap(o), gap = schedule(leg, bold)[key] - schedule(leg, o)[key];
    const cost = total(leg, o), detour = total(leg, bold) - cost, far = [o, bold].reduce((t, q) => t + Math.max(0, leg(-1, q[0]) - 42) + Math.max(0, leg(q[0], q[1]) - 45) + Math.max(0, leg(q[1], q[2]) - 45), 0);
    return { o, k: cost * (1 + rng() * 0.2) + far * 4 + Math.max(0, gap - 34) * 1.5 + Math.max(0, 16 - gap) * 3 + Math.max(0, 4 - detour) * 3 };
  }).sort((p, q) => p.k - q.k);
  const safe = ranked[0].o, [x, y, z] = safe, S = schedule(leg, safe);
  const make = (h: number, kind: DemandKind, due: number, floor: number, tip = 5, from = 0, until = due): Demand => {
    const role = hubRole(stops[h]), name = riderName(castGender({ role, name: who, seed: who }), who);
    return {
    kind, stop: stops[h], due, floor, tip, from: Math.round(from), until: Math.round(until), who: name,
    event: kind === 'order' ? `${name} walks off` : kind === 'surge' ? 'the last riders leave' : eventAt(stops[h], rng),
    };
  };
  const out: Demand[] = [];
  let bold: number[];
  switch (shape) {
    case 'bell': {
      bold = [y, x, z];
      const B = schedule(leg, bold);
      out[x] = make(x, 'rush', between(S[x], B[x]), 0.1);
      out[y] = make(y, 'order', roomy(S[y]), 0.5, 25, 0, B[y] + 10);
      out[z] = make(z, 'rush', roomy(Math.max(S[z], B[z])), 0.4);
      break;
    }
    case 'peak': {
      bold = [x, z, y];
      const B = schedule(leg, bold);
      out[x] = make(x, 'rush', roomy(S[x]), 0.4);
      out[y] = make(y, 'rush', between(S[y], B[y]), 0.1);
      out[z] = make(z, 'surge', roomy(S[z]), 0.5, 25, Math.min(B[z] - 8, (S[x] + B[z]) / 2), B[z] + 12);
      break;
    }
    case 'twin': {
      bold = [y, x, z];
      const B = schedule(leg, bold);
      out[x] = make(x, 'rush', between(S[x], B[x]), 0.15);
      out[y] = make(y, 'rush', roomy(S[y]), 0.3, 20, 0, B[y] + 10);
      out[z] = make(z, 'order', roomy(Math.max(S[z], B[z])), 0.5, 5);
      break;
    }
    case 'chain': {
      bold = [z, x, y];
      const B = schedule(leg, bold);
      out[x] = make(x, 'rush', between(S[x], B[x]), 0.3);
      out[y] = make(y, 'rush', Math.round(Math.max(S[y] * 1.1 + 10, Math.min(roomy(S[y]), B[y] - 2))), 0.5);
      out[z] = make(z, 'order', roomy(S[z]), 0.5, 30, 0, B[z] + 10);
      break;
    }
    default: { const never: never = shape; throw new Error(never); }
  }
  return { shape, demands: out, par: Math.max(...S), safe, bold };
}

export function forecast(b: Pick<Plan3, 'demands'>, leg: Leg, order: number[], k = 1) {
  const at = schedule((p, q) => leg(p, q) * k, order);
  let credit = 0, tips = 0;
  b.demands.forEach((d, i) => { credit += hubCredit(d, at[i]) / b.demands.length; if (tipped(d, at[i])) tips += d.tip; });
  return { credit, tips };
}

export const shapeFor = (n: number): Shape => SHAPES[Math.max(0, n) % SHAPES.length];

export function makeBoard(c: Campus, shape: Shape, rng: () => number): Board | null {
  const [lo, hi] = c.big ? [120, 320] : [70, 400];
  for (const k of [1, 1.35, 3]) {
    const fits = (p: Stop, q: Stop, m = 1) => { const d = dist(p.at, q.at); return d >= lo / k && d <= hi * k * m; };
    const ok = (p: Stop, q: Stop, m = 1) => fits(p, q, m) && c.time(p, q) < 52 * k * m;
    const jitter = new Map(c.stops.map((s) => [s, rng() * 2 + (s.hub.mapped ? 0.3 : 0)]));
    const next = (from: Stop, used: Stop[]) => c.stops
      .filter((s) => fits(from, s) && used.every((u) => u.name !== s.name && dist(u.at, s.at) > lo * 0.8))
      .map((s) => ({ s, k: jitter.get(s)! + (used.some((u) => u.setting === s.setting) ? 0 : 0.4) }))
      .sort((p, q) => q.k - p.k).map((q) => q.s);
    for (const a of next(c.home, []).slice(0, 8)) {
      if (!ok(c.home, a)) continue;
      for (const b of next(a, [a]).slice(0, 5)) {
        if (!ok(a, b) || !ok(c.home, b, 1.15)) continue;
        for (const d of next(b, [a, b]).slice(0, 5)) {
          if (!ok(b, d) || !ok(a, d, 1.4) || !ok(c.home, d, 1.6)) continue;
          if (k < 3 && crosses(c, [c.home, a, b, d])) continue;
          const trio = [a, b, d], leg: Leg = (p, q) => c.time(p < 0 ? c.home : trio[p], trio[q]);
          return { home: c.home, leg, ...demands(shape, trio, leg, rng) };
        }
      }
    }
  }
  return null;
}

function crosses(c: Campus, all: Stop[]) {
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const r = c.between(all[i], all[j])!;
    for (let m = 1; m < 4; m++) if (m !== i && m !== j && r.project(all[m].at).d < 14) return true;
  }
  return false;
}
