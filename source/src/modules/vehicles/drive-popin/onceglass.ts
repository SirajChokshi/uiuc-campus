
import type { Ctx } from '../../../core/types.ts';
import { breakPane, brokenPanes } from '../broken-glass.ts';
import { layoutFor } from '../dooranim/layout.ts';
import { SLOTS } from '../dooranim/mark.ts';
import { GONE, type PaneName } from '../panes.ts';
import type { Car } from '../vehicle.ts';
import type { PartName } from '../wreck/api.ts';
import { FL, FRONT, RL } from '../wreck/glass/code.ts';
import type { Layout } from '../wreck/glass/layout.ts';
import type { Wreck } from '../wreck/state.ts';

const DOORS: readonly PartName[] = ['doorFL', 'doorFR', 'doorRL', 'doorRR'];
const CARRIED = 0.75;

interface Thrown { phase: string; cause: string; vehicle?: Car; pane?: PaneName }
interface Shattered { vehicle: Car; pane: string; handled?: boolean }

export function emptied(w: Wreck, L: Layout, i: number, out: number): boolean {
  const p = L.main[i];
  if (!p) return false;
  if (i < RL && out & (1 << i) && (i < FL || p.door)) return true;
  if (i < FL || w.parts[DOORS[i - FL]] !== 'gone' || L.guessed || (L.row && i >= RL)) return false;
  const m = w.car.model;
  if (!m) return false;
  const id = SLOTS[i - FL], d = layoutFor(m, w.car.kind).doors.find((q) => q.id === id);
  if (!d) return false;
  return Math.min(p.z + p.hw, d.z1) - Math.max(p.z - p.hw, d.z0) >= CARRIED * 2 * p.hw;
}

export function reopenScreen(v: Car): boolean {
  return !!(brokenPanes(v) & GONE.front) || breakPane(v, 'front');
}

export function hushEmpty(ctx: Ctx) {
  const bus = ctx.events as unknown as { on(n: string, f: (e: never) => void): unknown } | undefined;
  if (!bus) return;
  let car: Car | null = null, pane = '';
  bus.on('player:wipeout', (e: Thrown) => {
    car = null;
    if (e.phase !== 'start' || e.cause !== 'eject' || !e.vehicle || !e.pane) return;
    if (brokenPanes(e.vehicle) & GONE[e.pane]) { car = e.vehicle; pane = e.pane; }
  });
  bus.on('vehicle:glass-shatter', (e: Shattered) => {
    if (car && e.vehicle === car && e.pane === pane) e.handled = true;
    car = null;
  });
}
