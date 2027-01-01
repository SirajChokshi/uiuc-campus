import type { Appearance } from '../api.ts';
import type { Identities, Identity } from '../identity/identities.ts';
import { allowUnstated, takesUnstated } from '../identity/gender.ts';
import { packed } from '../kit/cast.ts';

const carries = (i: Identity) => (i.form.kit && i.form.model?.kit ? packed(i.form.model.kit, i.form.kit) : !!i.form.model?.backpack);

export function unpacked(people: Identities, a: Appearance, fresh: () => number): Appearance {
  const want: Appearance = { ...a, backpack: false };
  let i = people.find(want, fresh);
  if (!a.model && !a.identity) {
    const seed = i.who.seed;
    if (carries(i)) for (let k = 1; k <= 12; k++) {
      const ask = { ...want, gender: i.gender, seed: (seed + k * 7919) % 2 ** 31 };
      if (takesUnstated(i.who)) allowUnstated(ask);
      const j = people.find(ask, fresh);
      if (carries(j)) continue;
      i = j;
      if (j.form.model) break;
    }
  }
  people.fix(i);
  return people.carry(people.slip(i), fresh);
}
