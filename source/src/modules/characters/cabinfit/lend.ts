import { Quaternion, Vector3 } from 'three/webgpu';
import { SEATS } from '../anims.ts';
import { HEAD, NB, foot, hand, thigh, upper, type Rig } from '../rig.ts';
import { CORE, CROWN, PACKED, restore, type Figure, type Seated } from './fit.ts';

const SEAT = SEATS.drive;

export const RUNGS = [0.94, 1.0, 1.06, 1.12, 1.2];
export const RUNG_ORDER = [2, 1, 3, 0, 4], FIRST_RUNG = RUNG_ORDER[0];

export interface Build { crown: number; back: number; pack: boolean }

export function buildOf(f: Figure): Build {
  let crown = f.eye.y + 0.1, back = 0;
  const h = f.parts[CROWN].pos, c = f.parts[CORE].pos;
  for (let i = 1; i < h.length; i += 3) if (h[i] > crown) crown = h[i];
  for (let i = 2; i < c.length; i += 3) if (c[i] > back) back = c[i];
  return { crown, back, pack: back > PACKED };
}

export function rungFor(k: number) {
  for (let i = 0; i < RUNGS.length; i++) if (k <= RUNGS[i] + 0.005) return i;
  return RUNGS.length - 1;
}

export const STAND_INS = ['~plain', '~tall', '~pack'];

export interface Shared {
  rung: number; pack: boolean;
  k: number;
  fit: Seated;
  only?: string[];
}

export function choose(all: readonly Shared[], id: string | null, b: Build, k: number): Shared | null {
  const rung = rungFor(k);
  let best: Shared | null = null, least = Infinity;
  for (const s of all) {
    if (s.only) {
      if (id === null || !s.only.includes(id) || Math.abs(s.k - k) > 0.08) continue;
      const gap = -100 + s.only.length + Math.abs(s.rung - rung) * 20;
      if (gap < least) { least = gap; best = s; }
      continue;
    }
    const d = s.rung - rung, gap = (d < 0 ? -d * 3 : d * 2) + (s.pack === b.pack ? 0 : 5);
    if (gap < least) { least = gap; best = s; }
  }
  return best;
}

const limb = [foot(0), foot(1), hand(0), hand(1)], chain = [thigh(0), thigh(1), upper(0), upper(1)];
const ends = limb.map(() => ({ at: new Vector3(), q: new Quaternion() })), mid = new Vector3(), off = new Vector3();

const keep = (v: Vector3, by: number) => v.set(v.x * by, SEAT + (v.y - SEAT) * by, v.z * by);

export function lend(r: Rig, f: Seated, was: number, k: number, fist: readonly Vector3[]): Seated {
  const to = k * (f.k / was), by = f.k / to;
  const out: Seated = { ...f };
  if (Math.abs(by - 1) < 0.004) return out;
  restore(r, f);
  mid.lerpVectors(r.at[thigh(0)], r.at[thigh(1)], 0.5).lerp(r.at[HEAD], 0.5);
  const n = f.wheel ? 4 : 2;
  for (let i = 0; i < n; i++) {
    const e = ends[i], b = limb[i];
    e.q.copy(r.world[b]);
    if (i < 2) keep(e.at.copy(r.at[b]), by);
    else { const g = fist[i - 2]; r.carry(b, g.x, g.y, g.z, e.at); off.subVectors(e.at, r.at[b]); keep(e.at, by).sub(off); }
  }
  r.root.add(keep(off.copy(mid), by).sub(mid)); r.fk();
  for (let i = 0; i < n; i++) { r.reach(chain[i], ends[i].at, 0); r.turnTo(limb[i], ends[i].q); }
  out.row = new Float32Array(NB * 8); out.local = new Float32Array(NB * 4);
  r.write(out.row, 0); r.local.forEach((q, i) => q.toArray(out.local, i * 4));
  out.root = r.root.clone(); out.k = to;
  if (f.wheel) out.wheel = { ...f.wheel, at: keep(f.wheel.at.clone(), by) };
  return out;
}
