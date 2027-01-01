import type { Appearance } from '../characters/api.ts';
import { keepLook } from './people-hours9/gender-look.ts';

interface Cast { look: Appearance; role: string }
const ROOMS = 400;
const rooms = new Map<string, Map<string, Appearance[]>>();
const kind = (p: Cast) => `${p.look.outfit}|${p.role === 'desk' || p.role === 'teach' ? 'host' : ''}|${p.look.gender}|${p.look.role}`;

export const steady = new WeakSet<Cast>();

export function regulars(room: string, cast: Cast[], here: Iterable<Cast>) {
  let known = rooms.get(room);
  if (known) rooms.delete(room);
  else { known = new Map(); if (rooms.size >= ROOMS) rooms.delete(rooms.keys().next().value!); }
  rooms.set(room, known);
  const taken = new Set<number | undefined>();
  for (const p of here) taken.add(p.look.seed);
  for (const p of cast) {
    p.look = keepLook(p.look, undefined, p.look.outfit === 'staff' ? 'staff' : 'visitor');
    if (steady.has(p)) continue;
    const k = kind(p);
    let list = known.get(k);
    if (!list) known.set(k, (list = []));
    const face = list.find((l) => !taken.has(l.seed));
    if (face) p.look = { ...face, gender: p.look.gender, role: p.look.role, backpack: face.backpack && p.look.backpack };
    else list.push({ ...p.look });
    taken.add(p.look.seed);
  }
}
