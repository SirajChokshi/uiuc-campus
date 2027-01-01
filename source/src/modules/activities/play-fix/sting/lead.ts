import type { XZ } from '../../../../core/data.ts';
import type { Objective } from '../../api.ts';
import { dist, type Path } from '../../graph.ts';
import { stretch } from '../../missions/course.ts';
import type { Plan } from '../../plan.ts';

interface Run { plan: Plan; guide?: Path; guideAt: number; drove?: boolean }
interface Lead { way: Path; along: number; at: XZ; rest: XZ[] }

const leads = new WeakMap<Plan, Lead>();

export function leadAlong(plan: Plan | undefined, way: Path | null) {
  if (!plan) return;
  if (way) leads.set(plan, { way, along: 0, at: [Infinity, 0], rest: [] }); else leads.delete(plan);
}

function leadFor(r: Run, goal: XZ | undefined) {
  const l = leads.get(r.plan);
  return l && goal && dist(l.way.points[l.way.points.length - 1].at, goal) < 3 ? l : null;
}

export function guideLead(r: Run, now: number, driving: boolean, goal: XZ | undefined) {
  const l = driving ? leadFor(r, goal) : null;
  if (!l) return false;
  r.guide = l.way; r.guideAt = now; r.drove = true;
  return true;
}

export function showLead(r: Run, o: Objective, p: XZ) {
  const l = leadFor(r, o.target);
  if (!l || r.guide !== l.way) return;
  if (dist(l.at, p) > 0.5) {
    l.along = l.way.project(p, l.along - 30, l.along + 80).s;
    l.at = [p[0], p[1]]; l.rest = stretch(l.way, l.along, l.way.length);
  }
  o.walk = l.rest;
}
