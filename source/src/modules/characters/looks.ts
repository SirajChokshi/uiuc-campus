import { makeRng } from '../../core/load.ts';
import type { Appearance } from './api.ts';
import { drawnGender, femaleShare, retiredGender, savedGender, type Gender } from './gender/index.ts';
export { femaleShare, oldGender } from './gender/index.ts';
import { appearanceGender, askedGender, isOfficer } from './identity/gender.ts';

export type Outfit = NonNullable<Appearance['outfit']>;
export const OUTFITS: Outfit[] = ['casual', 'student', 'police', 'staff', 'athlete', 'player'];
export const outfitOf = (a: Appearance, r: number): Outfit => (a.outfit && OUTFITS.includes(a.outfit) ? a.outfit : r < 0.65 ? 'student' : 'casual');

export const PARTS = ['hairCrop', 'hairQuiff', 'hairAfro', 'hairBob', 'hairLong', 'hairPony', 'hairBun', 'hairCurly',
  'cap', 'beanie', 'policeCap', 'glasses', 'hood', 'collar', 'backpack', 'belt', 'skirt', 'badge', 'beard', 'coat'] as const;
export type Part = typeof PARTS[number];
export const bit = (p: Part) => 1 << PARTS.indexOf(p);

export const STYLE = { plain: 0, illini: 1, stripes: 2, police: 3, polo: 4, jersey: 5, jacket: 6, hoodie: 7, button: 8, plaid: 9, vest: 10, raglan: 11 } as const;

export const ORANGE = '#E84A27', BLUE = '#13294B';
const GREY = '#a7abb0', WHITE = '#e9e6df';

export interface Look {
  outfit: Outfit; female: boolean; height: number; fem: number; weight: number; muscle: number; face: number; faceW: number;
  skin: string; hair: string; shirt: string; pants: string; accent: string; shoes: string; pack: string;
  sleeve: number; legs: number; hem: number; loose: number; style: number; beard: number; denim: number; eye: number;
  parts: number; print: number; backPrint: number; variant: number;
}
export interface Person { seed: number; hero: boolean; base: Outfit; mirror?: boolean; gender?: Gender }

const SKIN = ['#dcae8e', '#d2a07e', '#c49070', '#b07c58', '#9c6a46', '#83563a', '#6c4630', '#5a3a29'];
const HAIR_LIGHT = ['#2a1c14', '#3d2819', '#5a3b22', '#7a5230', '#8f6c44', '#a68a5e', '#6e3822', '#1c1512'];
const HAIR_DARK = ['#161211', '#1d1613', '#261b15', '#30221a'];
const TOPS = ['#7c2f38', '#2f5a4e', '#d6d0c2', '#3b4a6b', '#b8923f', '#5b6840', '#665073', '#2e3034', '#a3b3c4', '#a85a44', '#e0dfda', '#7d878c', '#c4969c', '#4f7396', '#d8c4a4'];
const DENIM = ['#2c3e5c', '#3e5578', '#232f45', '#5f7492'];
const PANTS = [...DENIM, ...DENIM, '#2a2b2f', '#a39478', '#5c5f63', '#4b4f3e', '#75685a'];
const SHOES = ['#dedcd6', '#dedcd6', '#2a2a2c', '#86898d', '#6b4a32', '#9c3a32', '#2f4a72'];
const PACKS = ['#26292e', '#2f3e57', '#5a2328', '#3d5a45', '#6e7278', '#a38249', '#1c3358', '#b5532e', '#4d6f8f'];

export function makeLook(a: Appearance, seed: number, who?: Person): Look {
  const id = a.seed ?? who?.seed ?? seed;
  const idr = makeRng(id, 'person');
  const dressed = outfitOf(a, idr());
  const hero = who ? who.hero && (a.seed === undefined || a.seed === who.seed) : dressed === 'player';
  const base = who?.base ?? dressed;
  const outfit = !hero && dressed !== 'player' && isOfficer(a.occupation) ? 'police' : dressed;
  const r = makeRng(id, `clothes:${outfit}`);
  const tools = (g: () => number) => ({ pick: <T>(l: readonly T[]) => l[Math.floor(g() * l.length)], chance: (p: number) => g() < p, range: (x: number, y: number) => x + (y - x) * g() });
  const me = tools(idr), { pick, chance } = tools(r);

  const usual = drawnGender(hero ? 0 : idr(), base, hero);
  const gender = askedGender(a) ?? who?.gender ?? appearanceGender(a, id, savedGender(a.identity) ?? retiredGender(a.model) ?? usual, femaleShare(base));
  const female = gender === 'female';
  const tone = hero ? 3 : Math.floor(Math.pow(idr(), 1.2) * SKIN.length);
  const faces = tone >= 5 ? [0, 3, 6] : tone >= 2 ? [1, 4, 6, 7, 3] : [2, 5, 7, 1];
  const older = !hero && (base === 'staff' || base === 'casual' || base === 'police') && me.chance(0.22);
  const fit = base === 'athlete';
  const L: Look = {
    outfit, female,
    height: hero ? (female ? 1.68 : 1.79) : female ? me.range(1.56, 1.75) + (fit ? 0.04 : 0) : me.range(1.68, 1.89) + (fit ? 0.04 : 0),
    fem: female ? me.range(0.9, 1.05) : me.range(0, 0.1),
    weight: hero ? 0 : fit ? me.range(-0.3, 0.2) : me.range(-0.5, older ? 0.9 : 0.7),
    muscle: hero ? (female ? 0.2 : 0.5) : fit ? me.range(0.6, 1) : base === 'police' ? me.range(0.3, 0.7) : me.range(0, 0.4),
    face: hero ? 6 : me.pick(faces), faceW: me.range(0.6, 1.1),
    skin: SKIN[tone],
    hair: hero ? '#2a1c14' : older && me.chance(0.6) ? me.pick(['#8d8a86', '#aaa7a2', '#5f5a55']) : tone <= 1 ? me.pick(HAIR_LIGHT) : tone <= 3 && me.chance(0.3) ? me.pick(HAIR_LIGHT.slice(0, 4)) : me.pick(HAIR_DARK),
    shirt: pick(TOPS), pants: pick(PANTS), accent: WHITE, shoes: pick(SHOES), pack: pick(PACKS),
    sleeve: 0.3, legs: 1, hem: 0, loose: 1, style: STYLE.plain, beard: 0, denim: 0, eye: tone <= 1 ? Math.floor(idr() * 4) : 0,
    parts: 0, print: -1, backPrint: -1, variant: r(),
  };
  const add = (p: Part) => { L.parts |= bit(p); };
  const illini = (style: number, print = pick([0, 0, 1, 2, 7])) => {
    const c = r();
    [L.shirt, L.accent] = c < 0.4 ? [ORANGE, chance(0.6) ? BLUE : WHITE] : c < 0.8 ? [BLUE, chance(0.75) ? ORANGE : WHITE] : [GREY, chance(0.5) ? ORANGE : BLUE];
    L.style = style; L.print = print; if (print === 1) L.backPrint = 2;
  };
  const long = (loose = 1.1) => { L.sleeve = 0.96; L.loose = loose; };
  const jacket = (c: string, inner: string) => { L.style = STYLE.jacket; L.shirt = c; L.accent = inner; long(1.15); add('collar'); };
  let pack = false, hat = 0.1;

  switch (outfit) {
    case 'player': jacket(BLUE, ORANGE); L.pants = DENIM[1]; L.shoes = SHOES[0]; hat = 0; break;
    case 'student': {
      const c = r();
      if (c < 0.2) { illini(STYLE.hoodie, pick([0, 2])); long(1.25); add('hood'); }
      else if (c < 0.36) illini(STYLE.illini);
      else if (c < 0.44) { illini(STYLE.illini); long(1.15); }
      else if (c < 0.58) { L.style = STYLE.hoodie; long(1.25); add('hood'); }
      else if (c < 0.66) { L.style = pick([STYLE.stripes, STYLE.raglan]); L.accent = pick([WHITE, '#3b4a6b', '#7c2f38']); if (chance(0.5)) long(); }
      else if (c < 0.76) jacket(pick(['#3d4a3a', '#2e3034', '#8a6d4b', '#4a6285', '#7b2d26']), pick([WHITE, '#9aa0a6', ORANGE]));
      else if (c < 0.88) long(1.15);
      if (chance(0.18)) L.legs = female && chance(0.5) ? 0.22 : 0.42;
      if (female && chance(0.07)) { add('skirt'); L.legs = 0.12; }
      pack = chance(0.75); hat = 0.15; break;
    }
    case 'casual': {
      const c = r();
      if (c < 0.12) illini(STYLE.illini);
      else if (c < 0.3) { L.style = STYLE.button; L.shirt = pick(['#dbe2ea', '#b8cbe0', '#e4ddcc', '#c9d6c2', '#dcc0c0']); long(1.1); add('collar'); L.hem = -0.05; }
      else if (c < 0.42) { L.style = STYLE.plaid; L.shirt = pick(['#8c2f2f', '#2f5d50', '#3b4a6b', '#8a6a3a']); long(); add('collar'); }
      else if (c < 0.6) { jacket(pick(['#5a4632', '#2e3034', '#3d4a3a', '#a08a6a', '#4a5260']), pick(TOPS)); }
      else if (c < 0.7) { L.style = STYLE.stripes; L.accent = WHITE; }
      else if (c < 0.86) long(1.15);
      if (female && chance(0.18)) { add('skirt'); L.legs = 0.12; L.shoes = '#4a3326'; }
      else if (chance(0.12)) L.legs = 0.45;
      pack = chance(0.1); break;
    }
    case 'police':
      L.style = STYLE.police; L.shirt = '#1f2a44'; L.pants = '#1a2133'; L.accent = '#c9a54a'; L.shoes = '#161618'; L.backPrint = 3;
      L.sleeve = chance(0.5) ? 0.96 : 0.32; L.hem = -0.1; L.loose = 1.1;
      add('collar'); add('belt'); add('badge'); hat = 0; if (chance(0.6)) add('policeCap'); break;
    case 'staff':
      if (chance(0.2) && !a.shirt) { L.style = STYLE.vest; L.shirt = '#3a4250'; L.accent = '#c8d42e'; L.pants = '#3b4252'; L.shoes = '#5a4030'; long(); }
      else {
        L.style = chance(0.5) ? STYLE.polo : STYLE.button;
        L.shirt = L.style === STYLE.polo ? pick([BLUE, '#c8482a', '#e6e6e3', '#5d6d7e']) : pick(['#e2e7ec', '#b9cde3', '#d9d2e6', '#e9e0d0']);
        L.accent = L.shirt === BLUE ? ORANGE : BLUE;
        L.pants = pick(['#a39478', '#3a3d42', '#262a33', '#6e6455']); L.shoes = pick(['#3a2a20', '#1c1c1e']);
        if (L.style === STYLE.button) { long(1); L.hem = -0.05; }
        add('collar');
      }
      hat = 0; break;
    case 'athlete': {
      const c = r();
      if (c < 0.7 || a.shirt) {
        L.style = STYLE.jersey; [L.shirt, L.accent] = c < 0.35 ? [ORANGE, BLUE] : c < 0.55 ? [BLUE, ORANGE] : [WHITE, ORANGE];
        L.print = L.backPrint = chance(0.5) ? 5 : 6;
      } else { L.style = STYLE.plain; L.shirt = pick(['#2e3034', '#86898d', '#3f7f86', '#a33b4a']); L.accent = '#d9d9d9'; }
      L.pants = pick(['#1c2c48', '#2a2c30', '#55585e']);
      L.sleeve = chance(0.35) ? 0.02 : 0.26; L.legs = chance(0.8) ? 0.36 : 1; L.loose = 1.2; L.shoes = pick([SHOES[0], '#26262a', ORANGE]); L.denim = 2;
      hat = 0.05; break;
    }
    default: { const never: never = outfit; throw new Error(`outfit ${never}`); }
  }

  if (a.shirt) {
    L.shirt = a.shirt;
    const s = a.shirt.toUpperCase(), brand = s === ORANGE || s === BLUE;
    L.accent = s === ORANGE ? pick([BLUE, WHITE]) : s === BLUE ? ORANGE : WHITE;
    if (outfit === 'student' || outfit === 'casual') {
      if (brand) { L.print = pick([0, 1, 2]); if (L.style !== STYLE.hoodie) { L.style = STYLE.illini; L.parts = 0; L.sleeve = 0.3; L.loose = 1.1; L.hem = 0; } }
      else { L.print = L.backPrint = -1; if (L.style === STYLE.illini) L.style = STYLE.plain; }
    }
  }
  if (a.pants) L.pants = a.pants;
  if (a.skin) L.skin = a.skin;
  if (a.backpack ?? pack) add('backpack');
  if (!L.denim && DENIM.includes(L.pants)) L.denim = 1;

  let capped = (L.parts & bit('policeCap')) !== 0;
  if (!hero && chance(hat)) { add('cap'); capped = true; }
  const curly = tone >= 5;
  const hair: Part | null = hero ? (female ? 'hairPony' : 'hairQuiff') : female
    ? me.pick<Part>(curly ? ['hairAfro', 'hairCurly', 'hairBun', 'hairPony', 'hairLong'] : ['hairLong', 'hairLong', 'hairBob', 'hairPony', 'hairPony', 'hairBun', 'hairCurly'])
    : older && me.chance(0.25) ? null : me.pick<Part>(curly ? ['hairCrop', 'hairAfro', 'hairCurly', 'hairCrop'] : ['hairCrop', 'hairCrop', 'hairQuiff', 'hairQuiff', 'hairCurly']);
  if (hair) add(capped && ['hairAfro', 'hairCurly', 'hairQuiff', 'hairBun'].includes(hair) ? (female ? 'hairPony' : 'hairCrop') : hair);
  if (!female) L.beard = hero ? 0.2 : me.chance(0.3) ? me.range(0.2, 0.9) : 0;
  if (L.beard > 0.75 && outfit !== 'police') add('beard');
  if (!hero && me.chance(older ? 0.45 : 0.14) && base !== 'athlete') add('glasses');
  return L;
}
