import { hardness, mix } from '../../../../packs/jobs/rules.ts';
import { OUT_AT, SOAK } from '../rules.ts';
import type { Hazard, Sim } from '../sim.ts';

const USUAL = 0.9;

export function cooledFor(s: Sim, h: Hazard) {
  const full = h.clock.full;
  if (!Number.isFinite(full)) return full;
  return Math.max(full, Math.min(s.cost(h.source), 20) / Math.min(USUAL, Math.max(0.75, s.flow)) + Math.min(6, ahead(s)) + mix(4, 3, hardness(s.level)));
}

export const CAUGHT_HEAT = 1;

export function caughtTough(tough: number) {
  return Math.max(tough * 1.05, Math.min(tough * 2, (SOAK + 3.2) / (CAUGHT_HEAT - OUT_AT)));
}

export const clocked = (s: Sim, i: number) =>
  s.stakes.some((k) => k.at === i && k.state === 'live') || s.victims.some((v) => v.state === 'trapped' && v.blockers.includes(i)) || s.hazards.some((h) => h.source === i && h.state === 'live');

const ahead = (s: Sim) => s.victims.reduce((t, v) => t + (s.active(v) ? v.blockers.reduce((n, b) => n + s.passCost(b), 0) / USUAL + 1 : 0), 0)
  + s.stakes.reduce((t, q) => t + (q.state === 'live' && s.cells[q.at].lit ? s.cost(q.at) / USUAL + 1 : 0), 0);

export function pressHazard(s: Sim, h: Hazard) {
  if (!s.cells.some((c) => (c.spec.wave ?? 0) > 0) || !Number.isFinite(h.clock.full) || s.victims.some((v) => v.state === 'trapped' && v.blockers.includes(h.source))) return;
  const most = Math.max(4.5, (s.cost(h.source) / 1.15) * 0.85 + ahead(s));
  if (h.clock.full > most) h.clock.left = h.clock.full = most;
}
