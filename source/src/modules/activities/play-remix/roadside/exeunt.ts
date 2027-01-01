import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance } from '../../../characters/api.ts';
import { keepWalking } from '../../../pedestrians/people-pop/onward.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { depart } from '../../nplay/exeunt.ts';
import { spare } from '../../nrace/spared.ts';
import type { Rng } from '../../packs/encounters/layout.ts';
import { xz, type Person, type Stage } from '../../packs/encounters/stage.ts';
import { held } from '../../play-real/sweep/encounters.ts';
import { adoptCar, adoptPerson } from '../../play-world/hooks.ts';
import { questWorld, type QuestSet } from '../../play-world/index.ts';
import { getIn, lives, noticed, type Climb } from './doors.ts';
import type { Car } from './runner.ts';
import { keepLook, seatDriver } from '../persona.ts';

export const LEAVE = {
  grace: 20, near: 80,
    unseen: 3,
    far: 380,
    long: 90,
    most: 4,
};

export function mayGo(age: number, unseen: number, far: number, hurried = false) {
  if (far > LEAVE.far) return true;
  if (unseen < (hurried ? 0.3 : LEAVE.unseen)) return false;
  return hurried || (age > LEAVE.grace && (far > LEAVE.near || age > LEAVE.long));
}

export interface Leaver { p: Person; look: Appearance;   pace?: number }
export interface Farewell {
  key: string;
  st: Stage; rng: Rng;
  cars: Car[]; folk: Leaver[];
    hold: number;
  ticks: ((dt: number) => void)[];
  heir?: { car: Car; p: Person } | null;
}

interface Going { at(): XZ; what: 'car' | 'person'; age: number; unseen: number; look: number; seen: boolean; gone: boolean; tick(dt: number): void; drop(): void; keep?(): boolean }

const casts = new WeakMap<Ctx, { hurried: boolean; left: number }[]>();
let serial = 0;

export function farewell(f: Farewell): QuestSet | null {
  const { st, rng } = f, { host, ctx } = st, S = ctx.services;
  const cars = f.cars.filter((c) => lives(host, c.v) && c.v.driver !== 'player');
  const folk = f.folk.filter((l) => st.people.includes(l.p));
  st.cars = st.cars.filter((v) => !f.cars.some((c) => c.v === v));
  st.people = st.people.filter((p) => !folk.some((l) => l.p === p));
  for (const c of f.cars) if (!cars.includes(c)) c.dispose();
  if (!cars.length && !folk.length) return null;

  const world = questWorld(ctx), me = host.here;
  const anchor: [number, number] = [me[0], me[1]];
  let key = f.key;
  if (world.find(key)) key = `${key}#${++serial}`;
  const set = world.take({ key, area: { at: anchor, r: 20 }, layout: '1' });
  const all = casts.get(ctx) ?? [];
  casts.set(ctx, all);
  const cast = { hurried: false, left: 0 };
  all.push(cast);
  for (const old of all.slice(0, Math.max(0, all.length - LEAVE.most))) old.hurried = true;

  const stage = { host, ctx, root: set.root, gone: false, people: folk.map((l) => l.p), alive: (v: Vehicle) => lives(host, v), sound: st.sound.bind(st) } as unknown as Stage;
  const going = new Map<object, Going>();
  const ticks = f.ticks.slice();

  const add = (id: string, who: object, g: Going) => {
    going.set(who, g); cast.left++;
    const end = () => {
      if (g.gone) return;
      g.gone = true; going.delete(who); g.drop();
      if (--cast.left === 0) { const i = all.indexOf(cast); if (i >= 0) all.splice(i, 1); }
    };
    set.keep<Going>(id, {
      build: () => g, drop: end, alive: (q) => !q.gone, at: (q) => q.at(), size: g.what === 'car' ? 3 : 1,
      after: 'stay', blocks: false,
      idle: (q, dt) => {
        q.age += dt;
        q.tick(dt);
        if (q.gone) return;
        if ((q.look -= dt) <= 0) { q.look = 0.25; q.seen = noticed(host, q.at(), q.what); }
        q.unseen = q.seen ? 0 : q.unseen + dt;
        if (!q.keep?.() && mayGo(q.age, q.unseen, dist(q.at(), host.here), cast.hurried)) end();
      },
    });
    return end;
  };
  const base = (what: 'car' | 'person') => ({ what, age: 0, unseen: 0, look: 0, seen: true, gone: false });

  const walkers = new Map<Person, { end(): void; taken: boolean; wait: number }>();
  const body = (p: Person) => !!p.ch || (!!p.actor && p.actor.state !== 'removed') || (!S.characters && !p.actor);
  folk.forEach(({ p, pace = 1.5 }, i) => {
    const cast0 = (S as { real?: { find?(w: object | null): { opts?: { touchable?: () => boolean } } | null } }).real?.find?.(p.actor ?? p.ch);
    if (cast0?.opts) cast0.opts.touchable = () => !p.hidden && !p.lent && !Object.prototype.hasOwnProperty.call(p, 'update');
    if (p.hidden) { p.remove(); stage.people = stage.people.filter((q) => q !== p); return; }
    const home = () => { const o = p.ch?.object; if (o && o.parent !== set.root && (!o.parent || o.parent === st.root)) set.root.add(o); };
    home();
    const w = { end: () => {}, taken: false, wait: f.hold + i * 0.6 };
    let sent = false, again = 0, handed = false;
    const g: Going = {
      ...base('person'), at: () => p.pos,
      keep: () => w.taken || (w.wait > 0 && !cast.hurried),
      drop() {
        stage.people = stage.people.filter((q) => q !== p);
        if (handed) p.actor = null;
        p.remove();
      },
      tick(dt) {
        if (!body(p)) { w.end(); return; }
        home();
        p.update(dt);
        if (w.taken || held(p) || p.lent || Object.prototype.hasOwnProperty.call(p, 'update')) return;
        if ((w.wait -= dt) > 0) return;
        const a = p.actor;
        if (a) {
          if (a.vehicle) { if ((again -= dt) <= 0) { again = 3; p.alight(); } return; }
          if (!sent) {
            sent = true; p.stop(); p.face = null; p.play('idle');
            if (adoptPerson(ctx, a)) { handed = true; w.end(); return; }
          }
          if ((again -= dt) <= 0 && a.state !== 'walk' && a.state !== 'hurt' && a.state !== 'down') {
            again = 2.5;
            keepWalking(a, 5, host.here, pace, host.sites);
          }
          return;
        }
        if (!sent) { sent = true; if (!(p.moving && p.path)) p.stop(); p.face = null; p.onArrive = undefined; if (p.path) p.stopAt = p.path.length; }
        if (!p.moving && (again -= dt) <= 0) { again = 2; depart(stage, p, rng, pace); }
      },
    };
    w.end = add(`person${i}`, p, g);
    walkers.set(p, w);
  });

  cars.forEach((c, i) => {
    const v = c.v;
    spare(v);
    c.retire();
    let wait = c.how || c.person ? Math.min(f.hold, 6) : 0, state: 'wait' | 'board' | 'go' | 'stay' = 'wait', climb: Climb | null = null, stuck = 0, handed = false, boarding: Person | null = null;
    const off = () => {
      state = 'go'; stuck = 0;
      v.unoccupied = false; v.indicator = null;
      if (adoptCar(ctx, v)) { handed = true; end(); return; }
      c.driveOff();
    };
    const free = (p: Person | null | undefined): p is Person => !!p && walkers.has(p) && going.has(p) && !held(p) && !p.lent && !p.actor?.vehicle && dist(p.pos, xz(v)) < 40;
    const seated = (p: Person, ok: boolean) => {
      climb = null; boarding = null;
      const w = walkers.get(p)!;
      w.taken = false;
      if (!ok) { state = 'stay'; w.wait = 0; return; }
      const l = folk.find((q) => q.p === p);
      if (l && p !== c.person) seatDriver(S.characters, v, keepLook(l.look, { role: 'driver', name: p.name }, S.characters));
      w.end();
      off();
    };
    const board = (p: Person) => {
      const w = walkers.get(p)!;
      w.taken = true; boarding = p; state = 'board';
      p.stop(); p.face = null; p.play('idle');
      if (p.actor?.enter) {
        let t = 0, res: boolean | null = null;
        const a = p.actor;
        v.unoccupied = true;
        a.enter!(v, { seat: 'driver', speed: 2.4 }).then((ok) => { res = ok; }, () => { res = false; });
        climb = { end() { if (res === null) a.stop(); }, tick(dt) { t += dt; if (res === null && t < 14) return false; seated(p, !!res); return true; } };
      } else climb = getIn(host, p, v, (ok) => seated(p, ok));
    };
    const g: Going = {
      ...base('car'), at: () => xz(v),
      keep: () => state === 'board' || (state === 'wait' && !cast.hurried),
      drop() {
        climb?.end(); climb = null;
        if (boarding) { const w = walkers.get(boarding); if (w) w.taken = false; }
        c.dispose();
        if (handed || !lives(host, v) || v.driver === 'player') return;
        S.traffic?.release(v); S.vehicles.remove(v);
      },
      tick(dt) {
        if (!lives(host, v) || v.driver === 'player') { end(); return; }
        if (state === 'wait') {
          c.roll(dt);
          if ((wait -= dt) > 0 || c.climbing) return;
          if (S.vehicles.status?.(v)?.flipped) { state = 'stay'; return; }
          const heir: Person | null = f.heir?.car === c ? f.heir.p : null;
          if (heir) { if (free(heir)) board(heir); else if ((heir as Person).actor?.vehicle && g.age < 15) wait = 1; else state = 'stay'; return; }
          if (!c.person) { off(); return; }
          const who = free(c.person) ? c.person : null;
          if (who) board(who);
          else if (!going.has(c.person)) off();
          else state = 'stay';
          return;
        }
        if (state === 'board') { c.roll(dt); climb?.tick(dt); return; }
        if (state === 'stay') { c.roll(dt); return; }
        c.roll(dt);
        stuck = Math.abs(v.speed) < 0.8 ? stuck + dt : 0;
        if (stuck > 20) { stuck = 0; c.driveOff(); }
      },
    };
    const end = add(`car${i}`, c, g);
  });

  let look = 0;
  set.keep('clock', {
    build: () => ({}), drop() {}, alive: () => going.size > 0, after: 'stay', blocks: false,
    idle(_q, dt) {
      for (const t of ticks) t(dt);
      if ((look -= dt) > 0) return;
      look = 0.5;
      let best = Infinity;
      for (const g of going.values()) { const p = g.at(), d = dist(p, host.here); if (d < best) { best = d; anchor[0] = p[0]; anchor[1] = p[1]; } }
    },
  });
  set.done(true);
  return set;
}
