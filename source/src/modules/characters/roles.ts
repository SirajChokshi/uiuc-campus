import * as THREE from 'three/webgpu';

export const SURF = { cloth: 0, denim: 1, knit: 2, leather: 3, nylon: 4, hard: 5, poplin: 6, skin: 7, eye: 8, hair: 9 } as const;
export type SurfName = keyof typeof SURF;

export type Role = SurfName | 'cards' | 'fringe' | 'lashes' | 'cornea' | 'wet' | 'shade' | 'iris' | 'mixed' | 'scan';

const ROLES = new Set<string>([...Object.keys(SURF), 'cards', 'fringe', 'lashes', 'cornea', 'wet', 'shade', 'iris', 'mixed', 'scan']);
const has = (words: string[], list: string) => { const l = list.split(' '); return words.some((w) => l.includes(w) || (w.endsWith('s') && l.includes(w.slice(0, -1)))); };

const FABRIC: [SurfName, string][] = [
  ['denim', 'denim jean twill'],
  ['knit', 'knit knitted wool sweater jumper cardigan beanie fleece scarf hoodie sweatshirt'],
  ['leather', 'leather suede boot shoe belt'],
  ['nylon', 'nylon polyester puffer satin silk windbreaker raincoat parka spandex lycra'],
  ['poplin', 'poplin oxford linen blouse scrubs'],
  ['hard', 'metal gold silver steel plastic rubber button zipper zip buckle glass glasses eyewear frame watch teeth tooth badge'],
];

const words = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean);

const ALIAS: Record<string, Role> = { eyes: 'eye', hair_fringe: 'fringe', brows: 'lashes', brow: 'lashes', lash: 'lashes', eyelashes: 'lashes', clothes: 'cloth', clothing: 'cloth' };
const named = (x: unknown): Role | undefined => (typeof x !== 'string' ? undefined : Object.hasOwn(ALIAS, x) ? ALIAS[x] : ROLES.has(x) ? (x as Role) : undefined);

export function roleOf(m: THREE.MeshStandardMaterial, hint?: unknown): { role: Role; stated: boolean; kit?: boolean } {
  const cut = m.alphaTest > 0 || m.transparent, byName = fromName(m, cut);
  const x = named(m.userData?.surface);
  if (x) return { role: x === 'hair' && cut ? 'cards' : (x === 'cards' || x === 'lashes' || x === 'fringe') && !m.map ? 'hair' : x, stated: true };
  const h = named(hint) ?? named(m.userData?.role);
  if (!h) return { role: byName, stated: false };
  if (h === 'hair' || h === 'cards' || h === 'fringe') {
    if (byName === 'lashes') return { role: 'lashes', stated: false };
    return { role: !cut ? 'hair' : h === 'fringe' || (m.transparent && /fringe|flyaway|soft/i.test(m.name)) ? 'fringe' : 'cards', stated: false };
  }
  if (h === 'cloth' && m.map) return { role: 'mixed', stated: false, kit: true };
  if (h === 'eye' && (byName === 'iris' || byName === 'cornea' || byName === 'wet' || byName === 'shade')) return { role: byName, stated: false };
  return { role: h, stated: h !== 'skin' && h !== 'eye' && h !== 'mixed' };
}

function fromName(m: THREE.MeshStandardMaterial, cut: boolean): Role {
  const s = (m.name ?? '').toLowerCase(), w = words(m.name ?? '');
  if (/eyeshadow|eye.?shade|eye.?(occlusion|ao|shadow)|occlusion.?(eye|mesh)|eye.?shell/.test(s)) return 'shade';
  if (/tear|lacrimal.?(fluid|line)|eye.?edge|eye.?wet|meniscus|wetline/.test(s)) return 'wet';
  if (/brow(?!n)|(?<!f)lash/.test(s)) return cut ? 'lashes' : 'hair';
  if (/hair|beard|strand|mustache|moustache|groom|ponytail/.test(s) && !/chair|furniture|hair.?(tie|band|clip)/.test(s)) {
    return !cut ? 'hair' : m.transparent && /fringe|flyaway/.test(s) ? 'fringe' : 'cards';
  }
  if (/eyewear|glasses|spectacle/.test(s)) return 'hard';
  if (/cornea|eye.?(outer|refract|wet|glint|spec)/.test(s)) return 'cornea';
  if (/caruncle|lacrimal|tongue|(^|[^a-z])gums?/.test(s)) return 'skin';
  if (has(w, 'iris pupil')) return 'iris';
  if (has(w, 'eye eyeball sclera cornea') || /eye(back|ball|inner)|high.?poly.?eye/.test(s)) return 'eye';
  if (/scan|photogram/.test(s)) return 'scan';
  for (const [k, list] of FABRIC) if (has(w, list) && !has(w, 'body skin atlas gear')) return k;
  if (/^skin|skin_|_skin|face|flesh|mouth/.test(s) || has(w, 'skin head')) return 'skin';
  if (!m.map && has(w, 'cloth clothing clothes fabric cotton garment outfit shirt tshirt top bottom pants trouser jacket coat dress skirt')) return 'cloth';
  return 'mixed';
}
