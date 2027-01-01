import { yawFromDir } from '../../../core/geo.ts';
import { dims, familyOf, type Trim } from '../arch.ts';
import { isCirculation, type Kind, type Use } from '../kinds.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { fillFrame } from '../sc-fill/held.ts';
import { isDwelling } from '../trim-rules.ts';
import { cutOf, leavesAt, onWall } from './doors-leaves.ts';
import { frontOf } from './doors-front.ts';
import { tidiedOf } from './doors-plan.ts';

export type DoorStyle = 'wood' | 'panel' | 'steel' | 'kitchen' | 'glazed' | 'clinic';
interface Place { use: Use; old: boolean; seed: number; styles: Map<Door, DoorStyle> }
const places = new WeakMap<Plan, Place>();

export function placeDoors(p: Plan, use: Use, b: Parameters<typeof familyOf>[0] & { id?: string }) {
  const seed = [...(b.id ?? '')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
  places.set(p, { use, old: (p.family ?? familyOf(b)) === 'historic', seed, styles: new Map() });
}

const WORKS = new Set<Kind>(['stairs', 'mechanical', 'storage', 'workshop', 'garage', 'stands', 'gym', 'locker']);
const GLAZED = new Set<Kind>(['meeting', 'open_office', 'computer_lab', 'shop', 'cafe', 'salon', 'bank', 'fitness']);
const LITE = new Set<Kind>(['classroom', 'lab', 'computer_lab', 'meeting']);
const PRIVATE = new Set<Kind>(['restroom', 'bathroom', 'locker']);

function owner(p: Plan, d: Door): PRoom {
  const A = p.rooms[d.a], B = p.rooms[d.b] ?? A;
  if (isCirculation(A.kind) !== isCirculation(B.kind)) return isCirculation(A.kind) ? B : A;
  for (const r of [A, B]) if (PRIVATE.has(r.kind) || r.kind === 'kitchen_pro' || r.kind === 'stairs') return r;
  return A.area <= B.area ? A : B;
}

export function styleFor(p: Plan, r: PRoom, use: Use, old: boolean): DoorStyle {
  const k = r.kind, text = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
  if (/holding cell|\bcell\b|booking|sally port|evidence|vault|jail/.test(text)) return 'steel';
  if (isDwelling(r, p.host) || (use === 'house' && !r.src.tenant && k !== 'garage')) return 'panel';
  if (k === 'kitchen_pro') return 'kitchen';
  if (WORKS.has(k)) return 'steel';
  if (use === 'industrial' || use === 'parking' || /warehouse|auto_shop|utility/.test(p.host)) return 'steel';
  if (k === 'clinic' || (use === 'medical' && !old && !GLAZED.has(k))) return 'clinic';
  if (!old && GLAZED.has(k)) return 'glazed';
  if (!old && (k === 'laundry' || k === 'mailroom' || (k === 'restroom' && (use === 'gym' || use === 'arena' || use === 'stadium')))) return 'steel';
  return 'wood';
}

function styleOf(p: Plan, d: Door): DoorStyle | undefined {
  const at = places.get(p);
  if (!at) return undefined;
  let s = at.styles.get(d);
  if (!s) at.styles.set(d, (s = styleFor(p, owner(p, d), at.use, at.old)));
  return s;
}

const FRAME: Partial<Record<DoorStyle, number>> = { panel: 0xece8e0, steel: 0x5d6368, kitchen: 0x9a9ea2, glazed: 0x2e3134, clinic: 0x8d9296 };
export function frameOf(p: Plan, d: Door | undefined, usual: number) {
  const own = fillFrame(p, d);
  if (own !== undefined) return own;
  const front = frontOf(p, d);
  if (front && front.kind !== 'glass') return front.frame;
  const s = d && d.kind === 'door' && p.rooms[d.a].look?.frame === undefined && p.rooms[d.b]?.look?.frame === undefined ? styleOf(p, d) : undefined;
  return (s && FRAME[s]) ?? usual;
}

const STEEL = [0x7c858c, 0x8a8478, 0x5f6f7d], CLINIC = [0xc9b79c, 0xb9c4c4, 0xd2c8b8];

function leaf(M: Mesher, s: DoorStyle, w: number, h: number, wood: number, seed: number, lite: boolean, faces: number[], low: boolean) {
  const T = 0.045, y0 = 0.01;
  const patch = (m: Mat, c: number, x: number, y: number, pw: number, ph: number, lift = 0.004) => {
    for (const f of faces) M.quad(m, c, [x - (f * pw) / 2, y, f * (T / 2 + lift)], [f * pw, 0, 0], [0, ph, 0]);
  };
  const slab = (m: Mat, c: number) => M.box(m, c, 0, y0, 0, w, h, T, 'b');
  const lever = (c = 0xb8b8b8, y = 1.0, lh = 0.03) => M.box('metal', c, -w / 2 + 0.12, y, 0, lh > 0.1 ? 0.03 : 0.13, lh, 0.13);
  const pane = (x: number, y: number, pw: number, ph: number) => { patch('metal', 0x8c9094, x, y - 0.03, pw + 0.06, ph + 0.06); patch('gloss', 0x2a3238, x, y, pw, ph, 0.008); };
  switch (s) {
    case 'wood':
      slab('wood', wood); lever();
      if (lite) pane(-w * 0.2, 1.2, 0.18, 0.7);
      break;
    case 'panel': {
      const c = 0xe9e5dc, pw = w - 0.3;
      slab('paint', c); lever(0xa89878);
      if (!low) for (const [y, ph] of [[0.2, 0.75], [1.15, h - 1.32]]) { patch('paint', shade(c, 0.86), 0, y, pw, ph); patch('paint', c, 0, y + 0.03, pw - 0.06, ph - 0.06, 0.008); }
      break;
    }
    case 'steel':
      slab('paint', STEEL[seed % 3]); lever();
      patch('metal', 0x9a9ea2, 0, 0.03, w - 0.06, 0.25);
      if (lite) pane(-w * 0.2, 1.3, 0.16, 0.6);
      break;
    case 'kitchen':
      slab('metal', 0xa9adb0);
      patch('metal', 0x7d8185, 0, 0.05, w - 0.08, 0.85); patch('metal', 0x8d9195, -w / 2 + 0.14, 1.0, 0.12, 0.4);
      pane(0, 1.45, 0.36, 0.4);
      break;
    case 'glazed':
      slab('metal', 0x3a3d40); lever(0xc0c0c0, 0.85, 0.4);
      patch('gloss', 0x56646c, 0.04, 0.25, w - 0.3, h - 0.38);
      break;
    case 'clinic':
      slab('paint', CLINIC[seed % 3]); lever();
      patch('metal', 0xa4a8ac, 0, 0.03, w - 0.06, 0.4);
      if (lite) pane(-w * 0.2, 1.2, 0.16, 0.7);
      break;
    default: { const never: never = s; return never; }
  }
}

function liftDoors(M: Mesher, d: Door) {
  const c = cutOf(d);
  if (!c) return;
  const cw = c.t1 - c.t0, mid = (c.t0 + c.t1) / 2, h = c.y1 - 0.06;
  for (const x of [c.t0 + 0.1, c.t1 - 0.1]) M.box('metal', 0xaeb2b6, x, 0, 0, 0.08, h, 0.2, 'tb');
  M.box('metal', 0xaeb2b6, mid, h - 0.1, 0, cw - 0.12, 0.1, 0.2, 't');
  M.box('metal', 0x8a8e92, mid, 0, 0, cw - 0.12, 0.01, 0.2, 'b');
}

export function drawLeaves(M: Mesher, trim: Trim | undefined, p: Plan, d: Door, col: number, glazed: (r: PRoom) => boolean): boolean {
  const leaves = leavesAt(p, d);
  if (!leaves) return false;
  if (p.rooms[d.a].kind === 'elevator' || p.rooms[d.b]?.kind === 'elevator') { liftDoors(M, d); return true; }
  const w = d.wall, R = p.rooms[d.a], yaw = Math.atan2(-w.dz, w.dx), at = places.get(p), s = styleOf(p, d) ?? 'wood';
  const r = owner(p, d), lite = LITE.has(r.kind) || r.kind === 'stairs' || glazed(R);
  const wood = R.kind === 'mechanical' || R.kind === 'storage' ? [0x8a6040, 0xa07c58, 0x6e4c34][(at?.seed ?? 0) % 3] : col;
  for (const l of leaves) {
    const [x, z] = onWall(w, l.x, l.z), fit = trim && (s === 'wood' || s === 'panel' || trim.asked('door_leaf', R)) ? trim.leaf(R, lite, l.len, l.h) : null;
    if (fit && dims(fit)[2] < 0.3) { trim!.put(fit, R.i, x, 0.01, z, yaw + l.turn); continue; }
    M.place(x, 0, z, yaw + l.turn);
    leaf(M, s, l.len, l.h, wood, at?.seed ?? 0, lite, [1, -1], !trim);
  }
  M.place(w.a[0], 0, w.a[1], yaw);
  return true;
}

export function drawShut(st: Stage) {
  const { plan: p, M } = st, at = places.get(p), list = tidiedOf(p)?.shut;
  if (!at || !list) return;
  for (const q of list) {
    const yaw = yawFromDir(q.n[0], q.n[1]), h = Math.min(q.h, p.rooms[q.room].h - 0.2);
    M.place(q.at[0], 0, q.at[1], yaw);
    if (q.behind.kind === 'elevator') {
      const w = Math.min(q.w, 1.5);
      M.box('metal', 0x7a7c80, 0, 0, -0.02, w, h + 0.08, 0.04, 'b');
      for (const k of [-1, 1]) M.box('metal', 0xb8bcc0, (k * w) / 4.6, 0, -0.045, w / 2.4, h, 0.02, 'b');
      continue;
    }
    const s = styleFor(p, q.behind, at.use, at.old), n = q.w > 1.5 ? 2 : 1, lw = q.w / n;
    M.box('paint', FRAME[s] ?? 0x5e5044, 0, 0, -0.015, q.w + 0.12, h + 0.07, 0.03, 'b');
    for (let i = 0; i < n; i++) {
      const off = -q.w / 2 + (i + 0.5) * lw;
      M.place(q.at[0] + Math.cos(yaw) * off + Math.sin(yaw) * -0.05, 0, q.at[1] - Math.sin(yaw) * off + Math.cos(yaw) * -0.05, yaw);
      leaf(M, s, lw, h, 0x8a6040, at.seed, q.behind.kind === 'stairs', [-1], st.low);
    }
  }
  M.place();
}
