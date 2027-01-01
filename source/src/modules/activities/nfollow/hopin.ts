import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { Person } from '../packs/story/person.ts';
import type { Stage } from '../packs/story/stage.ts';

const REACH = 13;
const HOLD = 2.4;
const PATIENCE = 4;
const RELEASE = 0.9;

const pos = (v: Vehicle): XZ => [v.position.x, v.position.z];
const tried = new WeakSet<Person>();
const coming = new WeakMap<Stage, Map<Person, () => void>>();

export function callOff(st: Stage) {
  for (const [p, stop] of coming.get(st) ?? []) { stop(); if (!p.seat && !p.retired) p.stand('idle'); }
  coming.delete(st);
}

function waitingDoor(st: Stage, v: Vehicle, near?: XZ): XZ | null {
  const s = near ? v.cabin?.pick('fare', { from: { x: near[0], z: near[1] } }) : v.cabin?.pick('companion'), d = s && v.cabin!.doorAt(s, 0.3);
  return d && !st.s.sites.blocked([d.x, d.z]) ? [d.x, d.z] : null;
}

export const awaiting = (st: Stage) => (coming.get(st)?.size ?? 0) > 0;

export function runAhead(st: Stage, v: Vehicle, pals: readonly Person[]) {
  if (st.d(pos(v)) > 45) return;
  for (const p of pals) {
    if (!p.visible || p.mode !== 'follow' || dist(p.at, pos(v)) > 50) continue;
    const d = waitingDoor(st, v);
    if (d) p.walk(d, 9);
  }
}

export function getInFirst(st: Stage, v: Vehicle, pals: readonly Person[]) {
  if (st.driving || st.d(pos(v)) > 16) return;
  for (const p of pals) {
    if (!p.visible || p.climbing || tried.has(p) || p.mode === 'follow') continue;
    const d = waitingDoor(st, v);
    if (d && dist(p.at, d) < 2 && !hopIn(st, v, p)) tried.add(p);
  }
}

export function hopIn(st: Stage, v: Vehicle, p: Person): boolean {
  let all = coming.get(st);
  if (!all) coming.set(st, (all = new Map()));
  if (all.has(p) || p.climbing === v) return true;
  let door = waitingDoor(st, v), role: 'fare' | undefined;
  if (!door || !p.visible || Math.abs(v.speed) > 2) return false;
  const near = st.driving ? waitingDoor(st, v, p.at) : null;
  if (near && dist(p.at, near) < dist(p.at, door) - 2.5) { door = near; role = 'fare'; }
  const to = door;
  if (dist(p.at, to) > REACH) return false;
  let failed = false, dash = false, off = false;
  const n = Math.min(2, [...st.set.people.values()].filter((q) => q.seat?.car === v || q.climbing === v).length);
  const climb = () => { dash = false; return p.climbIn(v, n, (ok) => { failed = !ok; }, role); };
  if (dist(p.at, to) > 2.5) { dash = true; p.walk(to, 8.5, () => { if (dash && !climb()) failed = true; }); }
  else if (!climb()) return false;
  all.set(p, () => { off = true; dash = false; });
  let t = 0, held = 0, inside = -1;
  const quick = () => { if (st.car === v && !p.seat) st.seat(p.who); return false; };
  const step = (dt: number) => {
    t += dt;
    if (p.retired || st.car !== v || st.handed) return false;
    if (p.seat) {
      if (inside < 0 && p.inDoorway) st.sound('car_door_open', 0.6, pos(v));
      inside = Math.max(0, inside) + dt;
      if (!p.inDoorway) { st.sound('car_door', 0.7, pos(v)); return false; }
    } else if (failed) {
      if (st.driving) return quick();
      tried.add(p); return false;
    } else if (dash ? p.mode !== 'walk' : p.climbing !== v) return false;
    else if (dash && dist(p.at, to) < 2) { if (!climb()) failed = true; }
    else if (st.driving ? Math.abs(v.speed) > 1.5 || held > PATIENCE : t > 6) {
      if (st.driving) return quick();
      tried.add(p); dash = false; p.stand('idle'); return false;
    }
    if (!st.driving || dt <= 0) return;
    held += dt;
    if (held < HOLD && inside < RELEASE) {
      st.brake(v, dt);
      if (st.clock && st.s.time !== undefined) { st.clock.from += dt; st.s.time += dt; }
    }
  };
  st.set.movers.add((dt) => {
    if (off) return false;
    if (step(dt) !== false) return;
    all.delete(p); dash = false;
    return false;
  });
  return true;
}
