
import { allows } from '../../../core/peaceful.ts';
import { LINES } from '../chatter.ts';

type Any = (...a: any[]) => any;
type Bag = Record<string, any>;
type Rule = (inner: Any) => Any;

export const mayBowl = () => allows('harm');
export const blocked: Record<string, number> = {};
const count = (what: string) => { blocked[what] = (blocked[what] ?? 0) + 1; };
const off = () => !allows('police');

const sealed = new WeakSet<Any>();

function seal(o: Bag | null | undefined, name: string, rule: Rule) {
  if (!o || typeof o[name] !== 'function' || (sealed.has(o[name]) && Object.hasOwn(o, name))) return;
  const proto = Object.getPrototypeOf(o);
  if (proto && proto !== Object.prototype && Object.hasOwn(proto, name) && !sealed.has(proto[name])) {
    proto[name] = rule(proto[name]);
    sealed.add(proto[name]);
  }
  if (!Object.hasOwn(o, name) && allows('police')) return;
  let outer: Any = sealed.has(o[name]) ? o[name] : rule(o[name]);
  sealed.add(outer);
  Object.defineProperty(o, name, {
    configurable: true, enumerable: false,
    get: () => outer,
    set: (f: Any) => { if (f === outer) return; outer = sealed.has(f) ? f : rule(f); sealed.add(outer); },
  });
}

const refuse = (name: string, answer: unknown, when: (...a: any[]) => boolean = () => true): Rule => (inner) => function (this: unknown, ...a: any[]) {
  if (off() && when(...a)) { count(name); return answer; }
  return inner.apply(this, a);
};
const refusals = (o: Bag | null | undefined, list: Record<string, unknown>, tag = '') => {
  for (const k of Object.keys(list)) seal(o, k, refuse(tag + k, list[k]));
};

function hold(o: Bag, rest: Record<string, unknown>) {
  for (const k of Object.keys(rest)) {
    const was = Object.getOwnPropertyDescriptor(o, k);
    if (!was || !('value' in was)) continue;
    let v = was.value;
    Object.defineProperty(o, k, {
      configurable: true, enumerable: true,
      get: () => (off() ? rest[k] : v),
      set: (n) => { if (off()) { if (n !== rest[k]) count(k); v = rest[k]; } else v = n; },
    });
  }
}

const WANTED = { heat: 0, level: 0, escape: 0, searching: false, unseen: 0, grace: 0, chased: 0, standoff: 0, gaveUp: false, afoot: false };

export function calmWanted(w: object) {
  const W = w as Bag;
  if (off()) { hold(W, WANTED); hold(W.tolerance, { strain: 0 }); }
  refusals(W, { add: false, judge: 'ignore', press: false, tick: false }, 'wanted.');
  seal(W, 'set', refuse('wanted.set', undefined, (l) => l > 0));
  refusals(W.tolerance, { note: false }, 'tolerance.');
}

const FORCE = {
  report: undefined, incident: undefined, commit: undefined, startChase: undefined, begin: undefined, disguise: undefined,
  canReport: false, witnessed: false, onPedHit: undefined, onCrash: undefined, ram: undefined, onAttack: undefined, onInside: undefined,
  updateChase: undefined, press: undefined, backInReach: false, look: undefined, nearestCop: null,
  updateArrest: undefined, startBust: undefined, enlist: undefined, park: undefined, deploy: undefined, deployCrew: undefined, spawnBlock: false, escaped: undefined,
};
const TACTICS = {
  startChase: undefined, admit: false, begin: undefined, busted: undefined, callIn: undefined, followIn: false, reinforce: null,
  muster: false, recycle: undefined, steer: false, carry: false, grip: 0, indoorFill: 0, voice: false, say: undefined, speak: undefined,
};
const CALM_CARS = new Set(['patrol', 'leave']);
const CALM_COPS = new Set(['patrol', 'leave', 'return']);
const HELLO = ['Hello! Have a great day.', 'Stay hydrated out there.', 'Have a great semester.', 'Cross at the crosswalk, champ.'];

export function calmForce(force: object) {
  const f = force as Bag;
  if (off()) hold(f, { arrest: 0, bust: null, seen: false, everSeen: false, chopper: null });
  refusals(f, FORCE);
  seal(f, 'setLevel', refuse('setLevel', undefined, (l) => l > 0));
  seal(f, 'makeCar', (inner) => function (this: unknown, ...a: any[]) {
    if (off() && !CALM_CARS.has(a[3])) { count('makeCar'); return null; }
    const c = inner.apply(this, a);
    if (c && off()) keepCar(c);
    return c;
  });
  seal(f, 'anim', refuse('anim', undefined, (_c, a) => ROUGH.test(a)));
  seal(f, 'spawnCar', refuse('spawnCar', null, (_a, _b, mode) => !CALM_CARS.has(mode)));
  seal(f, 'spawnCop', refuse('spawnCop', null, (_a, _b, state) => !CALM_COPS.has(state)));
  seal(f, 'makeCop', (inner) => function (this: unknown, ...a: any[]) {
    if (off() && !CALM_COPS.has(a[3])) { count('makeCop'); a[3] = 'patrol'; }
    const c = inner.apply(this, a);
    if (c && off()) keepCop(c);
    return c;
  });
  seal(f, 'say', (inner) => function (this: unknown, who: string, text: string, ...a: any[]) {
    if (!off()) return inner.call(this, who, text, ...a);
    const i = LINES.idle.indexOf(text);
    if (i < 0) { count('say'); return; }
    return inner.call(this, who, HELLO[i % HELLO.length], ...a);
  });
  seal(f, 'update', (inner) => function (this: unknown, ...a: any[]) {
    if (off()) settle(f);
    const r = inner.apply(this, a);
    if (off()) settle(f);
    return r;
  });
  seal(f, 'updateCar', (inner) => function (this: unknown, c: Bag, ...a: any[]) {
    if (off()) calmCar(c);
    return inner.call(this, c, ...a);
  });
  seal(f, 'updateCop', (inner) => function (this: unknown, c: Bag, ...a: any[]) {
    if (off()) calmCop(c);
    const r = inner.call(this, c, ...a);
    if (off()) calmCop(c);
    return r;
  });
  refusals(f.tac, TACTICS, 'tac.');
  refusals(f.tac?.feet?.scuffle, { attacked: false, holds: false, update: undefined, grip: -1, floor: false }, 'scuffle.');
  if (off()) { hold(f.tac ?? {}, { inside: null }); dropEvents(f.ctx?.events); }
  refusals(f.callers, { noticed: false, report: undefined, update: undefined }, 'callers.');
  refusals(f.blocks, { set: false, announce: undefined, hold: false, guard: false }, 'blocks.');
  refusals(f.arrests, { begin: undefined, hold: false, move: false }, 'arrests.');
  refusals(f.discharge, { held: undefined, arrive: undefined }, 'discharge.');
  refusals(f.nearby, { witnessed: false, rammed: false, watch: undefined, begin: undefined, pullUp: undefined, look: false }, 'nearby.');
}

const ROUGH = /(^|_)(down|punch|tackl|hit|kick|cuff|taser|aim|shoot|fall|stumbl|knock|arrest|grab)/;

function keep(o: Bag, k: string, calm: Set<string>, instead: () => string) {
  if (!Object.hasOwn(o, k) || !Object.getOwnPropertyDescriptor(o, k)!.configurable || 'get' in Object.getOwnPropertyDescriptor(o, k)!) return;
  let v = o[k];
  Object.defineProperty(o, k, {
    configurable: true, enumerable: true,
    get: () => v,
    set: (n) => { if (off() && !calm.has(n)) { count(k); v = instead(); } else v = n; },
  });
}
const PARKED = new Set([...CALM_CARS, 'parked']);
const keepCar = (c: Bag) => keep(c, 'mode', PARKED, () => 'patrol');
function keepCop(c: Bag) {
  keep(c, 'state', CALM_COPS, () => (c.car ? 'return' : 'patrol'));
  hold(c, { grab: 0, sees: false });
}

const EVENTS: Record<string, (e: Bag) => boolean> = {
  'police:level': (e) => e.level > 0, 'police:search': (e) => !!e.searching, 'police:busted': () => true, 'police:escaped': () => true,
  'police:released': () => true, 'police:tactic': () => true, 'police:struck': () => true,
};
const dropped = new WeakSet<object>();
function dropEvents(bus: Bag | undefined) {
  if (!bus || dropped.has(bus)) return;
  dropped.add(bus);
  seal(bus, 'emit', (inner) => function (this: unknown, name: string, e: Bag) {
    if (off() && e && EVENTS[name]?.(e)) { count(name); return; }
    return inner.call(this, name, e);
  });
}

function calmCar(c: Bag) {
  keepCar(c);
  if (c.v.siren) c.v.siren = false;
  c.pulling = c.cutting = false;
  if (CALM_CARS.has(c.mode) || (c.mode === 'parked' && c.v.health <= 0)) return;
  count('car');
  c.mode = 'patrol'; c.repath = 0; c.edge = undefined;
  c.d.setPath([]);
}

function calmCop(c: Bag) {
  keepCop(c);
  c.grab = 0; c.sees = false;
  if (CALM_COPS.has(c.state)) return;
  count('cop');
  if (c.push) c.push[0] = c.push[1] = 0;
  c.state = c.car ? 'return' : 'patrol';
  c.path = null; c.repath = 0; c.timer = 0;
}

function settle(f: Bag) {
  for (const c of f.cars) calmCar(c);
  for (const c of f.cops) calmCop(c);
  if (f.callers?.call) f.callers.drop();
  if (f.tac?.inside) f.tac.reset();
}
