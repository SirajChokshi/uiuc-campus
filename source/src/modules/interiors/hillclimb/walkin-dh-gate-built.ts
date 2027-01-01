
import type { Ctx } from '../../../core/types.ts';
import type { Load } from '../hero.ts';
import { along, aside, type Doorway } from './walkin-api.ts';
import { LEVEL } from './walkin-dh.ts';
import { authoredRow, type Row } from './walkin-dh-gate.ts';
import { exitFix } from './walkin-dh-merge.ts';
import { seated } from './walkin-dh-seat-state.ts';
import { DOORS } from './walkin-dh-seat-table.ts';
import * as builder from './walkin-dh-steps.ts';
import { accessible, barred, flightAt, idOf, listed, preferFor, stoopFor, wishOf } from './walkin-dh-steps.ts';
import { stepHooks } from './walkin-dh-steps-hook.ts';
import { lay, MOST, risersFor, STAND } from './walkin-dh-steps-plan.ts';
import { outsideY } from './walkin-dh-stoop.ts';
import { fixes as own, layout } from './walkin-dh-union.ts';
import { reworked } from './walkin-dh-union-hook.ts';
import { flights } from './walkin-dh-view-hook.ts';
import { fin, hintOf, recordOf } from './walkin-leaf-hint.ts';

const ROOM = 4;
const LOADED = { group: {} } as unknown as Load;

const take = (row: Row, outY: number, inY: number, width: number, risers: { t: number; y: number }[]): Row =>
  Object.assign(row, { outY, inY, width, risers: risers.map((q) => ({ t: q.t, y: q.y })), flight: { outY, inY, width } });
const none = (row: Row, why: string): Row => Object.assign(row, { why });
const newer = builder as { recheck?: (ctx: Ctx, d: Doorway, solid: boolean) => boolean; settledAt?: (ctx: Ctx, d: Doorway, lane: number, floor?: number) => boolean };

export function builtRow(ctx: Ctx, d: Doorway, lane = 0): Row {
  const kept = newer.recheck?.(ctx, d, false) ?? true;
  const id = idOf(d, lane), { spec, exit } = d, row = authoredRow(ctx, d, undefined, id);
  const made = flightAt(d)?.flight ?? flights.get(id);
  if (made?.risers.length) return take(row, made.outY, made.inY, made.width, made.risers);

  const hint = hintOf(d), said = recordOf(d).portal.raised;
  if (reworked.has(d, LOADED) && fin(said)) {
    const L = layout(-said, own[spec.id]?.exits?.[exit.id]?.landing ?? 0.6);
    if (L) return take(row, exit.at.y + L.dy, exit.at.y, hint.width, L.risers.map((q) => ({ t: q.t, y: exit.at.y + q.y })));
  }

  const wish = wishOf(d), told = listed(d, lane), F = stoopFor(d, lane), S = seated(spec) as { lapsed?: boolean; reworked?: ReadonlySet<string> };
  const m = S.lapsed || S.reworked?.has(exit.id) || exitFix(spec.id, exit.id)?.pair ? undefined : DOORS[spec.id]?.find((q) => q[0] === exit.id && q[1] === lane);
  const known = fin(wish.outY) ? wish.outY : F ? outsideY(F) : told?.outY, old = kept && m?.[12] ? m[7] : undefined;
  const outY = known ?? old ?? row.outY;
  const inY = fin(wish.inY) ? wish.inY : told?.inY ?? (m ? m[8] + (exit.at.y - m[11]) : row.inY);
  const hw = Math.min(2.2, Math.min(hint.width, d.width) / 2), rise = inY - outY;
  Object.assign(row, { outY, inY, width: hw * 2, source: fin(wish.outY) ? 'fix' : F ? 'measured' : told ? 'steps' : old !== undefined ? 'measured' : row.source });
  if (Math.abs(rise) <= LEVEL) return row;
  if (newer.settledAt?.(ctx, d, lane, outY)) return Object.assign(row, { outY: inY, why: 'settled by authors' });

  const no = barred(d);
  if (no) return none(row, no);
  if (fin(said) && said !== 0 && !stepHooks.raised) return none(row, 'declared offset');
  if (Math.abs(rise) > MOST) return none(row, 'too high');

  const ahead = F ? along(d, F.x, F.z) : NaN;
  const front = F && Math.abs(aside(d, F.x, F.z)) < 1.5 && ahead > 0.3 && ahead < 3 ? ahead : 0;
  let outRun = told?.outRun || m?.[9] || ROOM;
  const inRun = told?.inRun || m?.[10] || ROOM;
  if (F && !fin(wish.outY) && (F.way === 'steps' || F.way === 'slope' || F.way === 'ledge')) outRun = Math.min(outRun, Math.max(0, F.landing));
  const onDrawn = !!F && outY - F.walkY > LEVEL, tall = hint.height;
  const need = (risersFor(rise) - 1) * 0.3 + 0.5 + STAND;
  const swing = hint.kind === 'swing' || (!hint.kind && !hint.shop) ? (hint.leaves === 1 || (hint.leaves === undefined && hw < 0.7) ? hw * 2 : hw) : 0;
  const L = lay({
    inY, outY, s0: -hw - 0.1, s1: hw + 0.1, front, outRun, inRun, sweep: swing, side: wish.side, landing: wish.landing, head: inY + tall,
    prefer: onDrawn && rise > 0 ? 'in' : preferFor(rise, { front }),
    sinkIn: wish.side === 'in' || ((tall + rise) / tall <= 1.4 && inRun >= need),
    ramp: accessible(d),
  });
  if (!L) return none(row, 'no steps');
  if (L.tight && !wish.side) return none(row, 'no room');
  return take(row, L.outY, L.inY, hw * 2, L.risers);
}
