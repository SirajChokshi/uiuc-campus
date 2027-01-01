import type { Area, Building, Road } from '../../../core/data.ts';

export type Look = 'light' | 'dark';

export type Ground = 'land' | 'field' | 'works' | 'grass' | 'park' | 'wood' | 'garden' | 'plaza' | 'parking' | 'pitch' | 'court' | 'track' | 'sand' | 'water';
export type Block = 'plain' | 'campus' | 'shop' | 'care' | 'deck' | 'venue' | 'shed';
export type Way = 'side' | 'walk' | 'cycle' | 'lot' | 'service' | 'rail' | 'minor' | 'mid' | 'major';

export interface Palette {
  outside: string;
  ground: Record<Ground, string>;
  block: Record<Block, [fill: string, edge: string]>;
  shadow: string;
  way: Record<Way, [fill: string, edge: string]>;
  railDash: string;
  shore: string;
  text: string;
  street: string;
  region: string;
  halo: string;
  ring: string;
  puck: string;
  route: string;
}

export const PALETTES: Record<Look, Palette> = {
  light: {
    outside: '#ecebe7',
    ground: {
      land: '#f7f5f0', field: '#eef0df', works: '#efedea', grass: '#dcefcf', park: '#d2ebc3', wood: '#c4e2b6', garden: '#d6ecc6',
      plaza: '#efede8', parking: '#efeeeb', pitch: '#c6e5b8', court: '#c9dde6', track: '#ecd2c4', sand: '#f3ead2', water: '#a9dcf8',
    },
    block: {
      plain: ['#e9e6e0', '#dcd8d0'], campus: ['#ebe2d2', '#dccfb8'], shop: ['#f1e6d3', '#e3d3b6'], care: ['#f2dfdc', '#e5cbc7'],
      deck: ['#e6e7ea', '#d6d8dd'], venue: ['#e3e0d6', '#d2cdbf'], shed: ['#eeece7', '#e3e0da'],
    },
    shadow: 'rgba(120,105,80,0.13)',
    way: {
      side: ['#fdfcfa', '#fdfcfa'], walk: ['#ffffff', '#e9e6e0'], cycle: ['#f4faf2', '#d5e6cf'], lot: ['#f8f7f5', '#f8f7f5'],
      service: ['#ffffff', '#e7e4de'], rail: ['#c9c7c3', '#c9c7c3'], minor: ['#ffffff', '#e1ded7'], mid: ['#ffffff', '#d9d5cc'], major: ['#fdf0c4', '#ecd594'],
    },
    railDash: '#f7f5f0',
    shore: '#93d0f2',
    text: '#5b5a57', street: '#7d7a74', region: '#8d877c', halo: 'rgba(255,255,255,0.92)', ring: '#ffffff',
    puck: '#0a7cff', route: '#0a84ff',
  },
  dark: {
    outside: '#1d222c',
    ground: {
      land: '#262c38', field: '#272f37', works: '#252a35', grass: '#233d3b', park: '#22413d', wood: '#1f3b3a', garden: '#24413d',
      plaza: '#2c3340', parking: '#2a303c', pitch: '#274a42', court: '#2a3c50', track: '#453a3d', sand: '#3a3a3a', water: '#1a3d68',
    },
    block: {
      plain: ['#313846', '#3a4251'], campus: ['#383b45', '#444854'], shop: ['#3a3b43', '#474852'], care: ['#3d3744', '#4a4352'],
      deck: ['#2f3542', '#39404e'], venue: ['#3a3e4a', '#474c5a'], shed: ['#2d3340', '#353c4a'],
    },
    shadow: 'rgba(5,8,15,0.28)',
    way: {
      side: ['#2e3542', '#2e3542'], walk: ['#3a4252', '#3a4252'], cycle: ['#34474a', '#34474a'], lot: ['#303745', '#303745'],
      service: ['#3c4454', '#3c4454'], rail: ['#4a5262', '#4a5262'], minor: ['#4c566b', '#2a303c'], mid: ['#5b6680', '#2a303c'], major: ['#7a7680', '#2a303c'],
    },
    railDash: '#262c38',
    shore: '#21456f',
    text: '#c3c9d6', street: '#a3abbc', region: '#8f98ab', halo: 'rgba(30,35,46,0.9)', ring: '#1f2430',
    puck: '#1f8bff', route: '#2f95ff',
  },
};

const COURT = /tennis|basketball|pickleball|futsal|four_square/;

export function groundOf(a: Pick<Area, 'kind' | 'sport' | 'tags'>): Ground | null {
  switch (a.kind) {
    case 'grass': case 'park': case 'wood': case 'garden': case 'field': case 'plaza': case 'parking': case 'track': case 'sand': case 'water': return a.kind;
    case 'pitch': return COURT.test(a.sport ?? '') ? 'court' : /beach/.test(a.sport ?? '') ? 'sand' : 'pitch';
    case 'construction': return 'works';
    default: {
      const t = a.tags ?? {};
      if (t.surface === 'grass' || t.leisure === 'playground') return 'grass';
      if (t.landuse) return 'works';
      return t.campus_site || t.surface ? 'plaza' : null;
    }
  }
}

const BLOCKS: Record<string, Block> = {
  academic: 'campus', library: 'campus', research: 'campus', dorm: 'campus', religious: 'campus',
  commercial: 'shop', retail: 'shop', mixed_use: 'shop', dining: 'shop', hotel: 'shop',
  hospital: 'care', medical: 'care', parking: 'deck', stadium: 'venue', arena: 'venue',
  utility: 'shed', shed: 'shed', canopy: 'shed', greenhouse: 'shed',
};
export const blockOf = (b: Pick<Building, 'kind'>): Block => (Object.hasOwn(BLOCKS, b.kind) ? BLOCKS[b.kind] : 'plain');

const SIDE = /sidewalk|crossing|traffic_island|access_aisle/;
const LOT = /parking_aisle|driveway|drive-through/;

export function wayOf(r: Pick<Road, 'kind' | 'tags'>): Way {
  const t = r.tags;
  switch (r.kind) {
    case 'primary': return 'major';
    case 'secondary': case 'tertiary': return 'mid';
    case 'residential': case 'busway': return 'minor';
    case 'rail': return 'rail';
    case 'service': return t && LOT.test(t.service ?? '') ? 'lot' : 'service';
    case 'footway': case 'path': case 'steps': case 'cycleway':
      if (t && (SIDE.test(t.footway ?? '') || SIDE.test(t.cycleway ?? '') || t.highway === 'crossing')) return 'side';
      return r.kind === 'cycleway' ? 'cycle' : 'walk';
    default: return 'minor';
  }
}

export const WAY_SIZE: Record<Way, { min: number; scale: number; from: number; cased: boolean; usual: number }> = {
  side: { min: 0.8, scale: 0.8, from: 1.6, cased: false, usual: 2 },
  walk: { min: 1.1, scale: 1, from: 0.4, cased: true, usual: 2.2 },
  cycle: { min: 1, scale: 0.9, from: 0.7, cased: false, usual: 2.5 },
  lot: { min: 1, scale: 0.6, from: 1.1, cased: false, usual: 5 },
  service: { min: 1.3, scale: 0.75, from: 0.3, cased: true, usual: 6 },
  rail: { min: 1.4, scale: 0.8, from: 0, cased: false, usual: 3 },
  minor: { min: 2.6, scale: 0.95, from: 0, cased: true, usual: 8 },
  mid: { min: 3.8, scale: 1, from: 0, cased: true, usual: 11 },
  major: { min: 4.8, scale: 1, from: 0, cased: true, usual: 15 },
};

export function wayWidth(w: Way, real: number, k: number) {
  const s = WAY_SIZE[w], floor = s.min * Math.min(1.5, Math.max(0.4, Math.sqrt(k)));
  return Math.max(real * s.scale, floor / k);
}


const TINTS: Record<Look, Record<string, string>> = {
  light: { blue: '#007aff', green: '#2fb350', red: '#ff3b30', orange: '#ff9500', yellow: '#f5b800', pink: '#ff2d55', purple: '#af52de', indigo: '#5856d6', teal: '#30b0c7', mint: '#00bfb5', cyan: '#32ade6', brown: '#a2845e', gray: '#8e8e93', ink: '#1c1c1e' },
  dark: { blue: '#0a84ff', green: '#30d158', red: '#ff453a', orange: '#ff9f0a', yellow: '#ffd60a', pink: '#ff375f', purple: '#bf5af2', indigo: '#5e5ce6', teal: '#40c8e0', mint: '#63e6e2', cyan: '#64d2ff', brown: '#ac8e68', gray: '#8e8e93', ink: '#f2f2f7' },
};
export const tint = (c: string | undefined, fallback: string, look: Look = 'dark') => {
  const v = c || fallback;
  return Object.hasOwn(TINTS[look], v) ? TINTS[look][v] : v;
};

export type RGB = [number, number, number];
export function parseHex(c: string): RGB | null {
  const m = /^#([0-9a-f]{3,8})$/i.exec(c.trim());
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = parseInt(h.slice(0, 6), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const r = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(c.trim());
  return r ? [+r[1], +r[2], +r[3]] : null;
}
export const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const luma = ([r, g, b]: RGB) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

export function casing(c: RGB, look: Look): string {
  if (luma(c) < 0.15) return look === 'dark' ? '#0c0f15' : '#6b6b70';
  return hex(mix(c, look === 'dark' ? [4, 14, 40] : [0, 30, 110], look === 'dark' ? 0.55 : 0.42));
}
export function inkFor(c: RGB, look: Look): string {
  if (look === 'dark') return hex(mix(c, [255, 255, 255], luma(c) < 0.4 ? 0.5 : 0.32));
  const l = luma(c);
  return hex(mix(c, [40, 20, 0], l > 0.6 ? 0.42 : l > 0.45 ? 0.3 : 0.16));
}
export const onFill = (c: RGB) => (luma(c) > 0.78 ? '#1c1c1e' : '#ffffff');


export type Family = 'food' | 'coffee' | 'drink' | 'shop' | 'sight' | 'study' | 'park' | 'sport' | 'fun' | 'care' | 'travel' | 'stay' | 'home' | 'money' | 'plain';

export const FAMILY: Record<Family, string> = {
  food: '#ff9500', coffee: '#b07a4f', drink: '#ff7a2f', shop: '#f2b200', sight: '#e0479e', study: '#a08a6a', park: '#3fb84f',
  sport: '#4aa860', fun: '#c25ad8', care: '#f2545b', travel: '#3d8bf2', stay: '#9a6be0', home: '#0a84ff', money: '#8e8e93', plain: '#8e8e93',
};

export interface PlaceLike {
  cat: string; name: string; detail?: string; icon?: string; kinds?: ReadonlySet<string>;
  building?: { kind: string }; area?: { kind: string };
}

const COFFEE = /coffee|espresso|starbucks|dunkin|brewlab|roaster|café|cafe\b/i;
const NOT_COFFEE = /smoothie|açaí|acai|juice|diner|restaurant|grill|kitchen|lunch/i;

export function servesCoffee(s: PlaceLike) {
  if (s.kinds?.has('coffee')) return true;
  if (!s.kinds?.has('food')) return false;
  const what = (s.detail ?? '').split(' · ')[0];
  return /coffee|espresso|starbucks|dunkin|brewlab|roaster/i.test(`${what} ${s.name}`) || (/^caf[eé]$/i.test(what) && COFFEE.test(s.name) && !NOT_COFFEE.test(s.name));
}

export function familyOf(s: PlaceLike): { family: Family; glyph: string } {
  const has = (k: string) => !!s.kinds?.has(k), what = (s.detail ?? '').split(' · ')[0].toLowerCase(), b = s.building?.kind ?? '', a = s.area?.kind ?? '';
  const is = (family: Family, glyph: string) => ({ family, glyph });
  if (s.cat === 'home') return is('home', 'home');
  if (s.cat === 'transit') return is('travel', 'bus');
  if (s.cat === 'point') return is('care', 'pin');
  if (s.cat === 'street') return is('plain', 'road');
  if (s.cat === 'activity' || s.cat === 'marker') return is('plain', s.icon || 'star');
  if (s.cat === 'business' || (has('food') && b !== 'academic')) {
    if (servesCoffee(s)) return is('coffee', 'cup');
    if (has('bar') || has('liquor')) return is('drink', 'drink');
    if (has('food')) return is('food', 'food');
    if (has('grocery') || has('convenience store')) return is('shop', 'bag');
    if (has('pharmacy') || has('hospital') || has('dentist') || s.icon === 'cross') return is('care', 'cross');
    if (has('gas')) return is('travel', 'fuel');
    if (has('hotel')) return is('stay', 'bed');
    if (has('gym')) return is('sport', 'dumbbell');
    if (has('bank') || has('atm')) return is('money', 'cash');
    if (has('bookstore')) return is('shop', 'book');
    if (has('theatre')) return is('fun', 'music');
    if (s.icon === 'bag') return is('shop', 'bag');
    if (s.icon === 'star' || s.icon === 'music' || s.icon === 'camera') return is('fun', s.icon);
    return is('plain', s.icon && s.icon !== 'door' && s.icon !== 'dot' ? s.icon : 'building');
  }
  if (has('library') || b === 'library') return is('study', 'book');
  if (has('museum') || /museum|gallery/.test(what)) return is('sight', 'columns');
  if (has('theatre') || /theat|performing|auditorium/.test(what)) return is('fun', 'music');
  if (has('stadium') || b === 'stadium' || b === 'arena' || /arena|stadium|rink|athletic/.test(what)) return is('sport', 'trophy');
  if (has('gym') || /recreation/.test(what)) return is('sport', 'dumbbell');
  if (has('hospital') || b === 'hospital' || b === 'medical') return is('care', 'cross');
  if (has('hotel')) return is('stay', 'bed');
  if (b === 'parking' || a === 'parking') return is('travel', 'parking');
  if (/station|terminal/.test(what)) return is('travel', 'bus');
  if (a === 'water' || /water|lake|pond/.test(what)) return is('travel', 'water');
  if (a === 'pitch' || a === 'track' || s.icon === 'trophy') return is('sport', 'trophy');
  if (/quad|park|garden|grove|green|wood|arboretum/.test(what) || /^(park|grass|garden|wood)$/.test(a) || s.icon === 'tree') return is('park', 'tree');
  if (s.cat === 'landmark') return is('sight', s.building ? 'columns' : 'star');
  if (b === 'academic' || b === 'research' || b === 'dorm') return is('study', 'study');
  return is('plain', s.icon && s.icon !== 'door' && s.icon !== 'dot' && s.icon !== 'star' ? s.icon : 'building');
}
