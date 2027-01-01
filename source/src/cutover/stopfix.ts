

import type { Hiding } from './hide.ts';

interface Site { stop: { data: { id: string } }; x: number; z: number; dx: number; dz: number; shelter: number; sx: number; sz: number; sdx: number; sdz: number; reach: number; bench: boolean }
export interface Stops { layout?: { sites: Site[]; settle(s: Site, ...a: never[]): boolean }; furniture?: { redraw(): void } }

const key = (s: Site, part: string) => `p:${s.stop.data.id}:${part}`;
const free = (s: Site) => !s.shelter && s.bench;

export function holdStops(T: Stops, H: Pick<Hiding, 'has'>): { held: number; gone: string[] } {
  const L = T.layout, gone: string[] = [];
  if (!L?.sites) return { held: 0, gone };
  const known = (s: Site) => H.has(key(s, 'sign'));
  const held = L.sites.filter(known).length;
  if (!held) return { held, gone };
  const settle = L.settle.bind(L);
  L.settle = (s, ...a) => !known(s) && settle(s, ...a);

  const laid = L.sites.filter((s) => free(s) && known(s)), drawn = laid.filter((s) => H.has(key(s, 'bench'))).length;
  if (!drawn || drawn < laid.length * 0.9) return { held, gone };
  for (const s of laid) {
    if (H.has(key(s, 'bench'))) continue;
    Object.assign(s, { bench: false, sx: s.x, sz: s.z, sdx: s.dx, sdz: s.dz, reach: 0 });
    gone.push(s.stop.data.id);
  }
  if (gone.length) T.furniture?.redraw();
  return { held, gone };
}
