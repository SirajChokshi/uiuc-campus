

export type SpeciesId = 'oak' | 'maple' | 'elm' | 'ginkgo' | 'locust' | 'spruce' | 'pine' | 'redbud' | 'cypress';
export type LeafKind = 'oak' | 'maple' | 'elm' | 'ginkgo' | 'locust' | 'spruce' | 'pine' | 'heart';

export interface Species {
  id: SpeciesId;
  name: string;
  evergreen?: boolean;
  height: [number, number];
  spread: number;
  girth: number;
  leaf: LeafKind;
  summer: number;
  bark: number;
  model: number;
  clear: number;
  form: {
    leader: number;
    limbs: number;
    angle: [number, number];
    waist: number;
    cone: number;
    bend: number;
    gnarl: number;
    card: number;
    density: number;
  };
}

export const SPECIES: Species[] = [
  {
    id: 'oak', name: 'Bur oak', height: [13, 21], spread: 0.46, girth: 0.028, leaf: 'oak',
    summer: 0x46602a, bark: 0x6a6056, model: 16, clear: 0.24,
    form: { leader: 0.82, limbs: 9, angle: [1.3, 0.55], waist: 0.42, cone: 0, bend: 0.25, gnarl: 0.3, card: 2.6, density: 1.15 },
  },
  {
    id: 'maple', name: 'Sugar maple', height: [10, 17], spread: 0.36, girth: 0.022, leaf: 'maple',
    summer: 0x4c6a2c, bark: 0x6e6860, model: 14, clear: 0.24,
    form: { leader: 0.9, limbs: 10, angle: [1.05, 0.45], waist: 0.4, cone: 0.1, bend: 0.3, gnarl: 0.14, card: 2.2, density: 1.25 },
  },
  {
    id: 'elm', name: 'American elm', height: [14, 22], spread: 0.42, girth: 0.024, leaf: 'elm',
    summer: 0x50692c, bark: 0x6b625a, model: 17, clear: 0.26,
    form: { leader: 0.4, limbs: 6, angle: [0.7, 0.3], waist: 0.68, cone: 0, bend: -0.6, gnarl: 0.12, card: 2.4, density: 1.0 },
  },
  {
    id: 'ginkgo', name: 'Ginkgo', height: [9, 16], spread: 0.27, girth: 0.02, leaf: 'ginkgo',
    summer: 0x5f7c32, bark: 0x7a7064, model: 12, clear: 0.22,
    form: { leader: 0.95, limbs: 12, angle: [1.15, 0.6], waist: 0.3, cone: 0.6, bend: 0.2, gnarl: 0.16, card: 1.7, density: 0.9 },
  },
  {
    id: 'locust', name: 'Honeylocust', height: [9, 15], spread: 0.4, girth: 0.02, leaf: 'locust',
    summer: 0x627c34, bark: 0x5e5650, model: 12, clear: 0.3,
    form: { leader: 0.7, limbs: 7, angle: [1.0, 0.5], waist: 0.55, cone: 0, bend: -0.1, gnarl: 0.22, card: 2.2, density: 0.8 },
  },
  {
    id: 'spruce', name: 'Norway spruce', evergreen: true, height: [9, 18], spread: 0.25, girth: 0.02, leaf: 'spruce',
    summer: 0x3a5232, bark: 0x5a4a40, model: 13, clear: 0.06,
    form: { leader: 0.97, limbs: 0, angle: [1.6, 1.0], waist: 0.1, cone: 1, bend: -0.2, gnarl: 0.05, card: 1.6, density: 1 },
  },
  {
    id: 'pine', name: 'Eastern white pine', evergreen: true, height: [11, 20], spread: 0.27, girth: 0.02, leaf: 'pine',
    summer: 0x48603e, bark: 0x5e544c, model: 15, clear: 0.2,
    form: { leader: 0.95, limbs: 0, angle: [1.45, 0.9], waist: 0.25, cone: 0.8, bend: 0.15, gnarl: 0.1, card: 1.8, density: 1 },
  },
  {
    id: 'redbud', name: 'Eastern redbud', height: [4.5, 7], spread: 0.55, girth: 0.022, leaf: 'heart',
    summer: 0x52702f, bark: 0x54484a, model: 6, clear: 0.3,
    form: { leader: 0.5, limbs: 5, angle: [0.95, 0.5], waist: 0.55, cone: 0, bend: 0.05, gnarl: 0.25, card: 1.3, density: 1.0 },
  },
  {
    id: 'cypress', name: 'Bald cypress', height: [12, 20], spread: 0.27, girth: 0.022, leaf: 'spruce',
    summer: 0x5e7a34, bark: 0x7a5e4c, model: 15, clear: 0.16,
    form: { leader: 0.97, limbs: 0, angle: [1.5, 1.0], waist: 0.2, cone: 0.7, bend: 0, gnarl: 0.08, card: 1.8, density: 0.9 },
  },
];

export const speciesIndex = (id: SpeciesId) => SPECIES.findIndex((s) => s.id === id);

export type Mix = [SpeciesId, number][];
export const MIX: Record<'street' | 'lawn' | 'wood' | 'yard' | 'ornamental' | 'quad', Mix> = {
  quad: [['maple', 32], ['oak', 24], ['locust', 22], ['redbud', 14], ['elm', 5], ['ginkgo', 3]],
  street: [['maple', 46], ['oak', 24], ['elm', 7], ['locust', 7], ['redbud', 10], ['ginkgo', 4], ['cypress', 2]],
  lawn: [['maple', 32], ['oak', 22], ['pine', 12], ['redbud', 14], ['locust', 8], ['spruce', 3], ['elm', 5], ['ginkgo', 2], ['cypress', 2]],
  wood: [['maple', 40], ['oak', 32], ['elm', 12], ['locust', 8], ['pine', 8]],
  yard: [['maple', 38], ['oak', 18], ['redbud', 16], ['pine', 8], ['spruce', 4], ['locust', 6], ['elm', 6]],
  ornamental: [['redbud', 65], ['maple', 15], ['pine', 8], ['spruce', 6], ['ginkgo', 6]],
};

export const EARLY: Record<string, number> = { maple: 0.9, red_maple: 1, sugar_maple: 0.7, locust: 1, honeylocust: 1, elm: 0.6, redbud: 0.6, sycamore: 0.6, oak: 0.35, bur_oak: 0.4, red_oak: 0.3, cypress: 0.25, ginkgo: 0.2 };

export const isConifer = (id: SpeciesId) => id === 'spruce' || id === 'pine' || id === 'cypress';

export function pickSpecies(mix: Mix, r: number): number {
  let total = 0;
  for (const m of mix) total += m[1];
  let t = r * total;
  for (const [id, w] of mix) if ((t -= w) < 0) return speciesIndex(id);
  return speciesIndex(mix[0][0]);
}

const NAMES: [RegExp, SpeciesId][] = [
  [/ginkgo|maidenhair/, 'ginkgo'],
  [/taxodium|metasequoia|bald ?cypress|dawn redwood/, 'cypress'],
  [/quercus|\boak|platanus|sycamore|plane ?tree|catalpa|aesculus|buckeye|fagus|beech|maclura|morus|mulberry/, 'oak'],
  [/ulmus|\belm\b|zelkova|celtis|hackberry|populus|poplar|cottonwood|salix|willow|cercidiphyllum|katsura/, 'elm'],
  [/gleditsia|locust|gymnocladus|coffee ?tree|robinia|styphnolobium|sophora|fraxinus|\bash\b|juglans|walnut|carya|hickory|cladrastis|yellowwood|ailanthus|phellodendron/, 'locust'],
  [/acer|maple|tilia|linden|basswood|liriodendron|tulip|liquidambar|sweetgum|carpinus|hornbeam|corylus|hazel|ostrya|nyssa|tupelo|betula|birch|eucommia|alnus|alder|sassafras|parrotia|paulownia/, 'maple'],
  [/picea|spruce|abies|\bfir\b|tsuga|hemlock|thuja|arborvitae|juniper|cedar|taxus|\byew\b|pseudotsuga|larix|larch|ilex opaca|holly|chamaecyparis/, 'spruce'],
  [/pinus|\bpine\b|needleleaved|needleleaf|conifer|evergreen/, 'pine'],
  [/cercis|redbud|malus|crab ?apple|cornus|dogwood|prunus|cherry|plum|amelanchier|serviceberry|magnolia|syringa|lilac|crataegus|hawthorn|pyrus|pear|koelreuteria|viburnum|sorbus|halesia|hamamelis|heptacodium|chionanthus|asimina|hibiscus|ptelea|euonymus|cotinus/, 'redbud'],
];

export function matchSpecies(text: string): number {
  const t = text.toLowerCase();
  for (const [re, id] of NAMES) if (re.test(t)) return speciesIndex(id);
  return -1;
}
