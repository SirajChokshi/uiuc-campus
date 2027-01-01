import { allows } from '../../../core/peaceful.ts';
import type { XZ } from '../../../core/data.ts';
import type { Anim } from '../../characters/api.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { StreetProp } from '../../world/api.ts';
import { length } from '../controls/units.ts';
import { dist } from '../graph.ts';
import type { Journal } from '../journal.ts';
import { inSeason, type Almanac, type Lore } from '../lore.ts';
import { told } from '../nplay/trivia.ts';
import type { Pack, PackHost } from '../packs.ts';

export type Fixture = 'phone' | 'water' | 'repair' | 'library' | 'board';
const KINDS: Record<string, Fixture> = {
  emergency_phone: 'phone', blue_light: 'phone', call_box: 'phone',
  drinking: 'water', drinking_fountain: 'water', drinking_water: 'water',
  bike_repair: 'repair', bicycle_repair_station: 'repair',
  little_library: 'library', little_free_library: 'library',
  info_board: 'board', notice_board: 'board', plaque: 'board', historical_marker: 'board',
};
export const LABEL: Record<Fixture, string> = { phone: 'Use emergency phone', water: 'Drink from fountain', repair: 'Use bike repair stand', library: 'Browse little library', board: 'Read the board' };

export const fixtureOf = (p: Pick<StreetProp, 'id' | 'kind'>, mapped: ReadonlyMap<string, Fixture>): Fixture | undefined => KINDS[p.kind] ?? (p.kind === 'asset' ? mapped.get(p.id) : undefined);

const BOOKS: [string, string][] = [
  ['Prairie Skies', '“Out here the horizon is so far off that weather arrives like a visitor you watched coming for an hour.”'],
  ['The Night Bus Home', '“She knew every stop by heart, and still looked up each time, in case one of them had changed.”'],
  ['A Field Guide to Squirrels', '“The campus squirrel fears nothing, forgets half its acorns, and so plants most of the oaks.”'],
  ['Notes from the Stacks', '“Somewhere under the lawn, ten floors of books were keeping each other company.”'],
  ['Bread for Beginners', '“Patience is the only ingredient you cannot buy. Start the dough before you start worrying.”'],
  ['Small Towns, Long Roads', '“Every grain elevator on the way in looked like the last one, until one of them meant home.”'],
];
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

export function storyFor(list: readonly Lore[], at: XZ, within = 400): Lore | undefined {
  let best: Lore | undefined, low = Infinity;
  for (const l of list) {
    if (!l.site || (l.group !== 'Places' && l.group !== 'History')) continue;
    const d = dist(l.site.center, at);
    if (d > within) continue;
    if (d < low) { low = d; best = l; }
  }
  return best;
}

const REACH = 2.2, SCAN = 0.3;
const DISPATCH = 'Campus dispatch';

export class Fixtures {
  private h: PackHost; private lore: Almanac; private journal: Journal;
  private mapped = new Map<string, Fixture>();
  private at = { x: 0, y: 0, z: 0 };
  private now: { p: StreetProp; kind: Fixture } | null = null;
  private wait = 0; private aidAt = -1e9; private busy = false;
  private spare: Vehicle | null = null;

  constructor(h: PackHost, lore: Almanac, journal: Journal) {
    this.h = h; this.lore = lore; this.journal = journal;
    for (const p of h.ctx.data.props ?? []) { const k = KINDS[p.kind]; if (k) this.mapped.set(p.id, k); }
    h.ctx.interactions.add({
      label: () => (this.now ? LABEL[this.now.kind] : ''), at: () => this.at, radius: REACH + 0.5, reach: false,
      priority: -0.5, enabled: () => !!this.now && !this.busy && this.free(), run: () => { if (this.now) this.use(this.now.p, this.now.kind); },
    });
  }
  private get S() { return this.h.ctx.services; }
  private free() { const P = this.S.player; return P?.mode === 'foot' && !P.dead && !this.h.indoors && !this.h.active; }

  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = SCAN;
    this.now = null;
    if (!this.free()) return;
    const me = this.S.player.position;
    let best = REACH;
    for (const p of this.S.world?.propsNear?.(me.x, me.z, REACH) ?? []) {
      const kind = fixtureOf(p, this.mapped), d = Math.hypot(p.x - me.x, p.z - me.z);
      if (kind && d < best && Math.abs(p.y - me.y) < 2) { best = d; this.now = { p, kind }; }
    }
    if (this.now) { const { p } = this.now; this.at.x = p.x; this.at.y = p.y; this.at.z = p.z; }
  }

  private sound(n: string, volume = 0.7) { this.S.audio?.play(n, { volume }); }
  private act(p: StreetProp, anim: Anim, seconds: number) {
    const me = this.S.player.position;
    return this.S.player.perform?.(anim, seconds, { face: Math.atan2(me.x - p.x, me.z - p.z) }) ?? Promise.resolve(true);
  }
  private after(p: StreetProp, anim: Anim, seconds: number, done: () => void) {
    this.busy = true;
    const t0 = this.h.ctx.time;
    void this.act(p, anim, seconds).then((full) => {
      this.busy = false;
      if ((full || this.h.ctx.time - t0 < 0.1) && this.free()) done();
    }, () => { this.busy = false; });
  }

  use(p: StreetProp, kind: Fixture) {
    switch (kind) {
      case 'phone': return this.call(p);
      case 'water': return this.drink(p);
      case 'repair': return this.repair(p);
      case 'library': return this.read(p);
      case 'board': return this.board(p);
      default: { const never: never = kind; return never; }
    }
  }

  private place(at: XZ) {
    const near = [...this.h.sites.landmarks, ...(this.h.sites.buildingsAround?.(at, 0, 80, /./, 4, (b) => !!b.name) ?? [])];
    const gap = (l: { center: XZ; size?: number }) => dist(l.center, at) - (l.size ?? 0);
    const mark = near.filter((l) => gap(l) < 100).sort((a, b) => gap(a) - gap(b))[0];
    return mark ? `near ${mark.name}` : `on ${this.h.sites.streetAt(at) ?? 'campus'}`;
  }

  private call(p: StreetProp) {
    const { ctx, eco, hud } = this.h, st = ctx.state, where = this.place([p.x, p.z]);
    this.sound('phone_open');
    void this.act(p, 'interact', 0.8);
    if ((this.S.police?.level ?? 0) > 0) { this.sound('police_radio', 0.5); this.h.say(DISPATCH, 'We know where you are. Stay right there for the officers.'); return; }
    this.h.say(DISPATCH, `Campus dispatch. I have you ${where}. How can I help?`);
    const home = this.S.homes?.last ?? this.S.homes?.homes?.[0];
    const rested = ctx.time - this.aidAt > 120, hurt = st.health < 100;
    const items: MenuItem[] = [
      { label: 'I need first aid', detail: !hurt ? 'You are not hurt' : rested ? 'A responder patches you up' : 'Responders were just here', disabled: !hurt || !rested, run: () => {
        this.aidAt = ctx.time; this.h.hush();
        this.after(p, 'phone_call', 2, () => { this.S.player.heal(60); eco.cue('heal'); hud.toast('First aid: +60 health', 3); this.h.say(DISPATCH, 'You should be feeling better. Take it easy out there.'); });
      } },
    ];
    if (home) items.push({ label: 'Ask for a ride home', detail: home.name, run: () => { this.h.hush(); this.after(p, 'phone_call', 1.5, () => void this.S.homes.goHome(home.id)); } });
    items.push({ label: 'Report a problem', detail: 'A broken light or a blocked path', run: () => {
      this.h.hush();
      this.after(p, 'phone_call', 1.8, () => {
        const key = `fixture.report.${p.id}`;
        if (!eco.num(key)) { eco.set(key, 1); this.h.addReputation(5, 'Good neighbor'); }
        this.h.say(DISPATCH, 'Thanks for letting us know. A crew will take a look.');
      });
    } });
    items.push({ label: 'Hang up', run: () => this.h.hush() });
    eco.menu('Emergency phone', items);
  }

  private drink(p: StreetProp) {
    const { ctx, eco, hud } = this.h;
    this.sound('splash', 0.35);
    this.after(p, 'drink', 1.6, () => {
      ctx.state.stamina = 100;
      eco.grant({ name: 'Refreshed', seconds: 60, stamina: 2 });
      eco.cue('drink'); hud.toast('Refreshed: stamina restored and comes back faster', 3);
    });
  }

  private bikeNear(p: StreetProp) {
    let best: Vehicle | null = null, low = 10;
    for (const v of this.S.vehicles?.near(p.x, p.z, 10) ?? []) {
      const d = Math.hypot(v.position.x - p.x, v.position.z - p.z);
      if ((v.kind === 'bike' || v.kind === 'scooter') && v.driver === 'none' && d < low) { low = d; best = v; }
    }
    return best;
  }

  private repair(p: StreetProp) {
    const { ctx, eco, hud } = this.h, V = this.S.vehicles, bike = this.bikeNear(p);
    if (!bike) {
      if (!V) return;
      void this.act(p, 'interact', 0.8);
      eco.menu('Bike repair stand', [
        { label: 'Take the loaner bike', detail: 'Left here for anyone on foot', run: () => {
          if (this.spare && V.all.includes(this.spare) && this.spare.driver === 'none') V.remove(this.spare);
          const me = this.S.player.position, dx = me.x - p.x, dz = me.z - p.z, n = Math.hypot(dx, dz) || 1;
          const spot = this.h.sites.open([p.x + (dz / n) * 1.8 + (dx / n) * 0.8, p.z - (dx / n) * 1.8 + (dz / n) * 0.8], 6, 0.8);
          this.spare = V.spawn('bike', spot[0], spot[1], Math.atan2(-dx, -dz), allows('theft') ? undefined : { owner: 'rental' }) ?? null;
          this.sound('car_lock', 0.5);
          hud.toast(this.spare ? 'The loaner bike is unlocked' : 'No loaner bike here today', 3);
        } },
        { label: 'Leave', run() {} },
      ]);
      return;
    }
    this.sound('impact_metal', 0.3);
    this.after(p, 'kneel', 2, () => {
      const worn = bike.health < 99;
      if (V.repair) V.repair(bike); else bike.health = 100;
      ctx.state.stamina = 100;
      eco.grant({ name: 'Tuned up', seconds: 120, stamina: 2 });
      this.sound('checkpoint', 0.5);
      hud.toast(worn ? 'Bike repaired and tuned. You feel ready to ride' : 'Tires pumped and chain oiled. You feel ready to ride', 3);
    });
  }

  private read(p: StreetProp) {
    const { eco, hud } = this.h, k = hash(p.id);
    this.sound('drawer', 0.5);
    void this.act(p, 'interact', 0.8);
    const shelf = [0, 1, 2].map((i) => BOOKS[(k + i * 2) % BOOKS.length]);
    eco.menu('Little free library', [...shelf.map(([title, line]): MenuItem => ({ label: title, detail: 'Read a few pages', run: () => {
      this.sound('paper', 0.7);
      this.h.say(title, line);
      this.after(p, 'interact', 2, () => {
        eco.grant({ name: 'Unwound', seconds: 120, health: 0.5, stamina: 1 });
        hud.toast('Unwound: health and stamina come back faster', 3);
      });
    } })), { label: 'Close', run() {} }]);
  }

  private board(p: StreetProp) {
    const { ctx, eco } = this.h, at: XZ = [p.x, p.z];
    void this.act(p, 'look_around', 1.2);
    this.sound('paper', 0.6);
    const guide = (to: XZ): MenuItem => ({ label: 'Set waypoint', run: () => { ctx.state.waypoint = [to[0], to[1]]; ctx.state.save(); } });
    const l = storyFor(this.lore.placed, at);
    if (l) {
      const key = `fixture.board.${p.id}`, to = l.site!.at;
      const fresh = !eco.num(key) && this.journal.open(l) && inSeason(l, [8, 9]) && this.journal.learn(l.id, true);
      if (fresh) eco.set(key, 1);
      eco.menu(l.name, [{ label: `${l.site!.name} · ${length(dist(at, to))}`, detail: told(l), run() {} }, ...(fresh ? [{ label: 'Added to your journal', disabled: true, run() {} }] : []), guide(to), { label: 'Close', run() {} }]);
      return;
    }
    const m = [...this.h.sites.landmarks].sort((a, b) => dist(a.center, at) - dist(b.center, at))[0];
    if (!m) { this.h.hud.toast('The board is blank today', 2.5); return; }
    eco.menu(m.name, [{ label: `Nearby · ${length(dist(at, m.at))}`, detail: m.fact ?? `Follow the path toward ${m.name}.`, run() {} }, guide(m.at), { label: 'Close', run() {} }]);
  }
}

export function fixturesPack(lore: Almanac, journal: Journal): Pack {
  let f: Fixtures | undefined;
  return { setup(h) { if (h.ctx.services.world?.propsNear) f = new Fixtures(h, lore, journal); }, update(dt) { f?.update(dt); } };
}
