import type { AssetEntry } from '../../../core/assets.ts';
import type { HeroLevel, HeroRoom, HeroSpec } from '../hero-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const words = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/[_-]+/g, ' ').trim() : '');

const TRADE = /^(bar|pub|tavern|nightclub|night club|brewery|brewpub|taproom|restaurant|fast ?food|cafe|café|coffee shop|pizzeria|diner|bakery|shop|store|retail|grocery|supermarket|boutique|salon|tattoo)$/;
const TRADE_ROOM = /^(bar|pub|tavern|nightclub|dance floor|restaurant|dining room|cafe|fast food|sales floor|grocery floor|salon floor|shop|retail|order counter)$/;
const OTHER_ROOM = /^(classroom|lecture.*|auditorium|.*\blab|library|reading room|dining hall|servery|cafeteria|apartment.*|bedroom|dorm.*|leasing office|guest room|hotel room|ballroom|concourse|atrium|platform hall)$/;
const OTHER_HOST = /^(academic|research|dorm|library|university|school|education|civic|hospital|church|religious|transit|station|parking|stadium)$/;

const AIRY_KIND = /^(patio|terrace|rooftop|roof|roof (deck|terrace|garden)|courtyard|open air|outdoors?|beer garden|yard|pool deck|sun deck|plaza|balcony)$/;
const AIRY_NAME = /\b(open air|outdoors?|roof ?top|roof (deck|garden|terrace)|beer garden|patio|sun deck|pool deck|courtyard)\b/;
const BESIDE = /\b(entrance|entry|caf[eé]|lobby|vestibule|hall|hallway|corridor|gallery|stairs?|stairway|stairwell|staircase|steps|access|elevators?|lift|restrooms?|kitchen|office|by the|to the|near the|beside the|facing|overlooking|view)\b/;
const PASSAGE = /^(stair.*|corridor|hallway|hall|vestibule|elevator.*|restroom.*|bathroom|kitchen.*|storage|stockroom|office)$/;
const ROOFED = /\b(covered|enclosed|indoor|screened|glazed|four seasons?|three seasons?|heated)\b/;
const WHOLE_ROOF = /^(the )?(roof|rooftop|roof (deck|terrace|garden)|open air|terrace|patio|beer garden)\b/;

export function isVenue(e: AssetEntry | undefined, spec: Pick<HeroSpec, 'levels' | 'layout' | 'b'>) {
  const host = words(spec.layout?.kind || spec.b?.kind);
  if (OTHER_HOST.test(host) || OTHER_HOST.test(words(spec.b?.kind))) return false;
  const kinds = spec.levels.flatMap((l) => (l.rooms ?? []).map((r) => words(r.room.kind)));
  if (kinds.some((k) => OTHER_ROOM.test(k))) return false;
  return TRADE.test(host) || (e?.tags ?? []).some((t) => TRADE.test(words(t))) || kinds.some((k) => TRADE_ROOM.test(k));
}

export function openAir(room: { kind?: unknown; name?: unknown; openAir?: unknown; outdoor?: unknown }, declared = false) {
  const kind = words(room.kind), name = words(room.name);
  if (declared || room.openAir === true || room.outdoor === true || AIRY_KIND.test(kind)) return true;
  if (room.openAir === false || room.outdoor === false) return false;
  return AIRY_NAME.test(name) && !BESIDE.test(name) && !PASSAGE.test(kind) && !ROOFED.test(name);
}

export function airyRooms(e: AssetEntry | undefined, spec: Pick<HeroSpec, 'levels'>): Map<HeroLevel, HeroRoom[]> {
  const s = obj(e?.extra?.interior), out = new Map<HeroLevel, HeroRoom[]>();
  const declared = new Set(list(obj(s.fit).allow).filter((a) => a.kind === 'open').flatMap((a) => (Array.isArray(a.rooms) ? a.rooms.map(String) : [])));
  const raw = new Map(list(s.rooms).map((r) => [String(r.id), r])), levels = new Map(list(s.levels).map((l) => [l.level, l]));
  for (const l of spec.levels) {
    const L = levels.get(l.level) ?? {}, rooms = l.rooms ?? [];
    const open = rooms.filter((r) => openAir(raw.get(r.room.id) ?? r.room, declared.has(r.room.id)));
    const whole = L.openAir === true || L.outdoor === true || L.open_air === true || (!open.length && WHOLE_ROOF.test(words(l.name)));
    if (whole) out.set(l, rooms); else if (open.length) out.set(l, open);
  }
  return out;
}
