

export const TURN = 6, SOON = 6, IDLE = 100;

export interface Trip { x: number; z: number }
export type Step = (ms: number, trip: Trip) => boolean | 'wait';

const owners = new Set<(trip: Trip) => Step | null | undefined>();
const ends = new Set<() => void>();
const carried = new Map<Step, (() => void) | undefined>();
let trip: Trip | null = null;
let hidden: () => boolean = () => false;
let timer: ReturnType<typeof setTimeout> | undefined;
let clock = () => performance.now();

export const calmWork = { done: 0, ms: 0, failed: 0 };

export const rushing = () => trip !== null && hidden();

export const tripTo = () => (rushing() ? trip : null);

export const paced = (usual: number, more: number) => (rushing() ? more : usual);

export function onTrip(f: (trip: Trip) => Step | null | undefined, over?: () => void) { owners.add(f); if (over) ends.add(over); }

function safely<T>(f: () => T): T | undefined {
  try { return f(); } catch (e) { calmWork.failed++; console.warn('[tripcalm]', e); return undefined; }
}

function stop(s: Step) {
  const end = carried.get(s);
  carried.delete(s);
  if (end) safely(end);
}

function arm(ms: number) {
  if (timer !== undefined) return;
  timer = setTimeout(turn, ms);
  (timer as { unref?: () => void }).unref?.();
}

export function turn(): boolean {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  const t = trip;
  if (!t || !hidden()) return false;
  const t0 = clock();
  let more = false;
  for (const s of [...carried.keys()]) {
    const left = TURN - (clock() - t0);
    if (left <= 0) { more = true; break; }
    const r = safely(() => s(left, t));
    if (r) { more ||= r === true; continue; }
    calmWork.done++;
    stop(s);
  }
  calmWork.ms += clock() - t0;
  if (carried.size && trip === t) arm(more ? SOON : IDLE);
  return more;
}

export function rush(to: Trip, covered: () => boolean, now?: () => number): () => void {
  end();
  trip = to; hidden = covered;
  if (now) clock = now;
  for (const f of owners) { const s = safely(() => f(to)); if (s) carried.set(s, undefined); }
  if (carried.size) arm(0);
  return () => { if (trip === to) end(); };
}

function end() {
  const was = trip;
  trip = null;
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  for (const s of [...carried.keys()]) stop(s);
  if (was) for (const f of ends) safely(f);
}

export function carry(step: (ms: number) => boolean | 'wait', done?: () => void) {
  if (!rushing()) { done?.(); return; }
  carried.set((ms) => step(ms), done);
  arm(0);
}

export const samples = new Set<object>();

export const walking: { out?: (home: object) => boolean } = {};
