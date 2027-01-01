

export const KINDS = ['doors', 'indoor', 'homes', 'spares'] as const;
export type Kind = (typeof KINDS)[number];

export const FIRST = 800, APART = 500;
export const RAMP = 6000;
const EASE = 6, MOST_REST = 600;
export const CALM = 12000, SPACE = 700;
export const EVERY = 400;
export const LONGEST = 15000;
export const FAR = 150;

interface Trip { x: number; z: number; since: number; landed: boolean; moved: boolean; dark: boolean; drawn: number; lifted: number; walked: boolean }

let armed = false, calm = 0, paid = -Infinity, trip: Trip | null = null, map = () => false, mapped = false;
let opening = () => {};
let opacity = 0, frame = 0, last = -1, spent = 0, rest = 0, owner = -1;
const waiters: { k: Kind; go: () => void }[] = [];
const leaving = new Set<(x: number, z: number) => void>();

export const sideStats = { trips: 0, maps: 0, held: 0, skipped: 0, drawn: 0, dropped: 0, resumed: 0, rushed: 0 };

export const sideCurtain = (v: number) => { opacity = v; if (trip && v >= 0.999) trip.dark = true; };

export function sideTrip(from: readonly [number, number], to: readonly [number, number], now = performance.now()): () => void {
  if (!(Math.hypot(to[0] - from[0], to[1] - from[1]) >= FAR)) { sideRush(); return () => {}; }
  calm = 0;
  const t: Trip = (trip = { x: to[0], z: to[1], since: now, landed: false, moved: false, dark: opacity >= 0.999, drawn: -Infinity, lifted: Infinity, walked: false });
  sideStats.trips++;
  for (const f of leaving) { try { f(t.x, t.z); } catch (e) { console.warn('[travel] side work', e); } }
  return () => { if (trip === t) lift(performance.now()); };
}

function lift(now: number) { if (trip && trip.lifted === Infinity) { trip.lifted = now; calm = now + CALM; } }

export const onLeaving = (f: (x: number, z: number) => void) => { leaving.add(f); return () => { leaving.delete(f); }; };

export const sideLanded = (x: number, z: number) => { if (trip && Math.hypot(x - trip.x, z - trip.z) < FAR) trip.landed = trip.moved = true; };

export const sideAt = (x: number, z: number) => { if (trip && !trip.moved && Math.hypot(x - trip.x, z - trip.z) < FAR) trip.moved = true; };

export function sideRush() {
  calm = 0;
  if (!trip) return;
  trip = null; sideStats.rushed++;
  for (const w of waiters.splice(0)) w.go();
  for (const go of bodies.splice(0)) go();
}

export const sideWalked = {
  pending: () => !!trip && !trip.walked,
  now: () => { if (trip) trip.walked = true; },
};

export const sideBody = (): Promise<void> | null => (bodyHeld() ? new Promise((go) => bodies.push(go)) : null);
const bodyHeld = () => ((armed && map()) || sideLeaving()) && !inside();
const bodies: (() => void)[] = [];

export const sideBusy = () => !!trip || (armed && map());

export const sideAway = () => !!trip && trip.lifted === Infinity;
export const sideLeaving = () => sideAway() && !trip!.moved;

export const sideMap = (open: () => boolean) => { map = open; };
let inside = () => false;
export const sideMapping = (f: () => void, indoors: () => boolean = () => false) => { opening = f; inside = indoors; armed = true; };

export function sideRest(now = performance.now()): boolean {
  if (!trip || trip.landed || opacity < 0.999 || trip.lifted !== Infinity || now - trip.since > LONGEST) return false;
  if (now - trip.drawn >= EVERY) { trip.drawn = now; sideStats.drawn++; return false; }
  sideStats.skipped++;
  return true;
}

export function sideFrame(now = performance.now()) {
  const up = armed && map();
  if (up !== mapped) {
    mapped = up;
    if (up) { sideStats.maps++; opening(); }
    else if (!trip || trip.lifted !== Infinity) trip = { x: 0, z: 0, since: now, landed: true, moved: true, dark: false, drawn: 0, lifted: now, walked: true };
  }
  if (bodies.length && !bodyHeld()) { if (inside()) for (const go of bodies.splice(0)) go(); else bodies.shift()!(); }
  if (!trip) return;
  frame++;
  if (spent > 4) rest = now + Math.min(MOST_REST, spent * EASE);
  spent = 0; owner = -1;
  if (mapped && trip.lifted !== Infinity) return;
  if (trip.lifted === Infinity && (now - trip.since > LONGEST || (trip.dark && opacity < 0.5))) lift(now);
  if (now - trip.lifted > FIRST + APART * KINDS.length + RAMP) { trip = null; sideStats.resumed++; }
  for (let i = 0; i < waiters.length; i++) {
    if (sideHolds(waiters[i].k, now)) continue;
    waiters.splice(i, 1)[0].go();
    if (trip) { spent += 6; break; }
    i--;
  }
}

export function sideHolds(k: Kind, now = performance.now()): boolean {
  if (armed && map() && !inside()) { sideStats.held++; return true; }
  if (!trip) return false;
  if (k === 'doors' && trip.walked && trip.lifted !== Infinity) return false;
  const i = KINDS.indexOf(k), age = now - trip.lifted - FIRST - APART * i;
  let hold = age < 0;
  if (!hold && age < RAMP && owner !== i) {
    const every = i === 0 ? (age < RAMP / 3 ? 3 : 2) : age < RAMP / 3 ? 6 : age < (RAMP * 2) / 3 ? 4 : 2;
    hold = owner >= 0 || now < rest || (frame + i) % every !== 0 || (last === i && now - rest < 30 && age < RAMP / 2);
  }
  if (hold) sideStats.held++;
  else { owner = last = i; }
  return hold;
}

export const sideTurn = (k: Kind): Promise<void> | null => (sideHolds(k) ? new Promise((go) => waiters.push({ k, go })) : null);

 
export function sideLater(k: Kind, f: () => void) { const t = sideTurn(k); if (t) void t.then(f); else f(); }

export function sideGate(o: any, m: string, k: Kind, free?: () => boolean) {
  const f = o?.[m];
  if (typeof f !== 'function') return;
  o[m] = function (this: unknown, ...a: unknown[]) {
    if ((!trip && !(armed && map())) || free?.()) return f.apply(this, a);
    const t0 = performance.now();
    if (sideHolds(k, t0)) return undefined;
    try { return f.apply(this, a); } finally { spent += performance.now() - t0; }
  };
}

const OUTDOORS = new Set(['travel', 'arrest', 'bus']);

export function sideCover<C extends { lifting: Promise<void> }>(cover: C | null, kind: string, from: readonly [number, number], to: readonly [number, number] | undefined): C | null {
  if (!cover || !armed) return cover;
  if (to && OUTDOORS.has(kind)) void cover.lifting.then(sideTrip(from, to));
  else { sideRush(); mapped = false; }
  return cover;
}

export function sideSpace(o: any, m: string, count: () => number, free: () => boolean) {
  const f = o?.[m];
  if (typeof f !== 'function') return;
  o[m] = function (this: unknown, ...a: unknown[]) {
    const t0 = performance.now();
    if (t0 > calm || free()) return f.apply(this, a);
    if (t0 - paid < SPACE) return undefined;
    const n = count(), r = f.apply(this, a);
    if (count() !== n) paid = performance.now();
    return r;
  };
}
