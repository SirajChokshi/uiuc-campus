import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Figure } from '../../../interiors/hero-crowd.ts';
import type { HeroSpec } from '../../../interiors/hero-spec.ts';
import { seatLift } from '../../../interiors/int-interiors/stool-seats.ts';
import type { NpcOptions } from '../../../pedestrians/api.ts';
import { SEATED_EDGE } from '../../animcrowd/ontable.ts';
import { readingOf, surfaceIn } from '../../animcrowd/tables.ts';
import type { Anim } from '../../api.ts';
import { isIndoor, isSeatActivity, type IndoorAnim, type IndoorSeat } from './names.ts';

type Mix = readonly IndoorSeat[];
const EAT: Mix = ['sit_eat', 'sit_talk', 'sit_eat', 'sit_drink', 'sit_eat', 'sit_type', 'sit_talk', 'sit_eat'];
const CAFE: Mix = ['sit_drink', 'sit_type', 'sit_talk', 'sit_eat', 'sit_read', 'sit_drink', 'sit_type'];
const BAR: Mix = ['sit_drink', 'sit_talk', 'sit_drink', 'sit_eat', 'sit_talk'];
const STUDY: Mix = ['sit_type', 'sit_read', 'sit_talk', 'sit_type', 'sit_read', 'sit_drink', 'sit_type', 'sit_read'];
const DESK: Mix = ['sit_type', 'sit_type', 'sit_read', 'sit_drink'];
const MEET: Mix = ['sit_talk', 'sit_type', 'sit_talk', 'sit_read', 'sit_drink'];
const CLASS: Mix = ['sit_type', 'sit_read', 'sit_type', 'sit_read'];
const SOCIAL: Mix = ['sit_talk', 'sit_type', 'sit_drink', 'sit_read', 'sit_talk', 'sit_eat'];

const FOOD = /dining|restaurant|fast_food|food|eatery|grill|pizz|diner|cafeteria|noodle|taco/;
const NONE = new Set(['worship', 'theater', 'stands', 'gym', 'fitness', 'music', 'gallery', 'clinic', 'salon', 'locker', 'restroom', 'bathroom', 'stairs', 'elevator', 'storage', 'mechanical', 'shop', 'garage']);

interface Person { at: readonly [number, number]; y: number; yaw: number; anim: string; level: number }
const ahead = (p: { yaw: number }) => [-Math.sin(p.yaw), -Math.cos(p.yaw)] as const;

export function mixFor(kind: string, raw: string, name: string, venue: string): { mix: Mix; tabled: boolean } | null {
  const about = `${raw} ${name}`.toLowerCase();
  if (NONE.has(kind) || /dance_floor|platform_hall|waiting|bowl|arena/.test(about)) return null;
  if (kind === 'dining' || kind === 'dining_room' || kind === 'restaurant' || /food_court|cafeteria|servery/.test(about)) return { mix: EAT, tabled: true };
  if (kind === 'cafe' || /coffee|caf[eé]|break_room/.test(about)) return { mix: CAFE, tabled: true };
  if (kind === 'bar') return { mix: BAR, tabled: true };
  if (kind === 'computer_lab' || kind === 'office' || kind === 'open_office') return { mix: DESK, tabled: true };
  if (kind === 'library' || /study|reading|library/.test(about)) return { mix: STUDY, tabled: true };
  if (kind === 'meeting') return { mix: MEET, tabled: true };
  if (kind === 'classroom' || kind === 'lab' || kind === 'studio') return { mix: CLASS, tabled: true };
  if (kind === 'lecture') return /active learning|pod/.test(about) ? { mix: CLASS, tabled: true } : null;
  if (kind === 'lounge' || kind === 'lobby' || kind === 'corridor' || kind === 'concourse' || kind === 'ballroom' || kind === 'game_room' || kind === 'kitchen' || kind === 'dorm' || kind === 'living' || kind === 'apartment' || kind === 'workshop') {
    const mix = FOOD.test(venue) ? EAT : /cafe|coffee/.test(venue) ? CAFE : /bar|pub/.test(venue) ? BAR : /library/.test(venue) ? STUDY : SOCIAL;
    return { mix, tabled: false };
  }
  return null;
}

export class Activities {
  private ctx: Ctx; private spec: HeroSpec; private venue: string;
  private chosen = new Map<Person, Anim>();
  private turns = new Map<object, number>();
  private any = {};
  private workers = 0;

  constructor(ctx: Ctx, spec: HeroSpec) {
    this.ctx = ctx; this.spec = spec;
    this.venue = `${spec.layout?.kind ?? ''} ${spec.b?.kind ?? ''} ${spec.layout?.name ?? ''}`.toLowerCase();
  }
  private has(a: IndoorAnim) { return !!this.ctx.services.characters?.clipInfo?.(a); }

  dress(f: Figure, o: NpcOptions, kind: string) {
    const p = f.p;
    if (isIndoor(p.anim)) { o.anim = this.has(p.anim) ? p.anim : isSeatActivity(p.anim) ? 'sit' : 'interact'; return; }
    if (o.anim === 'sit') { o.anim = this.seat(f, kind); return; }
    if ((o.anim === 'idle' || o.anim === 'interact') && this.cooks(f, o, kind)) {
      const p0 = f.p, was = this.chosen.get(p0);
      const a = was ?? (this.workers++ % 2 ? 'work_stir' : 'work_scoop');
      this.chosen.set(p0, a);
      if (isIndoor(a) && this.has(a)) o.anim = a;
    }
  }

  private cooks(f: Figure, o: NpcOptions, kind: string) {
    const p = f.p, raw = (f.room?.room.kind ?? '').toLowerCase();
    const about = `${raw} ${f.room?.room.name ?? ''} ${p.occupation ?? ''}`.toLowerCase();
    const staff = o.appearance?.outfit === 'staff' || /food|cook|chef|barista/.test(p.occupation ?? '');
    if (kind === 'kitchen_pro' || /cook|chef|kitchen|servery|serving/.test(about)) return staff || o.anim === 'interact';
    const eatery = kind === 'restaurant' || kind === 'cafe' || kind === 'dining' || kind === 'dining_room' || /food_court|order_counter|concession/.test(raw);
    if (!eatery) return false;
    for (const m of this.spec.marks ?? []) {
      if (m.kind !== 'counter' || !m.faced || m.level !== p.level) continue;
      const [fx, fz] = ahead(m), dx = p.at[0] - m.at[0], dz = p.at[1] - m.at[1], d = dx * fx + dz * fz;
      if (d > 1.2 && d < 6 && Math.abs(dx * fz - dz * fx) < 4) return true;
    }
    return staff && this.surface(p, 0.8, 1.25);
  }

  private seat(f: Figure, kind: string): Anim {
    const p = f.p, was = this.chosen.get(p);
    if (was) return was;
    const a = this.pick(f, kind);
    this.chosen.set(p, a);
    return a;
  }

  private pick(f: Figure, kind: string): Anim {
    const p = { ...f.p, y: f.p.y + seatLift(f.p) }, room = f.room?.room;
    const m = mixFor(kind, room?.kind ?? '', room?.name ?? '', this.venue);
    if (!m) return 'sit';
    const thing = this.before(p), drawn = readingOf(f.p);
    const at = (lo: number, hi: number) => (drawn ? !!surfaceIn(drawn, p.y - f.p.y, lo, hi, SEATED_EDGE) : this.surface(p, lo, hi));
    if (!m.tabled && !thing && !at(0.62, 0.92)) return 'sit';
    if (m.tabled && !(drawn && at(0.62, 0.92)) && at(0.98, 1.2)) return 'sit';
    const key = f.room ?? this.any, n = this.turns.get(key) ?? 0;
    this.turns.set(key, n + 1);
    let a: IndoorSeat = m.mix[n % m.mix.length];
    if ((thing === 'sit_type' || thing === 'sit_read') && (a === 'sit_type' || a === 'sit_read')) a = thing;
    if (a === 'sit_talk' && !this.company(f.p)) a = m.mix.find((q) => q !== 'sit_talk') ?? 'sit_read';
    return this.has(a) ? a : 'sit';
  }

  private company(p: Person) {
    return this.spec.people.some((q) => q !== p && q.level === p.level && (q.anim === 'sit' || isSeatActivity(q.anim)) && Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]) < 2.4);
  }

  private before(p: Person): IndoorSeat | 'table' | null {
    const [fx, fz] = ahead(p);
    let found: IndoorSeat | 'table' | null = null;
    for (const q of this.spec.furniture ?? []) {
      if (q.level !== p.level) continue;
      const dx = q.at[0] - p.at[0], dz = q.at[1] - p.at[1], d = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx);
      if (d < 0.1 || d > 1.6) continue;
      const id = q.asset;
      if (d < 0.9 && s < 0.45 && q.y > p.y + 0.5 && q.y < p.y + 1.1) {
        if (/laptop|keyboard|computer/.test(id)) return 'sit_type';
        if (/book|notebook|paper/.test(id)) found = 'sit_read';
        else found ??= 'table';
      } else if (/table|desk/.test(id) && !/coffee_table|end_table|side_table|pool_table|ping_pong/.test(id) && Math.abs(q.y - p.y) < 0.3 && s < 1.5) found ??= 'table';
    }
    return found;
  }

  private surface(p: Person, lo: number, hi: number) {
    const ph = this.ctx.physics;
    if (!ph?.raycast) return false;
    const [fx, fz] = ahead(p);
    for (const d of [0.4, 0.55]) {
      const hit = ph.raycast({ x: p.at[0] + fx * d, y: p.y + 1.3, z: p.at[1] + fz * d }, { x: 0, y: -1, z: 0 }, 1.3, GROUP.static | GROUP.prop);
      const h = hit ? hit.point.y - p.y : -1;
      if (h >= lo && h <= hi) return true;
    }
    return false;
  }
}
