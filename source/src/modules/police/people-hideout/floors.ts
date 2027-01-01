
import type { Building, XZ } from '../../../core/data.ts';
import { boundsOf, yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { along, local, type Covers, type DriveIn, type DriveWay, type Ground } from '../ncarin1/covers.ts';
import { coversOf } from '../ncarin1/stage.ts';
import { dist } from '../nav.ts';

export interface Floor {
  building: string;
  at: XZ; dir: XZ; o0: number; o1: number; s0: number; s1: number;
  top: number; floor: number;
  bays: readonly { at: XZ; dir: XZ; width: number; depth: number }[];
  stalls: readonly { x: number; z: number; yaw: number }[];
}
interface FloorSource { garageFloors?(x: number, z: number, r: number): readonly Floor[] }

const HEAD = 2.7;
const DEEPEST = 40, RUN = 14;

const rect = (f: { at: XZ; dir: XZ }, o0: number, o1: number, s0: number, s1: number): XZ[] => [along(f, o0, s0), along(f, o1, s0), along(f, o1, s1), along(f, o0, s1)];

export function hallOf(b: Building, f: Floor, ground: (x: number, z: number) => number): DriveIn | null {
  const roof = [rect(f, f.o0, f.o1, f.s0, f.s1)], ways: DriveWay[] = [];
  for (const w of f.bays) {
    const [o, s] = local(f, w.at[0], w.at[1]), fo = w.dir[0] * f.dir[0] + w.dir[1] * f.dir[1], fs = w.dir[1] * f.dir[0] - w.dir[0] * f.dir[1];
    const end = Math.abs(fo) > 0.7 ? ((fo > 0 ? f.o1 : f.o0) - o) / fo : ((fs > 0 ? f.s1 : f.s0) - s) / fs;
    const depth = Math.min(DEEPEST, end);
    if (depth < 5.5) continue;
    const door = (b.entrances ?? []).find((e) => e.kind === 'garage' && e.height && dist(e.at[0], e.at[1], w.at[0], w.at[1]) < 8);
    const clear = Math.min(f.top - ground(w.at[0], w.at[1]), Math.max(HEAD, door?.height ?? 0));
    if (w.depth > 0) roof.push(rect(w, 0, w.depth + 0.5, -w.width / 2, w.width / 2));
    ways.push({ at: w.at, dir: w.dir, width: w.width, depth, run: RUN, through: false, clear });
  }
  if (!ways.length) return null;
  return { building: b, kind: 'hall', roof, top: f.top, area: (f.o1 - f.o0) * (f.s1 - f.s0), ways, stalls: f.stalls.map((t) => ({ at: [t.x, t.z], dir: yawForward(t.yaw) })), posts: [] };
}

export function addFloors(g: Ground, source: FloorSource | undefined, ground: (x: number, z: number) => number) {
  if (!source?.garageFloors) return;
  const hosts = g.hosts, spaces = g.spaces, garages = new Map<string, Building>();
  g.hosts = () => {
    const all = hosts();
    for (const { building: b } of all) if (b.kind === 'parking' && b.polygon?.[0]?.length) garages.set(b.id, b);
    return all;
  };
  g.spaces = (id) => {
    const found = spaces(id), b = garages.get(id);
    if (!b || found.some((d) => d.kind === 'hall')) return found;
    const q = boundsOf(b.polygon[0]);
    const more = source.garageFloors!((q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, 1).filter((f) => f.building === id).map((f) => hallOf(b, f, ground)).filter((d) => d !== null);
    return more.length ? [...found, ...more] : found;
  };
}

const done = new WeakSet<Covers>();
export function hideoutCovers(ctx: Ctx): Covers {
  const c = coversOf(ctx);
  if (!done.has(c)) {
    done.add(c);
    addFloors((c as unknown as { g: Ground }).g, ctx.services.buildings as FloorSource | undefined, (x, z) => ctx.geo.height(x, z));
  }
  return c;
}
