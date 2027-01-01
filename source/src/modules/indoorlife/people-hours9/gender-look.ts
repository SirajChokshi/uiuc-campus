import {
  authoredGender, decideGender, genderOf, GENDERS, modelGender, pickModel, roleGender, sameGender, savedGender,
  type Appearance, type CharactersService, type Gender, type Gendered, type ModelInfo,
} from '../../characters/api.ts';
import { uniform, wardrobeOf, type Trade, type Wardrobe } from '../wardrobe.ts';

export type Faces = Pick<CharactersService, 'resolve' | 'models' | 'genderOf'>;
type Entry = Parameters<typeof wardrobeOf>[1];

export const shownBy = (m: ModelInfo): Gender | null => modelGender(m) ?? authoredGender(m);

const keptModel = (a: Appearance) => {
  const m = /^kept:\d+:([^|]+)/.exec(a.identity ?? '')?.[1];
  return m === '-' ? undefined : m;
};

export function bodyGender(a: Appearance, faces?: Faces): Gender | null {
  const id = a.model ?? keptModel(a), m = id ? faces?.models?.().find((q) => q.id === id) : undefined;
  return savedGender(a.identity) ?? (m ? shownBy(m) : id ? shownBy({ id, name: id } as ModelInfo) : null);
}

export function lookGender(a: Appearance, faces?: Faces, name?: string): Gender {
  const had = roleGender(a.role) ?? genderOf(a as Gendered);
  if (had) return had;
  const known = faces?.genderOf?.(a);
  return decideGender({ name, model: bodyGender(a, faces) ?? known ?? null, seed: a.seed ?? 0 });
}

export function wearAs(a: Appearance, gender: Gender, role: string, faces?: Faces): Appearance {
  const out: Appearance = { ...a, gender, role };
  const id = a.model ?? keptModel(a), models = faces?.models?.() ?? [];
  const m = id ? models.find((q) => q.id === id) : undefined;
  const shown = m ? shownBy(m) : bodyGender(a, faces), saved = savedGender(a.identity), was = genderOf(a as Gendered);
  if ((shown && shown !== gender) || (saved && saved !== gender) || (was && was !== gender)) delete out.identity;
  if (a.model && shown && shown !== gender) {
    delete out.model;
    const outfit = m?.outfit ?? a.outfit, job = a.occupation ?? m?.occupation;
    const fit = models.filter((q) => !q.onCall && q.outfit !== 'player' && (q.outfit === outfit || (!!job && !!q.uniforms?.includes(job))));
    const next = pickModel(fit, gender, a.seed ?? 0, (q) => (q.occupation === job || (!!job && !!q.uniforms?.includes(job))) && q.backpack === !!a.backpack);
    if (next && (!m?.occupation || next.occupation === job || !!next.uniforms)) out.model = next.id;
  }
  return out;
}

export function keepLook(a: Appearance, faces?: Faces, role = 'visitor'): Appearance {
  const r = a.role || role;
  return wearAs(a, decideGender({ role: r, gender: lookGender(a, faces), seed: a.seed ?? 0 }), r, faces);
}

const wardrobes = new WeakMap<Wardrobe, Record<Gender, Wardrobe>>();
const modelsOf = new WeakMap<object, { n: number; w: Wardrobe }>();

export function genderWardrobe(models: ModelInfo[] = [], entry?: Entry): Wardrobe {
  const w = wardrobeOf(models, entry);
  const of = (g: Gender) => wardrobeOf(sameGender(models, g, shownBy), entry);
  wardrobes.set(w, { female: of('female'), male: of('male') });
  return w;
}

export function wardrobeFrom(faces: Faces | undefined, entry?: Entry): Wardrobe {
  const models = faces?.models?.() ?? [];
  if (!faces) return genderWardrobe(models, entry);
  let k = modelsOf.get(faces);
  if (!k || k.n !== models.length) modelsOf.set(faces, (k = { n: models.length, w: genderWardrobe(models, entry) }));
  return k.w;
}

export function wardrobeFor(w: Wardrobe | undefined, gender: Gender): Wardrobe {
  if (!w) return {};
  return wardrobes.get(w)?.[gender] ?? w;
}

export const uniformFor = (trade: Trade, seed: number, rnd: () => number, w: Wardrobe | undefined, gender: Gender, role: string): Appearance =>
  ({ ...uniform(trade, seed, rnd, wardrobeFor(w, gender)), gender, role });

export function tradeOfModel(w: Wardrobe | undefined, model: string): Trade | undefined {
  if (!w) return undefined;
  for (const [t, l] of Object.entries(w)) if (t !== 'tints' && t !== 'families' && t !== 'plain' && Array.isArray(l) && l.includes(model)) return t as Trade;
  return undefined;
}

interface Dressed { look: Appearance }
interface Split { faces: Faces; role: string; real: Map<string, string>; bare: (a: Appearance) => Appearance }
const splits = new WeakMap<object, Record<Gender, Split>>();

function splitsOf(faces: Faces): Record<Gender, Split> {
  let s = splits.get(faces);
  if (s) return s;
  const of = (gender: Gender): Split => {
    const real = new Map<string, string>();
    const bare = (a: Appearance): Appearance => {
      const short = /^(kept:\d+:[^|]+)\|/.exec(a.identity ?? '')?.[1];
      if (!short) return a;
      if (real.size > 4000) real.clear();
      real.set(short, a.identity!);
      return { ...a, identity: short };
    };
    const k: Split = {
      role: '', real, bare,
      faces: {
        models: (outfit) => sameGender(faces.models?.(outfit) ?? [], gender, shownBy),
        resolve: (a = {}, o) => {
          const role = a.role || k.role, asked: Appearance = { ...a, gender, role };
          if (a.identity) asked.identity = real.get(a.identity) ?? a.identity;
          const r = faces.resolve!(asked, o);
          return bare({ ...r, gender, role });
        },
        genderOf: () => gender,
      },
    };
    return k;
  };
  splits.set(faces, (s = { female: of('female'), male: of('male') }));
  return s;
}

export function distinctByGender<C extends Dressed>(faces: Faces | undefined, cast: C[], distinct: (faces: Faces | undefined, cast: C[], key: string) => void) {
  for (const c of cast) c.look = keepLook(c.look, faces, c.look.outfit === 'staff' ? 'staff' : 'visitor');
  if (!faces?.resolve) return;
  const s = splitsOf(faces);
  for (const g of GENDERS) {
    const own = sameGender(cast, g, (c) => genderOf(c.look));
    if (!own.length) continue;
    const roles = own.map((c) => c.look.role!), k = s[g];
    for (const c of own) c.look = k.bare(c.look);
    k.role = roles[0];
    distinct(k.faces, own, `${g}:${roles.join()}`);
    own.forEach((c, i) => {
      const l = { ...c.look };
      if (l.identity) l.identity = k.real.get(l.identity) ?? l.identity;
      c.look = wearAs(l, g, roles[i], faces);
    });
  }
}
