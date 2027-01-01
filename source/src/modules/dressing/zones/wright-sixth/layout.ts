import type { XZ } from '../../../../core/data.ts';
import { isDrivable } from '../../../../core/geo.ts';
import { catenary, shade, type Kit, type V3 } from '../../kit.ts';
import type { Lamp } from '../../site.ts';
import { BRICK, CONC, TANBRICK, MULCH, PAVER, STONE, WOOD, bench, bollard, bowl, brickBed, cafeSet, festoon, lantern, lightPost, lounger, picnic, trough, type BedOpts } from './pieces.ts';
import { E, N, S, W, field, toWorld, type Heights, type Placer } from './place.ts';
import { BLOOMS, BLUEGRASS, CONEFLOWER, DAISY, FRESH, GRASS, GREEN, SALVIA, YEW, annuals, bush, grass, perennial } from './plants.ts';
import { arcBed, corral, gateway, kneeWall, oldBike, pergola, pier, roundel, groundBed, terrace, wayfinder } from './works.ts';

const LIFT = 0.095;
const warm = (x: number, y: number, z: number, power = 2.5, range = 11): Lamp => ({ at: [x, y, z], color: 0xffb870, power, range });

function bedAt(P: Placer, x: number, z: number, yaw: number, w: number, d: number, o: BedOpts = {}, slide = 1.5) {
  return P.put({ kind: 'planter', x, z, yaw, w, d, h: o.h ?? 0.5, slide, draw: (k) => brickBed(k, w, d, o) });
}
function troughAt(P: Placer, x: number, z: number, yaw: number, w: number, d: number, o: BedOpts = {}, slide = 1) {
  return P.put({ kind: 'trough', x, z, yaw, w, d: o.seat ? d + 0.6 : d, h: 0.5, slide, draw: (k) => k.at(0, 0, o.seat ? 0.15 : 0, 0, () => trough(k, w, d, o)) });
}
const benchAt = (P: Placer, x: number, z: number, yaw: number, y?: number) => P.put({ kind: 'seat', x, z, yaw, w: 1.8, d: 0.6, h: 0.5, minor: true, y, draw: (k) => bench(k) });
const bowlAt = (P: Placer, x: number, z: number, r = 0.75, hue = 0) => P.put({ kind: 'bowl', x, z, w: r * 1.8, d: r * 1.8, collide: [{ w: r * 1.8, h: r * 0.8, round: true }], draw: (k) => bowl(k, r, hue) });
const postAt = (P: Placer, x: number, z: number, h = 3.3, y?: number) => P.put({ kind: 'post', x, z, w: 0.4, d: 0.4, collide: [{ w: 0.15, h, round: true }], slide: 0.5, walk: 0.05, y, draw: (k) => lightPost(k, 0, 0, 0, h) });

function pave(P: Placer, kind: string, x: number, z: number, yaw: number, w: number, d: number, draw: (k: Kit, at: Heights) => void = (k, at) => terrace(k, w, d, at), lift = LIFT) {
  const y = P.s.ground(x, z);
  const ease = (lx: number, lz: number) => {
    const [a, b] = toWorld(x, z, yaw, lx, lz);
    let g = 2;
    for (const q of P.s.ctx.geo.roadsNear(a, b, 4, (r) => !isDrivable(r) && r.kind !== 'rail')) g = Math.min(g, q.dist - (q.road.width || 1.6) / 2);
    if (P.s.surface(a, b) !== 'grass') g = 0;
    return 0.03 + (lift - 0.03) * Math.min(1, Math.max(0, (g + 0.2) / 1.0));
  };
  const f = field(P.heights(x, z, yaw, y), w, d, ease);
  P.hang(kind, x, z, yaw, (k) => { k.grime = 0.1; draw(k, f.at); }, { y });
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (wx: number, wz: number) => { const dx = wx - x, dz = wz - z; return y + f.at(dx * c - dz * s, dx * s + dz * c); };
}

type Fill = (k: Kit, R: () => number, e: number) => void;
const fills: Record<string, Fill> = {
  campus: (k, R, e) => {
    const p = R();
    if (e < 0.45) { if (p < 0.5) bush(k, 0, 0, 0, 0.55, 1.0, YEW, { tint: GREEN }); else bush(k, 0, 0, 0, 0.55, 0.95, GREEN, { tint: FRESH, mix: 0.4 }); }
    else if (p < 0.4) annuals(k, 0, 0, 0, 0.34, BLOOMS[3]); else if (p < 0.65) annuals(k, 0, 0, 0, 0.32, BLOOMS[1]); else perennial(k, 0, 0, 0, 0.5, 0.36, SALVIA);
  },
  meadow: (k, R, e) => {
    const p = R();
    if (e < 0.45) grass(k, 0, 0, 0, 1.0 + R() * 0.3 - e * 0.4, p < 0.6 ? GRASS : BLUEGRASS, 0.55);
    else if (p < 0.25) bush(k, 0, 0, 0, 0.42, 0.55, 0x5a8840, { tint: FRESH, mix: 0.35 });
    else perennial(k, 0, 0, 0, 0.55, 0.42, p < 0.65 ? DAISY : SALVIA);
  },
};

function island(P: Placer, x: number, z: number, rx: number, rz: number, fill: Fill, yaw = 0, spacing = 0.85) {
  const r = Math.min(rx, rz), why = P.why(x, z, yaw, rx * 1.7, rz * 1.4, { walk: 0 });
  if (why) { P.s.refused.push({ kind: 'island', x, z, why }); return; }
  const y = P.s.ground(x, z), f = field(P.heights(x, z, yaw, y), rx * 2.4, rz * 2.4, 0);
  for (let i = -1; i <= 1; i++) { const [a, b] = toWorld(x, z, yaw, i * (rx - r), 0); P.reserve(a, b, r * 0.8); }
  P.hang('bed', x, z, yaw, (k) => {
    k.grime = 0.15;
    const R = P.s.seeded(`${x},${z}`);
    groundBed(k, rx, rz, f.at, (px, py, pz, e) => k.at(px, py, pz, 0, () => fill(k, R, e)), spacing);
  }, { y });
}

function span(P: Placer, pts: [number, number][], h: number, links: [number, number][], o: { lanterns?: number; y?: number } = {}) {
  const tops: (V3 | null)[] = pts.map(([x, z]) => {
    const it = postAt(P, x, z, h + 0.2, o.y);
    return it ? [it.x, it.y + h, it.z] : null;
  });
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length, cy = P.s.ground(cx, cz);
  const L = links.flatMap(([i, j]) => { const a = tops[i], b = tops[j]; return a && b ? [[[a[0] - cx, a[1] - cy, a[2] - cz], [b[0] - cx, b[1] - cy, b[2] - cz]] as [V3, V3]] : []; });
  if (!L.length) return;
  const lamps = L.filter((_, i) => i % 2 === 0).slice(0, 2).map(([a, b]) => warm((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.6, (a[2] + b[2]) / 2));
  P.hang('lights', cx, cz, 0, (k) => {
    for (const [a, b] of L) {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]), sag = Math.min(0.7, len * 0.06);
      festoon(k, a, b, sag);
      if (o.lanterns !== undefined) { const p = catenary(a, b, sag, 0.5); lantern(k, p[0], p[1], p[2], o.lanterns); }
    }
  }, { y: cy, lamps });
}

export function johnCourt(P: Placer) {
  const halves: [number, number][] = [[-321.6, -313.1], [-311.3, -302.3]];
  const z0 = -195.1, z1 = -184.0, wallZ = -185.2;
  for (const [i, [x0, x1]] of halves.entries()) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    const top = pave(P, 'court', cx, cz, 0, w, d, (k, at) => terrace(k, w, d, at, { band: 2.6 }), 0.1);
    const gateX = i ? x0 + 0.75 : x1 - 0.75, outer = i ? x1 - 0.5 : x0 + 0.5;
    P.put({ kind: 'pier', x: gateX, z: wallZ, w: 0.5, d: 0.5, h: 1.7, y: top(gateX, wallZ), slide: 0, walk: 0.1, draw: (k) => pier(k, TANBRICK, 1.4) });
    const a = Math.min(gateX, outer), b = Math.max(gateX, outer), wall = (p: XZ, q: XZ) => P.run(p, q, 99, 0, (x, z, L, _, yaw) =>
      P.put({ kind: 'wall', x, z, yaw, w: L, d: 0.3, h: 1.5, y: (top(...p) + top(...q)) / 2, slide: 0, walk: 0.1, join: true, clear: { prop: 0.2, crossing: 0.5 }, draw: (k) => kneeWall(k, L, top(...q) - top(...p)) }));
    const tree = P.s.trees(outer, -187, 2.5).length > 0 && !i;
    wall([a + (i ? 0.3 : tree ? 1.6 : -0.1), wallZ], [b - (i ? -0.1 : 0.3), wallZ]);
    if (tree) {
      P.put({ kind: 'pier', x: a + 1.4, z: wallZ, w: 0.5, d: 0.5, h: 1.4, y: top(a + 1.4, wallZ), slide: 0, walk: 0.1, join: true, draw: (k) => pier(k, TANBRICK, 1.25, false) });
      wall([a + 1.4, wallZ - 0.25], [a + 1.4, -188.2]); wall([a + 1.5, -188.2], [outer, -188.2]); wall([outer, -188.3], [outer, -192]);
    } else wall([outer, -192], [outer, wallZ - 0.1]);
    const table = (x: number, z: number) => P.put({ kind: 'table', x, z, w: 1.6, d: 1.6, y: top(x, z), slide: 1, walk: 0.1, collide: [{ w: 1.3, h: 0.8, round: true }], draw: (k) => cafeSet(k, 4, shade(WOOD, 0.9), shade(WOOD, 0.75)) });
    const longT = (x: number, z: number, yaw: number) => P.put({ kind: 'table', x, z, yaw, w: 2.3, d: 1.5, y: top(x, z), slide: 1, walk: 0.1, h: 0.8, draw: (k) => picnic(k) });
    if (i === 0) { longT(-319.0, -190.3, W); table(-316.0, -190.0); table(-316.6, -187.2); }
    else { longT(-308.5, -188.8, W); table(-305.8, -190.3); }
    const far = i ? -303.2 : -320.7;
    const mid: [number, number] = [(gateX + far) / 2, -191.2];
    span(P, [[gateX, -191.2], [far, -191.4], [gateX, -185.7], [i ? -305.2 : -319.2, -185.7], mid, [i ? -308.0 : -316.5, -185.7]], 3.3, [[0, 2], [2, 4], [4, 5], [5, 1], [1, 3], [3, 4]], { y: top(cx, cz) - 0.05, lanterns: 0xc8202c });
  }
}

export function westJohn(P: Placer) {
  P.put({ kind: 'trough', x: -324.8, z: -186.0, yaw: S, w: 2.8, d: 1.0, h: 0.5, slide: 1.5, draw: (k) => trough(k, 2.8, 1.0, { mix: 'showy', wall: shade(WOOD, 0.85) }) });
  P.put({ kind: 'trough', x: -337.6, z: -186.6, yaw: S, w: 2.6, d: 0.9, h: 0.5, draw: (k) => trough(k, 2.6, 0.9, { mix: 'showy', wall: shade(WOOD, 0.7) }) });
  P.put({ kind: 'bike', x: -337.2, z: -189.2, yaw: 0.5, w: 1.5, d: 0.6, h: 1, minor: true, slide: 2, draw: oldBike });
}

export function sixthJohn(P: Placer) {
  const top = pave(P, 'corner', -285.0, -162.6, 0, 11.4, 5.2, (k, at) => terrace(k, 11.4, 5.2, at, { band: 3.6 }));
  P.put({ kind: 'wayfinder', x: -284.7, z: -161.2, yaw: 0.45, w: 1.3, d: 0.6, h: 2.4, y: top(-284.7, -161.2), slide: 0, draw: wayfinder });
  P.put({ kind: 'bowl', x: -282.0, z: -163.3, w: 1.8, d: 1.8, y: top(-282.0, -163.3), slide: 0, collide: [{ w: 1.8, h: 0.7, round: true }], draw: (k) => bowl(k, 0.95) });
  P.put({ kind: 'planter', x: -288.2, z: -161.2, yaw: N, w: 3.8, d: 1.4, h: 0.5, slide: 0, y: top(-288.2, -161.2), clear: { door: 0.3 }, draw: (k) => brickBed(k, 3.8, 1.4, { mix: 'mixed', seat: true, h: 0.46 }) });
  P.put({ kind: 'planter', x: -281.6, z: -160.8, yaw: N, w: 3.0, d: 1.1, h: 0.5, slide: 0, y: top(-281.6, -160.8), draw: (k) => trough(k, 3.0, 1.1, { mix: 'prairie', h: 0.5 }) });
  for (const x of [-289.8, -287.4, -285.0]) P.put({ kind: 'bollard', x, z: -164.1, w: 0.4, d: 0.4, h: 1, walk: 0.1, y: top(x, -164.1), slide: 0, draw: (k) => bollard(k) });
  const apron = pave(P, 'corner', -257.6, -162.6, 0, 7.0, 5.6, (k, at) => terrace(k, 7.0, 5.6, at, { band: 3.3, border: shade(PAVER, 0.6) }));
  P.put({ kind: 'bowl', x: -257.6, z: -162.0, w: 1.44, d: 1.44, y: apron(-257.6, -162.0), collide: [{ w: 1.44, h: 0.64, round: true }], draw: (k) => bowl(k, 0.8, 1) });
  for (const [x, z] of [[-260.2, -162.2], [-260.2, -164.0], [-255.4, -164.6]]) P.put({ kind: 'bollard', x, z, w: 0.4, d: 0.4, h: 1, slide: 0.5, walk: 0.1, y: apron(x, z), draw: (k) => bollard(k) });
  troughAt(P, -255.5, -181.2, S, 4.5, 1.1, { mix: 'prairie', rail: true, h: 0.4 });
}

export function swanlund(P: Placer) {
  pave(P, 'walk', -241.8, -162.3, W, 6.6, 3.6, (k, at) => terrace(k, 6.6, 3.6, at, { band: 3, border: shade(PAVER, 0.6) }));
  bedAt(P, -247.4, -162.0, N, 5.0, 2.4, { mix: 'formal', h: 0.55 }, 0.5);
  bedAt(P, -235.2, -162.3, N, 6.2, 2.4, { mix: 'formal', h: 0.55 }, 0.5);
  bedAt(P, -256.8, -151.2, W, 4.2, 1.8, { mix: 'formal', h: 0.55 }, 1);
  P.run([-289, -119.8], [-281, -119.8], 6.5, 1, (x, z, L) => bedAt(P, x, z, S, L, 1.6, { mix: 'mixed', h: 0.5 }, 1));
  P.run([-322, -163.1], [-301, -163.4], 6, 9, (x, z, L, i, yaw) => bedAt(P, x, z, yaw, L, 1.3, { mix: i % 2 ? 'prairie' : 'formal', h: 0.45 }, 1));
}

export function turner(P: Placer) {
  pave(P, 'walk', -237.0, -188.6, W, 8.0, 5.6, (k, at) => terrace(k, 8.0, 5.6, at, { band: 3.8, border: shade(PAVER, 0.6) }));
  bedAt(P, -226.0, -187.3, S, 6.5, 1.9, { mix: 'formal', h: 0.48, seat: true, piers: true }, 0.5);
  bedAt(P, -213.5, -187.5, S, 5.5, 1.8, { mix: 'mixed', h: 0.48, seat: true }, 0.5);
  benchAt(P, -220.6, -187.0, S); benchAt(P, -218.4, -187.0, S);
  bedAt(P, -224.5, -193.4, S, 6, 1.8, { mix: 'formal', h: 0.65 }, 0.5);
  island(P, -220.5, -190.4, 4.2, 1.2, fills.campus, 0, 1.0);
  bedAt(P, -249.5, -188.8, S, 4, 1.5, { mix: 'mixed', h: 0.48 }, 1);
}

export function johnWalk(P: Placer) {
  const zc = -176.3, cx = -176.5, r = 4.8, y = P.s.ground(cx, zc), f = field(P.heights(cx, zc, 0, y), r * 2, r * 2, LIFT + 0.02);
  P.hang('roundel', cx, zc, 0, (k) => { k.grime = 0.1; roundel(k, r, f.at); }, { y });
  const west = pave(P, 'walk', -187.8, zc, 0, 14.0, 4.0, (k, at) => terrace(k, 14.0, 4.0, at, { band: 3.4, border: shade(PAVER, 0.6) }));
  pave(P, 'walk', -164.6, zc, 0, 15.2, 4.0, (k, at) => terrace(k, 15.2, 4.0, at, { band: 3.6, border: shade(PAVER, 0.6) }));
  const fill = (k: Kit, x: number, yy: number, z: number, i: number, row: number) => {
    if (row) { if (i % 4 === 0) grass(k, x, yy, z, 0.9, GRASS); else bush(k, x, yy, z, 0.45, 0.7, i % 3 === 1 ? YEW : GREEN, { tint: FRESH }); }
    else if ((i >> 1) % 2 || !k.near) annuals(k, x, yy, z, k.pick(0.34, 0.42), BLOOMS[i % 2]);
    else perennial(k, x, yy, z, 0.55, 0.35, SALVIA);
  };
  const rr = r + 0.9;
  for (const [a, half] of [[-Math.PI / 2, 0.95], [Math.PI / 2, 0.8]]) {
    const a0 = a - half, a1 = a + half, cols = [];
    for (let i = 0; i < 8; i++) {
      const q = a0 + ((a1 - a0) * (i + 0.5)) / 8, ox = Math.cos(q) * (rr - 0.15), oz = Math.sin(q) * (rr - 0.15);
      cols.push({ x: ox, z: oz, w: 1.5, h: 0.8, y: -0.3, round: true }); P.reserve(cx + ox, zc + oz, 1.0);
    }
    P.hang('seatwall', cx, zc, 0, (k) => arcBed(k, rr, 1.5, a0, a1, 0.5, BRICK, STONE, (x, yy, z, i, row) => fill(k, x, yy, z, i, row), true), { y: y + f.at(Math.cos(a) * r, Math.sin(a) * r), collide: cols });
  }
  for (let x = -192; x < -158.5; x += 1.5) P.reserve(x, zc, 2.0);
  P.reserve(cx, zc, r);
  for (const dz of [-1.35, 1.35]) P.hang('bollard', -192.2, zc + dz, 0, (k) => bollard(k), { y: west(-192.2, zc + dz), collide: [{ w: 0.35, h: 1, d: 0.35 }] });
  P.put({ kind: 'gateway', x: -187.6, z: zc - 3.6, yaw: S, w: 4.4, d: 1.0, h: 1.1, slide: 1.5, lamps: [warm(-1.7, 2.6, 0, 1.5, 8)], collide: [{ w: 4.2, h: 1.1, d: 0.6 }, { x: -1.7, w: 0.9, h: 2.1 }], draw: (k) => gateway(k, 'UNIVERSITY OF ILLINOIS', 'TO THE MAIN QUAD') });
  bowlAt(P, -184.2, zc + 3.5, 0.8, 0);
  bedAt(P, -188.2, zc + 3.4, N, 4.0, 1.4, { mix: 'showy', h: 0.48, seat: true }, 0.5);
  bedAt(P, -165.2, zc - 3.5, S, 6.5, 1.5, { mix: 'civic', h: 0.5, seat: true }, 1);
  bedAt(P, -169.0, zc + 3.5, N, 3.6, 1.5, { mix: 'civic', h: 0.5, seat: true }, 0.5);
  bowlAt(P, -162.2, zc + 3.4, 0.7, 1);
}

function hedgerow(k: Kit, L: number) {
  k.sweep(MULCH, [[-L / 2, 0], [L / 2, 0]], [[0.95, -0.2], [0.55, 0.12], [-0.55, 0.12], [-0.95, -0.2]]);
  const n = Math.max(2, Math.round(L / k.pick(0.95, 1.4)));
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + ((i + 0.5) * L) / n, s = 0.9 + k.rng() * 0.25, p = k.rng();
    bush(k, x, 0.05, 0.3, k.pick(0.6, 0.75), 0.95 * s, 0x3c6632, { tint: 0x5e8c3c, leafL: 0.13 });
    if (k.near && i % 2 === 0) annuals(k, x + 0.3, 0.12, -0.4, 0.3, BLOOMS[p < 0.6 ? 2 : 1]);
  }
}

export function coble(P: Placer) {
  const row = (a: XZ, b: XZ, len = 6) => P.run(a, b, len, 0.8, (x, z, L, _, yaw) => P.put({ kind: 'hedge', x, z, yaw, w: L, d: 1.5, h: 0, slide: 1, draw: (k) => hedgerow(k, L) }));
  row([-162.9, -157.5], [-162.8, -147.5], 4.6);
  row([-162.7, -136.3], [-162.6, -130.6]);
  const top = pave(P, 'nook', -155.4, -152.5, E, 5.0, 4.2, (k, at) => terrace(k, 5.0, 4.2, at, { border: shade(PAVER, 0.6) }));
  benchAt(P, -156.9, -153.6, E, top(-156.9, -153.6)); benchAt(P, -156.9, -151.4, E, top(-156.9, -151.4));
}

export function daniel(P: Placer) {
  P.put({ kind: 'trough', x: -233.8, z: -61.35, yaw: N, w: 3.0, d: 0.7, h: 0.4, slide: 1, walk: 0.1, clear: { road: 0.1 }, draw: (k) => trough(k, 3.0, 0.6, { h: 0.3, rail: true, mix: 'mixed', scale: 0.7 }) });
  P.put({ kind: 'trough', x: -247.5, z: -61.4, yaw: N, w: 2.2, d: 0.6, h: 0.4, slide: 1, walk: 0.05, clear: { road: 0.05 }, draw: (k) => trough(k, 2.2, 0.5, { h: 0.3, rail: true, mix: 'mixed', scale: 0.7 }) });

  const cx = -218.4, cz = -36.9, r = 2.9, y = P.s.ground(cx, cz), f = field(P.heights(cx, cz, 0, y), r * 2, r * 2, LIFT + 0.015);
  P.hang('roundel', cx, cz, 0, (k) => { k.grime = 0.1; roundel(k, r, f.at); }, { y });
  pave(P, 'walk', cx, -40.9, W, 3.8, 2.6, (k, at) => terrace(k, 3.8, 2.6, at, { band: 9, border: shade(PAVER, 0.6) }));
  const a0 = -0.7, a1 = Math.PI + 0.7, rr = r + 0.8, cols = [];
  for (let i = 0; i < 14; i++) {
    const q = a0 + ((a1 - a0) * (i + 0.5)) / 14, ox = Math.cos(q) * (rr - 0.15), oz = Math.sin(q) * (rr - 0.15);
    cols.push({ x: ox, z: oz, w: 1.4, h: 0.8, y: -0.3, round: true }); P.reserve(cx + ox, cz + oz, 0.9);
  }
  P.hang('seatwall', cx, cz, 0, (k) => arcBed(k, rr, 1.35, a0, a1, 0.48, shade(CONC, 0.95), CONC, (x, yy, z, i, row) => {
    const drift = (i >> 2) % 3;
    if (row) { if (drift === 1) bush(k, x, yy, z, 0.42, 0.8, GREEN, { tint: FRESH, mix: 0.45 }); else grass(k, x, yy, z, 1.0 + (i % 3) * 0.12, drift ? BLUEGRASS : GRASS, 0.55); }
    else if (drift === 0) perennial(k, x, yy, z, 0.5, 0.33, SALVIA);
    else if (drift === 1) annuals(k, x, yy, z, 0.34, i % 2 ? BLOOMS[1] : CONEFLOWER);
    else perennial(k, x, yy, z, 0.55, 0.33, DAISY);
  }, true), { y: y + LIFT * 0.5, collide: cols });
  for (const [i, a] of [0.75, 1.57, 2.4].entries()) {
    const x = cx + Math.cos(a) * 1.75, z = cz + Math.sin(a) * 1.75;
    P.put({ kind: 'seat', x, z, yaw: Math.atan2(Math.cos(a), Math.sin(a)), w: 0.8, d: 0.9, h: 0.6, minor: true, slide: 0, y: y + f.at(x - cx, z - cz), draw: (k) => lounger(k, i % 2 ? 0x24365a : 0xc8601f) });
  }
  P.reserve(cx, cz, r);
  island(P, -250.5, -36.5, 3.6, 1.7, fills.meadow, 0.35, 0.75);
  island(P, -243.5, -37.2, 2.0, 1.2, fills.campus, -0.3);
  if (!P.low) pave(P, 'corral', -207.5, -41.5, N, 5.0, 2.8, (k, at) => corral(k, 5.0, 2.8, at, 6));
  troughAt(P, -178.5, -65.5, S, 5, 1.0, { mix: 'civic', scale: 0.9 });
}

export function healey(P: Placer) {
  const top = pave(P, 'terrace', -259.9, -404.75, 0, 11.0, 5.9, (k, at) => terrace(k, 11.0, 5.9, at, { border: shade(PAVER, 0.6), band: 3.5 }));
  const cx = -260.4, cz = -405.2;
  const y = top(cx, cz);
  P.put({ kind: 'pergola', x: cx, z: cz, w: 5.6, d: 3.4, y, slide: 0, walk: 0.1, lamps: [warm(0, 2.6, 0, 3, 12)],
    collide: [-2.5, 0, 2.5].flatMap((x) => [-1.4, 1.4].map((z) => ({ x, z, w: 0.3, h: 3 }))), draw: (k) => pergola(k, 5.6, 3.4) });
  P.hang('trough', cx, cz - 2.1, Math.PI, (k) => trough(k, 4.6, 0.7, { mix: 'mixed', h: 0.5 }), { y, collide: [{ w: 4.6, h: 0.6, d: 0.7 }] });
  for (const dx of [-1.3, 1.3]) P.hang('table', cx + dx, cz, 0, (k) => cafeSet(k, 3, shade(WOOD, 1.1), WOOD), { y: top(cx + dx, cz), collide: [{ w: 1.2, h: 0.8, round: true }] });
  P.put({ kind: 'trough', x: -255.2, z: -404.8, yaw: W, w: 4, d: 0.9, h: 0.5, slide: 0, y: top(-255.2, -404.8), draw: (k) => trough(k, 4, 0.9, { mix: 'prairie', h: 0.55 }) });
  island(P, -261.6, -410.4, 2.2, 1.1, fills.campus, 0, 0.62);
  troughAt(P, -260.0, -433.9, N, 4.5, 1.0, { mix: 'prairie', h: 0.5 }, 1);
  troughAt(P, -253.0, -433.9, N, 6, 1.0, { mix: 'mixed', h: 0.5 });
  troughAt(P, -244.5, -434.0, N, 5, 1.0, { mix: 'prairie', h: 0.5, seat: true });
  troughAt(P, -263.6, -413.6, W, 2.4, 0.9, { mix: 'showy' }, 1);
}
