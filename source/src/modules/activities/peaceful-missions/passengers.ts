import { addOwnPassenger, borrowed, keepStranger, ownRide, removeOwnPassenger } from '../../../core/peaceful-borrow/borrow.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { RideAlong } from '../bugseat/ridealong.ts';
import { Person as Guest } from '../packs/encounters/stage.ts';
import { Person as Rider } from '../packs/roadtrips/trip.ts';
import { Person } from '../packs/story/person.ts';
import { over } from './over.ts';

type Any = (...a: any[]) => any;
interface Casey { with: boolean; actor: object | null; doing: string }
interface CaseySeam { caseyNow?(): Casey | null }
interface Story { who?: { name?: string; role?: string }; walker?: object | null; escort?: unknown; mode?: string; seat?: { car: Vehicle } | null }

function found<T>(f: () => Record<string, T>): T | undefined {
  try { return Object.values(f())[0]; } catch { return undefined; }
}
const seam = found(() => (import.meta.glob<CaseySeam>('../companions/casey.ts', { eager: true })));

const followed = new WeakSet<object>(), kept = new WeakMap<object, object>();
const FOE = /rival|foe|thief|opponent/i;

function caseyOf(p: Story) {
  if (p.who?.name !== 'Casey') return null;
  const c = seam?.caseyNow?.() ?? null;
  return c && (!c.actor || !p.walker || c.actor === p.walker) ? c : null;
}

function note(p: Story) {
  const c = caseyOf(p);
  if (c ? c.with || c.doing === 'following' : !!p.escort || p.mode === 'follow') followed.add(p);
}

export function ridesWithPlayer(p: Story) {
  if (FOE.test(p.who?.role ?? '')) return false;
  if (p.who?.name !== 'Casey') return true;
  note(p);
  return followed.has(p);
}

const again = new WeakMap<object, Vehicle>(), watched = new WeakSet<object>();
function expect(a: object | null | undefined, v: Vehicle) {
  if (!a || !borrowed(v)) return;
  ownRide(a, v);
  again.set(a, v);
  if (watched.has(a) || typeof (a as { enter?: unknown }).enter !== 'function') return;
  watched.add(a);
  over<Any>(a, 'enter', (f) => function (this: unknown, ...q: any[]) {
    if (again.get(a) === q[0] && q[1]?.seat !== 'driver') ownRide(a, q[0]);
    return f()!.apply(this, q);
  });
}

function mark(p: Story, v: Vehicle) {
  if (!borrowed(v)) return;
  const a = p.walker;
  const along = ridesWithPlayer(p);
  keepStranger(v, p, !along);
  if (a) keepStranger(v, a, !along);
  if (along) {
    kept.set(p, v);
    addOwnPassenger(v, p);
    if (a) expect(a, v);
  } else {
    if (a) { again.delete(a); (a as { borrowOwn?: unknown }).borrowOwn = null; }
  }
}

function around(o: object, k: string, before: (self: any, a: any[]) => void, after?: (self: any, a: any[]) => void) {
  if (typeof (o as Record<string, unknown>)[k] !== 'function') return;
  over<Any>(o, k, (f) => function (this: unknown, ...a: any[]) {
    before(this, a);
    const out = f()!.apply(this, a);
    after?.(this, a);
    return out;
  });
}

let on = false;
export function watchOwnPassengers() {
  if (on) return;
  on = true;
  const story = Person.prototype;
  around(story, 'update', (p: Story) => {
    note(p);
    if (p.seat && kept.get(p) !== p.seat.car && borrowed(p.seat.car) && ridesWithPlayer(p)) mark(p, p.seat.car);
  });
  around(story, 'accompany', () => {}, note);
  around(story, 'follow', () => {}, note);
  around(story, 'wayIn', (p: Story, a) => mark(p, a[0]), (p: Story, a) => mark(p, a[0]));
  around(story, 'board', (p: Story, a) => mark(p, a[0]), (p: Story, a) => mark(p, a[0]));
  for (const k of ['climbIn', 'into']) around(story, k, (p: Story, a) => mark(p, a[0]), (p: Story, a) => mark(p, a[0]));
  around(story, 'sitBody', () => {}, (p: Story) => { if (p.seat && kept.get(p) === p.seat.car) addOwnPassenger(p.seat.car, p); });
  around(story, 'alight', (p: Story) => { kept.delete(p); if (p.walker) again.delete(p.walker); });
  for (const k of ['sit', 'board', 'settled']) around(Rider.prototype, k, (p: { a?: object }, a) => { expect(p.a, a[0]); });
  around(Guest.prototype, 'board', (p: { actor?: object | null }, a) => { expect(p.actor, a[0]); });
  around(Rider.prototype, 'alight', (p: { a?: object }) => { if (p.a) again.delete(p.a); });
  around(Guest.prototype, 'alight', (p: { actor?: object | null }) => { if (p.actor) again.delete(p.actor); });
  const seat = (sh: { ride: Vehicle }, f: object) => addOwnPassenger(sh.ride, f);
  around(RideAlong, 'board', (_r, a) => seat(a[0], a[1]), (_r, a) => seat(a[0], a[1]));
  around(RideAlong.prototype, 'place', () => {}, (r: { sh: { ride: Vehicle }; f: object }) => seat(r.sh, r.f));
}
