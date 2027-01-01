import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { LEAST_CLEAR, LEAST_PITCH } from '../gen/fit-stack-mark.ts';
import { groundSamples } from '../prepare.ts';
import { LEAST_CLEAR as LEAST_LID, LID, deepAt, landingFault } from './walkstair-dips.ts';
import { authoredAround, clearLids, holdLidAt, lidFor, noteAround, offerLid } from './walkstair-lid.ts';
import { markIntruding } from './walkstair-plan.ts';
import { agree, type WalkStair } from './walkstair-spec.ts';
import { accept, coreRefusal, keptRefusal, lidRefusal, pitchRefusal, refusal, refuse, seatRefusal } from './walkstair-why.ts';

const MOST = 12;
const PITCH = 3.5;

const keptFloors = new WeakSet<InteriorFloor>();
export const keepFloor = (f: InteriorFloor) => { keptFloors.add(f); };
const pinnedFloors = new WeakSet<InteriorFloor>();
export const pinFloor = (f: InteriorFloor) => { pinnedFloors.add(f); holdLidAt(f); };
export const isPinned = (f: InteriorFloor) => pinnedFloors.has(f);

export function seatWalks(L: InteriorLayout, base: number, walks: WalkStair[], generated: boolean, ground?: (x: number, z: number) => number, owner: (w: WalkStair) => string = () => '', cores = false): WalkStair[] {
  clearLids(L);
  const F = L.floors, was = F.map((f) => f.y), pins = new Map<number, { y: number; up: boolean }>(), met: WalkStair[] = [];
  const rise = (a: number, c: number) => { let r = 0; for (let i = a; i < c; i++) r += F[i].basement ? (cores || pinnedFloors.has(F[a]) || pinnedFloors.has(F[c]) ? 1 : LEAST_LID + LID) : Math.min(LEAST_PITCH, Math.max(1, was[i + 1] - was[i])); return r; };
  const authored = walks[0]?.rooms?.() ?? [], on = (level: number) => walks.find((w) => w.hop.to.level === level)?.rooms?.() ?? authored;
  const roomsOf = (f: InteriorFloor) => f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length > 2).map((r) => r.polygon);
  const around = (f: InteriorFloor, y: number) => authoredAround(f.level, y, roomsOf(f), on(f.level), met.filter((w) => w.hop.to.level === f.level), f.height);
  const kept = F.flatMap((f, i) => (keptFloors.has(f) ? [i] : [])), ground0 = F.findIndex((f) => !f.basement);
  const fits = (k: number, i: number, y: number) => (k < i ? y - was[k] : was[k] - y) >= rise(Math.min(k, i), Math.max(k, i)) - 0.01;
  F.forEach((f, i) => { if (pinnedFloors.has(f)) pins.set(i, { y: f.y, up: true }); });
  for (const w of walks) {
    const i = F.findIndex((f) => f.level === w.hop.to.level), y = w.y - base;
    const no = (why: string) => { if (!cores) refuse(owner(w), w.hop.id, why); }, level = w.hop.to.level;
    const heights = () => F.map((f, k) => ({ level: f.level, y: was[k] }));
    if (!cores && /^(lid|height): /.test(refusal(owner(w), w.hop.id) ?? '')) accept(owner(w), w.hop.id);
    if (i < 0 || Math.abs(y - was[i]) > MOST) { no(seatRefusal(level, heights(), y, false)); continue; }
    const pin = pins.get(i);
    if (pin && !agree(pin.y, y)) { no(isPinned(F[i]) ? coreRefusal(level, level, Math.abs(y - pin.y)) : seatRefusal(level, heights(), y, true)); continue; }
    const low = w.level ? '' : landingFault(w, level, w.y, deepAt(level, w.y, F[i].height, w.rooms?.() ?? authored), walks.filter((q) => q.hop.to.level === level));
    if (low) { no(lidRefusal(low)); continue; }
    if (pin) { met.push(w); continue; }
    const tight = [...pins].find(([k, q]) => (k < i ? y - q.y : q.y - y) < rise(Math.min(k, i), Math.max(k, i)) - 0.01);
    if (tight) { no(isPinned(F[tight[0]]) ? coreRefusal(level, F[tight[0]].level, Math.abs(y - tight[1].y)) : pitchRefusal(level)); continue; }
    const holds = kept.find((k) => k !== i && k !== ground0 && !pins.has(k) && !fits(k, i, y));
    if (holds !== undefined) { no(keptRefusal(level, F[holds].level, Math.abs(y - was[holds]))); continue; }
    pins.set(i, { y, up: w.up });
    met.push(w);
  }
  if (!pins.size) return met;
  const walked = new Set(pins.keys());
  for (const k of kept) if (!pins.has(k) && [...pins].every(([i, q]) => fits(k, i, q.y))) pins.set(k, { y: was[k], up: true });
  const keys = [...pins.keys()].sort((a, b) => a - b), to = was.slice();
  for (const [k, q] of pins) to[k] = q.y;
  const low = keys[0], high = keys[keys.length - 1];
  for (let i = high + 1; i < F.length; i++) {
    const q = pins.get(high)!, step = F[i - 1].basement ? 0 : Math.min(LEAST_PITCH, Math.max(1, was[i] - was[i - 1]));
    to[i] = Math.max(q.up ? was[i] + q.y - was[high] : was[i], to[i - 1] + step);
  }
  for (let i = low - 1; i >= 0; i--) {
    const q = pins.get(low)!, step = F[i].basement ? (q.up ? 0 : PITCH) : Math.min(LEAST_PITCH, Math.max(1, was[i + 1] - was[i]));
    to[i] = Math.min(q.up ? was[i] : was[i] + q.y - was[low], to[i + 1] - step);
    if (!q.up && F[i].basement) to[i] = Math.min(to[i], to[i + 1] - PITCH);
  }
  for (let m = 0; m + 1 < keys.length; m++) {
    const a = keys[m], c = keys[m + 1], A = pins.get(a)!, C = pins.get(c)!;
    for (let i = a + 1; i < c; i++) {
      const want = A.up ? was[i] + A.y - was[a] : !C.up ? was[i] + C.y - was[c] : was[i];
      to[i] = Math.min(C.y - rise(i, c), Math.max(A.y + rise(a, i), want));
    }
  }
  let top = -Infinity;
  if (ground) for (const f of F) {
    if (f.basement) continue;
    for (const [x, z] of groundSamples(f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length).map((r) => r.polygon))) top = Math.max(top, ground(x, z) - base);
    break;
  }
  F.forEach((f, i) => {
    const next = i + 1 < F.length && !f.basement ? to[i + 1] - to[i] : Infinity, moved = to[i] !== was[i] || (i + 1 < F.length && to[i + 1] !== was[i + 1]);
    f.y = to[i];
    if (!moved) return;
    if (!generated && !f.basement && i + 1 < F.length && !f.stack?.fitted && Math.abs(was[i + 1] - was[i] - f.height) < 0.05 && Math.abs(next - f.height) >= 0.05) f.height -= 0.3;
    if (next >= LEAST_PITCH - 0.01 && f.height > next - 0.2) f.height = Math.max(LEAST_CLEAR, next - 0.2);
    if (f.stack) f.stack = { ...f.stack, lid: Math.max(f.stack.lid, f.y + f.height) };
    if ((f.y < was[i] || f.basement) && f.y < top + 0.3 && (f.y < was[i] || walked.has(i))) {
      const s = f as InteriorFloor & { seated?: { by: number; top: number; low: boolean } };
      s.seated = { by: s.seated?.by ?? 0, top: top + base, low: true };
    }
  });
  if (cores) return met;
  const walkedKeys = F.flatMap((f, i) => (met.some((w) => w.hop.to.level === f.level) ? [i] : []));
  F.forEach((f, i) => {
    const y = base + f.y, { above, below, sunk, low, out } = around(f, y), next = F[i + 1];
    const met1 = walkedKeys.includes(i);
    if (!met1 && (!walkedKeys.length || !above || f.y === was[i] || out.length)) { noteAround(f, on(f.level), base); return; }
    const gap = next && pins.has(i + 1) && next.y > f.y + 0.05 ? base + next.y : -Infinity, lid = lidFor(f, y, base, above, below, gap);
    const top = Math.max(2.5, f.height, ...f.rooms.map((r) => r.space?.look?.height ?? 0), ...met.filter((w) => w.hop.to.level === f.level).map((w) => w.height));
    const by = met1 ? [f.level] : [F[walkedKeys.findLast((k) => k < i) ?? walkedKeys[0]].level, F[walkedKeys.find((k) => k > i) ?? walkedKeys[walkedKeys.length - 1]].level];
    offerLid(f, lid, top, on(f.level), base, [...new Set(by)], met1, { sunk, low, out }, gap);
  });
  for (const w of met) if (!w.level) markIntruding(F.find((f) => f.level === w.hop.to.level)!, w, base);
  return met;
}
