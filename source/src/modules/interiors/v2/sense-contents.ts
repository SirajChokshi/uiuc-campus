import { yawForward } from '../../../core/geo.ts';
import { CATALOG, knownKind } from '../catalog.ts';
import type { Item } from '../furnish.ts';
import { inRect, type Rect } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import type { Floor, Laid } from './pass.ts';
import { TALK, about, listedIn } from './sense-rooms.ts';
import { senseOf, type BuildingType, type Sense } from './sense-type.ts';

type Verdict = string | undefined;
interface Ctx { S: Sense; r: PRoom; text: string; trade: string; listed: Set<string>; k: string }

const of = (...t: BuildingType[]) => new Set<BuildingType>(t);
const BATHING = of('house', 'apartments', 'mixed_use', 'dorm', 'greek', 'hotel', 'shelter');
const HOMELY = of('house', 'greek', 'hotel', 'worship', 'funeral', 'museum', 'restaurant', 'cafe', 'bar', 'salon', 'bank', 'event');
const FAMILY = of('house', 'greek', 'apartments', 'worship', 'community', 'hotel', 'funeral', 'school');

function verdict({ S, r, text, trade, listed, k }: Ctx): Verdict {
  const room = r.kind, type = S.type, raw = r.src.kind;
  if (room === 'lounge' && (k === 'vending' || k === 'tv') && TALK.test(`${text} ${trade}`)) return 'drop';
  switch (k) {
    case 'bathtub': case 'shower':
      if (room === 'restroom' && !(BATHING.has(type) && /bath|shower/.test(text))) return 'toilet';
      if (room === 'dorm') return 'drop';
      return room === 'bathroom' && !BATHING.has(type) && /shower/.test(text) && k === 'bathtub' ? 'shower' : undefined;
    case 'toilet': return room === 'dorm' ? 'drop' : undefined;
    case 'vending':
      if (room === 'living' || room === 'bedroom') return 'drop';
      if (room === 'lounge' && (HOMELY.has(type) || /living (room|area)|sitting room|great room|parlou?r|suite|recruiting|green room|solarium/.test(text))) return 'drop';
      if (room === 'dining' && (FAMILY.has(type) || type === 'shelter' || (raw === 'dining_room' && type !== 'dining_hall'))) return 'drop';
      if (room === 'laundry' && (type === 'house' || type === 'shelter' || type === 'greek')) return 'drop';
      return undefined;
    case 'cooler': case 'menu':
      return room === 'dining' && raw === 'dining_room' && FAMILY.has(type) && !r.src.tenant && !/breakfast|buffet|cafeteria|lunch/.test(text) ? 'drop' : undefined;
    case 'atm': return /teller station/.test(text) ? 'drop' : undefined;
    case 'server_rack': return /server|data|comput|telecom|network|it closet/.test(`${raw} ${text}`) ? undefined : 'machine';
    case 'hospital_bed': return type === 'veterinary' || listed.has('animal_cage') ? 'animal_cage' : undefined;
    case 'reception': case 'display_case': case 'sofa': case 'armchair':
      if (k === 'reception' && room === 'clinic' && (raw === 'patient_room' || (raw === 'exam_room' && /exam/.test(text) && !/rooms|group/.test(text)))) return 'drop';
      return raw === 'vestibule' && (k === 'reception' || k === 'display_case' || /porch|loggia/.test(text)) ? 'drop' : undefined;
    case 'statue': return room === 'gallery' && /memorial|histor|hall of (fame|champions)|photograph/.test(text) ? 'display_case' : undefined;
    case 'tv': case 'bookshelf':
      return room === 'lounge' && /tea (room|ceremony)|smudging/.test(text) ? 'drop' : undefined;
    case 'chandelier':
      return room === 'ballroom' && raw === 'event_hall' && of('worship', 'school', 'academic', 'library', 'dorm', 'gym', 'office').has(type) ? 'drop' : undefined;
    case 'pool_table': case 'arcade':
      return room === 'bar' && /cocktail|wine|speakeasy|lounge|fine dining|ristorante|steak|chophouse/.test(`${text} ${trade}`) && !/gaming|sports/.test(`${text} ${trade}`) ? 'drop' : undefined;
    case 'poster': return room === 'dorm' && type === 'shelter' ? 'drop' : undefined;
    case 'fume_hood':
      return room === 'lab' && /psycholog|observation room|comput|electronic|robot|remote sensing|kinesiolog|exercise|animal evaluation|cooking|instructional kitchen/.test(text) ? 'cabinet' : undefined;
    default: return undefined;
  }
}

function swap(f: Floor, r: PRoom, old: Item, name: string): Item | undefined {
  const k = knownKind(name);
  if (!k && !f.opts.knows?.(name, r)) return undefined;
  const via = k === 'machine' && f.opts.knows?.('hvac_unit', r) ? 'hvac_unit' : name;
  const m = f.opts.modelOf?.(k ?? 'custom', via, r, 0), def = m?.def ?? (k ? CATALOG[k] : undefined);
  if (!def || def.hang || def.y) return undefined;
  const [w, h, d] = def.size;
  if (w > old.w + 0.5 || d > old.d + 0.5 || h > r.h - 0.05) return undefined;
  const [fx, fz] = yawForward(old.yaw), shift = (d - old.d) / 2;
  return { kind: k ?? 'custom', src: via, x: old.x + fx * shift, z: old.z + fz * shift, y: 0, yaw: old.yaw, w, h, d, solid: !def.ghost && h > 0.3, tint: old.tint, room: old.room, seat: def.seat, model: m?.key, parts: def.parts };
}

function footprint(i: Item): Rect {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
}

function strayVending(r: PRoom | undefined) {
  if (!r || r.src.home || Array.isArray(r.src.furniture)) return false;
  if (r.kind !== 'living' && r.kind !== 'bedroom' && !(r.kind === 'lounge' && /living room|great room/.test(about(r.src)))) return false;
  return !/vending/.test(`${listedIn(r.src).join(' ')} ${r.src.space ? JSON.stringify(r.src.space) : ''}`);
}

export function fixContents(f: Floor, laid: Laid): Laid {
  if (f.L.provenance?.status === 'verified') return laid;
  const S = senseOf(f), rooms = new Map<number, Omit<Ctx, 'k' | 'src'> | null>(), gone: Item[] = [], out: Item[] = [];
  const ctx = (i: number) => {
    if (rooms.has(i)) return rooms.get(i)!;
    const r = f.plan.rooms[i];
    let c: Omit<Ctx, 'k' | 'src'> | null = null;
    if (r && !r.src.space && !r.src.home && (!r.src.unit || f.generated) && !r.look?.set && !r.src.furnishingSet?.startsWith('sense_') && !Array.isArray(r.src.furniture) && r.kind !== 'reserved' && r.kind !== 'apartment') {
      const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
      const listed = new Set(listedIn(r.src).flatMap((w) => [w, knownKind(w) ?? w]));
      c = { S, r, text: about(r.src), trade: t ? `${t.name} ${t.subcategory ?? ''}`.toLowerCase() : '', listed };
    }
    rooms.set(i, c);
    return c;
  };
  const hasToilet = new Set(laid.items.filter((i) => i.kind === 'toilet' || i.kind === 'stall').map((i) => i.room));
  for (const it of laid.items) {
    if (it.kind === 'vending' && strayVending(f.plan.rooms[it.room])) { gone.push(it); continue; }
    const c = it.kind === 'parked_car' || it.kind === 'engine_truck' ? null : ctx(it.room);
    let v = c && (!c.listed.has(it.kind) || (c.r.kind === 'dorm' && (it.kind === 'toilet' || it.kind === 'shower'))) ? verdict({ ...c, k: it.kind }) : undefined;
    if (v && c && (claimedBy(f.plan, it.room) === 'leisure' || (it.kind === 'shower' ? claimedBy(f.plan, it.room) === 'service' : it.kind === 'reception' && claimedBy(f.plan, it.room) === 'civic'))) v = undefined;
    if (!v || !c) { out.push(it); continue; }
    if (v === 'toilet' && hasToilet.has(it.room)) v = 'drop';
    const next = v === 'drop' ? undefined : swap(f, c.r, it, v) ?? (v === 'animal_cage' ? swap(f, c.r, it, 'exam_table') : undefined);
    if (next) out.push(next);
    if (!next || (it.seat && !next.seat)) gone.push(it);
  }
  if (gone.length === 0 && out.every((it, i) => it === laid.items[i])) return laid;
  const boxes = gone.map((g) => ({ g, b: footprint(g) }));
  const items = out.filter((it) => !(it.y > 0.2 && !CATALOG[it.kind]?.hang && CATALOG[it.kind]?.y === undefined && boxes.some(({ g, b }) => g.room === it.room && Math.abs(g.y + g.h - it.y) < 0.15 && inRect(b, it.x, it.z))));
  const npcs = laid.npcs.filter((n) => n.role !== 'sit' || !gone.some((g) => g.seat && g.room === n.room && Math.hypot(g.x - n.x, g.z - n.z) < 0.3));
  return { items, npcs };
}
