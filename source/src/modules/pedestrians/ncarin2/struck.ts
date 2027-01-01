import { toppleAllowed } from '../peaceful-temper/temper.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { outdoors, turnFall } from '../nreact/room.ts';
import type { Sim } from '../sim.ts';
import { chooseWay, layTumble, swayTumble } from '../tumble.ts';

const REACH = 0.8, FAR = 0.9;
const TURNS = [0.6, -0.6, 1.2, -1.2, 1.7, -1.7];

let recorded: () => boolean = () => false;
export function watchRecorded(ctx: Pick<Ctx, 'assets' | 'services'> | null) {
  recorded = () => !!ctx?.services.characters?.clipInfo?.('react_swing' as Anim)
    && !!ctx.assets?.find('animations').some((e) => !!(e.extra?.clips as Record<string, unknown> | undefined)?.react_down_fwd);
}

export function caught(sim: Sim, a: Agent) {
  if (a.npc || !a.alive || a.mind?.rider || a.airborne) return false;
  if (a.state !== 'flee' && a.state !== 'cower' && a.state !== 'cross') return false;
  const e = a.edge, p = a.position;
  return !(e && (e.deck || e.through || e.clipped || e.passage || e.kind === 'steps')) && !a.spot?.anchor && a.goal?.free === undefined && a.goal?.then !== 'door' && !sim.crowd.host.stacked(p.x, p.z);
}

export function halt(sim: Sim, a: Agent) {
  if (a.far >= 0) sim.far.promote(a, 4);
  const was = { state: a.state, anim: a.anim };
  a.state = 'idle';
  sim.crowd.trouble.spent(a);
  return () => { if (a.state === 'idle' && !a.mind?.act) { a.state = was.state; a.anim = was.anim; } };
}

export function floorAlong(sim: Sim, a: Agent, facing: number, seated: boolean, dx: number, dz: number) {
  if (a.npc || seated || a.state !== 'hit' || a.anim !== 'hit' || recorded()) return;
  const n = Math.hypot(dx, dz);
  if (n < 1e-3) return;
  const { ux, uz, most } = lineOf(a, outdoors(sim, a.position.x, a.position.y, a.position.z), dx / n, dz / n);
  const { way, off } = chooseWay(facing, ux, uz);
  if (way === 'back') return;
  const rest = 2.6 + ((a.id * 0.618 + a.hits * 0.37) % 1) * 2.4 + Math.min(a.hits - 1, 3) * 1.5;
  layTumble(a, facing, way, off, ux, uz, Math.max(0, Math.min(FAR, most - REACH)), rest);
}

type Open = (ax: number, az: number, bx: number, bz: number) => boolean;

function lineOf(a: Agent, open: Open, dx: number, dz: number) {
  const { x, z } = a.position;
  const room = (ux: number, uz: number) => { let got = 0; for (let s = 0.3; s <= REACH + FAR + 0.01; s += 0.3) { if (!open(x + ux * got, z + uz * got, x + ux * s, z + uz * s)) break; got = s; } return got; };
  let ux = dx, uz = dz, most = room(ux, uz);
  if (most < REACH + 0.3) for (const t of TURNS) {
    const c = Math.cos(t), s = Math.sin(t), tx = dx * c - dz * s, tz = dx * s + dz * c, r = room(tx, tz);
    if (r > most + 0.25) { most = r; ux = tx; uz = tz; }
    if (most >= REACH + 0.5) break;
  }
  return { ux, uz, most };
}

let aimed: Agent | null = null;
export function aimedBlow(a: Agent, strike: () => void) {
  aimed = recorded() ? null : a;
  try { strike(); } finally { aimed = null; }
}

export function reelActor(a: Agent, facing: number, vx: number, vz: number, fall: boolean, open: Open | null) {
  const n = Math.hypot(vx, vz);
  if (aimed !== a || n < 1e-3) return 0;
  if (!fall) { const { way, off } = chooseWay(facing, vx, vz); return swayTumble(a, facing, way, off, vx / n, vz / n, 0.45); }
  const { ux, uz, most } = open ? lineOf(a, open, vx / n, vz / n) : { ux: vx / n, uz: vz / n, most: REACH + FAR };
  const { way, off } = chooseWay(facing, ux, uz);
  return way === 'back' ? 0 : layTumble(a, facing, way, off, ux, uz, Math.max(0, Math.min(FAR, most - REACH)), 1.2);
}

export function fellActor(a: Agent, facing: number, vx: number, vz: number, open: Open | null, usual: number) {
  if (!toppleAllowed('hit')) return usual;
  const t = reelActor(a, facing, vx, vz, true, open);
  if (!t && open) turnFall(a, open);
  return t || usual;
}
