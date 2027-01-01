

interface V3 { x: number; y: number; z: number }

export interface SeatGap { x: number; z: number; ux: number; uz: number; width: number; tight: boolean }

export interface SeatKeep {
  holds(x: number, y: number, z: number): boolean;
  off(x: number, y: number, z: number): { x: number; z: number } | null;
  hangs?(x: number, y: number, z: number): boolean;
  hurry?(at?: V3): void;
  gap?(x: number, y: number, z: number): SeatGap | null;
  way?(x: number, y: number, z: number): { path: [number, number, number][]; over: boolean } | null;
  floor?(x: number, y: number, z: number): number | null;
  pending?(x: number, y: number, z: number): boolean;
}

export const seatKeep = new WeakMap<object, SeatKeep>();
const all = new WeakMap<object, Set<SeatKeep>>();

function joined(world: object) {
  const set = new Set<SeatKeep>();
  all.set(world, set);
  seatKeep.set(world, {
    holds: (x, y, z) => { for (const q of set) if (q.holds(x, y, z)) return true; return false; },
    off: (x, y, z) => { for (const q of set) if (q.holds(x, y, z)) return q.off(x, y, z); return null; },
    hangs: (x, y, z) => { for (const q of set) if (q.hangs?.(x, y, z)) return true; return false; },
    gap: (x, y, z) => { for (const q of set) { const g = q.gap?.(x, y, z); if (g) return g; } return null; },
    way: (x, y, z) => { for (const q of set) { const g = q.way?.(x, y, z); if (g) return g; } return null; },
    floor: (x, y, z) => { for (const q of set) { const g = q.floor?.(x, y, z); if (g !== null && g !== undefined) return g; } return null; },
    hurry: (at) => { for (const q of set) q.hurry?.(at); },
    pending: (x, y, z) => { for (const q of set) if (q.pending?.(x, y, z)) return true; return false; },
  });
  return set;
}

export function addSeatKeep(world: object, k: SeatKeep) {
  const l = all.get(world) ?? joined(world);
  l.add(k);
  let mine: SeatKeep | null = k;
  return () => { if (mine) l.delete(mine); mine = null; };
}

export function seatAhead(world: object, f: V3, dx: number, dz: number, at: number, over: number) {
  const k = seatKeep.get(world);
  if (!k) return false;
  k.hurry?.(f);
  for (const d of [at, at + 0.1, at + 0.25]) if (k.holds(f.x + dx * d, f.y + over, f.z + dz * d)) return true;
  return !!k.pending?.(f.x + dx * (at + 0.2), f.y + over, f.z + dz * (at + 0.2));
}

export const ontoSeat = (k: SeatKeep, f: V3, dx: number, dy: number, dz: number) =>
  k.holds(f.x + dx, f.y + dy, f.z + dz) || k.holds(f.x + dx, f.y, f.z + dz);

export const SEAT_BUDGET = 3;
const SLACK = 0.5;

const jobs = new Set<() => boolean>();
let spent = 0, waiting = false, longest = 0, order = 0, driven = false;
export const seatCost = { worst: 0, total: 0, frames: 0, step: 0, last: 0 };

function close() {
  seatCost.last = spent;
  if (spent <= 0) return;
  seatCost.worst = Math.max(seatCost.worst, spent);
  seatCost.total += spent;
  seatCost.frames++;
  spent = 0;
}

function frame() {
  close();
  if (!jobs.size) return;
  longest *= 0.9;
  const l = [...jobs], k = order++ % l.length;
  for (let n = 0; n < l.length; n++) {
    const job = l[(k + n) % l.length];
    if (jobs.has(job)) seatSpend(job);
  }
}

export function seatFrame() { driven = true; frame(); }

function wait() {
  if (waiting || driven) return;
  waiting = true;
  const go = () => { waiting = false; if (driven) return; frame(); if (jobs.size) wait(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
  else setTimeout(go, 16);
}

export function seatSpend(job: () => boolean) {
  const t0 = performance.now();
  let t = t0;
  while (spent + t - t0 + Math.max(SLACK, longest) < SEAT_BUDGET) {
    const more = job(), u = performance.now(), d = u - t;
    if (d > longest) longest = Math.min(1, d);
    if (d > seatCost.step) seatCost.step = d;
    t = u;
    if (!more) { jobs.delete(job); break; }
  }
  spent += t - t0;
  if (jobs.has(job)) wait();
}

export function seatJob(job: () => boolean) { jobs.add(job); wait(); }
export function seatDone(job: () => boolean) { jobs.delete(job); }
