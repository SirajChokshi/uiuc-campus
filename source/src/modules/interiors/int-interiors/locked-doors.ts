import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward, type SpatialHash } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { doorNames, mentionsIds, namedDoors, routeOf, routingOf } from '../door-routes.ts';
import { lockedNote } from '../far-doors-floor.ts';
import { ahead, fittingOf, isOwnDoor, siteName, stepOf } from '../hero-site.ts';
import { gap, type HeroSpec } from '../hero-spec.ts';
import { doorY } from '../threshold.ts';

interface Threshold { b: Building; e: Entrance; at: V3 }
export interface LockedHost {
  doors: Pick<SpatialHash<Threshold>, 'query'>;
  heroes: { of(id: string): readonly { spec: HeroSpec; broken: boolean }[] };
  free(): boolean;
}

const RANGE = 40;
const PRIORITY = -0.5;
const ARRIVED = 5, STRAY = 80, LINGER = 180;
const FLAG = 'hud.waypoint';

export function wayIn(spec: HeroSpec, d: Entrance): Entrance | undefined {
  let best: Entrance | undefined, far = Infinity;
  for (const r of routingOf(spec)?.routes ?? []) {
    if (r.to !== 'exit') continue;
    const k = gap(r.door.at, d.at);
    if (k < far) { far = k; best = r.door; }
  }
  return best;
}

const PLAIN = /^(main|front|rear|back|side|north|south|east|west|(north|south)-?(east|west)|upper|lower|second|original|accessible|ceremonial|courtyard|garden|terrace|center|centre|corner|lobby|inner|outer|bus|lecture)$/i;
const WAY = /\b(entrances?|entry|entryway|doors?|doorway|gate|lobby|vestibule|porch|portico|portal|passage|arch|archway|gateway)$|\b(doors?|entrance|entry) (on|at|by|to|in|near|under|off)\b/i;

export function doorName(spec: HeroSpec, d: Entrance): string {
  const n = (d.name ?? '').replace(/\s*\([^)]*\)/g, '').split(',')[0].trim().replace(/^the\s+/i, '').replace(/\bexit(s?)\b/i, 'entrance$1');
  if (!n || n.length > 45 || /[[\]_/]|\d{3}/.test(n) || !/[a-z]{3}/i.test(n)) {
    const place = siteName(spec) || spec.b.name || spec.layout.name;
    const what = d.main ? 'main entrance' : 'entrance';
    if (!place) return what;
    const the = !/^the\b/i.test(place) && /\b(Building|Armory|Library|Laboratory|Center|Centre|Facility|Museum|Union|Institute)\b/.test(place);
    return `${what} to ${the ? 'the ' : ''}${place}`;
  }
  const words = n.split(/\s+/);
  let i = 0;
  while (i < words.length - 1 && PLAIN.test(words[i]) && !(i === 0 && /^[A-Z]/.test(words[1]) && !PLAIN.test(words[1]) && !/^(Doors?|Entrances?|Entry)$/.test(words[1]))) { words[i] = words[i].toLowerCase(); i++; }
  if (/^(Doors?|Entrances?|Entry)$/.test(words[i])) words[i] = words[i].toLowerCase();
  const said = words.join(' ');
  return WAY.test(said) ? said : `${said} entrance`;
}

function declared(ctx: Ctx, spec: HeroSpec): Set<Entrance> {
  const F = fittingOf(spec), raw = ctx.assets?.entries?.get(spec.id)?.extra?.interior as Record<string, unknown> | undefined;
  if (!F?.taken.length || !raw || !Array.isArray(raw.closedDoors) || !raw.closedDoors.length) return new Set();
  const listed = [...F.taken, ...F.doors.filter((d) => !isOwnDoor(d))];
  const named = mentionsIds(raw) ? namedDoors(ctx.assets.entries.values(), [spec.b, ...F.joined.map((id) => ({ id }))]) : [];
  return new Set(doorNames(raw, [], spec, named, (d) => doorY(d) ?? ctx.geo.height(...d.at)).shut(listed).filter((d) => F.taken.includes(d)));
}

export function namedNote(spec: HeroSpec, from: Entrance, to: Entrance | undefined) {
  const note = lockedNote(from.at, to?.at);
  if (!to) return note;
  const name = doorName(spec, to);
  return note.replace('the one beside it', () => `the ${name} beside it`).replace('the entrance ', () => `the ${name}, `);
}

export class LockedDoors {
  private ctx: Ctx;
  private host: LockedHost;
  private shown = new Map<Threshold, () => void>();
  private wait = 0;
  private declared = new WeakMap<HeroSpec, Set<Entrance>>();
  private mark: { at: XZ; reach: number; until: number; off: () => void } | null = null;

  constructor(ctx: Ctx, host: LockedHost) { this.ctx = ctx; this.host = host; }

  private routed(id: string) {
    const h = this.host.heroes.of(id)[0];
    return h && !h.broken && routingOf(h.spec) ? h.spec : undefined;
  }
  private shut(t: Threshold) {
    const s = this.routed(t.b.id);
    if (!s) return undefined;
    const r = routeOf(s, t.e);
    if (r) return r.to === 'closed' ? s : undefined;
    let own = this.declared.get(s);
    if (!own) this.declared.set(s, (own = declared(this.ctx, s)));
    return own.has(t.e) ? s : undefined;
  }

  update(dt: number, p: V3) {
    const m = this.mark;
    if (m) {
      const far = Math.hypot(m.at[0] - p.x, m.at[1] - p.z);
      if (far < ARRIVED || far > m.reach || this.ctx.time > m.until || this.ctx.services.interiors?.inside) this.unmark();
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.25;
    const near = new Set(this.host.doors.query(p.x, p.z, RANGE).filter((t) => this.shut(t)));
    for (const [t, off] of this.shown) if (!near.has(t)) { off(); this.shown.delete(t); }
    for (const t of near) if (!this.shown.has(t)) this.shown.set(t, this.offer(t));
  }

  private offer(t: Threshold) {
    const { e } = t, [x, z] = e.at, ctx = this.ctx;
    const at = { x, y: doorY(e) ?? ctx.services.world?.groundY?.(x, z) ?? ctx.geo.height(x, z), z };
    return ctx.interactions.add({
      label: 'Locked', at, radius: 3, priority: PRIORITY,
      reach: { face: yawForward(e.yaw), half: (e.door === 'overhead' ? 2 : (e.width ?? 1.4) / 2) },
      enabled: () => this.host.free() && !!this.shut(t),
      run: () => this.tryDoor(t),
    });
  }

  private tryDoor(t: Threshold) {
    const s = this.shut(t), S = this.ctx.services;
    if (!s) return;
    const to = wayIn(s, t.e);
    S.audio?.play('door_locked');
    S.hud?.toast(namedNote(s, t.e, to), 5);
    this.unmark();
    if (to) this.point(s, t.e, to);
  }

  private point(s: HeroSpec, from: Entrance, to: Entrance) {
    const { state: st, services: S } = this.ctx, name = doorName(s, to), label = name[0].toUpperCase() + name.slice(1);
    const at = stepOf(to) ?? ahead(to.at, to.yaw, 1.5);
    let off: () => void;
    if (st?.flags && !st.waypoint && !S.activities?.active) {
      const w: XZ = [at[0], at[1]];
      st.waypoint = w;
      st.flags[FLAG] = JSON.stringify([Math.round(w[0]), Math.round(w[1]), label]);
      off = () => { if (st.waypoint === w) { st.waypoint = null; delete st.flags[FLAG]; } };
    } else off = S.hud?.addMarker?.({ id: 'interiors:way-in', at, kind: 'destination', label, y: doorY(to) }) ?? (() => {});
    this.mark = { at, reach: gap(from.at, at) + STRAY, until: this.ctx.time + LINGER, off };
  }

  private unmark() { this.mark?.off(); this.mark = null; }
}
