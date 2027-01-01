import type { Clip } from '../../anims.ts';
import type { MotionExtension } from '../../motionfx/registry.ts';
import type { Rig } from '../../rig.ts';
import { floorWay } from './floor.ts';
import { SITS } from './load.ts';
import { lounge } from './lounge.ts';
import { forward, weighty } from './moves.ts';
import { groundPostures, seatPostures, type Seated } from './postures.ts';
import { settle, stir } from './relax.ts';
import { steps } from './steps.ts';
import { touch } from './touch.ts';

export function sitting(library: readonly Clip[], rig: Rig): Clip[] {
  const get = (n: string) => library.find((c) => c.name === n), out: Clip[] = [];
  const base = get('sit'), sit = base && forward(base);
  const recorded = SITS.map(get).filter((c): c is Clip => !!c);
  if (sit) {
    const postures: Seated[] = recorded.length ? recorded.map((c, i) => ({ ...stir(forward(c), rig, i), name: 'sit', from: c.name })) : seatPostures(sit, rig);
    out.push({ ...settle(sit), postures } as Seated);
  }
  const ground = get('sit_ground');
  if (ground) {
    const all = ['sit_ground', 'sit_ground2', 'sit_ground3'].map(get).filter((c): c is Clip => !!c);
    const lawn = groundPostures(all, rig), idle = get('idle');
    out.push(...lawn);
    if (idle) for (const g of lawn) for (const n of ['sit_floor_down', 'sit_floor_up']) out.push({ ...floorWay(rig, idle, g, n, get(n)), name: n + g.name.slice(10) });
  }
  for (const n of ['sit_down', 'stand_up']) { const c = get(n); if (c) out.push({ ...forward(weighty(c), n === 'sit_down' ? 1 : -1), shared: true } as Seated); }
  return out;
}

const extension: MotionExtension = {
  clips: sitting,
  hook: () => { const t = touch(), s = steps(), l = lounge(); return (r, f) => { l(r, f); t(r, f); s(r, f); }; },
};
export default extension;
