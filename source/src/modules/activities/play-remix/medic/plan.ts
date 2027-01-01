import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Rng, Roads } from '../../packs/jobs/roads.ts';
import { clamp, hardness, mix } from '../../packs/jobs/rules.ts';
import type { CallDef, CallSpec, Dest, PlanCtx, VenueAsk } from './api.ts';
import { forcedCalls } from './debug.ts';
import { allowance, callsAt, kitsAt, legTime, SEATS, strikesAt, wavesAt } from './model.ts';
import { careFor, driveLen, shownLen, findVenue, forgetPlaces, guessed, used } from './places.ts';
import { DEFS } from './registry.ts';
import { allowedVariants, kindAllowed, planAllowedVariant } from '../../peaceful-missions/jobs/variants.ts';
import type { Plan } from './rounds.ts';
import type { Gender } from '../../../characters/api.ts';
import { castCall, drawName, NAMES } from './people.ts';

export { NAMES };
const shuffled = <T>(a: readonly T[], rng: Rng) => { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };

export const brief = (n: number) => `${callsAt(n)} calls${wavesAt(n).some((w) => w > 1) ? ', some at once,' : ''} building to a rush.`;

const seen: { kind: string; variant: string }[] = [];
export function forgetShifts() { seen.length = 0; forgetPlaces(); }
const lately = (f: (s: { kind: string; variant: string }) => boolean, n = 5) => seen.slice(-n).reduce((t, s, i, a) => t + (f(s) ? (i + 1) / a.length : 0), 0);

export interface Base { roads: Roads; home: XZ; level: number; rng: Rng; rough: boolean; care: Dest[]; names: string[]; seed?: number; drawn?: Record<string, Gender>; strict?: boolean }

export function planCtx(b: Base, o: Partial<PlanCtx> & { from: XZ }, mid?: XZ): PlanCtx {
  const c: PlanCtx = {
    roads: b.roads, home: b.home, near: 150, far: 450, level: b.level, hard: hardness(b.level), step: 0.5, rng: b.rng, avoid: [], rough: b.rough, before: [], shared: false, seats: SEATS, care: b.care,
    venue: (ask: VenueAsk) => {
      const q = { from: ask.from ?? c.from, near: c.near, far: c.far, avoid: c.avoid, rng: b.rng, rough: b.rough, home: b.care[0].stop.center, limit: c.far > 900 ? 1400 : 600, strict: b.strict };
      if (mid && !ask.from && ask.near === undefined) {
        const v = findVenue(b.roads, { ...q, from: mid, near: 0, far: 200 }, { ...ask, fallback: false });
        if (v && dist(v.stop.center, c.from) > 150) { v.stop.leg = b.rough ? driveLen(b.roads, c.from, v.stop.center) : shownLen(b.roads, c.from, v.stop.center); if (v.stop.leg < c.far + 100) return v; }
      }
      return findVenue(b.roads, q, ask);
    },
    name: (role = 'patient') => {
      if (b.seed === undefined) b.seed = Math.floor(b.rng() * 1e6);
      const { name, gender } = drawName(b.names, `${b.seed}:${b.names.join()}`, role);
      (b.drawn ??= {})[name] = gender;
      return name;
    },
    drive: (x, y) => driveLen(b.roads, x, y),
    ...o,
  };
  return c;
}
export const base = (roads: Roads, home: XZ, level: number, rng: Rng, rough = false): Base | null => {
  const care = careFor(roads, home, rng, rough, [home]);
  return care.length ? { roads, home, level, rng, rough, care, names: [] } : null;
};

function attempt(def: CallDef, c: PlanCtx): CallSpec | null {
  try { return planAllowedVariant('jobs-medic', def.kind, def.variants, c.variant, (variant) => def.plan(variant === c.variant ? c : { ...c, variant })); } catch (e) { console.warn(`[activities] medic plan ${def.kind}`, e); return null; }
}

export const paidWork = (level: number) => mix(120, 220, hardness(level));

export function planRounds(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean) {
  return rough ? guessed(() => lay(roads, from, level, rng, rough)) : lay(roads, from, level, rng, rough);
}

function lay(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean) {
  const start = roads.origin(from);
  if (!start) return null;
  const open = (k: string) => k in DEFS && kindAllowed('jobs-medic', k, DEFS[k].variants);
  const asked = rough ? null : forcedCalls(open), kept = asked?.calls.filter((f) => open(f.kind));
  const forced = asked && kept && kept.length !== asked.calls.length ? (kept.length ? { ...asked, calls: kept } : null) : asked;
  if (forced?.level) level = forced.level;
  const b = base(roads, start.center, level, rng, rough);
  if (!b) return null;
  const k = hardness(level), calls: Plan['calls'] = [];
  const avoid = () => [start.center, ...b.care.map((d) => d.stop.center), ...calls.map((c) => c.stop.center)];
  let prev = start.center;
  const add = (s: CallSpec, wave: number) => { castCall(s, b.drawn); s.stop.leg = driveLen(roads, prev, s.stop.center); calls.push({ ...s, wave }); prev = s.end; };

  if (forced) {
    for (const f of forced.calls) {
      const def = DEFS[f.kind], c = planCtx(b, { from: prev, near: 170, far: 400, avoid: avoid(), variant: f.variant, before: calls, shared: forced.calls.filter((q) => q.wave === f.wave).length > 1 });
      const s = attempt(def, c) ?? attempt(def, planCtx(b, { from: prev, near: 100, far: 1200, avoid: [start.center], variant: f.variant, before: calls }));
      if (s) add(s, f.wave);
    }
  } else {
    const waves = [...wavesAt(level), 1], total = callsAt(level);
    const defs = Object.values(DEFS).filter((d) => (d.from ?? 1) <= level && kindAllowed('jobs-medic', d.kind, d.variants));
    let long = rng() < 0.5;
    waves.forEach((n, w) => {
      const last = w === waves.length - 1, anchor = prev;
      for (let i = 0; i < n; i++) {
        const first = !calls.length, step = total > 1 ? calls.length / (total - 1) : 0;
        const [near, far] = first ? [170, 320] : i > 0 ? [150, 380] : (long = !long) ? [mix(340, 420, k), mix(520, 650, k)] : [200, 360];
        const src = i > 0 ? calls[calls.length - 1].stop.center : anchor;
        const home = b.care[0].stop.center, gap = dist(src, home);
        const mid: XZ | undefined = gap > 400 ? [src[0] + (home[0] - src[0]) * 0.5, src[1] + (home[1] - src[1]) * 0.5] : undefined;
        const ctx = (more: Partial<PlanCtx> = {}) => planCtx(b, { from: src, near, far, step, avoid: avoid(), before: calls, shared: n > 1, ...more }, mid);
        const fits = defs.filter((d) => (last ? d.slot === 'finale' : d.slot !== 'finale' && (!first || d.slot === 'open') && (n === 1 || d.overlap !== false)));
        const fresh = fits.filter((d) => !calls.some((c) => c.kind === d.kind));
        const order = (fresh.length ? fresh : fits).map((d) => ({ d, w: rng() * 1.4 + lately((s) => s.kind === d.kind) * 1.2 + (d.kind === 'classic' ? (level > 1 ? 0.6 : -0.3) : 0) })).sort((x, y) => x.w - y.w).map((q) => q.d);
        let s: CallSpec | null = null, low = Infinity;
        for (const pass of rough ? [false] : [true, false]) for (const d of order.slice(0, rough ? 1 : 6)) {
          if (!pass && s && !rough) break;
          b.strict = pass;
          const q = attempt(d, ctx());
          b.strict = false;
          if (!q) continue;
          const miss = (q.venue.setting === 'street' ? 1.5 : 0) + Math.max(0, q.stop.leg - far) / (first ? 60 : 150) + Math.max(0, q.work - (last ? 150 : 75)) / 25 + (q.venue.known ? -0.2 : 0);
          if (miss < low) { low = miss; s = q; }
          if (low < 0.5) break;
        }
        if (s) {
          const d = DEFS[s.kind];
          if (s && !rough && d.variants.length > 1 && lately((q) => q.kind === d.kind && q.variant === s!.variant, 10)) {
            const v = shuffled(allowedVariants('jobs-medic', d.kind, d.variants).filter((v) => !lately((q) => q.kind === d.kind && q.variant === v, 10)), rng)[0];
            if (v) s = attempt(d, ctx({ variant: v })) ?? s;
          }
        }
        s ??= (last ? order[0] : undefined) ? attempt(order[0], ctx({ near: 120, far: 1100 })) : null;
        s ??= attempt(DEFS.classic, ctx({ near: 120, far: 700, avoid: [start.center, ...b.care.map((d) => d.stop.center)] }));
        if (s) add(s, w);
      }
    });
    if (!rough) for (const c of calls) { seen.push({ kind: c.kind, variant: c.variant }); used(c.venue.name); }
    if (seen.length > 16) seen.splice(0, seen.length - 16);
  }
  if (!calls.length) return null;
  const c0 = calls[0], lead = rough ? c0.stop.leg : roads.length(start.center, c0.stop.center);
  c0.stop.leg = lead;
  const work = calls.reduce((t, c) => t + c.work + legTime(c.stop.leg), 0);
  const plan: Plan = { calls, care: b.care, seats: SEATS, kits: kitsAt(level), strikes: strikesAt(level), time: allowance(legTime(lead) + c0.work, level) };
  return { start: roads.origin(from, c0.stop.lane) ?? start, level, plan, work: forced ? Math.min(work, paidWork(level)) : paidWork(level) * clamp(0.9 + work / 2000, 0.95, 1.15) };
}
