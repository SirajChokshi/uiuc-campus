import type { Appearance } from '../api.ts';
import type { Identities, Identity } from '../identity/identities.ts';
import { packed } from '../kit/cast.ts';

const carries = (i: Identity) => (i.form.kit && i.form.model?.kit ? packed(i.form.model.kit, i.form.kit) : !!i.form.model?.backpack);

export function unpacked(people: Identities, a: Appearance, fresh: () => number): Appearance {
  const want: Appearance = { ...a, backpack: false };
  let i = people.find(want, fresh);
  if (!a.model && !a.identity) {
    const seed = i.who.seed;
    if (carries(i)) for (let k = 1; k <= 12; k++) {
      const j = people.find({ ...want, seed: (seed + k * 7919) % 2 ** 31 }, fresh);
      if (carries(j)) continue;
      i = j;
      if (j.form.model) break;
    }
  }
  people.fix(i);
  return people.carry(people.slip(i), fresh);
}
