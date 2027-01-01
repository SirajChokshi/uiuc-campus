
import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';

const WAY: XZ[] = [[95.2, 246.05], [102.1, 246.05], [102.1, 244.75], [94.5, 244.75], [94.5, 242.2]];
const DOOR: XZ = [94.47, 246.78];
const DT = 0.04, SPAN = 5, STEEP = 0.4;

interface Outside { n: number | null; rise: number; riser: number; tread: number | null; top: number; end: number; solid: boolean; slope: boolean }
export interface Row { building: string; verdict: string; rise: number; outside: number; steps: Outside | null; why?: string[]; reason?: string }

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function descent(body: Pick<Probe, 'floorAt'>, way: XZ[], y: number): Outside | null {
  const ys = [y];
  for (let i = 1; i < way.length; i++) {
    const [ax, az] = way[i - 1], [bx, bz] = way[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / DT));
    for (let k = 1; k <= n; k++) {
      const was = ys[ys.length - 1], f = body.floorAt(ax + ((bx - ax) * k) / n, was + 0.45, az + ((bz - az) * k) / n, 2.5, GROUP.ground | GROUP.static);
      if (!f) return null;
      ys.push(f.y);
    }
  }
  let steep = 0;
  for (let i = SPAN; i < ys.length; i++) steep = Math.max(steep, Math.abs(ys[i] - ys[i - SPAN]));
  return { n: null, rise: r3(y - ys[ys.length - 1]), riser: r3(steep), tread: null, top: r3(y), end: r3((ys.length - 1) * DT), solid: true, slope: true };
}

export function rampRow(row: Row, { d }: { d: Doorway }, ctx: Pick<Ctx, 'services'>) {
  if (row.verdict !== 'broken' || !row.why?.every((w) => w.startsWith('outside')) || Math.hypot(d.e.at[0] - DOOR[0], d.e.at[1] - DOOR[1]) > 0.3) return;
  const body = (ctx.services.player as unknown as { body?: Probe } | undefined)?.body;
  const down = body && descent(body, [[d.out.x, d.out.z], ...WAY], row.outside);
  if (!down || down.riser > STEEP) return;
  delete row.why; delete row.reason;
  return { steps: down, verdict: 'steps-ok' };
}
