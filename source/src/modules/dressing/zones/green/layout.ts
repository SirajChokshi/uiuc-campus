import type { XZ } from '../../../../core/data.ts';
import { solid, type Kit, type Surf, type V3 } from '../../kit.ts';
import type { Collider } from '../../site.ts';
import { plainCurbAt } from '../../../world/sites-biz-curbs.ts';
import { planterCurbAt } from '../../../world/planters.ts';
import { Frame, yawTo, type Planner } from './place.ts';
import { DARKPOT, bed, bench, drum, railing, type BedStyle } from './pieces.ts';
import { COOL, MIXED, PAIR, WARM, arborvitae, bush } from './plants.ts';
import { bar, bistro, boards, bollard, fireTable, mast, pergola, picnic, racks, screen } from './furniture.ts';
import { arcBed, arcPath, ellPad, marker, pad, roundPlaza, sculpture } from './civic.ts';
import { banner } from './poles.ts';
import { IRON, PRECAST, SOIL, STONE, WOOD, chain, flat, lights } from './shape.ts';
import { frontInstalled } from '../../../signage/kit/front-sites.ts';

const N = 0, W = Math.PI / 2, S = Math.PI, E = -Math.PI / 2;
const LIFT = 0.05;
const SLAT = solid(0x3c4a44, { rough: 0.5, metal: 0.3 });
type Part = [number, number, number];

const on = (p: Planner, x: number, z: number) => p.s.ground(x, z) + LIFT;

function seat(p: Planner, x: number, z: number, yaw: number, slats?: Surf) {
  return p.put('bench', x, z, yaw, { hw: 0.9, hd: 0.3, y: on(p, x, z), solid: 0.6 }, (k) => bench(k, slats));
}
function pot(p: Planner, x: number, z: number, blooms = WARM, r = 0.5, o: { curb?: boolean; dark?: boolean; reach?: number } = {}) {
  const h = 0.3 + r * 0.6;
  return p.put('planter', x, z, 0, { r: r * 0.9, curb: o.curb, solid: [{ w: r * 2, h, round: true }], reach: o.reach ?? 1 }, (k) => drum(k, r, h, blooms, o.dark ? DARKPOT : undefined));
}
function raised(p: Planner, x: number, z: number, yaw: number, w: number, d = 1, style: BedStyle = 'brick', blooms = MIXED, h = 0.55) {
  return p.put('bed', x, z, yaw, { hw: w / 2, hd: d / 2, solid: (f) => stepped(f, w, d, h), clear: { road: 0.1 } }, (k, f) => bays(k, f, w, 5, (l) => bed(k, l, d, h, blooms, style)));
}
function bays(k: Kit, f: Frame, len: number, most: number, draw: (w: number, i: number) => void) {
  const rise = Math.abs(f.gy(len / 2, 0) - f.gy(-len / 2, 0)), n = rise < 0.12 ? 1 : Math.max(2, Math.ceil(len / most)), w = len / n;
  for (let i = 0; i < n; i++) { const u = -len / 2 + (i + 0.5) * w; k.at(u, f.gy(u, 0), 0, 0, () => draw(w, i)); }
}
function stepped(f: Frame, len: number, d: number, h: number): Collider[] {
  const n = Math.max(1, Math.ceil(len / 3)), w = len / n;
  return Array.from({ length: n }, (_, i) => { const x = -len / 2 + (i + 0.5) * w; return { x, y: f.gy(x, 0) - 0.2, w, d, h: h + 0.2 }; });
}
function fence(p: Planner, a: XZ, b: XZ, h = 1, curb = false) {
  return p.along('railing', a, b, { solid: (f, len) => stepped(f, len, 0.3, h), curb }, (k, len, f) => bays(k, f, len, 3.8, (w) => railing(k, [-w / 2, 0], [w / 2, 0], { h })));
}
function table(p: Planner, x: number, z: number, shade?: number, frame?: number) {
  if (p.low && frame !== undefined) return null;
  return p.put('table', x, z, 0, { r: 0.75, y: on(p, x, z), solid: [{ w: 1.2, h: 0.8, round: true }] }, (k) => bistro(k, { shade, frame, chairs: 3 }));
}
function eat(p: Planner, x: number, z: number, yaw = 0) {
  return p.put('picnic', x, z, yaw, { hw: 0.95, hd: 0.75, y: on(p, x, z), solid: 0.8 }, (k) => picnic(k));
}
function floor(p: Planner, x0: number, z0: number, x1: number, z1: number, surf?: Surf, lift = 0.06, border = 0.3) {
  p.free('paving', (x0 + x1) / 2, (z0 + z1) / 2, 0, (k, f) => pad(k, f, x1 - x0, z1 - z0, lift, surf, border), { footing: 'flat' });
}
function corral(p: Planner, x: number, z: number, yaw: number, n = 5) {
  const w = n * 0.9;
  return p.put('bikes', x, z, yaw, { hw: w / 2, hd: 0.8, solid: 0.8 }, (k, f) => { pad(k, f, w + 0.4, 2.2, 0.05, STONE, 0.15); racks(k, n); });
}
function canopy(p: Planner, x0: number, z0: number, x1: number, z1: number, h = 3.3) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = (x1 - x0) / 2, hd = (z1 - z0) / 2, f = new Frame(p.s, cx, cz, 0);
  const C: Part[] = [[-hw, -hd, 0.15], [hw, -hd, 0.15], [hw, hd, 0.15], [-hw, hd, 0.15]];
  const T = C.map(([u, v]): V3 => [u, f.gy(u, v) + h, v]);
  const along = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const long = hd >= hw, [A0, A1, B0, B1] = long ? [T[0], T[3], T[1], T[2]] : [T[0], T[1], T[3], T[2]];
  const legs = Math.max(3, Math.round((Math.max(hw, hd) * 2) / 2.2));
  p.group('lights', cx, cz, 0, C, (k) => {
    for (const t of T) mast(k, t[0], t[2], h + 0.12, t[1] - h);
    k.cable(IRON, A0, A1, 0, 0.01); k.cable(IRON, B0, B1, 0, 0.01);
    for (let i = 0; i < legs; i++) lights(k, i % 2 ? along(B0, B1, i / legs) : along(A0, A1, i / legs), i % 2 ? along(A0, A1, (i + 1) / legs) : along(B0, B1, (i + 1) / legs), 0.22, 0.55);
  }, { footing: 'overhead', h: 2, lamps: [{ at: [0, h - 0.5, 0], power: 5, range: 12 }] });
}

function arbor(p: Planner, x: number, z: number, w: number, d: number) {
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]): Part => [(u * w) / 2, (v * d) / 2, 0.25]);
  if (!p.group('pergola', x, z, 0, C, (k) => pergola(k, w, d, 3), { footing: 'overhead', h: 3, lamps: [{ at: [0, 2.6, 0], power: 4, range: 11 }] })) return;
  for (const o of [-1, 1]) eat(p, x + o * w * 0.24, z, W);
}

function standards(p: Planner, x: number, z: number, yaw: number) {
  p.group('standard', x, z, yaw, [[0, 0, 0.3]], (k) => {
    k.cyl(IRON, 0, -0.2, 0, 0.2, 0.9, { top: 0.12, seg: 10 });
    k.cyl(IRON, 0, 0.7, 0, 0.07, 5, { top: 0.055, seg: 10 });
    k.ball(IRON, 0, 5.75, 0, 0.1, 8);
    banner(k, 3.8);
    k.at(0, 0, 0, Math.PI, () => banner(k, 3.8));
  }, { h: 2 });
}

const onArc = (r: number, a0: number, a1: number, rad: number): Part[] => arcPath(r, a0, a1).map(([u, v]) => [u, v, rad]);

function walk(p: Planner, a: XZ, b: XZ, width: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  p.free('paving', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0]), (k, f) => pad(k, f, len, width, 0.05, undefined, 0.25), { footing: 'flat' });
}

function evergreens(p: Planner, x0: number, z0: number, x1: number, z1: number, h = 2.6) {
  p.along('evergreens', [x0, z0], [x1, z1], { hd: 0.45, solid: (f, len) => stepped(f, len, 0.9, 1.5), clear: { road: 0 } }, (k, full, f) => bays(k, f, full, 4, (len, bay) => {
    k.cbox(STONE, 0, -0.3, 0, len, 0.42, 1.0, 0.02);
    flat(k, SOIL, -len / 2 + 0.08, -0.42, len / 2 - 0.08, 0.42, 0.135);
    const n = Math.max(2, Math.round(len / 1.3));
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + ((i + 0.5) / n) * len;
      arborvitae(k, u, 0.1, 0.05, h * (0.9 + k.rng() * 0.2), 0.55);
      if (i % 2 === 0 && i < n - 1) bush(k, u + len / n / 2, 0.1, -0.25, 0.32, 0x5a7a38, WARM[(i / 2 + bay) % 2]);
    }
  }));
}

export function gateway(p: Planner) {
  const x = -562.6, z = -279.5, r = 6.2, rim = r + 0.3;
  const P = (a: number, d: number): XZ => [x + Math.cos(a) * d, z + Math.sin(a) * d];
  p.free('plaza', x, z, 0, (k, f) => roundPlaza(k, f, r), { footing: 'flat' });
  walk(p, P(-1.0, 5.4), P(-1.0, 20.5), 3.6);
  walk(p, P(-0.02, 5.4), P(-0.02, 10.6), 2.6);
  walk(p, P(1.45, 5.4), P(1.45, 8.2), 2.8);
  p.put('sculpture', x, z, 0, { r: 2, y: on(p, x, z), solid: [{ w: 4, h: 0.7, round: true }], lamps: [{ at: [1.8, 1.4, -2.6], power: 5, range: 10 }] }, (k) => sculpture(k));
  const ring = (a0: number, a1: number, blooms: number[]) => p.group('seatwall', x, z, 0, onArc(rim, a0, a1, 0.6), (k, f) => arcBed(k, f, rim, a0, a1, blooms), { clear: { road: 0 }, h: 0.5 });
  ring(0.28, 1.12, WARM); ring(1.78, 4.9, MIXED); ring(-0.6, -0.32, COOL);

  const mx = -562.4, mz = -291.6, face = -1.05;
  p.put('marker', mx, mz, face, { hw: 2.9, hd: 0.7, solid: [{ w: 6, d: 1, h: 1.6 }, { z: -0.75, w: 5.6, d: 0.9, h: 0.35 }], lamps: [{ at: [0, 2.6, -2], power: 4, range: 9 }] }, (k) => marker(k));
  p.free('paving', mx, mz, face, (k, f) => pad(k, f, 7.4, 3.6, 0.04), { footing: 'flat' });
  const mf = new Frame(p.s, mx, mz, face);
  standards(p, ...mf.xz(-4.3, 2.2), face); standards(p, ...mf.xz(3.4, 3.6), face);
  evergreens(p, -569.6, -287.6, -569.6, -293.6);
  pot(p, -555.4, -284.4, WARM, 0.5, { reach: 0 });
  pot(p, ...P(-1.38, 8.6), WARM, 0.45, { reach: 0 });

  const fx = -561.9, fz = -268.8;
  floor(p, fx - 4, fz - 3.6, fx + 4, fz + 3.6);
  p.put('fire', fx, fz, 0, { r: 0.85, y: on(p, fx, fz), solid: [{ w: 1.7, h: 0.5, round: true }], lamps: [{ at: [0, 1.1, 0], power: 4, range: 8, color: 0xff9a50 }] }, (k) => fireTable(k));
  for (const a of [0.3, 1.57, 2.85, 3.9]) { const bx = fx + Math.cos(a) * 2.6, bz = fz + Math.sin(a) * 2.6; seat(p, bx, bz, yawTo(bx, bz, fx, fz)); }
  evergreens(p, -569.4, -265.4, -569.4, -272.5);
}

export function courts(p: Planner) {
  const cx = -436, cz = -270;
  p.free('paving', cx, cz, 0, (k, f) => ellPad(k, f, -445.3 - cx, -279.7 - cz, -426.6 - cx, -261 - cz, -429.5 - cx, -274 - cz), { footing: 'flat' });
  walk(p, [-426.6, -270.9], [-422, -270.9], 2.6);
  raised(p, -444.6, -273.5, E, 9, 0.9, 'timber', WARM, 0.75);
  raised(p, -444.6, -265, E, 6.4, 0.9, 'timber', WARM, 0.75);
  p.along('screen', [-444, -261.5], [-427.2, -261.5], { solid: (f, len) => stepped(f, len, 0.3, 1.9) }, (k, len, f) => bays(k, f, len, 4.3, (w, i) => screen(k, w, 1.9, i === 0)));
  raised(p, -439, -279, S, 6.4, 0.9, 'brick', MIXED);
  raised(p, -431.8, -278.3, S, 3.2, 0.9, 'brick', WARM);
  arbor(p, -438.6, -270.3, 8, 5);
  canopy(p, -433.4, -268.9, -427.5, -262.4);
  table(p, -431.6, -267.2, undefined, 0xb8452c); table(p, -429.2, -266.2); table(p, -431.4, -264.2);
  table(p, -429.1, -272.4); table(p, -432.2, -272.6, 0xb8322a);
  table(p, -441.3, -276, 0xb8322a); table(p, -437.2, -276, 0xb8322a);
  table(p, -434.6, -274.9, 0xb8322a, 0xb8452c);
  p.put('bar', -438.6, -264.6, 0, { hw: 2.2, hd: 0.75, y: on(p, -438.6, -264.6), solid: 1 }, (k) => bar(k, 4.4));
  if (!p.low) {
    seat(p, -441.8, -262.3, N); seat(p, -435.4, -262.3, N);
    raised(p, -430.6, -262.9, N, 3, 0.7, 'timber', PAIR, 0.6);
    pot(p, -434.2, -268.9, MIXED, 0.45, { reach: 0 });
  }
  fence(p, [-426.9, -267.6], [-426.9, -261.8]);
  pot(p, -426.2, -272.9, PAIR, 0.42); pot(p, -426.9, -268.5, PAIR, 0.42);
  pot(p, -431, -275.6, MIXED, 0.42, { dark: true });
  raised(p, -445.1, -284.5, W, 7, 0.8, 'precast', MIXED);


  if (p.legendsModelled) return;
  floor(p, -342.1, -363.5, -334.6, -349.9);
  walk(p, [-337.8, -363.5], [-338.4, -369.8], 2.6);
  canopy(p, -341.3, -362.8, -335.1, -350.6);
  p.put('bar', -341.5, -355.8, E, { hw: 2.5, hd: 0.4, y: on(p, -341.5, -355.8), solid: 1 }, (k) => bar(k, 5, true));
  eat(p, -337.4, -352.8); eat(p, -337.4, -355.8, 0.08); eat(p, -337.6, -358.8, -0.06);
  table(p, -339.4, -361.6, undefined, 0x2c4476);
  pot(p, -341, -351.8, PAIR, 0.4, { reach: 0, dark: true }); pot(p, -336.0, -351.1, PAIR, 0.4, { reach: 0, dark: true });
  raised(p, -340.9, -364.2, S, 2.4, 0.8, 'timber', PAIR, 0.5);
  p.put('boards', -346, -365, 0.1, { hw: 2.8, hd: 0.35, minor: true }, (k) => boards(k, 4.2));
}

type Verge = 'parterre' | 'rest' | 'trio' | 'guard';

function group(p: Planner, x: number, side: 1 | -1, len: number, kind: Verge, style: BedStyle = 'brick', blooms = WARM, flip = false, reach = 2) {
  if (plainCurbAt(p.s.ctx.data, x, side) || planterCurbAt(p.s.ctx.data, x, side)) return;
  const refused = p.s.refused.length;
  for (let o = 0; o <= reach; o += reach > 4 ? 2 : 1) for (const sg of o ? [1, -1] : [1]) {
    if (tryGroup(p, x + o * sg, side, len, kind, style, blooms, flip)) { p.s.refused.length = refused; return; }
    p.s.refused.length = Math.min(p.s.refused.length, refused + 1);
  }
}

function tryGroup(p: Planner, x: number, side: 1 | -1, len: number, kind: Verge, style: BedStyle, blooms: number[], flip: boolean) {
  const v = p.verge(x, side);
  if (!v || v.width < 1.25) return null;
  const d = Math.min(1.2, v.width - 0.45), [cx, cz] = v.at(0.35 + (v.width - 0.35) / 2), m = flip ? -1 : 1;
  const parts: Part[] = [], boxes: Collider[] = [], r = d / 2;
  const claim = (u: number, w: number, h: number, dd = d) => {
    const n = Math.max(1, Math.ceil((w - d) / 0.8) + 1);
    for (let i = 0; i < n; i++) parts.push([(n === 1 ? u : u - (w - d) / 2 + ((w - d) * i) / (n - 1)) * m, 0, r]);
    boxes.push({ x: u * m, y: f0.gy(u * m, 0) - 0.2, z: 0, w, d: dd, h: h + 0.2 });
  };
  const f0 = new Frame(p.s, cx, cz, v.yaw), ops: ((k: Kit) => void)[] = [];
  const seatOn = (k: Kit, u: number, v0: number, yaw: number, draw: () => void) => k.at(u * m, f0.gy(u * m, v0), v0, yaw, draw);
  const planter = (u: number, w: number, h = 0.55, solidH = h) => { claim(u, w, solidH); ops.push((k) => seatOn(k, u, 0, 0, () => bed(k, w, d - 0.08, h, blooms, style))); };
  const urn = (u: number, rr = Math.min(0.48, r)) => {
    parts.push([u * m, 0, rr * 0.9]); boxes.push({ x: u * m, y: f0.gy(u * m, 0) - 0.2, w: rr * 2, h: 0.8, round: true });
    ops.push((k) => seatOn(k, u, 0, u, () => drum(k, rr, 0.32 + rr * 0.55, blooms, style === 'timber' ? DARKPOT : undefined)));
  };
  const h = len / 2;
  switch (kind) {
    case 'parterre':
      planter(0, len - 2.8); urn(-h + 0.5); urn(h - 0.5); break;
    case 'rest': {
      const u = -h + (len - 2.6) * 0.6 + 1.3;
      planter(-h + (len - 2.6) * 0.3, (len - 2.6) * 0.6); planter(h - (len - 2.6) * 0.2, (len - 2.6) * 0.4, 0.45);
      claim(u, 1.9, 0.6, 0.6);
      ops.push((k) => seatOn(k, u, 0, 0, () => { k.cbox(style === 'timber' ? WOOD : STONE, 0, -0.3, 0.2, 2.5, 0.35, d + 0.6, 0.01); k.at(0, 0.05, -0.05, S, () => bench(k, style === 'timber' ? WOOD : SLAT)); }));
      break;
    }
    case 'trio':
      urn(-1.3, Math.min(0.36, r)); urn(0); urn(1.25, Math.min(0.42, r)); break;
    case 'guard':
      planter(-h + len * 0.3, len * 0.6, 0.4, 0.95);
      claim(len * 0.31, len * 0.38, 0.9, 0.3);
      ops.push((k) => {
        const e = len * 0.3 - 0.3;
        seatOn(k, -h + len * 0.3, 0, 0, () => railing(k, [-e, -d / 2 + 0.14], [e, -d / 2 + 0.14], { h: 0.55, y: 0.4, hoops: false, pitch: 0.2 }));
        let prev: V3 | null = null;
        for (let i = 0; i < 3; i++) {
          const u = (len * (0.15 + i * 0.16)) * m;
          const g = f0.gy(u, 0);
          k.at(u, g, 0, 0, () => bollard(k, 0, 0));
          if (prev) chain(k, IRON, prev, [u, g + 0.78, 0], 0.25);
          prev = [u, g + 0.78, 0];
        }
      });
      break;
    default: { const never: never = kind; return never; }
  }
  return p.group(`curb-${kind}`, cx, cz, v.yaw, parts, (k) => ops.forEach((o) => o(k)), { curb: true, collide: boxes });
}

export function curbside(p: Planner) {
  group(p, -508, -1, 10.5, 'rest', 'brick', WARM);
  group(p, -488.7, -1, 7.5, 'parterre', 'brick', COOL);
  group(p, -458.7, -1, 7.6, 'guard', 'brick', MIXED);
  group(p, -441.5, -1, 8, 'rest', 'brick', WARM, true);
  group(p, -512.2, 1, 8.5, 'parterre', 'brick', WARM);
  group(p, -494.5, 1, 7, 'guard', 'brick', MIXED, true);
  group(p, -470.2, 1, 8.5, 'rest', 'brick', COOL);
  if (p.low) return;
  group(p, -457.5, 1, 7, 'parterre', 'brick', WARM);
  if (!frontInstalled((id) => p.s.ctx.assets?.get?.(id), 'sf_fronts_fix_west_movoc')) group(p, -522.8, 1, 5.6, 'trio', 'brick', MIXED);
  group(p, -377, -1, 6, 'parterre', 'precast', MIXED);
  group(p, -363, -1, 12, 'guard', 'precast', WARM, true);
  group(p, -342.5, -1, 6, 'parterre', 'precast', COOL);
  group(p, -327.5, -1, 9, 'rest', 'precast', MIXED);
  group(p, -390.7, 1, 4, 'trio', 'precast', WARM);
  group(p, -357.2, 1, 5, 'parterre', 'precast', COOL);
  group(p, -331.2, 1, 12, 'rest', 'precast', WARM, true);
  group(p, -312.5, 1, 4, 'trio', 'precast', MIXED);
  group(p, -250.5, 1, 7, 'parterre', 'timber', WARM);
  group(p, -230, 1, 13, 'rest', 'timber', MIXED);
  group(p, -207.5, 1, 5.4, 'guard', 'timber', WARM);
  group(p, -186.5, 1, 5, 'parterre', 'timber', COOL);
  group(p, -171.2, 1, 4, 'trio', 'timber', WARM);
  group(p, -243, -1, 7, 'guard', 'timber', MIXED, true);
}

export function pockets(p: Planner) {
  if (!p.s.paved(-527, -290.7)) floor(p, -529.2, -293, -524.8, -288.4, PRECAST, 0.04, 0.2);
  if (!frontInstalled((id) => p.s.ctx.assets?.get?.(id), 'sf_fronts_fix_west_movoc')) {
    fence(p, [-528.9, -292.6], [-528.9, -288.6], 1.05, true); fence(p, [-528.45, -292.6], [-525.2, -292.6], 1.05, true);
    table(p, -526.3, -291.4, 0x2c4476); table(p, -527.7, -289.6);
  }

  if (p.low) return;
  floor(p, -379.3, -299.6, -371.4, -296.4, STONE, 0.04, 0.15);
  raised(p, -375.3, -296.95, N, 6.5, 0.8, 'precast', COOL);
  seat(p, -375.3, -298.2, N, SLAT);
  pot(p, -378.3, -298.2, WARM, 0.45); pot(p, -372.3, -298.2, WARM, 0.45);

  corral(p, -399.5, -271.6, N, 6);
  raised(p, -389, -275.9, S, 5, 0.9, 'timber', WARM);
  p.put('bar', -388, -272, 0, { hw: 1.8, hd: 0.7, y: on(p, -388, -272), solid: 1 }, (k) => bar(k, 3.6));
  floor(p, -392.4, -276.6, -381.5, -269.6, PRECAST);
  canopy(p, -391.8, -274.8, -382.4, -270.2);
}

export function west(p: Planner) {
  if (p.low) return;
  const spots: [number, 1 | -1, Verge][] = [[-600, 1, 'parterre'], [-618, -1, 'trio'], [-820, -1, 'parterre'], [-870, -1, 'trio'], [-940, 1, 'parterre']];
  spots.forEach(([x, side, kind], i) => group(p, x, side, kind === 'trio' ? 4 : 7, kind, 'precast', i % 2 ? COOL : MIXED, false, 8));
}
