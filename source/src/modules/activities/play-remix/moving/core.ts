import { kind, type KindDef } from './api.ts';
import { CLASSICS } from './cargo.ts';
import { dropoff, item, pickCargo, pickup, round } from './kit.ts';

const classic = kind({
  id: 'classic', slots: [],
  plan(c) {
    const [k] = pickCargo(c, 1, undefined, CLASSICS);
    const from = pickup(c, k.from), to = from && dropoff(c, from, k.to);
    return from && to ? round(c, { kind: 'classic', title: 'Careful now', pitch: 'One precious load. Smooth and steady', items: [item(c, k, from, to, { rides: true, needs: { loose: 1 } })] }) : null;
  },
});

export const CORE: KindDef[] = [classic];
