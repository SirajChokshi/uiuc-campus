import type { XZ } from '../../../../core/data.ts';
import type { Item } from '../../props.ts';
import { Grid, Line, clamp, dedupe, dist, hashStr, segDist, segX } from '../../util.ts';
import { itemKey } from '../../place-seed.ts';
import { Kit, type V } from '../kit.ts';
import type { Sink } from '../types.ts';
import { ALU, BLACK, COMMS, COMMS2, DROP, Frame, GALV, GUY, LEAD, POLYMER, PRIMARY, SKY, TRIPLEX, YELLOW, add3, bow, cable, cast, dir2, groundShade, insulator, lead, mix3, norm3, pinInsulator, spin, stick, strung, sub3, timber, up3, yawZ } from './geom.ts';
import { seatsOf, type Seat } from './seatcode.ts';
import { lift, shortfall, type Clear, type Grounds, type House } from './site.ts';
import { isMinor } from './towers.ts';
import { yardAt, type Yard } from './yard.ts';

const TOP = 11.2, ARM = 10.55, PIN = 10.78, SEC = 8.5, COM = 6.6, COM2 = 6.25, OFF = 0.2;
const PHASES = [-1.08, 0.5, 1.08];

export type Style = 'arm' | 'armless' | 'single';

export interface Pole {
  it?: Item; id: string; x: number; y: number; z: number; links: Link[]; yaw: number;
    up: number; style: Style; comms: number; tone: number;
    side: number; run: number;
  dead: boolean; cans: number; canSide: number; riser: boolean; catv: boolean; guys: XZ[]; drops: Drop[]; seed: number;
}
export interface Link { a: Pole; b: Pole; len: number; sag: number }
export interface Drop { from: V; to: V; sag: number; wall: Frame;   house: string }

const CLEAR: Clear = { open: 5, walk: 5, drive: 5.2, road: 5.6, rail: 7.5, roof: 2.5 };
const SERVICE: Clear = { open: 2.9, walk: 3.6, drive: 4.2, road: 4.9, rail: 7.5, roof: 2.5 };
const xz = (p: Pole): XZ => [p.x, p.z];
const other = (l: Link, p: Pole) => (l.a === p ? l.b : l.a);
const keyOf = (p: Pole) => (p.it ? itemKey(p.it) : p.id);

export interface Distribution { poles: Pole[]; links: Link[] }
export const REACH = 28;

function lowest(p: { comms: number }) { return p.comms > 1 ? COM2 - 0.1 : p.comms ? COM - 0.1 : SEC - 0.2; }

export function planPoles(G: Grounds, yards: Yard[], used: Set<string>): Distribution {
  const p = G.p, M = p.M, F = M.F, poles: Pole[] = [], links: Link[] = [], grid = new Grid<Pole>(48), of = new Map<Item, Pole>();
  const add = (x: number, z: number, y: number, yaw: number, id: string, it?: Item) => {
    const q: Pole = { it, id, x, y, z, links: [], yaw, up: 0, style: 'arm', comms: 1, tone: 1, side: 1, run: 0, dead: false, cans: 0, canSide: 1, riser: false, catv: false, guys: [], drops: [], seed: hashStr(`${Math.round(x)},${Math.round(z)}/${M.input.seed}`) };
    poles.push(q); grid.add(q, x, z); if (it) of.set(it, q);
    return q;
  };
  const laid = new Grid<Link>(64);
  const connect = (a: Pole, b: Pole) => {
    if (a === b || a.links.some((l) => other(l, a) === b)) return;
    const len = Math.hypot(a.x - b.x, a.z - b.z), A = xz(a), B = xz(b);
    const x0 = Math.min(a.x, b.x), z0 = Math.min(a.z, b.z), x1 = Math.max(a.x, b.x), z1 = Math.max(a.z, b.z);
    if (len < 1 || (a.it?.inferred && laid.box(x0, z0, x1, z1).some((o) => o.a !== a && o.a !== b && o.b !== a && o.b !== b && segX(A, B, xz(o.a), xz(o.b))))) return;
    const l = { a, b, len, sag: clamp(len * 0.016, 0.1, 1.8) };
    laid.add(l, x0, z0, x1, z1); a.links.push(l); b.links.push(l); links.push(l);
  };

  for (const it of F.items) {
    if (it.kind !== 'utility_pole' || it.fixed) continue;
    p.take(it, 'drop');
    if (used.has(it.id) || (!it.src && used.has(`v${it.x},${it.z}`)) || yardAt(yards, it.x, it.z, 0.5) || p.claimed(it.x, it.z)) continue;
    let { x, z, y } = it;
    if (M.L.onRoad(x, z, 0.3) || G.inHouse(x, z, 0.3)) { [x, z] = G.settle([x, z], 0.2, 8, undefined, true); if (M.L.onRoad(x, z, 0.1)) continue; y = p.ground(x, z); }
    add(x, z, G.footing(x, z, y), it.yaw, it.id, it);
  }
  const clears = (a: XZ, b: XZ) => !G.crossed(a, b).length && !yardAt(yards, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  const between = (a: Pole, b: Pole) => grid.near((a.x + b.x) / 2, (a.z + b.z) / 2, dist(xz(a), xz(b)) / 2 + 5).some((o) => o !== a && o !== b && segDist(o.x, o.z, xz(a), xz(b)) < 5);
  for (const list of F.spans.values()) for (const s of list) {
    if (s.a.fixed || s.b.fixed) continue;
    p.took.span.add(s);
    const a = of.get(s.a), b = of.get(s.b);
    if (a && b && clears(xz(a), xz(b))) connect(a, b);
  }
  for (const l of M.input.props) {
    if (!isMinor(l)) continue;
    const pts = dedupe(l.points!, 2);
    if (pts.length < 2) continue;
    const c = new Line(pts), n = Math.max(1, Math.ceil(c.len / 55));
    let prev: Pole | undefined;
    const at = (k: number) => c.pt((c.len * k) / n);
    for (let k = 0; k <= n; k++) {
      const q = at(k);
      let pole = grid.near(q[0], q[1], 30).filter((o) => o !== prev && Math.hypot(o.x - q[0], o.z - q[1]) < 25).sort((u, v) => Math.hypot(u.x - q[0], u.z - q[1]) - Math.hypot(v.x - q[0], v.z - q[1]))[0];
      if (!pole && !yardAt(yards, q[0], q[1])) {
        const r = G.settle(q, 0.2, 9);
        if (G.ok(r[0], r[1], 0.2, true)) pole = add(r[0], r[1], G.footing(r[0], r[1]), 0, `${l.id}:${k}`);
      }
      if (!pole) continue;
      if (prev && dist(xz(prev), xz(pole)) < 130 && clears(xz(prev), xz(pole)) && !between(prev, pole)) connect(prev, pole);
      prev = pole;
    }
  }
  const ends = poles.filter((q) => q.links.length === 1 && q.it?.inferred);
  const pairs: [number, Pole, Pole][] = [];
  const ahead = (q: Pole) => dir2(xz(other(q.links[0], q)), xz(q));
  for (const a of ends) {
    const fa = ahead(a);
    for (const b of grid.near(a.x, a.z, 75)) {
      if (b === a || !b.it?.inferred || b.links.length !== 1 || !(a.x < b.x || (a.x === b.x && a.z < b.z))) continue;
      const d = dist(xz(a), xz(b));
      if (d > 75 || d < 10) continue;
      const u = dir2(xz(a), xz(b)), fb = ahead(b);
      if (fa[0] * u[0] + fa[1] * u[1] > 0.97 && -(fb[0] * u[0] + fb[1] * u[1]) > 0.97) pairs.push([d, a, b]);
    }
  }
  for (const [, a, b] of pairs.sort((u, v) => u[0] - v[0])) if (a.links.length === 1 && b.links.length === 1 && other(a.links[0], a) !== b && !between(a, b) && clears(xz(a), xz(b))) connect(a, b);

  const out: Pole[] = [];
  let run = 0;
  const walk = (root: Pole) => {
    run++;
    const R = p.rng(`run${keyOf(root)}`), roll = R();
    const style: Style = !root.it?.inferred || roll < 0.62 ? 'arm' : roll < 0.82 ? 'armless' : 'single';
    const comms = R() < 0.15 ? 0 : R() < 0.5 ? 1 : 2, side = R() < 0.5 ? 1 : -1, group: Pole[] = [];
    const stack: [Pole, Pole | null][] = [[root, null]];
    root.run = run;
    while (stack.length) {
      const [q, from] = stack.pop()!;
      group.push(q);
      Object.assign(q, { style, comms, side });
      const ds = q.links.map((l) => dir2(xz(q), xz(other(l, q))));
      let f: XZ = [-Math.sin(q.yaw), -Math.cos(q.yaw)];
      if (ds.length) {
        f = ds[0];
        let best = 1;
        for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) { const c = ds[i][0] * ds[j][0] + ds[i][1] * ds[j][1]; if (c < best) { best = c; f = dir2(ds[i], ds[j]); } }
        q.dead = ds.length !== 2 || best > -0.94;
      } else q.dead = true;
      if (from) { const d = dir2(xz(from), xz(q)); if (f[0] * d[0] + f[1] * d[1] < 0) f = [-f[0], -f[1]]; }
      q.yaw = yawZ(f[0], f[1]);
      for (const l of q.links) { const o = other(l, q); if (!o.run) { o.run = run; stack.push([o, q]); } }
    }
    return group;
  };
  const runs = [...poles.filter((q) => q.links.length < 2), ...poles];
  for (const r of runs) if (!r.run) {
    const g = walk(r);
    for (const q of g) equip(G, q);
    out.push(...g);
  }

  const broken = new Set<Link>();
  for (const l of links) {
    const need = G.under(xz(l.a), xz(l.b), CLEAR, 0.8, 6), lo = lowest(l.a), sag = l.sag * 1.05;
    const ya = l.a.y + lo + l.a.up, yb = l.b.y + lo + l.b.up;
    if (shortfall(need, ya, yb, sag).d <= 0) continue;
    const [na, nb] = lift(need, ya, yb, sag, false, false, 3 - l.a.up, 3 - l.b.up);
    if (shortfall(need, na, nb, sag).d > 0.05) { broken.add(l); continue; }
    l.a.up += na - ya; l.b.up += nb - yb;
  }
  for (const l of broken) for (const q of [l.a, l.b]) { q.links = q.links.filter((o) => o !== l); q.dead = true; q.guys = []; }
  const live = links.filter((l) => !broken.has(l));
  for (let k = 0; k < 2; k++) for (const l of live) { const d = l.a.up - l.b.up; if (d > 1.2) l.b.up = l.a.up - 1.2; else if (d < -1.2) l.a.up = l.b.up - 1.2; }
  const kept = out.filter((q) => q.links.length || !q.it?.inferred);
  services(G, kept);
  return { poles: kept, links: live };
}

function equip(G: Grounds, q: Pole) {
  const R = G.p.rng(`pole${keyOf(q)}`);
  q.tone = 0.78 + R() * 0.4;
  const heavy = () => G.housesNear(q.x, q.z, 35).some((h) => h.b.kind === 'residential' || h.b.kind === 'commercial');
  if ((q.it?.inferred && q.it.size) || (!q.it?.inferred && R() < 0.15)) {
    q.cans = q.style !== 'single' && R() < 0.6 && heavy() ? 3 : 1;
    const f = new Frame(q.x, q.y, q.z, q.yaw), [ax, az] = f.XZ(3, 0), [bx, bz] = f.XZ(-3, 0);
    q.canSide = G.inHouse(ax, az, 1.5) ? -1 : G.inHouse(bx, bz, 1.5) ? 1 : R() < 0.5 ? 1 : -1;
  }
  q.riser = q.links.length === 1 && R() < 0.45;
  if (q.riser) q.cans = 0;
  q.catv = q.comms > 0 && R() < 0.18;
  if (q.dead && q.links.length && !(q.riser && q.seed % 2)) {
    let sx = 0, sz = 0;
    for (const l of q.links) { const d = dir2(xz(q), xz(other(l, q))); sx += d[0]; sz += d[1]; }
    const m = Math.hypot(sx, sz);
    if (m > 0.25) {
      const gx = -sx / m, gz = -sz / m;
      for (const [k, a] of [[4.5, 0], [3.6, 0], [5.5, 0], [4.2, 0.25], [4.2, -0.25]]) {
        const c = Math.cos(a), s = Math.sin(a), dx = gx * c - gz * s, dz = gx * s + gz * c;
        const at: XZ = [q.x + dx * k, q.z + dz * k];
        const clear = [0.5, 0.75, 1].every((u) => { const x = q.x + dx * k * u, z = q.z + dz * k * u; return G.ok(x, z, 0.35) && !G.p.M.zones.has(x, z, 'parking'); });
        if (clear && !G.crossed(xz(q), at).length && !G.crowded(at[0], at[1], 1.5)) { q.guys.push(at); break; }
      }
    }
  }
}

function services(G: Grounds, poles: Pole[]) {
  const grid = new Grid<Pole>(32);
  for (const q of poles) grid.add(q, q.x, q.z);
  for (const h of G.all) {
    const B = h.box, reach = REACH + Math.max(B.maxX - B.minX, B.maxZ - B.minZ) / 2;
    if (h.size < 45 || h.size > 1000) continue;
    const near = grid.near((B.minX + B.maxX) / 2, (B.minZ + B.maxZ) / 2, reach).filter((q) => q.drops.length < 3 && q.x > B.minX - REACH && q.x < B.maxX + REACH && q.z > B.minZ - REACH && q.z < B.maxZ + REACH);
    if (!near.length) continue;
    const tries: [number, Pole, Seat][] = [];
    for (const s of seatsOf(h)) for (const q of near) {
      const L = Math.hypot(q.x - s.x, q.z - s.z), facing = ((q.x - s.x) * Math.sin(s.yaw) + (q.z - s.z) * Math.cos(s.yaw)) / L;
      if (L > 3 && L < REACH && facing > 0.25) tries.push([L + (1 - facing) * 6, q, s]);
    }
    for (const [, q, s] of tries.sort((a, b) => a[0] - b[0]).slice(0, 3)) {
      const d = dropTo(G, h, q, s.x, s.z, s.y, s.yaw);
      if (d) { q.drops.push(d); break; }
    }
  }
  const fed = new Set(poles.filter((q) => q.cans).map((q) => q.run));
  for (const q of poles) if (q.drops.length && !fed.has(q.run)) { q.cans = 1; q.riser = false; fed.add(q.run); }
  const unfed = G.p.M.input.unfed;
  if (unfed?.length) for (const q of poles) if (q.drops.length) q.drops = q.drops.filter((d) => !unfed.includes(d.house));
}

export function dropTo(G: Grounds, h: House, pole: Pole, x: number, z: number, y: number, yaw: number): Drop | null {
  const nx = Math.sin(yaw), nz = Math.cos(yaw), base = G.p.M.t.at(x + nx * 0.5, z + nz * 0.5), wall = new Frame(x, base, z, yaw), tip = wall.XZ(0.12, 0.2), len = dist(tip, xz(pole));
  const back: XZ = [tip[0] + ((pole.x - tip[0]) / len) * 0.6, tip[1] + ((pole.z - tip[1]) / len) * 0.6];
  if (G.crossed(xz(pole), tip, h).length || G.crossed(xz(pole), back).length) return null;
  const from = slotAt(pole, [lowOff(pole), SEC]), sag = clamp(len * 0.022, 0.08, 0.5);
  if (shortfall(G.under(xz(pole), tip, SERVICE, 0, 4, 0.92), from[1], y, sag).d > 0) return null;
  return { from, to: [tip[0], y, tip[1]], sag, wall, house: h.b.id };
}


const phasesOf = (q: Pole): XZ[] => (q.style === 'arm' ? PHASES.map((x) => [x * q.side, PIN]) : q.style === 'armless' ? [[0, TOP + 0.28], [0.5, ARM - 0.1], [-0.5, ARM - 0.55]] : [[0, TOP + 0.28]]);
const lowOff = (q: Pole) => -q.canSide * 0.24;

function slotAt(q: Pole, s: XZ): V { const f = new Frame(q.x, q.y + q.up, q.z, q.yaw); return f.P(s[0], s[1], OFF); }
function hookAt(q: Pole, r: Pole, s: XZ): [V, V] {
  const w = slotAt(q, s);
  if (!q.dead || q.style !== 'arm') return [w, w];
  const d = dir2(xz(q), xz(r)), f = new Frame(q.x, q.y + q.up, q.z, q.yaw), a = f.P(s[0], ARM, d[0] * f.s + d[1] * f.c >= -0.01 ? OFF + 0.04 : -OFF - 0.04);
  return [a, [a[0] + d[0] * 0.55, a[1], a[2] + d[1] * 0.55]];
}

export function filePoles(G: Grounds, d: Distribution) {
  const p = G.p;
  for (const q of d.poles) {
    p.post(q.x, q.y - 0.3, q.z, 0.17, 6, 'utility_pole');
    p.add(q.x, q.z, (o) => { if (!G.gone(q.it)) drawPole(o, q, G); });
    for (const d of q.drops) p.add(d.to[0], d.to[2], (o) => { if (!o.lod && !G.gone(q.it)) drawService(o, d); });
  }
  for (const l of d.links) p.add((l.a.x + l.b.x) / 2, (l.a.z + l.b.z) / 2, (o) => { if (!G.gone(l.a.it) && !G.gone(l.b.it)) drawLink(o, l); });
}

function drawLink(o: Sink, l: Link) {
  const n = o.lod ? 3 : clamp(Math.round(l.len / 7), 4, 9);
  const end = (q: Pole, r: Pole, s: XZ): V => hookAt(q, r, s)[1];
  const S = phasesOf(l.a);
  S.forEach((s, i) => { if (i === 0 || !o.lod) strung(o, end(l.a, l.b, s), end(l.b, l.a, s), l.sag * 0.85, PRIMARY, n); });
  if (!o.lod) strung(o, slotAt(l.a, [lowOff(l.a), SEC]), slotAt(l.b, [lowOff(l.b), SEC]), l.sag, TRIPLEX, n);
  for (let i = 0; i < (o.lod ? Math.min(1, l.a.comms) : l.a.comms); i++)
    strung(o, slotAt(l.a, [0.25, i ? COM2 : COM]), slotAt(l.b, [0.25, i ? COM2 : COM]), l.sag * 1.05, i ? COMMS2 : COMMS, n);
}

const wood = (k: Kit, kk = 1) => k.paint('polewood', 0xffffff, kk, 0.25);
const galv = (k: Kit, kk = 1) => k.paint('steel', GALV, kk, 0.3);

function stamp(k: Kit, s: Kit, x: number, y: number, z: number, yaw: number, kk: number) {
  const i = k.col.length, e = i + s.col.length; k.u0 = (kk * 31) % 5; k.v0 = (kk * 57) % 7;
  k.stamp(s, x, y, z, yaw, 1, 1); k.u0 = k.v0 = 0;
  for (let j = i; j < e; j += 4) if (s.col[j - i + 3] >> 3 === (s.col[3] >> 3)) for (let c = 0; c < 3; c++) k.col[j + c] = Math.min(255, k.col[j + c] * kk);
}

function topGear(k: Kit, style: Style, side: number, dead: boolean, lv: number) {
  wood(k, 0.75);
  if (lv) {
    k.cyl(0, -3.5, 0, 0.18, 0.168, 3.1, 14, false);
    const i = k.n; wood(k); k.cyl(0, -0.4, 0, 0.168, 0.162, 0.9, 14, false);
    for (let j = i; j < k.n; j += 2) for (let c = 0; c < 3; c++) k.col[j * 4 + c] *= 0.7;
  } else k.cyl(0, -3.5, 0, 0.18, 0.17, 3.7, 4, false);
  wood(k);
  k.cyl(0, lv ? 0.5 : 0.2, 0, 0.162, 0.115, TOP - (lv ? 0.5 : 0.2), lv ? 14 : 4, false);
  if (lv) k.paint('steel', 0x8d8f90, 1, 0.3).cyl(0, TOP - 0.03, 0, 0.125, 0.02, 0.09, 10, false);
  if (style === 'arm') {
    wood(k, 1.08);
    for (const z of dead ? [OFF, -OFF] : [OFF]) {
      if (lv) { wood(k, 1.15); timber(k, [-1.22, ARM, z], [1.22, ARM, z], 0.1, 0.12); }
      else stick(k, [-1.22, ARM, z], [1.22, ARM, z], 0.14);
      if (lv) { galv(k, 0.9); for (const s of [-1, 1]) k.strut([s * 0.06, ARM - 0.65, z * 0.85], [s * 0.6, ARM - 0.04, z], 0.012, 0.04); }
    }
    if (lv && !dead) for (const x of PHASES) pinInsulator(k, [x * side, ARM + 0.03, OFF], 2, SKY);
  } else {
    if (!lv) return;
    pinInsulator(k, [0, TOP + 0.06, OFF * 0.5], 2, SKY);
    galv(k).box(0, TOP - 0.5, 0.14, 0.06, 0.58, 0.03);
    if (style === 'armless') for (const [x, y] of [[0.5, ARM - 0.1], [-0.5, ARM - 0.55]]) { galv(k).tube([x * 0.2, y - 0.2, OFF * 0.3], [x * 0.45, y - 0.15, OFF * 0.5], 0.03, 4); insulator(k, [x * 0.4, y - 0.15, OFF * 0.5], [x, y, OFF], 0.06, 1, SKY); }
  }
}

const CAN_Y = 8.25, CAN_X = 0.52;
function can(k: Kit, x: number, z: number, ax: number, az: number) {
  galv(k, 0.8);
  for (const y of [CAN_Y + 0.2, CAN_Y + 0.75]) k.strut([ax * 0.1, y, az * 0.1], [x, y, z], 0.08, 0.1);
  const i0 = k.n;
  k.paint('painted', 0x9ea4a8, 1, 0.15);
  spin(k, [x, CAN_Y, z], [x, CAN_Y + 1, z], [[0, 0], [0.25, 0], [0.28, 0.04], [0.28, 0.9], [0.3, 0.9], [0.3, 0.95], [0.18, 1.02], [0, 1.04]], 14);
  groundShade(k, i0, CAN_Y, 0.6, 0.75);
  k.paint('painted', 0x8e959a, 1, 0.15);
  k.cyl(x, CAN_Y + 0.84, z, 0.29, 0.29, 0.04, 14, false);
  for (const a of [-1.2, 1.2]) { const c = ax * Math.cos(a) - az * Math.sin(a), s = ax * Math.sin(a) + az * Math.cos(a); k.strut([x + c * 0.27, CAN_Y + 0.72, z + s * 0.27], [x + c * 0.34, CAN_Y + 0.72, z + s * 0.34], 0.03, 0.08); }
  insulator(k, [x, CAN_Y + 1.0, z], [x, CAN_Y + 1.36, z], 0.055, 2, SKY);
  k.paint('matte', 0xd8d8d0).tube([x + az * 0.26, CAN_Y + 0.68, z - ax * 0.26], [x + az * 0.36, CAN_Y + 0.7, z - ax * 0.36], 0.035, 5);
}
const cansOf = (q: Pole): [number, number, number, number][] => {
  const s = q.canSide, base = s > 0 ? 0 : Math.PI;
  return (q.cans === 3 ? [-1.25, 0, 1.25] : [0]).map((a) => { const ax = Math.cos(base + a), az = Math.sin(base + a), r = CAN_X + (q.cans === 3 ? 0.2 : 0); return [ax * r, az * r, ax, az]; });
};

const CUT_Y = 9.95;
const CUT_TOP = [CUT_Y + 0.32, 0.69], CUT_BOT = [CUT_Y - 0.22, 0.54];
function cutout(k: Kit) {
  const x = 0, z = 0.17;
  const T: V = [x, CUT_Y + 0.3, z + 0.42], B: V = [x, CUT_Y - 0.22, z + 0.25], M: V = [x, CUT_Y + 0.03, z + 0.3];
  galv(k, 0.9).strut([x, CUT_Y + 0.03, z - 0.02], M, 0.04, 0.02);
  k.strut([x, CUT_Y - 0.15, z + 0.3], [x, B[1], B[2] + 0.08], 0.03, 0.02); k.strut([x, CUT_Y + 0.22, z + 0.4], [x, T[1], T[2] + 0.06], 0.03, 0.02);
  insulator(k, [x, CUT_Y - 0.15, z + 0.3], [x, CUT_Y + 0.22, z + 0.4], 0.045, 2, POLYMER);
  k.paint('matte', 0x9a8f80, 1, 0.2).tube([x, B[1] - 0.05, B[2] + 0.13], [x, T[1], T[2] + 0.13], 0.02, 5);
  galv(k, 1.1); k.box(x, T[1] - 0.03, T[2] + 0.06, 0.05, 0.06, 0.16, true); k.box(x, B[1] - 0.03, B[2] + 0.08, 0.05, 0.05, 0.14, true);
}

function drawPole(o: Sink, q: Pole, G: Grounds) {
  const lv = o.lod ? 0 : 1, y0 = q.y + q.up, f = new Frame(q.x, y0, q.z, q.yaw), k = o.big, P = (x: number, y: number, z: number) => f.P(x, y, z);
  stamp(k, cast(k.t, `pole${q.style}${q.side}${+q.dead}${lv}`, (s) => topGear(s, q.style, q.side, q.dead, lv)), q.x, y0, q.z, q.yaw, q.tone);
  if (!lv) return;
  const m = f.on(o.mid), S = phasesOf(q);
  galv(m, 0.9);
  const lx = lowOff(q);
  m.box(lx * 0.6, SEC - 0.03, 0.08, 0.16, 0.06, 0.3, true);
  m.paint('matte', 0xd9d6cf).cyl(lx, SEC - 0.06, OFF, 0.04, 0.04, 0.12, 6);
  galv(m, 0.85); for (let i = 0; i < q.comms; i++) m.box(0.18, (i ? COM2 : COM) - 0.04, OFF, 0.12, 0.08, 0.22, true);

  const hooked = q.dead && q.style === 'arm';
  if (hooked) for (const s of S) {
    const e = q.links.map((l) => { const [a, b] = hookAt(q, other(l, q), s); insulator(m, a, b, 0.04, o.quality === 'low' ? 1 : 2, POLYMER); return b; });
    for (let i = 1; i < e.length; i++) cable(o, bow(e[0], up3(mix3(e[0], e[i], 0.5), -0.9), e[i]), PRIMARY);
  }
  const cans = q.cans ? cansOf(q) : [];
  if (cans.length) m.stamp( cast(m.t, `can${q.cans}${q.canSide}`, (s) => cans.forEach(([x, z, ax, az]) => can(s, x, z, ax, az))), q.x, y0, q.z, q.yaw);
  const cuts: number[] = q.riser ? S.map((s, i) => (S.length === 1 ? 0.6 : (i - 1) * 0.9)) : cans.map((_, i) => (cans.length === 3 ? (i - 1) * 0.9 : S[S.length - 1][0] || 0.6));
  if (cuts.length) {
    const cutX = cuts.map((x) => (Math.abs(x) < 0.3 ? x + 0.45 : x));
    galv(m).box((Math.min(0, ...cutX) + Math.max(0, ...cutX)) / 2, CUT_Y, 0.17, Math.max(0, ...cutX) - Math.min(0, ...cutX) + 0.25, 0.07, 0.07, true);
    cutX.forEach((x, i) => {
      const c0 = P(x, 0, 0), T = P(x, CUT_TOP[0], CUT_TOP[1]), B = P(x, CUT_BOT[0], CUT_BOT[1]);
      m.stamp(cast(m.t, 'cutout', cutout), c0[0], c0[1], c0[2], q.yaw);
      const ph = S[Math.min(S.length - 1, q.riser || cans.length === 3 ? i : S.length - 1)], s = q.links.length ? hookAt(q, other(q.links[0], q), ph)[1] : slotAt(q, ph);
      cable(o, bow(s, add3(mix3(s, T, 0.5), [f.s * 0.35, 0.1, f.c * 0.35]), T), PRIMARY);
      if (q.riser) cable(o, bow(B, P((x < 0 ? -1 : 1) * 1.1, CUT_Y - 1.2, 0.3), P((i - (cutX.length - 1) / 2) * 0.12, RISER_TOP, -0.42)), LEAD);
      else { const c = cans[i]; lead(o, B, P(c[0], CAN_Y + 1.36, c[1]), 0.12, { ...LEAD, r: 0.008 }); }
      if (!i) insulator(m, P(x + 0.2, CUT_Y - 0.12, 0.24), P(x + 0.2, CUT_Y + 0.25, 0.24), 0.035, 1, POLYMER);
    });
  }
  for (const c of cans) cable(o, bow(P(c[0] + c[3] * 0.36, CAN_Y + 0.7, c[1] - c[2] * 0.36), P(c[0], CAN_Y - 0.2, c[1] + 0.5), P(lx, SEC, OFF)), LEAD);
  if (q.riser) {
    m.stamp(cast(m.t, 'riser', riser), q.x, y0, q.z, q.yaw);
    for (const x of [-0.12, 0, 0.12]) insulator(m, P(x, RISER_TOP - 0.4, -0.42), P(x, RISER_TOP, -0.42), 0.04, 1, POLYMER);
  }
  if (q.catv && q.links[0]?.len > 12) {
    const a = slotAt(q, [0.25, COM]), b = slotAt(other(q.links[0], q), [0.25, COM]), u = 5 / q.links[0].len, c = mix3(a, b, u);
    c[1] -= q.links[0].sag * 1.05 * 4 * u * (1 - u);
    m.frame(c[0], c[1], c[2], yawZ(b[0] - a[0], b[2] - a[2])).paint('painted', 0x8d9092, 1, 0.1).bevel(0, -0.3, 0, 0.2, 0.22, 0.6, 0.02);
    f.on(m).paint('painted', 0x7f8384, 1, 0.1).bevel(-0.28, COM - 0.9, -0.1, 0.28, 0.5, 0.35, 0.02);
    m.paint('matte', BLACK).tube(P(-0.28, COM - 0.4, -0.1), P(0.25, COM, OFF), 0.012, 3);
  }
  for (const g of q.guys) {
    const gy = G.footing(g[0], g[1]), B = [g[0], gy + 0.15, g[1]], A = [q.x, y0 + ARM - 0.9, q.z], d = norm3(sub3(A, B));
    cable(o, [A, B], GUY);
    if (q.comms) cable(o, [[q.x, y0 + COM + 0.1, q.z], add3(B, d, 0.1)], GUY);
    const gp = mix3(A, B, 0.22); m.paint('matte', 0xa99a6a, 1, 0.1).tube(gp, add3(gp, d, -1.2), 0.022, 5);
    m.paint('matte', YELLOW, 1, 0.35).tube(add3(B, d, 0.2), add3(B, d, 2.5), 0.032, 8);
    galv(m, 0.7).tube([g[0], gy - 0.3, g[1]], add3(B, d, 0.3), 0.02, 5);
  }
  if (o.near) {
    const n = f.on(o.fine(q.x, q.z));
    n.stamp(cast(n.t, `fine${q.style}${q.side}${+q.dead}`, (s) => closeUp(s, q.style, q.side, q.dead)), q.x, y0, q.z, q.yaw);
  }
}

const RISER_TOP = 8.6;
function riser(k: Kit) {
  k.paint('matte', 0x6f7478, 1, 0.4).tube([0, -3.4, -0.2], [0, 3, -0.19], 0.075, 8);
  k.paint('matte', 0x55595c, 1, 0.3).tube([0, 3, -0.19], [0, 5, -0.18], 0.06, 8);
  for (const x of [-0.06, 0, 0.06]) k.paint('matte', BLACK).pipe([[x * 0.5, 5, -0.18], [x, 7.5, -0.2], [x * 2, RISER_TOP - 0.4, -0.42]], 0.022, 4);
  galv(k); for (const y of [0.8, 2.4, 4.5, 6.5]) k.box(0, y, -0.2, 0.22, 0.04, 0.14, true);
  k.box(0, RISER_TOP - 0.48, -0.3, 0.4, 0.08, 0.35, true);
}

function closeUp(k: Kit, style: Style, side: number, dead: boolean) {
  if (style === 'arm') {
    galv(k, 0.85);
    for (const z of dead ? [OFF, -OFF] : [OFF]) { k.box(0, ARM - 0.04, z + Math.sign(z) * 0.05, 0.08, 0.08, 0.012, true); for (const x of PHASES) k.box(x * side, ARM - 0.09, z, 0.03, 0.04, 0.03, true); }
    if (!dead) for (const x of PHASES) k.paint('steel', ALU, 0.8).tube([x * side, PIN - 0.01, OFF - 0.12], [x * side, PIN - 0.01, OFF + 0.12], 0.016, 5);
  }
  const r = 0.159; k.paint('steel', ALU, 1, 0.2).box(0.0, 1.7, r, 0.06, 0.22, 0.01);
  k.paint('matte', 0x202020); for (let i = 0; i < 4; i++) k.box(0, 1.73 + i * 0.045, r + 0.006, 0.03, 0.025, 0.004);
  k.paint('matte', YELLOW, 1, 0.4).box(0, 2.05, r - 0.004, 0.07, 0.26, 0.01);
  k.paint('matte', 0x5d5a55, 1, 0.4).box(-0.02, -0.3, -0.16, 0.03, 3.6, 0.03);
  k.paint('matte', 0x8a5a3c, 0.8, 0.4).tube([-0.02, 3.3, -0.16], [-0.02, ARM - 0.7, -0.125], 0.008, 3);
}

function drawService(o: Sink, d: Drop) {
  strung(o, d.from, d.to, d.sag, DROP, 6);
  const n = d.wall.on(o.mid), h = d.to[1] - d.wall.y;
  galv(n, 0.9);
  n.rod(0.12, h, 0, 0.12, h, 0.2, 0.015, 4);
  n.rod(0, 1.7, 0.05, 0, h + 0.22, 0.05, 0.028, 6);
  for (const y of [2.4, h - 0.5]) n.box(0, y, 0.04, 0.14, 0.03, 0.08);
  n.paint('steel', 0x9a9c9e, 1, 0.2);
  const a = n.P(0, h + 0.2, 0.08);
  spin(n, a, n.P(0, h + 0.5, 0.14), [[0.035, 0], [0.07, 0.04], [0.075, 0.09], [0.04, 0.15], [0, 0.17]], 8);
  cable(o, bow(d.to, n.P(0.08, h - 0.6, 0.24), n.P(0, h + 0.22, 0.12), 6), { ...DROP, r: 0.011, reach: 90 });
  n.paint('painted', 0x9a9da0, 1, 0.15).box(0, 1.25, 0.07, 0.28, 0.44, 0.14, true);
  n.paint('glass'); spin(n, n.P(0, 1.5, 0.14), n.P(0, 1.5, 0.26), [[0.09, 0], [0.09, 0.1], [0.07, 0.12], [0, 0.12]], 10);
  galv(n, 0.8).rod(0, -0.1, 0.06, 0, 1.25, 0.06, 0.03, 4);
}
