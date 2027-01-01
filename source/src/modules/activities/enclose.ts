import type { Bounds, XZ } from '../../core/data.ts';
import { inside } from '../../cutover/mission-fence.ts';
import type { Activity, Plan } from './plan.ts';
import { rngFrom, type Sites } from './sites.ts';

export function stopsOf(p: Plan): XZ[] {
  const out = p.steps.map((s) => s.at);
  if (p.from) out.push(p.from);
  if (p.vehicle) out.push(p.vehicle.at);
  if (p.course) for (const q of p.course.points) out.push(q.at);
  return out.filter((q) => q && Number.isFinite(q[0]) && Number.isFinite(q[1]));
}

export const strays = (p: Plan, b: Bounds, m = 5) => stopsOf(p).some(([x, z]) => !inside(b, x, z, m));

const sample = (a: Activity, n: number) => { try { return a.plan(a.at, n, rngFrom(`${a.id}:${n}`)); } catch { return null; } };

export function enclose(list: Activity[], sites: Sites, b: Bounds): string[] {
  const gone: string[] = [];
  for (const a of list) {
    if (a.dynamic) continue;
    let away = !inside(b, a.at[0], a.at[1], 5);
    if (!away && !a.pack) { const p = sample(a, -1); away = !!p && strays(p, b); }
    if (away) { a.available = () => false; gone.push(a.id); }
  }
  sites.enclose(b);
  return gone;
}

export function redraw<T extends { plan: Plan | null }>(a: Activity, b: Bounds, draw: () => T, tries = 8): T {
  let got = draw();
  if (a.id.startsWith('encounters-')) return got;
  for (let i = 0; i < (a.dynamic ? tries : 3) && got.plan && strays(got.plan, b); i++) {
    const next = draw();
    if (next.plan) got = next;
  }
  return got;
}
