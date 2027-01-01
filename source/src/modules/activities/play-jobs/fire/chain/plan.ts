import { allowedVariants, kindAllowed, planAllowedVariant } from '../../../peaceful-missions/jobs/variants.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Rng, Roads } from '../../../packs/jobs/roads.ts';
import { clamp, fireLevel, hardness, mix } from '../../../packs/jobs/rules.ts';
import { shuffled, wageFor, type Setup } from '../../../packs/jobs/shift.ts';
import type { Call, FirePlan, Kind, PlanCtx, Setting } from '../api.ts';
import { forcedCall } from '../debug.ts';
import { DEFS } from '../registry.ts';
import { sightly } from '../hard-play-firesweep/sightly.ts';
import { Sim } from '../sim/sim.ts';
import { lean, unseenLean } from '../../../play-world/fire/lean.ts';
import { forget, remember } from './finale.ts';

export const callsAt = (level: number) => (level <= 2 ? 2 : 3);
export const brief = (level: number) => `${callsAt(level)} calls, near and far, building to a major fire.`;

export type Band = 'close' | 'mid' | 'far';
export function band(b: Band, level: number): [number, number] {
  const k = hardness(level);
  switch (b) {
    case 'close': return [130, 300];
    case 'mid': return [360, mix(520, 600, k)];
    case 'far': return [mix(640, 760, k), mix(900, 1100, k)];
    default: { const never: never = b; return never; }
  }
}

export function rhythm(n: number, rng: Rng): Band[] {
  return shuffled<Band>(n <= 2 ? ['close', 'far'] : ['close', 'mid', 'far'], rng).slice(0, n);
}

const WARMUP: readonly Kind[] = ['car', 'dumpster', 'building', 'tailgate'];
const HEAVY: readonly Kind[] = ['rescue', 'triage'];

interface Seen { kind: Kind; variant: string; setting: Setting; name: string }
const seen: Seen[] = [];
export function forgetShifts() { seen.length = 0; forget(); }
const lately = (f: (s: Seen) => boolean, n = 6) => seen.slice(-n).reduce((t, s, i, a) => t + (f(s) ? (i + 1) / a.length : 0), 0);

function lineup(i: number, n: number, before: readonly Call[], rng: Rng): Kind[] {
  const lean = (k: Kind) => (n < 3 ? 0 : (i === 0) === HEAVY.includes(k) ? 0.9 : 0);
  return [...WARMUP, ...HEAVY].filter((k) => DEFS[k] && open(k) && !before.some((b) => b.kind === k))
    .map((k) => ({ k, w: rng() * 1.2 + lean(k) + lately((s) => s.kind === k) * 1.3 })).sort((a, b) => a.w - b.w).map((q) => q.k);
}

function variantFor(kind: Kind, rng: Rng): string | undefined {
  const all = allowedVariants('jobs-fire', kind, DEFS[kind].variants);
  if (kind === 'finale' || all.length < 2) return undefined;
  return shuffled(all, rng).sort((a, b) => lately((s) => s.kind === kind && s.variant === a, 12) - lately((s) => s.kind === kind && s.variant === b, 12))[0];
}

const open = (k: Kind) => kindAllowed('jobs-fire', k, DEFS[k]?.variants);
const lay = (k: Kind, c: PlanCtx): Call | null => planAllowedVariant('jobs-fire', k, DEFS[k].variants, c.variant, (variant) => DEFS[k].plan(variant === c.variant ? c : { ...c, variant }));

function attempt(kind: Kind, c: PlanCtx): Call | null {
  const call = lay(kind, c);
  if (!call || c.rough || !lately((s) => s.kind === kind && s.variant === call.variant, 8)) return call;
  const variant = variantFor(kind, c.rng);
  return (variant && variant !== call.variant ? lay(kind, { ...c, variant }) : null) ?? call;
}

function misfit(call: Call, c: PlanCtx): number {
  const leg = call.stop.leg, off = leg < c.near ? (c.near - leg) / c.near : leg > c.far ? (leg - c.far) / c.far : 0;
  const same = c.before.filter((b) => b.place.setting === call.place.setting).length;
  const again = c.before.some((b) => b.place.name === call.place.name) ? 2 : 0;
  return (unseenLean(c, call.place.center) < 1 ? 1 : 0) + off * 4 + same * 1.2 + again + lately((s) => s.setting === call.place.setting, 4) * 0.3 + lately((s) => s.name === call.place.name, 12);
}

function slot(kinds: readonly Kind[], c: PlanCtx, budget: number): Call | null {
  let best: Call | null = null, low = Infinity, tries = 0;
  const repeats = () => budget > 1 && !!best && c.before.some((b) => b.place.setting === best!.place.setting);
  for (const kind of kinds) {
    if (tries >= budget + (repeats() ? 2 : 0) && best) break;
    tries++;
    const call = attempt(kind, c);
    if (!call) continue;
    const m = misfit(call, c) + (tries - 1) * 0.15;
    if (m < low) { low = m; best = call; }
    if (low < 0.6) break;
  }
  return best;
}

export function paidWork(scenes: readonly Call[], level: number, whole: boolean) {
  const work = scenes.reduce((t, s) => t + s.stop.leg / 11 + 10 + Sim.effort(s.recipe) * 1.5, 0);
  const old = fireLevel(level), was = old.calls * (old.far * 0.55 / 11 + 14 + 10 * Math.max(3, old.blazes)) + (old.runner ? 30 : 0);
  if (!whole) return Math.min(work, was);
  return was * clamp(1.15 + (work - was * 2) / (was * 10), 1.05, 1.3);
}

export function planShift(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean): Setup<FirePlan> | null {
  const start = roads.origin(from);
  if (!start) return null;
  const asked = rough ? null : forcedCall(), forced = asked && !open(asked.kind) ? null : asked;
  if (forced?.level) level = forced.level;
  const n = forced ? 1 : callsAt(level), k = hardness(level), legs = rhythm(n, rng);
  const scenes: Call[] = [];
  let prev = start.center;
  for (let i = 0; i < n; i++) {
    const step = n > 1 ? i / (n - 1) : 0.5;
    const [near, far] = forced ? (forced.near ? [60, 400] : [150, 380]) : band(legs[i], level);
    const c: PlanCtx = { roads, from: prev, home: start.center, near, far, level, step, rng, avoid: [...(forced ? [] : [start.center]), ...scenes.map((s) => s.stop.center), ...lean.shun], rough, variant: forced?.variant, before: scenes };
    let call: Call | null;
    if (forced) {
      call = lay(forced.kind, c);
      for (let n = 0; !call && n < 6; n++) call = lay(forced.kind, { ...c, near: 100, far: 1200 + n * 300 });
    }
    else {
      const kinds = lineup(i, n, scenes, rng), budget = rough ? 1 : 3;
      call = null;
      if (i === n - 1) {
        call = lay('finale', c) ?? lay('finale', { ...c, near: Math.min(near, 200), far: Math.max(far, 700) }) ?? lay('finale', { ...c, near: 100, far: 1400, avoid: scenes.map((s) => s.stop.center) });
      }
      call ??= slot(kinds, c, budget)
        ?? slot(kinds, { ...c, near: 100, far: Math.max(far, 900) }, 1)
        ?? slot(shuffled([...WARMUP, ...HEAVY], rng), { ...c, near: 60, far: 1500, avoid: [] }, 1)
        ?? lay('car', { ...c, from: start.center, near: 0, far: 3000, avoid: [] });
    }
    if (!call) break;
    call = sightly(call, c, (q, was) => lay(was.kind, forced ? q : { ...q, variant: was.kind === 'building' ? was.variant : undefined })) ?? call;
    scenes.push(call); prev = call.stop.center;
  }
  if (!scenes.length) return null;
  if (!rough && !forced) for (const s of scenes) {
    if (s.kind === 'finale') remember(s.variant, s.place.name);
    else seen.push({ kind: s.kind, variant: s.variant, setting: s.place.setting, name: s.place.name });
  }
  if (seen.length > 12) seen.splice(0, seen.length - 12);
  const most = Math.max(...scenes.map((s) => Sim.effort(s.recipe)));
  const tank = Math.max(mix(26, 22, k), Math.min(58, most * mix(1.3, 1.25, k)));
  return { level, start: roads.origin(from, scenes[0].stop.lane) ?? start, rng, roads, pay: wageFor(paidWork(scenes, level, !forced), level), plan: { scenes, tank, extra: { legs } } };
}
