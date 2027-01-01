
import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { Plan } from '../plan.ts';
import { aboutOf, mendEssentials, attempt, lists, LOOSE, MID, namesOf, SPARE, stock, TIGHT, type Fit, type Repair, type Spot } from './essentials-fit.ts';
import { onSettled } from './essentials-seen.ts';

const isBed = (i: Item) => /^(bed|twin_bed|hospital_bed)$/.test(i.kind) || ((i.kind === 'custom' || i.kind === 'sofa') && /(^|[_| ])(bed|bunk|futon|daybed|crib|mattress)/.test(namesOf(i)) && !/shelf|lamp|side/.test(namesOf(i)));
const AWAKE = /\bstudy room|dressing room|slept in the dorm/;

function sleep(F: Fit) {
  const { r } = F, text = aboutOf(r);
  const single = r.kind === 'dorm' || /\bsingle\b/.test(text) || (lists(r, /^twin_bed$/) && !lists(r, /^bed$/));
  const [twin] = stock(F, 'twin_bed');
  const fulls = single ? [] : stock(F, 'bed', ['furn_home_bed_full']);
  const best = fulls[0] ?? twin, others = fulls.length ? [...fulls.slice(1), twin] : [];
  const spots = (t: Item): Spot[] => {
    const wide = t.w > 1.3, glare = t.h < 1.3 ? 0.3 : 3;
    return [
      ...F.walls(t, 'back', (q, at, run) => (wide ? Math.abs(at - (run[0] + run[1]) / 2) * 0.5 : Math.min(F.fromEnd(q, at, run), 1.5) * 1.5) - Math.min(4, F.nearDoor(q.it)) * 0.5 + (F.lit(q) ? glare : 0)),
      ...F.walls(t, 'side', (q, at, run) => (wide ? 2 : 0.4) + Math.min(F.fromEnd(q, at, run), 2) * 2 - Math.min(4, F.nearDoor(q.it)) * 0.5 + (F.lit(q) ? glare : 0)),
    ];
  };
  const all = [best, ...others];
  const got = attempt(F, [[LOOSE, [best]], [LOOSE, others], [MID, all], [TIGHT, all]], spots, 'any');
  if (!got) return false;
  const shared = single && r.area >= 14 && !(/\bsingle\b/.test(text) && !/double|shared|triple/.test(text));
  const desks = F.groups.filter((g) => g.lead.kind === 'desk').length;
  if (shared && (desks > 1 || /double|shared|triple/.test(text))) {
    const owed = F.owed.splice(0);
    F.owed.push(...owed.filter((g) => g.lead.kind === 'desk'));
    F.rehouse();
    if (!attempt(F, [[SPARE, [got.lead]]], spots, 'any')) {
      F.holds({ ...MID, pocket: 2.2 });
      const spare = (g: { lead: Item; cost: number }) => g.lead.kind === 'desk';
      const kept = F.groups.filter((g) => !g.fixed && spare(g));
      for (const g of kept) g.fixed = true;
      F.take(spots(got.lead), 'any');
      for (const g of kept) g.fixed = false;
    }
    F.owed.push(...owed.filter((g) => g.lead.kind !== 'desk'));
  }
  F.rehouse();
  return true;
}

const BEDS: Repair = {
  kinds: ['bedroom', 'dorm'],
  wants: (_plan, r, items) => r.area >= 4 && !items.some(isBed) && !AWAKE.test(aboutOf(r)),
  mend: sleep,
};
export const fitBeds = (plan: Plan, keep: XZ[]) => mendEssentials(BEDS, plan, keep);
onSettled(0, fitBeds);
