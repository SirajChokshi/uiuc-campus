import type { Appearance } from '../../../characters/api.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import { hardness, mix } from '../../packs/jobs/rules.ts';
import { shuffled, wageFor, type Setup } from '../../packs/jobs/shift.ts';
import type { KindDef, PlanCtx, Round, Slot } from './api.ts';
import { forcedRound } from './debug.ts';
import { defOf, KINDS, sliceOf } from './registry.ts';
import { endOf, paidWork, roundsAt } from './rules.ts';
import { allowedVariants, kindAllowed, planAllowedVariant } from '../../peaceful-missions/jobs/variants.ts';
import { recast } from './kit.ts';

export interface MovingPlan { rounds: Round[]; legs: { name: string; look: Appearance }[] }

export const brief = (level: number) => `${roundsAt(level)} different hauling jobs, ending with a big one.`;

const lately: string[] = [], played: string[] = [];

function band(i: number, n: number, level: number, rng: Rng): [number, number] {
  const k = hardness(level);
  if (n > 1 && i === n - 1) return [300, mix(480, 620, k)];
  return rng() < 0.5 ? [180, 320] : [280, mix(420, 520, k)];
}

function order(slot: Slot, level: number, before: Round[], rng: Rng): KindDef[] {
  const ok = KINDS.filter((k) => (k.minLevel ?? 1) <= level && kindAllowed('jobs-moving', k.id, k.variants) && !before.some((r) => r.kind === k.id));
  const fits = (k: KindDef) => k.slots.includes(slot) || (slot === 'open' && roundsAt(level) < 3 && k.slots.includes('mid'));

  const fams = shuffled([...new Set(ok.map((k) => sliceOf(k.id)))], rng);
  if (rng() < 0.35) fams.unshift('routes');
  const fit = shuffled(ok.filter(fits), rng);
  const rank = (k: KindDef) => (before.some((r) => sliceOf(r.kind) === sliceOf(k.id)) ? 4 : 0) + (lately.includes(k.id) ? 2 : 0) + fams.indexOf(sliceOf(k.id)) * 0.1;
  const rest = shuffled(ok.filter((k) => !fit.includes(k) && !k.slots.every((s) => s === 'finale')), rng);
  return [...[...fit.sort((a, b) => rank(a) - rank(b)), ...rest.filter((k) => k.slots.length)].slice(0, 5), ...KINDS.filter((k) => k.id === 'classic')];
}

function attempt(k: KindDef, c: PlanCtx): Round | null {
  try { const r = planAllowedVariant('jobs-moving', k.id, k.variants ?? [], c.variant, (variant) => k.plan(variant === c.variant ? c : { ...c, variant })); return r && r.items.length ? r : null; }
  catch (e) { console.warn(`[activities] moving ${k.id}`, e); return null; }
}

export function planShift(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean): Setup<MovingPlan> | null {
  const start = roads.origin(from);
  if (!start) return null;
  const asked = rough ? null : forcedRound((id) => !!defOf(id) && kindAllowed('jobs-moving', id, defOf(id)!.variants));
  const forced = asked && !kindAllowed('jobs-moving', asked.kind, defOf(asked.kind)?.variants) ? null : asked;
  if (forced?.level) level = forced.level;
  const n = forced ? 1 : roundsAt(level), rounds: Round[] = [], avoid: XZ[] = [start.center];
  let prev = start.center, came = start.center;
  for (let i = 0; i < n; i++) {
    const [near, far] = forced ? [220, 420] : band(i, n, level, rng);
    const c: PlanCtx = { roads, from: prev, came, home: start.center, near, far, level, step: n > 1 ? i / (n - 1) : 0.5, rng, avoid: [...avoid], rough, before: rounds, variant: forced?.variant };
    let r: Round | null = null;
    if (forced) {
      const k = defOf(forced.kind)!;
      for (let j = 0; !r && j < 4; j++) r = attempt(k, j ? { ...c, near: 120, far: 600 + j * 300, avoid: [] } : c);
    } else {
      const slot: Slot = i === n - 1 ? 'finale' : i === 0 ? 'open' : 'mid';
      for (const k of order(slot, level, rounds, rng)) {
        const all = allowedVariants('jobs-moving', k.id, k.variants ?? []), fresh = all.filter((v) => !played.includes(`${k.id}:${v}`)), from = fresh.length ? fresh : all;
        r = attempt(k, { ...c, variant: from.length ? from[Math.floor(rng() * from.length)] : undefined });
        if (r) break;
      }
    }
    if (!r) break;
    rounds.push(r);
    for (const it of r.items) avoid.push(it.from.lane, it.to.lane);
    const end: Stop = endOf(r);
    came = r.items[0].from.center; prev = end.center;
  }
  if (!rounds.length) return null;
  if (!rough && !forced) {
    lately.push(...rounds.map((r) => r.kind)); lately.splice(0, Math.max(0, lately.length - 4));
    played.push(...rounds.map((r) => `${r.kind}:${r.variant}`)); played.splice(0, Math.max(0, played.length - 8));
  }
  const work = rounds.reduce((t, r) => t + r.par, 0);
  const paid = forced ? work * 1.35 : paidWork(work, level);
  const first = rounds[0].items.find((i) => !i.hidden) ?? rounds[0].items[0];
  return { level, start: roads.origin(from, first.from.lane) ?? start, rng, roads, pay: wageFor(paid, level), room: { prefer: ['veh_car_pickup'] },
    plan: { rounds, legs: rounds.flatMap((r) => r.items.map((i) => { recast(i, i.to.name); return { name: i.name, look: i.look }; })) } };
}
