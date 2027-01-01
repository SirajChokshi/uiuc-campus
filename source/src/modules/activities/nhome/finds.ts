import type { Bounds, Polygon, Room, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../interiors/api.ts';
import '../../pedestrians/api.ts';
import '../../hud/api.ts';
import '../../squirrels/api.ts';
import type { ActivityInfo } from '../api.ts';
import type { Lore } from '../lore.ts';

export type Way = 'sight' | 'inside' | 'told' | 'rite';

const APART = 60, AGAIN = 600;
const ARRIVED = 24;

const INSIDE: Record<string, { room?: RegExp; hint?: string }> = {
  'union-rec-room': { room: /\brec(reation)? room\b/i, hint: 'Go inside and head down to the Rec Room on the lower level.' },
  'main-library': { room: /reading room/i, hint: 'Go inside and find the reading room upstairs.' },
  'grainger-bob': {}, 'grainger-late': {}, 'study-hunt': {}, spurlock: {}, kam: {},
};
const TOLD = new Set(['dressing-alma', 'a-cappella', 'pc-shorthand', 'late-night-bus', 'bar-specials', 'marching-illini']);
const OCCASION = /game|kickoff|match|halftime|festival|concert|parade|fair|fest\b|weekend|season|commencement|graduation|after .*win|tuesdays|thursdays|homecoming/i;
const FITS: [RegExp, RegExp][] = [
  [/taxi|cab|ride|bus|transit|shuttle|passenger/, /late-night-bus|pc-shorthand|move-in/],
  [/pastimes|sport|hoops|kicks|volley|disc|field goal|basketball|football/, /Sports and school spirit/],
  [/drum|band|music|parade|quadlife|fair/, /Sounds|quad-day|rso-fairs|parade/],
  [/deliver|food|pizza|courier|coffee/, /farm-stand|che-market|bar-specials/],
  [/dash|lecture|exam|study|class/, /destress-fest|commencement|career-fair/],
  [/hack|tech|engineer|code/, /eoh|career-fair|rp-block-party/],
  [/race|marathon|run\b/, /marathon|alma-rush/],
];

export function wayOf(l: Pick<Lore, 'id' | 'name' | 'group' | 'when' | 'months'> & { shop?: unknown }, rite = false): Way {
  if (l.shop) return 'sight';
  if (rite) return 'rite';
  if (Object.hasOwn(INSIDE, l.id)) return 'inside';
  if (TOLD.has(l.id) || l.group === 'Events' || l.group === 'Through the year') return 'told';
  if (l.group === 'Places' || l.group === 'History') return !l.when && /\b(reading room|rec room|basement|lobby)\b/i.test(l.name) ? 'inside' : 'sight';
  if (l.months.length && l.months.length <= 6) return 'told';
  return l.when && OCCASION.test(l.when) ? 'told' : 'sight';
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface Shape { poly: Polygon; box: Bounds }
const shape = (poly: Polygon): Shape => ({ poly, box: boundsOf(poly[0]) });

export function offShape({ poly, box }: Shape, p: XZ, max: number) {
  const [x, z] = p;
  if (x < box.minX - max || x > box.maxX + max || z < box.minZ - max || z > box.maxZ + max) return Infinity;
  if (inPolygon(poly, x, z)) return 0;
  let best = Infinity;
  const r = poly[0];
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = r[j][0], az = r[j][1], dx = r[i][0] - ax, dz = r[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

interface Find {
  way: Way;
  at: XZ;
  reach: number;
  shapes?: Shape[];
  building?: string;
  room?: RegExp;
  hint?: string;
  now?: (p: XZ) => boolean;
}

const named = (r: Room, re: RegExp) => r.kind !== 'void' && re.test(r.name ?? '');
const plain = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

export class Finds {
  private ctx: Ctx;
  private finds = new Map<string, Find>();
  private made: { at: XZ; key: string; t: number }[] = [];
  private mark: XZ | null = null;
  private arrived = -1;
  private spent: XZ | null = null;
  private fits: RegExp[] = [];
  private rooms = new WeakMap<object, Map<string, boolean>>();

  constructor(ctx: Ctx, placed: readonly Lore[], rites: readonly { lore: Lore }[]) {
    this.ctx = ctx;
    ctx.events.on('hud:waypoint', (e) => {
      if (e.arrived) { this.arrived = ctx.time; return; }
      this.mark = e.at ?? null; this.arrived = -1; this.spent = null;
    });
    ctx.events.on('activity:end', (e) => { if (e.success) this.did(e.activity); });
    const data = ctx.data;
    const statues = (data?.props ?? []).filter((p) => p.kind === 'statue' && p.name);
    const grounds = (data?.areas ?? []).filter((a) => a.name && a.polygon?.[0]?.length > 2 && !/parking|water/.test(a.kind));
    const acted = new Set(rites.map((r) => r.lore.id));
    for (const l of placed) {
      const s = l.site!;
      const way = wayOf(l, acted.has(l.id));
      const b = s.buildingId ? ctx.geo?.buildings.get(s.buildingId) : undefined;
      const f: Find = { way, at: s.at, reach: 14 };
      this.finds.set(l.id, f);
      if (way === 'told' || way === 'rite') continue;
      if (l.shop) { f.reach = 10; f.building = s.buildingId; continue; }
      if (way === 'inside') {
        if (b) { Object.assign(f, INSIDE[l.id] ?? {}); f.building = b.id; f.shapes = [shape(b.polygon)]; f.reach = 16; continue; }
        f.way = 'sight';
      }
      if (l.id === 'squirrels') f.now = (p) => { const q = ctx.services.squirrels; return !q?.near || q.near(p[0], p[1], 10).some((k) => !k.onTree); };
      if (l.id === 'ten-minute-rush') f.now = () => !!ctx.services.pedestrians?.classChange;

      const what = plain(`${l.name} ${s.name}`), small = /statue|sculpt|quintessential|flame|monument/i.test(`${l.name} ${s.name} ${l.text.slice(0, 60)}`);
      const statue = small && statues.find((p) => { const n = plain(p.name!).replace(/^the /, ''); return n.length > 5 && what.includes(n); });
      if (statue) {
        const d = gap(statue.at, s.at), [x, z] = statue.at;
        if (d > 10) f.at = [x + ((s.at[0] - x) / d) * 3, z + ((s.at[1] - z) / d) * 3];
        f.reach = 14; continue;
      }
      if (small) { f.reach = 10; continue; }
      if (b?.polygon?.[0]?.length) {
        f.building = b.id; f.shapes = [shape(b.polygon)];
        f.reach = Math.max(16, Math.min(30, 12 + s.size * 0.25));
        continue;
      }
      if (/emergency phone/i.test(l.name)) { f.reach = 8; continue; }
      if (s.grounds || /quad|park|grove|arboretum/i.test(s.name)) {
        const place = plain(s.name);
        const land = grounds.filter((a) => { const n = plain(a.name!); return n === place || a.id === s.id || (n.length > 6 && place.includes(n)); }).map((a) => shape(a.polygon)).filter((g) => offShape(g, s.at, 40) < 40);
        if (land.length) { f.shapes = land; f.reach = 8; continue; }
      }
      f.reach = s.grounds ? Math.max(14, Math.min(30, s.size)) : 18;
    }
  }

  way(l: Lore): Way { return this.finds.get(l.id)?.way ?? 'told'; }
  told(l: Lore) { return this.way(l) === 'told'; }
  where(l: Lore): XZ { return this.finds.get(l.id)?.at ?? l.site!.at; }
  private enterable(f: Find) { return f.way === 'inside' && !!this.ctx.services.interiors?.canEnter(f.building!); }
  hint(l: Lore) { const f = this.finds.get(l.id); return f && this.enterable(f) ? f.hint ?? 'Go inside and look around.' : undefined; }

  watch() {
    const w = this.ctx.state.waypoint;
    if (w && (w !== this.mark || this.arrived >= 0)) { if (!this.mark || gap(w, this.mark) > 1 || this.arrived >= 0) this.spent = null; this.mark = w; this.arrived = -1; }
  }
  private follows(f: Find) {
    const w = this.ctx.state.waypoint ?? (this.arrived >= 0 && this.ctx.time - this.arrived < 180 ? this.mark : null);
    return !!w && w !== this.spent && gap(w, f.at) < 3;
  }

  here(l: Lore, p: XZ, building: string | undefined) {
    const f = this.finds.get(l.id);
    if (!f || (f.way !== 'sight' && f.way !== 'inside')) return false;
    if (building) {
      if (f.building !== building) return false;
      if (l.shop) return gap(p, f.at) < 14;
      if (!f.room) return true;
      const s = this.ctx.services.interiors?.inside;
      if (!s?.interior) return true;
      let known = this.rooms.get(s.interior);
      if (!known) this.rooms.set(s.interior, (known = new Map()));
      let has = known.get(l.id);
      if (has === undefined) known.set(l.id, (has = (s.interior.floors ?? []).some((fl) => fl.rooms?.some((r) => named(r, f.room!)))));
      return !has || (!!s.room && named(s.room, f.room));
    }
    if (this.enterable(f)) return false;
    const d = gap(p, f.at);
    const near = d < (f.shapes ? 10 : f.reach) || !!f.shapes?.some((s) => offShape(s, p, f.reach) < f.reach) || (d < ARRIVED && this.follows(f));
    return near && (!f.now || f.now(p));
  }

  private key(l: Lore, building?: string) { return building ? `in:${building}` : `at:${l.site!.id}`; }
  private taken(key: string, p: XZ) {
    const t = this.ctx.time;
    return this.made.some((m) => t - m.t < AGAIN && (m.key === key || (key.startsWith('at:') && m.key.startsWith('at:') && gap(m.at, p) < APART)));
  }

  fresh(l: Lore, p: XZ, building: string | undefined) {
    if (!this.made.length) return true;
    const f = this.finds.get(l.id);
    return !this.taken(this.key(l, building), p) || (!!f && ((!!building && !!f.room) || this.follows(f)));
  }
  note(l: Lore, p: XZ, building: string | undefined) {
    const t = this.ctx.time;
    this.made = this.made.filter((m) => t - m.t < AGAIN);
    this.made.push({ at: [p[0], p[1]], key: this.key(l, building), t });
    this.spent = this.ctx.state.waypoint ?? this.mark;
  }

  leads(l: Lore, p: XZ) {
    const f = this.finds.get(l.id);
    if (!f || f.way === 'told') return false;
    if (f.way === 'rite') return true;
    if (f.now && (gap(p, f.at) > 70 || !f.now(p))) return false;
    return !this.made.length || !this.taken(this.key(l, this.enterable(f) ? f.building : undefined), f.at);
  }

  private did(a: Pick<ActivityInfo, 'id' | 'kind' | 'name'> | undefined) {
    const what = a ? `${a.id} ${a.kind} ${a.name}`.toLowerCase() : '';
    this.fits = FITS.filter(([k]) => k.test(what)).map(([, v]) => v);
  }
  local(l: Lore, p: XZ) {
    if (!l.site || !this.told(l)) return 0;
    const d = gap(l.site.at, p), what = `${l.id} ${l.group}`;
    return (d < 250 ? -3 : d < 600 ? -1 : 2) + (this.fits.some((r) => r.test(what)) ? -3 : 0);
  }
}
