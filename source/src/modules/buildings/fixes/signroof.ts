import { owned } from '../sites/_owned.ts';
import { SURF } from '../mesh.ts';
import type { Mass, Model } from '../model.ts';
import { roofShape, skirtOf } from '../roof.ts';
import type { Style } from '../style.ts';
import { SEEN_ROOFS } from './signroof-roofs.ts';
import { refinishDeck } from '../lead-facades/deck-survey.ts';


export interface SeenRoof { x: number; z: number; flat: boolean; was: number; c: number; s?: number }

let table: Map<string, SeenRoof[]> | undefined;
export function seenRoofs(): Map<string, SeenRoof[]> {
  if (table) return table;
  table = new Map();
  for (const line of SEEN_ROOFS.split('\n')) {
    const cut = line.indexOf(' ');
    if (cut < 1) continue;
    table.set(line.slice(0, cut), line.slice(cut + 1).split(';').map((e) => {
      const [x, z, k, was, c, s] = e.split(',');
      return { x: +x, z: +z, flat: k === 'f', was: parseInt(was, 16), c: parseInt(c, 16), s: s ? SURF[s as keyof typeof SURF] : undefined };
    }));
  }
  return table;
}

const near = (a: number, b: number) => [16, 8, 0].every((k) => Math.abs(((a >> k) & 255) - ((b >> k) & 255)) <= 6);

export function refinish(st: Style, r: SeenRoof) {
  const now = r.flat ? st.deck : st.roof;
  if (!near(now.c, r.was)) return;
  const next = { s: r.s ?? now.s, c: r.c };
  if (now === st.roof || near(st.roof.c, now.c)) st.roof = next;
  if (r.flat) st.deck = next;
}

export function seenRoof(st: Style, model: Model, mass: Mass): Style {
  const l = seenRoofs().get(model.id);
  if (!l || owned(model.id) || model.arch === 'greenhouse' || !model.b.provenance || model.b.provenance.status === 'fixture' || skirtOf(mass.roofIn)) return st;
  const b = mass.box, x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2, flat = roofShape(mass.roofIn.shape) === 'flat';
  const r = l.find((e) => e.flat === flat && Math.abs(e.x - x) <= 2 && Math.abs(e.z - z) <= 2);
  if (r && !refinishDeck(st, mass.roofIn, r)) refinish(st, r);
  return st;
}
