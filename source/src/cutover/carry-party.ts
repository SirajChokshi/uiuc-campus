
import { closed, need } from './indoor-outside.ts';

interface Placed { id: string; kind?: string; polygon?: [number, number][][] }

export async function neighboursFor(near: Iterable<Placed>) {
  const due: Promise<void>[] = [];
  for (const o of near) { const p = o.kind === 'canopy' ? undefined : need(o); if (p) due.push(p); }
  if (due.length) await Promise.all(due);
}

export const massesBeside = (o: Placed) => (o.kind === 'canopy' ? [] : closed(o.id));
