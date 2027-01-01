import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { GarageBay, GarageFloor, GarageStall } from '../api.ts';
import { STALL, type HallFit } from '../gameplay/garage-fit.ts';
import { hallAt, type DriveHall } from '../gameplay/garage-halls.ts';
import { inMass, type City, type Model } from '../model.ts';

type Rect = number[];
const SIDE = 0.22, MOUTH = 0.05, WALL = 0.3, POST = 0.15;
const PASS = 0.3;
const LEAST_W = 2.0, LEAST_L = 4.3;
const RUN = 30, RUN_HALF = 1.8;
const APRON = 6, APRON_SIDE = 1.5;
const LEAST_AREA = 900;
const CAMPUS_CENTER = 'osm:way/507664136';
export const tends = (id: string) => id !== CAMPUS_CENTER;
const NONE: readonly GarageFloor[] = [];

const local = (h: DriveHall, [x, z]: XZ): XZ => { const a = x - h.at[0], c = z - h.at[1]; return [a * h.dir[0] + c * h.dir[1], c * h.dir[0] - a * h.dir[1]]; };
const turn = (h: DriveHall, [x, z]: XZ): XZ => [x * h.dir[0] + z * h.dir[1], z * h.dir[0] - x * h.dir[1]];
const meets = (a: Rect, b: Rect) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];

function ahead([o, s]: XZ, [fo, fs]: XZ, t0: number, t1: number, half: number): Rect {
  const r = [Infinity, -Infinity, Infinity, -Infinity];
  for (const t of [t0, t1]) for (const k of [-half, half]) {
    const p = o + fo * t - fs * k, q = s + fs * t + fo * k;
    r[0] = Math.min(r[0], p); r[1] = Math.max(r[1], p); r[2] = Math.min(r[2], q); r[3] = Math.max(r[3], q);
  }
  return r;
}

function depthOf(h: DriveHall, [o, s]: XZ, [fo, fs]: XZ) {
  const t = Math.abs(fo) > 0.7 ? ((fo > 0 ? h.o0 : h.o1) - o) / fo : ((fs > 0 ? h.s0 : h.s1) - s) / fs;
  return Math.max(0, t);
}

function trim(r: Rect, k: Rect, alongO: boolean): Rect | null {
  if (!meets(r, k)) return r;
  let best: Rect | null = null, most = 0;
  for (const c of [[r[0], k[0], r[2], r[3]], [k[1], r[1], r[2], r[3]], [r[0], r[1], r[2], k[2]], [r[0], r[1], k[3], r[3]]]) {
    const a = c[1] - c[0], b = c[3] - c[2], l = alongO ? a : b, w = alongO ? b : a;
    if (l < LEAST_L || w < LEAST_W) continue;
    const score = Math.min(l, 5) * Math.min(w, 2.2);
    if (score > most) { most = score; best = c; }
  }
  return best;
}

export function stallsOf(h: DriveHall, fit: HallFit, ground: (x: number, z: number) => number, roofed: (x: number, z: number) => boolean = () => true): GarageStall[] {
  const ways: Rect[] = [];
  for (const w of fit.ways) {
    const at = local(h, w.at), d = turn(h, w.dir), t = depthOf(h, at, d);
    ways.push(ahead(at, d, -1, t + RUN, RUN_HALF), ahead(at, d, -1, t + APRON, w.w / 2 + APRON_SIDE));
  }
  const p = STALL.post + POST, posts = fit.posts.map(([o, s]) => [o - p, o + p, s - p, s + p]);
  const out: GarageStall[] = [];
  for (const t of fit.stalls) {
    const alongO = Math.abs(t.fo) > 0.5, sign = alongO ? t.fo : t.fs;
    const f0 = -STALL.l / 2 + MOUTH, hw = STALL.w / 2 - SIDE;
    let f1 = STALL.l / 2;
    for (const o of fit.stalls) {
      if (o.fo !== -t.fo || o.fs !== -t.fs) continue;
      const dO = o.o - t.o, dS = o.s - t.s, gap = dO * t.fo + dS * t.fs;
      if (gap > 0 && Math.abs(dS * t.fo - dO * t.fs) < STALL.w - 0.1) f1 = Math.min(f1, gap / 2 - 0.05);
    }
    const [a, b] = sign > 0 ? [f0, f1] : [-f1, -f0];
    let r: Rect | null = alongO ? [t.o + a, t.o + b, t.s - hw, t.s + hw] : [t.o - hw, t.o + hw, t.s + a, t.s + b];
    r = [Math.max(r[0], h.o0 + WALL), Math.min(r[1], h.o1 - WALL), Math.max(r[2], h.s0 + WALL), Math.min(r[3], h.s1 - WALL)];
    if (ways.some((k) => meets(r!, k))) continue;
    for (const l of fit.lanes) {
      const k = alongO ? [l[0], l[1], l[2] - PASS, l[3] + PASS] : [l[0] - PASS, l[1] + PASS, l[2], l[3]];
      if (!(r = trim(r, k, alongO))) break;
    }
    for (const k of posts) if (r) r = trim(r, k, alongO);
    if (!r) continue;
    const A = r[1] - r[0], B = r[3] - r[2], length = alongO ? A : B, width = alongO ? B : A;
    if (length < LEAST_L || width < LEAST_W) continue;
    const [x, z] = hallAt(h, (r[0] + r[1]) / 2, (r[2] + r[3]) / 2);
    const y = ground(x, z);
    if (y < h.floor - 1 || y > h.top - 2 || !roofed(x, z)) continue;
    if (![[r[0], r[2]], [r[0], r[3]], [r[1], r[2]], [r[1], r[3]]].every(([o, s]) => roofed(...hallAt(h, o, s)))) continue;
    const fx = h.dir[0] * t.fo - h.dir[1] * t.fs, fz = h.dir[1] * t.fo + h.dir[0] * t.fs;
    out.push({ x, y, z, yaw: yawFromDir(fx, fz), width, length });
  }
  return out;
}

function floorsOf(m: Model): GarageFloor[] {
  const out: GarageFloor[] = [];
  if (m.site) return out;
  const all = m.detail!.flatMap((d, i) => (d.hollows ?? []).filter((k) => k.hall).map((k) => ({ k, q: m.masses[i] })));
  for (const { k } of all) {
    const { h, fit } = k.hall!;
    if (!fit) continue;
    const under = all.filter((o) => o.k.hall!.h === h).map((o) => o.q);
    const stalls = stallsOf(h, fit, k.ground, (x, z) => under.some((q) => inMass(q, x, z)));
    if (!stalls.length) continue;
    const bays: GarageBay[] = fit.ways.map((w) => ({ at: w.at, dir: w.dir, width: w.w, depth: depthOf(h, local(h, w.at), turn(h, w.dir)) }));
    out.push({ id: `${m.id}#${out.length}`, building: m.id, at: h.at, dir: h.dir, o0: h.o0, o1: h.o1, s0: h.s0, s1: h.s1, top: h.top, floor: h.floor, bays, stalls });
  }
  return out;
}

const garages = new WeakMap<City, Model[]>();
const known = new WeakMap<Model, GarageFloor[]>();

export function garageFloors(city: City, skip: (id: string) => boolean, x: number, z: number, r: number): readonly GarageFloor[] {
  let list = garages.get(city);
  if (!list) garages.set(city, (list = [...city.models.values()].filter((m) => m.b.kind === 'parking' && m.area >= LEAST_AREA && tends(m.id))));
  let out: GarageFloor[] | null = null;
  for (const m of list) {
    const b = m.box, dx = Math.max(b.minX - x, 0, x - b.maxX), dz = Math.max(b.minZ - z, 0, z - b.maxZ);
    if (dx * dx + dz * dz > r * r || skip(m.id)) continue;
    let f = known.get(m);
    if (!f) {
      try { city.detail(m); f = floorsOf(m); } catch { f = []; }
      known.set(m, f);
    }
    if (f.length) (out ??= []).push(...f);
  }
  return out ?? NONE;
}
