
import type { XZ } from '../../../core/data.ts';
import type { Item, Npc } from '../furnish.ts';
import type { Plan } from '../plan.ts';
import { Room, Stock, wayIn } from './civic-kit.ts';
import { programOf, type Job, type Program, type Role } from './civic-plan.ts';
import { BODY, arrange } from './civic-rooms.ts';
import { splitExams } from './civic-split.ts';
import type { Floor, Pass } from './pass.ts';

const programs = new WeakMap<Plan, Program>(), stocks = new WeakMap<Plan, Stock>();
const desks = new WeakMap<Plan, Item[]>();

const ALWAYS = new Set<Role>(['front', 'waiting', 'entry', 'bank', 'post', 'boxes', 'service', 'suite', 'practice', 'talk', 'gym', 'chamber']);
const CHECKED = new Set<Role>(['office', 'open', 'meeting', 'break', 'exam']);

function wanting(j: Job, usual: Item[], area: number): boolean {
  const n = (re: RegExp) => usual.filter((i) => re.test(i.kind)).length;
  switch (j.role) {
    case 'office': return !n(/desk/) || !n(/office_chair/);
    case 'open': return n(/desk|cubicle/) * 22 < area;
    case 'meeting': return !n(/table/) || (area > 25 && n(/chair/) < 5);
    case 'break': return area > 12 && !n(/table/);
    case 'exam': return !n(/exam_table/) || (area > 26 && n(/exam_table/) * 26 < area);
    default: return false;
  }
}

function greet(f: Floor, npcs: Npc[]) {
  const P = f.plan;
  for (const e of P.exits) {
    const at = e.land ?? e.spot, room = P.roomAt(at[0], at[1]);
    const sees = (i: Item) => {
      const dx = i.x - at[0], dz = i.z - at[1], d = Math.hypot(dx, dz);
      if (i.room !== room || d < 1.8 || d > 22) return false;
      for (let t = 0.5; t < d - 1; t += 0.5) if (P.roomAt(at[0] + (dx * t) / d, at[1] + (dz * t) / d) !== room) return false;
      return true;
    };
    const desk = (desks.get(P) ?? []).find((i) => P.items.includes(i) && sees(i));
    if (!desk) continue;
    const here = P.items.filter((i) => i.room === room && (i.solid || i.seat));
    const mid: XZ = [here.reduce((s, i) => s + i.x, 0) / here.length, here.reduce((s, i) => s + i.z, 0) / here.length];
    const d = Math.hypot(desk.x - at[0], desk.z - at[1]), m = Math.hypot(mid[0] - at[0], mid[1] - at[1]) || 1;
    const ux = (desk.x - at[0]) / d, uz = (desk.z - at[1]) / d, mx = (mid[0] - at[0]) / m, mz = (mid[1] - at[1]) / m;
    const k = ux * mx + uz * mz > 0.5 ? 0.4 : 0;
    e.look = [at[0] + ux + mx * k, at[1] + uz + mz * k];
  }
  return npcs;
}

export const pass: Pass = {
  layout: splitExams,
  plan(s, plan) { programs.set(plan, programOf(s, plan)); },
  room(f, r, usual) {
    const job = programs.get(f.plan)?.jobs.get(r.i);
    if (!job) return undefined;
    if (f.opts.local?.(r).some((w) => w !== 'clinician_tabouret' && w !== 'cabinet')) return undefined;
    if (!ALWAYS.has(job.role) && !(job.role === 'exam' && job.trade === 'dental')) {
      if (!CHECKED.has(job.role)) return undefined;
      const was = usual();
      if (!wanting(job, was.items, r.area)) return undefined;
    }
    let stock = stocks.get(f.plan);
    if (!stock) stocks.set(f.plan, (stock = new Stock(f)));
    const R = new Room(stock, r, BODY[job.trade], job.door ?? wayIn(f.plan, r));
    arrange(R, job);
    if (!R.items.some((i) => i.solid || i.seat) && job.role !== 'entry') return undefined;
    const desk = R.items.find((i) => i.kind === 'reception') ?? R.items.find((i) => /counter/.test(i.kind) && i.w > 1.3);
    if (desk && /^(front|suite|practice|bank|post|service)$/.test(job.role)) (desks.get(f.plan) ?? desks.set(f.plan, []).get(f.plan)!).push(desk);
    const most = Math.max(2, Math.min(5, Math.ceil(r.area / 30)));
    return { items: R.items, npcs: R.npcs.length > most ? [...R.npcs].sort((p, q) => +(q.role === 'staff') - +(p.role === 'staff')).slice(0, most) : R.npcs };
  },
  people: greet,
};
