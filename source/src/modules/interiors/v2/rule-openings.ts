
import type { Wayfinding } from '../gen/wayfinding.ts';
import type { Plan } from '../plan.ts';
import { swung } from './doors-leaves.ts';
import type { Pass } from './pass.ts';
import { mendOpenings, openingsOf } from './rule-openings-plan.ts';
import { mountFronts } from './rule-openings-swing.ts';

export function inHome(p: Plan, x: number, z: number) {
  const O = openingsOf(p);
  return !!O && !!O.home[p.roomAt(x, z)];
}

export function homeSigns(wf: Wayfinding): Wayfinding {
  const O = openingsOf(wf.plan);
  if (!O || !O.home.some(Boolean)) return wf;
  const out = (m: { room: number }) => !O.home[m.room];
  return { ...wf, marks: wf.marks.filter(out), directions: wf.directions.filter(out), directory: wf.directory && out(wf.directory) ? wf.directory : null };
}

export const pass: Pass = {
  plan(s, plan) { for (const d of mendOpenings(s, plan).fronts.keys()) swung.add(d); },
  draw(f, stage) {
    const O = openingsOf(f.plan);
    if (O?.fronts.size) mountFronts(stage, O.fronts, [...(f.b.id ?? '')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7));
  },
};
