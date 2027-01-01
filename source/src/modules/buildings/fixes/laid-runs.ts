import type { Model, Run, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';

const laid = new WeakMap<Model, Map<Edge, Run[]>>();

export function noteLaid(m: Model) {
  if (m.masses.length < 2 || !m.detail) return;
  const all = new Map<Edge, Run[]>();
  const note = (w: Wall) => all.set(w.e, w.runs.filter((r) => r.own && r.hide > -Infinity).map((r) => ({ ...r })));
  for (const d of m.detail) for (const w of d.walls) { note(w); if (w.arc && !all.has(w.arc.wall.e)) note(w.arc.wall); }
  laid.set(m, all);
}

export const laidRuns = (m: Model, w: Wall): Run[] | undefined => { const all = laid.get(m); return all && (all.get(w.e) ?? []); };
