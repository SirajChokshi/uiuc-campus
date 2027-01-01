import type { XZ } from '../../core/data.ts';
import type { Kind } from './kinds.ts';
import type { Door, PRoom, Wall } from './plan.ts';

export const DWELLING = /residen|domestic|dwelling|apartment|(^|_)home(_|$)|(^|_)house(_|$)/;
const LIVED_IN = new Set<Kind>(['living', 'bedroom', 'apartment', 'dining_room', 'hall', 'kitchen', 'bathroom']);

export function isDwelling(r: PRoom, host = '') {
  const house = host === 'house' || host === 'residential';
  if (LIVED_IN.has(r.kind)) return r.kind !== 'kitchen' || house || r.src.kind !== 'break_room';
  return host === 'house' && ['corridor', 'lobby', 'office', 'lounge', 'stairs', 'laundry'].includes(r.kind);
}

const LONG_PLAIN = new Set(['baseboard', 'chair_rail', 'beam']);
const FIGURED = /dentil|egg|modillion|bracket|carv|coff|figure|pattern|ornat|ornament|panel|fret|ree?d|flute|bays?\b/;

export function isPlainStrip(role: string, family: string, about: string, said: unknown) {
  if (typeof said === 'boolean') return said;
  if (role === 'baseboard' || role === 'chair_rail') return true;
  if (!LONG_PLAIN.has(role) && role !== 'cornice') return false;
  return !FIGURED.test(about.toLowerCase()) && (role === 'beam' || family !== 'historic');
}

export const isGlazed = (about: string, said: unknown) => (typeof said === 'boolean' ? said : /(^|[^a-z])(glaz|lite|vision|glass)/i.test(about));

const inwardOf = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
function unbroken(w: Wall) {
  let t = 0, best = 0;
  for (const c of [...w.cuts].sort((p, q) => p.t0 - q.t0)) { best = Math.max(best, c.t0 - t); t = Math.max(t, c.t1); }
  return Math.max(best, w.len - t);
}

export function accentWall(r: PRoom): { w: Wall; sg: number } | null {
  const doors = r.doors ?? [], door = doors.find((d) => d.kind === 'exit') ?? doors.find((d) => d.a === r.i) ?? [...doors].sort((p, q) => q.w - p.w)[0];
  const into = door ? inwardOf(door, r.i) : null;
  let out: { w: Wall; sg: number } | null = null, top = 0;
  for (const w of r.walls ?? []) {
    const sg = w.left === r.i ? 1 : w.right === r.i ? -1 : 0, len = unbroken(w);
    if (!sg || len < 1.5) continue;
    const facing = into ? -((-w.dz * sg) * into[0] + (w.dx * sg) * into[1]) : 0;
    const score = Math.min(len, 14) * (1 + 0.4 * facing) * (door && door.wall === w ? 0.4 : 1);
    if (score > top) { top = score; out = { w, sg }; }
  }
  return out;
}
