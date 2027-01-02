

import { isBandTower } from '../../../core/band-tower-id.ts';
import { edgeAB, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Model } from '../model.ts';
import { noteTreads } from '../ncol4/treads.ts';
import { BASE, CANOPY, CANOPY_DEEP, DECK as DECK_T, DEEP, DOOR, EAVE, FLIGHTS, FLOORS, GUARD, HALF, LANES, LEG, LEVELS, MID, NORTH, PAD, RUN, SOUTH, WELL } from '../../../core/band-tower-walk.ts';

const drawsBandTower = (model: Pick<Model, 'id' | 'masses'>) => isBandTower(model.id) && model.masses.length === 1;

const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const NAVY = surf(0x1c48b8), NAVY_POST = surf(0x2450c8), NAVY_STAIR = surf(0x1c48b8), CLAD = surf(0x1a42a8, SURF.panel);

const ORANGE = surf(0xe84a27), ORANGE_STAIR = surf(0xd9421f), MESH = surf(0xe0705a), MESH_RED = surf(0xff5c54), MESH_NAVY = surf(0x3f68c4);
const GRATE = surf(0x8b9096, SURF.metal), GRATE_DARK = surf(0x5d6268, SURF.metal), RIB = surf(0x1a3c90), SOFFIT = surf(0xb4b8bc, SURF.panel);
const GLASS = surf(0x9fb8b4, SURF.glass), BLACK = surf(0x14161a);
const CONCRETE = surf(0xa8a49b, SURF.concrete), ROOF = surf(0x5b7196, SURF.seam);
const T = 0.08, OUT = WELL + LEG, N0 = NORTH - LEG, S0 = SOUTH + LEG;
const LEGS: [number, number][] = [[-WELL - LEG / 2, NORTH - LEG / 2], [WELL + LEG / 2, NORTH - LEG / 2], [WELL + LEG / 2, SOUTH + LEG / 2], [-WELL - LEG / 2, SOUTH + LEG / 2]];
const THIRDS = [0, 0.3, 0.7, 1];
const DOOR_END = 0;

const centre = (model: Model): P3 => [(model.box.minX + model.box.maxX) / 2, model.base, (model.box.minZ + model.box.maxZ) / 2];

export function bandTower(model: Model, m: MeshBuf, lod: number, solid = false, _signs?: unknown[]): boolean {
  if (!drawsBandTower(model)) return false;
  const [cx, y0, cz] = centre(model);
  const P = (x: number, y: number, z: number): P3 => [cx + x, y0 + y, cz + z];
  const box = (s: Surf, x0: number, x1: number, a: number, c: number, z0: number, z1: number, open = 0) => m.paint(s).box(cx + (x0 + x1) / 2, y0 + a, cz + (z0 + z1) / 2, x1 - x0, c - a, z1 - z0, 1, 0, open);
  const pad = () => {
    box(CONCRETE, -OUT - 0.15, OUT + 0.15, -1, PAD, N0 - 0.3, MID - RUN, 1);
    box(CONCRETE, -OUT - 0.15, LANES[0][0], -1, PAD, MID - RUN, MID + RUN, 1);
    box(CONCRETE, LANES[0][1], OUT + 0.15, -1, PAD, MID - RUN, MID + RUN, 1);
    box(CONCRETE, -OUT - 0.15, OUT + 0.15, -1, PAD, MID + RUN, S0 + 0.15, 1);
  };
  if (solid) { pad(); collide(m, P, box, cx, y0, cz); return true; }
  if (lod < 2) pad();
  draw(m, P, box, lod);
  return true;
}

type Put = (x: number, y: number, z: number) => P3;
type Box = (s: Surf, x0: number, x1: number, a: number, c: number, z0: number, z1: number, open?: number) => void;

function collide(m: MeshBuf, P: Put, box: Box, cx: number, y0: number, cz: number) {
  const { low, high, top } = LEVELS;
  for (const f of FLOORS) box(NAVY, f.x0, f.x1, f.y - f.t, f.y, f.z0, f.z1);
  for (const f of FLIGHTS) {
    const a = MID - f.dir * RUN, b = MID + f.dir * RUN, t = 0.12;
    const face = (d: number): P3[] => [P(f.x0, f.y0 - d, a), P(f.x0, f.y1 - d, b), P(f.x1, f.y1 - d, b), P(f.x1, f.y0 - d, a)];
    m.faceTo(face(0), 0, 1, 0);
    m.faceTo(face(t), 0, -1, 0);
    if (f === FLIGHTS[0]) for (const [x, s] of [[f.x0, -1], [f.x1, 1]]) m.faceTo([P(x, 0, a), P(x, 0, b), P(x, f.y1, b), P(x, f.y0, a)], s, 0, 0);
    const e = edgeAB([cx + f.x0, cz + b], [cx + f.x1, cz + b]);
    const out = e.nz * -f.dir > 0 ? e : edgeAB([cx + f.x1, cz + b], [cx + f.x0, cz + b]);
    const rise = (f.y1 - f.y0) / f.n;
    noteTreads(m, out, 0, f.x1 - f.x0, y0 + f.y0 - rise, f.y1 - f.y0 + rise, 0, f.n + 1, (2 * RUN) / f.n);
  }

  const foot = low - DECK_T, open = MID - RUN;
  box(NAVY, -OUT, -WELL, -0.5, foot, N0, S0, 3);
  box(NAVY, WELL, OUT, -0.5, foot, N0, S0, 3);
  box(NAVY, -WELL, WELL, -0.5, foot, SOUTH, S0, 3);
  box(NAVY, DOOR_END, WELL, -0.5, foot, N0, NORTH, 3);
  box(NAVY, -WELL, DOOR_END, DOOR, foot, N0, NORTH, 3);
  for (const s of [-1, 1]) {
    box(ORANGE, Math.min(s * WELL, s * (WELL + T)), Math.max(s * WELL, s * (WELL + T)), foot, EAVE, open, SOUTH, 3);
    box(ORANGE, Math.min(s * WELL, s * OUT), Math.max(s * WELL, s * OUT), foot, high - DECK_T, SOUTH, S0, 3);
  }
  for (const f of FLOORS) {
    if (f.kind !== 'landing' || f.y < low || f.z0 > MID) continue;
    for (const s of [-1, 1]) box(ORANGE, Math.min(s * WELL, s * (WELL + T)), Math.max(s * WELL, s * (WELL + T)), f.y - f.t, high - DECK_T, -DEEP, open, 3);
  }
  box(ORANGE, -WELL, WELL, foot, EAVE, SOUTH, SOUTH + T, 3);
  box(NAVY, LANES[0][1], LANES[1][0], -0.5, EAVE, MID - RUN, MID + RUN, 3);
  box(NAVY, LANES[1][0], WELL, -0.5, FLIGHTS[1].y1 - 0.2, open, open + T, 3);
  box(NAVY, -WELL, WELL, -0.5, FLIGHTS[0].y1 - 0.1, MID + RUN, MID + RUN + T, 3);
  box(ORANGE, LANES[0][0], LANES[0][1], high - DECK_T, EAVE, open, open + T, 3);

  box(NAVY, -HALF - T, HALF + T, foot, EAVE, DEEP, DEEP + T, 3);
  box(NAVY, -HALF - T, HALF + T, foot, EAVE, -DEEP - T, -DEEP, 3);
  box(NAVY, -HALF - T, -HALF, foot, EAVE, -DEEP, DEEP, 3);
  box(NAVY, HALF, HALF + T, foot, EAVE, -DEEP, DEEP, 3);
  box(ROOF, -CANOPY, CANOPY, EAVE, top, -CANOPY_DEEP, CANOPY_DEEP);
}

function draw(m: MeshBuf, P: Put, box: Box, lod: number) {
  const near = lod === 0, far = lod >= 2;
  const bar = (s: Surf, w: number, a: P3, c: P3) => m.paint(s).beam(P(...a), P(...c), w);
  const { low, high, top } = LEVELS;
  const foot = low - DECK_T, open = MID - RUN;
  const sheet = (s: Surf, q: P3[], nx: number, ny: number, nz: number) => {
    const w = q.map((p) => P(...p));
    m.paint(s).faceTo(w, nx, ny, nz);
    m.faceTo(w, -nx, -ny, -nz);
  };
  const lid = (s: Surf, x0: number, x1: number, y: number, z0: number, z1: number, up: number) => m.paint(s).faceTo([P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], 0, up, 0);

  const panel = (s: Surf, mesh: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, pitch: number, first: boolean) => {
    const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l;
    const at = (u: number, h: number): P3 => [x0 + ux * u, y0 + ((y1 - y0) * u) / l + h, z0 + uz * u];
    const strip = (a: number, c: number) => sheet(s, [at(0, a), at(l, a), at(l, c), at(0, c)], uz, 0, -ux);
    if (far) {
      const ox = x0 + x1, oz = z0 + z1, out = (q: P3[]) => m.paint(s).faceTo(q.map((p) => P(...p)), ox, 0, oz);
      const one = (a: number, c: number) => out([at(0, a), at(l, a), at(l, c), at(0, c)]);
      one(GUARD - w, GUARD);
      if (w < 0.1) return;
      one(0, w);
      one(0.5, 0.62);
      if (mesh === MESH_RED) for (const h of [0.2, 0.85]) m.paint(mesh).faceTo([at(0, h), at(l - w, h), at(l - w, h + 0.18), at(0, h + 0.18)].map((q) => P(...q)), ox, 0, oz);
      out([at(l - w, w), at(l, w), at(l, GUARD - w), at(l - w, GUARD - w)]);
      return;
    }
    if (near && w > 0.06) {
      bar(s, w, at(0, GUARD - w / 2), at(l, GUARD - w / 2));
      bar(s, w, at(0, w / 2), at(l, w / 2));
    } else {
      strip(GUARD - w, GUARD);
      strip(0, w);
    }
    for (const u of first ? [w / 2, l - w / 2] : [l - w / 2]) {
      if (!near && w < 0.06) break;
      const [x, y, z] = at(u, 0);
      box(s, x - w / 2, x + w / 2, y - 0.02, y + GUARD, z - w / 2, z + w / 2, 3);
    }
    const a = w, c = GUARD - w, h = c - a, e = near ? 0.012 : 0.035, gap = near ? pitch : pitch * 4;
    for (const k of [1, -1]) for (let o = -h + gap / 2; o < l; o += gap) {
      const t0 = Math.max(0, -o), t1 = Math.min(h, l - o);
      if (t1 - t0 < 0.05) continue;
      const u0 = k > 0 ? o + t0 : l - o - t0, u1 = k > 0 ? o + t1 : l - o - t1;
      sheet(mesh, [at(u0 - e, a + t0), at(u0 + e, a + t0), at(u1 + e, a + t1), at(u1 - e, a + t1)], uz, 0, -ux);
    }
  };
  const rail = (s: Surf, mesh: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, pitch = mesh === MESH_RED ? 0.16 : 0.24) =>
    panel(s, mesh, x0, y0, z0, x1, y1, z1, 0.05, pitch, true);

  for (const [x, z] of LEGS) {
    box(NAVY_POST, x - LEG / 2, x + LEG / 2, far ? BASE : 0, foot, z - LEG / 2, z + LEG / 2, 3);
    box(ORANGE, x - LEG / 2, x + LEG / 2, foot, high - DECK_T, z - LEG / 2, z + LEG / 2, 3);
  }
  const girts = (s: Surf, y: number, w: number, closed: boolean) => {
    LEGS.forEach(([x, z], i) => {
      const [u, v] = LEGS[(i + 1) % 4];
      const from = closed || !(i & 1) ? z : i === 1 ? open : z, to = closed || !(i & 1) ? v : i === 1 ? v : open;
      if (!closed && i === 0) return;
      if (far) m.paint(s).faceTo([P(x, y - w / 2, from), P(u, y - w / 2, to), P(u, y + w / 2, to), P(x, y + w / 2, from)], x + u, 0, from + to - 2 * MID);
      else bar(s, w, [x, y, from], [u, y, to]);
    });
  };
  for (let k = far ? 3 : 1; k <= 6; k += far ? 3 : 1) girts(NAVY, BASE + ((foot - BASE) * k) / 6 - 0.06, 0.12, true);

  const w = 0.08;
  box(CLAD, -WELL - w, -WELL, 0, BASE, NORTH - w, SOUTH + w, 1);
  box(CLAD, WELL, WELL + w, 0, BASE, NORTH - w, SOUTH + w, 1);
  box(CLAD, -WELL, WELL, 0, BASE, SOUTH, SOUTH + w, 1);
  box(CLAD, DOOR_END, WELL, 0, BASE, NORTH - w, NORTH, 1);
  box(NAVY, -OUT, OUT, BASE, BASE + 0.1, N0, NORTH, 0);
  if (!far) {
    box(NAVY, DOOR_END, DOOR_END + 0.06, 0, DOOR, N0, NORTH, 3);
    girts(NAVY, BASE + 0.05, 0.1, false);
  }

  for (const f of FLIGHTS) {
    const upper = f.y0 >= low - 0.01, stair = upper ? ORANGE_STAIR : NAVY_STAIR, edge = upper ? ORANGE : NAVY, mesh = upper ? MESH : MESH_NAVY;
    const a = MID - f.dir * RUN, b = MID + f.dir * RUN, rise = f.y1 - f.y0;
    if (near) for (let i = 0; i < f.n; i++) {
      const t0 = a + ((b - a) * i) / f.n, t1 = a + ((b - a) * (i + 1)) / f.n, y = f.y0 + (rise * i) / f.n;
      const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      lid(GRATE, f.x0, f.x1, y, lo, hi, 1);
      lid(stair, f.x0, f.x1, y - 0.05, lo, hi, -1);
      m.paint(stair).faceTo([P(f.x0, y, t1), P(f.x1, y, t1), P(f.x1, y - 0.05, t1), P(f.x0, y - 0.05, t1)], 0, 0, f.dir);
      m.faceTo([P(f.x0, y, t0), P(f.x1, y, t0), P(f.x1, y - 0.05, t0), P(f.x0, y - 0.05, t0)], 0, 0, -f.dir);
    } else {
      const q: P3[] = [[f.x0, f.y0, a], [f.x0, f.y1, b], [f.x1, f.y1, b], [f.x1, f.y0, a]];
      sheet(stair, q, 0, 1, 0);
    }
    const outer = f.dir > 0 ? f.x0 - 0.03 : f.x1 + 0.03;
    for (const x of far ? [outer] : [outer, 0]) {
      const side: P3[] = [[x, f.y0 - 0.2, a], [x, f.y1 - 0.2, b], [x, f.y1 + 0.04, b], [x, f.y0 + 0.04, a]];
      if (far) m.paint(edge).faceTo(side.map((q) => P(...q)), x, 0, 0);
      else sheet(edge, side, 1, 0, 0);
      if ((x === outer && f.y1 <= BASE) || far) continue;
      rail(edge, mesh, x, f.y0, a, x, f.y1, b);
    }
    if (!far && upper && f.y1 < high - 0.01) girts(ORANGE, f.y1 - 0.08, far ? 0.5 : 0.14, false);
  }

  const grate = (x0: number, x1: number, y: number, z0: number, z1: number, t: number) => {
    box(NAVY, x0, x1, y - t, y, z0, z1, 3);
    if (!near) {
      lid(GRATE, x0, x1, y, z0, z1, 1);
      lid(GRATE_DARK, x0, x1, y - t, z0, z1, -1);
      return;
    }
    for (let x = x0 + 0.02; x < x1 - 0.03; x += 0.09) sheet(GRATE, [[x, y, z0], [x + 0.035, y, z0], [x + 0.035, y, z1], [x, y, z1]], 0, 1, 0);
    for (let z = z0 + 0.05; z < z1 - 0.02; z += 0.2) sheet(GRATE_DARK, [[x0, y - 0.005, z], [x1, y - 0.005, z], [x1, y - 0.005, z + 0.02], [x0, y - 0.005, z + 0.02]], 0, 1, 0);
    for (let x = x0 + 0.15; x < x1 - 0.05; x += 0.3) box(NAVY, x - 0.025, x + 0.025, y - t + 0.03, y - 0.01, z0, z1, 2);
  };
  for (const f of FLOORS) {
    const upper = f.y > low - 0.01, stair = upper ? ORANGE_STAIR : NAVY_STAIR;
    if (f.kind === 'deck') { grate(f.x0, f.x1, f.y, f.z0, f.z1, f.t); continue; }
    if (far) { lid(GRATE, f.x0, f.x1, f.y, f.z0, f.z1, 1); lid(stair, f.x0, f.x1, f.y - f.t, f.z0, f.z1, -1); continue; }
    box(stair, f.x0, f.x1, f.y - f.t, f.y, f.z0, f.z1, 2);
    lid(GRATE, f.x0, f.x1, f.y, f.z0, f.z1, 1);
    if (f.y < BASE) continue;
    const edge = upper ? ORANGE : NAVY, mesh = upper ? MESH : MESH_NAVY, z = f.z0 > MID ? SOUTH + 0.03 : NORTH - 0.03;
    rail(edge, mesh, -WELL, f.y, z, WELL, f.y, z);
    rail(edge, mesh, -WELL - 0.03, f.y, f.z0, -WELL - 0.03, f.y, f.z1);
    rail(edge, mesh, WELL + 0.03, f.y, f.z0, WELL + 0.03, f.y, f.z1);
  }

  const hx = HALF + 0.04, hz = DEEP + 0.04, g = WELL + 0.06;
  const corners: [number, number][] = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
  for (const y of [low, high]) {
    const frame = y === high ? ORANGE : NAVY, mesh = y === high ? MESH : MESH_RED;
    corners.forEach(([x, z], i) => {
      const [u, v] = corners[(i + 1) % 4];
      for (let k = 0; k < 3; k++) {
        const a = THIRDS[k], c = THIRDS[k + 1];
        panel(frame, mesh, x + (u - x) * a, y, z + (v - z) * a, x + (u - x) * c, y, z + (v - z) * c, 0.1, y === high ? 0.24 : 0.16, k === 0);
      }
      if (y === high && !far) for (let k = 1; k < 3; k++) {
        const a = THIRDS[k], px = x + (u - x) * a, pz = z + (v - z) * a;
        const ix = Math.abs(x - u) > 1 ? px : px - Math.sign(px) * 0.08, iz = Math.abs(x - u) > 1 ? pz - Math.sign(pz) * 0.08 : pz;
        box(NAVY, ix - 0.04, ix + 0.04, y, y + GUARD - 0.05, iz - 0.04, iz + 0.04, 3);
      }
    });
    const gz = hz - 0.02;
    box(GLASS, -0.25, 0.45, y + GUARD - 0.1, y + GUARD + 0.3, gz - 0.01, gz + 0.01);
    box(BLACK, 0.5, 0.85, y + GUARD - 0.05, y + GUARD + 0.25, gz - 0.03, gz + 0.01);
    if (near) for (const x of [-0.1, 0.3]) box(NAVY, x - 0.02, x + 0.02, y + GUARD - 0.15, y + GUARD + 0.15, gz - 0.04, gz - 0.01);
    if (far) continue;
    rail(frame, mesh, -g, y, open, -g, y, SOUTH + 0.06);
    rail(frame, mesh, g, y, open, g, y, SOUTH + 0.06);
    rail(frame, mesh, -g, y, SOUTH + 0.06, g, y, SOUTH + 0.06);
  }
  if (!far) rail(ORANGE, MESH, LANES[0][0], high, open + 0.03, LANES[0][1], high, open + 0.03);

  for (const [x, z] of corners) {
    box(NAVY_POST, x - 0.06, x + 0.06, foot, EAVE + 0.1, z - 0.06, z + 0.06, 3);
    if (far) continue;
    const sx = Math.sign(x), sz = Math.sign(z), lz = sz > 0 ? SOUTH + LEG / 2 : NORTH - LEG / 2;
    for (const y of [low, high]) bar(NAVY, 0.1, [sx * (WELL + LEG / 2), y - 1.3, lz], [x, y - DECK_T, z]);
  }

  const soffit = EAVE + 0.12;
  box(NAVY, -CANOPY, CANOPY, soffit, top, -CANOPY_DEEP, CANOPY_DEEP, 3);
  lid(ROOF, -CANOPY, CANOPY, top, -CANOPY_DEEP, CANOPY_DEEP, 1);
  lid(SOFFIT, -CANOPY, CANOPY, soffit, -CANOPY_DEEP, CANOPY_DEEP, -1);
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    const x = (k * 2 * CANOPY) / 5;
    if (far) lid(RIB, x - 0.06, x + 0.06, EAVE, -CANOPY_DEEP, CANOPY_DEEP, -1);
    else box(RIB, x - 0.06, x + 0.06, EAVE, soffit, -CANOPY_DEEP, CANOPY_DEEP, 2);
  }
  if (!far) {
    box(RIB, -CANOPY, CANOPY, EAVE + 0.04, soffit, -0.05, 0.05, 2);
    for (const s of [-1, 1]) {
      box(NAVY, -CANOPY, CANOPY, EAVE + 0.02, soffit, s * CANOPY_DEEP - (s > 0 ? 0.1 : 0), s * CANOPY_DEEP + (s < 0 ? 0.1 : 0), 2);
      box(NAVY, s * CANOPY - (s > 0 ? 0.1 : 0), s * CANOPY + (s < 0 ? 0.1 : 0), EAVE + 0.02, soffit, -CANOPY_DEEP, CANOPY_DEEP, 2);
    }
  }
}
