import type { XZ } from '../../../core/data.ts';
import { fitWell } from '../climb/sidegrade-fit.ts';
import { GUARDED, guarded, type Well } from '../climb/sidegrade-well.ts';
import type { Stair } from '../furnish.ts';
import { inRect, inset, type Rect } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';

const UNFIT = new Set(['reserved', 'stairs', 'elevator', 'pool', 'stage']);

export interface Ground { plan: Plan; stairs: Stair[]; avoid: XZ[]; others: readonly Well[] }

export function joiner({ plan, avoid, others }: Ground, exit: Exit) {
  const g = plan.grid, cell = g.cell * g.cell;
  const cellsOf = (legs: readonly Rect[], pad: number) => {
    const out: number[] = [];
    for (const l of legs) { const r = inset(l, -pad); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  };
  const taken = others.filter(guarded).flatMap((w) => cellsOf(w.legs, 0.3));
  const open = (k: number) => plan.free(k) && !!plan.reach[k];
  const start = (p: XZ, m = 1.2) => plan.nearest(p[0], p[1], m, open);
  const during = <T>(cells: number[], f: () => T): T => {
    const was = cells.map((k) => plan.block[k]);
    for (const k of cells) plan.block[k] = 1;
    try { return f(); } finally { for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i]; }
  };
  const d = exit.door, home: XZ = [d.at[0] + d.n[0] * 1.2, d.at[1] + d.n[1] * 1.2];
  const before = during(taken, () => {
    let k = start(home, 2.5);
    if (k < 0) k = start(exit.spot, 2.5);
    return k < 0 ? null : plan.flood([k]);
  });
  const held: XZ[] = [...plan.links.map((l) => l.spot), ...avoid, ...others.map((w) => w.top)];
  for (const e of plan.exits) if (e !== exit && !others.some((w) => w.exit === e)) held.push([e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8]);
  const marks = before ? held.map((p) => plan.nearest(p[0], p[1], 1, (k) => !!before[k])).filter((k) => k >= 0) : [];
  const count = new Int32Array(plan.rooms.length);
  if (before) for (let k = 0; k < g.n; k++) if (before[k]) count[plan.cellRoom[k]]++;

  return (legs: Rect[], top: XZ) => {
    if (!before) return true;
    const mine = cellsOf(legs, 0.3);
    return during([...taken, ...mine], () => {
      const k = start(top);
      if (k < 0) return false;
      const now = plan.flood([k]), left = new Int32Array(plan.rooms.length), under = new Int32Array(plan.rooms.length);
      let lost = 0, got = 0;
      for (let i = 0; i < g.n; i++) {
        if (now[i]) got++;
        if (!before[i]) continue;
        if (plan.block[i]) under[plan.cellRoom[i]]++;
        else if (now[i]) left[plan.cellRoom[i]]++;
        else lost++;
      }
      if (got * cell < 3 || lost * cell > 8) return false;
      for (let i = 0; i < count.length; i++) {
        const rest = count[i] - under[i];
        if (rest > 0 && left[i] < rest * 0.7 && (rest - left[i]) * cell > 1.5) return false;
      }
      return marks.every((m) => now[m] || plan.nearest(g.cx(m), g.cz(m), 0.8, (q) => !!now[q]) >= 0);
    });
  };
}

export function stepsFor(G: Ground, exit: Exit, drop: number, width: number): Well | string {
  const { plan } = G, r = plan.rooms[exit.door.a];
  if (!r || !r.reached) return 'room not reached';
  if (UNFIT.has(r.kind) || r.faces || r.src.home) return `room is ${r.kind}`;
  const joins = Math.abs(drop) > GUARDED ? joiner(G, exit) : () => true;
  const w = fitWell(plan, exit, drop, G.stairs, G.avoid, G.others, joins, width);
  if (typeof w === 'string' || !w.run) return w;
  const [ax, az] = exit.door.at, [ix, iz] = exit.door.n;
  for (const t of [w.run + 0.3, w.run + 0.6]) {
    const k = plan.roomAt(ax + ix * t, az + iz * t);
    if (k < 0 || UNFIT.has(plan.rooms[k].kind)) return 'no floor past the steps';
  }
  return w;
}
