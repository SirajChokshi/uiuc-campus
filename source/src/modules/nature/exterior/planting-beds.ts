
import type { Building } from '../../../core/data.ts';
import { hardGrounds } from '../../../core/hard-ground.ts';
import type { Layout, Plant } from '../layout.ts';
import { arrange as border, type Copy } from '../realism/planting-beds.ts';
import { SIZE, type Kind } from '../realism/planting-grow.ts';
import { hash2, rngFrom } from '../site.ts';
import { BLOOM, EVERGREEN, GRASS, HOSTA, LEAFY, REACH, SETS, isSet, pack, snapped, unpack, type BedSet, type Pose } from './planting-pack.ts';
import { isStrip, ownerOf, type Owner, type Wall } from './planting-walls.ts';

type Ground = (x: number, z: number) => number;
type Arrange = (p: Plant, ground: Ground, out: Copy[], L?: Layout) => void;

const fit = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function ceiling(b: Building) {
  const f = b.facade, sill = f?.ground?.sillHeight ?? f?.sillHeight ?? 0.9;
  return fit(sill + 0.3, 1.0, 1.4);
}

type Lead = 'evergreen' | 'leafy' | 'grass' | 'bloom';
interface Scheme { set: BedSet; leads: Lead[]; front: number[]; color: number }

const MAUVE = 0xa4829a, ROSE = 0xae7e98, PINK = 0xb48a9e, IVORY = 0xb0aca2, VIOLET = 0x6c6490, LILAC = 0x7c7298;
const SCHEMES: Scheme[] = [
  { set: SETS[0], leads: ['evergreen', 'bloom', 'leafy', 'evergreen', 'grass', 'leafy'], front: [HOSTA, BLOOM, HOSTA], color: MAUVE },
  { set: SETS[1], leads: ['leafy', 'evergreen', 'grass', 'leafy', 'bloom', 'evergreen'], front: [HOSTA, GRASS, BLOOM], color: VIOLET },
  { set: SETS[0], leads: ['leafy', 'grass', 'evergreen', 'leafy', 'bloom', 'evergreen'], front: [BLOOM, HOSTA, GRASS], color: PINK },
  { set: SETS[1], leads: ['evergreen', 'leafy', 'bloom', 'evergreen', 'grass', 'leafy'], front: [GRASS, HOSTA, BLOOM], color: LILAC },
  { set: SETS[0], leads: ['grass', 'evergreen', 'leafy', 'bloom', 'evergreen', 'leafy'], front: [HOSTA, GRASS, BLOOM], color: ROSE },
  { set: SETS[1], leads: ['leafy', 'bloom', 'evergreen', 'leafy', 'grass', 'evergreen'], front: [HOSTA, BLOOM, HOSTA], color: VIOLET },
];
const GRASSY: Lead[] = ['grass', 'bloom', 'grass', 'evergreen', 'grass'];
const SHORT: Lead[] = ['evergreen', 'leafy', 'leafy', 'evergreen'];
const STANDS: Record<BedSet, [Kind, Kind]> = { bed_mix_a: ['yew', 'viburnum'], bed_mix_b: ['boxwood', 'hydrangea'] };

const schemeOf = (o: Owner) => SCHEMES[Math.floor(hash2(o.seed, 1, 17) * SCHEMES.length)];

const leads = new WeakMap<Wall, Map<Plant, { lead: Lead; group: number }>>();
function leadOf(p: Plant, o: Owner, w: Wall) {
  let m = leads.get(w);
  if (!m) {
    leads.set(w, (m = new Map()));
    const S = schemeOf(o), list = p.kind === 'grasses' ? GRASSY : w.pieces.length <= 3 ? SHORT : S.leads, r = rngFrom(o.seed ^ (o.walls.indexOf(w) * 7919 + 13));
    let i = Math.floor(r() * list.length), group = 0, left = 0;
    for (const q of w.pieces) {
      if (left <= 0) { i += r() < 0.3 && list[(i + 2) % list.length] !== list[i % list.length] ? 2 : 1; group++; left = 1 + Math.floor(r() * 2.6); }
      m.set(q, { lead: list[i % list.length], group });
      left--;
    }
  }
  return m.get(p)!;
}

type Foot = Pick<Plant, 'x' | 'z' | 'yaw' | 'sx' | 'sz'>;
function inside(p: Foot, x: number, z: number, m: number) {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return Math.abs(dx * c - dz * s) < p.sx / 2 + m && Math.abs(dx * s + dz * c) < p.sz / 2 + m;
}
const shown = (p: Plant) => !p.hidden && !p.bed!.hidden;

function plan(p: Plant, o: Owner, w: Wall, L: Layout): Copy | null {
  const b = p.bed!, site = L.site, S = schemeOf(o), step = b.sz - 0.05, half = step / 2;
  const yaw = Math.atan2(w.nx, w.nz), ax = w.nz, az = -w.nx;
  const X = (x: number, z: number) => b.x + x * ax + z * w.nx, Z = (x: number, z: number) => b.z + x * az + z * w.nz;
  let lo = false, hi = false;
  for (const q of w.pieces) {
    if (q === p || !shown(q)) continue;
    const t = ((q.x - b.x) * ax + (q.z - b.z) * az) / step;
    if (Math.abs(t - 1) < 0.1) hi = true; else if (Math.abs(t + 1) < 0.1) lo = true;
  }
  const key = Math.round(b.x * 4) * 31 + Math.round(b.z * 4), r = rngFrom((hash2(key, o.seed, 5) * 4294967296) | 0), U = (a: number, z: number) => a + (z - a) * r();
  const { lead, group } = leadOf(p, o, w), g = (k: number) => hash2(o.seed ^ o.walls.indexOf(w), group, k);
  const top = ceiling(o.b), north = w.nz < -0.6;

  const trees = L.near(b.x, b.z, 4), paved = L.paved?.(b.x, b.z, 3) ?? [], cut = site.grounds;
  const off = (x: number, z: number) => cut!.clears('plants', x, z, o.b.id);
  const cleared = (x: number, z: number, m: number) => !!cut?.clearings.length && (off(x, z) || off(x + m, z) || off(x - m, z) || off(x, z + m) || off(x, z - m));
  const fits = (x: number, z: number, m: number, woody: boolean) => !cleared(x, z, m * 0.8) && site.roadGap(x, z) >= m * (woody ? 0.6 : 0.8) && site.keepGap(x, z) >= 0.4
    && site.wallGap(x, z) >= Math.max(0.6, m * (woody ? 0.75 : 0.9)) && site.soft(x, z, m * 0.6) && !site.blocked(x, z, 0.25) && !site.covered(x, z, 0.4) && !site.cleared(x, z, 0.4)
    && !hardGrounds.near(x, z, 0.3) && !paved.some((q) => inside(q, x, z, m * 0.7)) && !trees.some((q) => Math.hypot(q.x - x, q.z - z) < q.trunk + 0.4);

  const poses: (Pose | null)[] = [null, null, null, null, null];
  const put = (slot: number, x: number, z: number, wide: number, tall: number, must = false) => {
    if (poses[slot]) return false;
    const [R, H] = REACH[slot], woody = slot <= LEAFY;
    let s = fit(wide / (2 * R), 0.5, 1.34);
    const k = fit(Math.min(tall, woody ? top : top * 0.95) / H / s, 0.72, 1.42);
    for (let i = 0; i < 5; i++) {
      const m = R * s, edge = half - m * 0.75;
      const q = snapped({ x: fit(x, lo ? -half - 0.1 : -Math.max(0, edge), hi ? half + 0.1 : Math.max(0, edge)), z: Math.min(z, 1.2 - m * 0.75), w: s, h: s * k });
      if (fits(X(q.x, q.z), Z(q.x, q.z), R * q.w, woody)) { poses[slot] = q; return true; }
      z = Math.max(-0.5, q.z - 0.15); x *= 0.7; s = Math.max(0.5, s * 0.9);
    }
    if (must && !cleared(b.x, b.z, 0.3)) { poses[slot] = snapped({ x: 0, z: 0, w: 0.62, h: 0.62 }); return true; }
    return false;
  };

  const side = g(1) < 0.5 ? 1 : -1, f0 = Math.floor(g(2) * S.front.length);
  const soft = (slot: number) => (north && slot !== HOSTA && g(4) < 0.75 ? HOSTA : slot);
  const front = soft(S.front[f0]), other = soft([GRASS, BLOOM, HOSTA].find((q) => q !== front && (q !== GRASS || g(5) < 0.6))!);
  const third = [HOSTA, GRASS, BLOOM].find((q) => q !== front && q !== other) ?? HOSTA;
  const low = (slot: number, x: number, z: number, k = 1) => {
    const v = U(0.88, 1.15) * k;
    if (slot === GRASS) return put(GRASS, x, z, 0.95 * v, 0.85 * v);
    if (slot === BLOOM) return put(BLOOM, x, z, 1.15 * v, 0.62 * v);
    return put(HOSTA, x, z, 1.1 * v, 0.52 * v);
  };
  const rich = w.seen, alone = !lo && !hi;

  const big = 0.95 + g(3) * 0.3, back = U(-0.5, -0.3), x0 = side * U(0.1, 0.45) * half, x1 = -side * half * U(0.65, 0.95);
  const shrubAt = (slot: number, x: number, z: number, k: number, must = true) => {
    const [R, H] = REACH[slot], v = k * U(0.92, 1.08);
    return put(slot, x, z, 2 * R * v, H * v * U(0.9, 1.2), must);
  };
  switch (lead) {
    case 'evergreen':
    case 'leafy': {
      const main = lead === 'evergreen' ? EVERGREEN : LEAFY, mate = main === EVERGREEN ? LEAFY : EVERGREEN;
      shrubAt(main, x0, back, big);
      if (r() < (alone ? 0.8 : rich ? 0.5 : 0.3)) shrubAt(mate, x1, U(-0.35, -0.1), 0.75, false);
      else low(other, x1, U(-0.3, 0), 1.25);
      low(front, side * U(-0.1, 0.6) * half, U(0.4, 0.6));
      if (rich) low(poses[other] ? third : other, -side * U(0.35, 0.8) * half, U(0.35, 0.6), 0.95);
      break;
    }
    case 'grass':
      put(GRASS, x0, back, 1.3 * U(0.92, 1.05), 1.3 * U(0.9, 1.1), true);
      shrubAt(g(6) < 0.6 ? EVERGREEN : LEAFY, x1, U(-0.4, -0.2), 0.8, false);
      if (!north) put(BLOOM, side * U(-0.2, 0.5) * half, U(0.25, 0.45), 1.2, 0.66);
      if (rich || north) low(HOSTA, -side * U(0.2, 0.7) * half, U(0.45, 0.6));
      break;
    case 'bloom':
      if (north) { shrubAt(LEAFY, x0, back, 0.9); low(HOSTA, x1, 0.3); shrubAt(EVERGREEN, x1, back, 0.7, false); break; }
      put(BLOOM, x0, U(-0.1, 0.2), 1.35, 0.8, true);
      shrubAt(g(6) < 0.5 ? EVERGREEN : LEAFY, x1, back, 0.85, false);
      if (rich) put(GRASS, side * half * 0.8, back, 1.0, 1.1);
      low(HOSTA, -side * U(0.1, 0.6) * half, U(0.45, 0.6));
      break;
    default: { const never: never = lead; return never; }
  }
  if (!poses.some(Boolean)) return null;
  return { kind: S.set as Kind, x: b.x, y: 0, z: b.z, yaw, ...pack(poses), color: north && S.set === SETS[0] ? IVORY : S.color, paint: 1 };
}

const mixed = (p: Plant) => p.kind !== 'hedge' && isStrip(p) && !(p as Plant & { exact?: Copy[] }).exact;

const drawn = new WeakSet<object>();
let drawing: Layout | undefined;
export function drawBeds(L: Layout) { drawn.add(L); drawing = L; }

export function arrange(p: Plant, ground: Ground, out: Copy[], L = drawing) {
  const o = L && mixed(p) ? ownerOf(p) : undefined;
  if (!o || !L) { (border as Arrange)(p, ground, out, L); return; }
  if (!shown(p)) return;
  const w = o.of.get(p)!;
  const c = plan(p, o, w, L);
  if (c) { c.y = ground(c.x, c.z) - 0.02; out.push(c); }
}

export function plantsOf(c: Copy) {
  const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), out: { slot: number; x: number; z: number; r: number; h: number }[] = [];
  unpack(c).forEach((q, slot) => { if (q) out.push({ slot, x: c.x + q.x * cs + q.z * sn, z: c.z + q.z * cs - q.x * sn, r: REACH[slot][0] * q.w, h: REACH[slot][1] * q.h }); });
  return out;
}

export function bedShrub(p: Plant, L: object): Copy | null | undefined {
  if (!drawn.has(L) || !mixed(p) || !ownerOf(p)) return undefined;
  const out: Copy[] = [];
  arrange(p, () => p.y, out, L as Layout);
  const c = out[out.length - 1];
  if (!c || !isSet(c.kind)) return null;
  const s = plantsOf(c).filter((q) => q.slot <= LEAFY).sort((m, n) => n.r * n.h - m.r * m.h)[0];
  if (!s) return null;
  const kind = STANDS[c.kind][s.slot], [W, H] = SIZE[kind];
  return { ...c, kind, x: s.x, z: s.z, sx: (2 * s.r) / W, sy: s.h / H, sz: (2 * s.r) / W };
}
