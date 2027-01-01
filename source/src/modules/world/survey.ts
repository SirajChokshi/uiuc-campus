import type { Prop } from '../../core/data.ts';
import type { Controller } from './signals.ts';
import { fixturesOf, poleType, yes } from './traits.ts';

export type LampForm = 'lamp' | 'post_lamp' | 'lot_lamp' | 'floodlight' | 'low';

export const lampHeight = (p: Prop) => (p.height && p.height >= 3 && !/height/.test(p.tags?.inferred ?? '') ? p.height : 0);

export function lampForm(p: Prop, curb: number, field: number): LampForm {
  const t = p.tags ?? {}, use = t.lamp_use ?? '', mount = t.lamp_mount ?? '', h = lampHeight(p), n = fixturesOf(t), tall = h >= 6;
  if (t['tower:type'] === 'lighting') return 'floodlight';
  if (/bollard/.test(mount)) return 'low';
  if (/cobra/.test(mount)) return 'lamp';
  if (/globe|acorn|lantern/.test(mount)) return 'post_lamp';
  if (/teardrop|pendant/.test(mount)) return tall || (!h && yes(t.banner)) ? 'lamp' : 'post_lamp';
  if (p.height && p.height < 2) return 'low';
  switch (use) {
    case 'landscape': return h ? (tall ? 'lot_lamp' : 'post_lamp') : 'low';
    case 'recreation': return n >= 6 || h >= 12 || (!n && field < 30) ? 'floodlight' : 'lot_lamp';
    case 'parking_lot': case 'yard': return h && !tall ? 'post_lamp' : 'lot_lamp';
    case 'walkway': return !tall ? 'post_lamp' : curb < 10 ? 'lamp' : 'lot_lamp';
    case 'street': return h && !tall ? 'post_lamp' : !h && curb > 12 && !yes(t.banner) ? 'post_lamp' : 'lamp';
    default: return (p.height ? p.height < 6 : curb > 6) ? 'post_lamp' : 'lamp';
  }
}

export interface Mast { src: Prop; type: string; x: number; z: number;   lamp: boolean; used: number;   whole?: string }
export const mastOf = (p: Prop, x = p.at[0], z = p.at[1]): Mast => ({ src: p, type: poleType(p)!, x, z, lamp: p.kind !== 'signal_pole', used: 0 });

export function ownerOf(list: Controller[], x: number, z: number) {
  let best: Controller | undefined, bd = 45;
  for (const c of list) {
    if (Math.abs(c.x - x) > 90 || Math.abs(c.z - z) > 90) continue;
    for (const n of c.nodes) { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = c; } }
  }
  return best;
}
