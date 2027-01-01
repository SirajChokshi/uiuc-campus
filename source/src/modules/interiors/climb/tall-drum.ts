
import { RAIL_GUARD, RAIL_TOP } from '../../../core/rail-guard.ts';
import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import { carving, prisms, type Carve } from '../carve.ts';
import { edgeDist, inPoly, inRing, segDist } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import { coredOf } from './staircore-plan.ts';
import { inTall, tallLaid } from './tall-plan.ts';

const RED = 0xa8362f, STEEL = 0xb9bec2, MESH = 0x9da3a7, CONCRETE = 0xb4b1aa, GUARD = 1.07;
const STRIP = 0.35;
type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;
export interface DrumEdge { a: XZ; b: XZ; room: number; out: XZ; open: boolean; hall?: boolean }

const inDoor = (p: Plan, x: number, z: number, pad = 0) => (coredOf(p.floor)?.doors ?? []).some((d) => {
  const [u, v] = p.frame.toWorld(x, z), a = (u - d.at[0]) * d.n[0] + (v - d.at[1]) * d.n[1], s = Math.abs((v - d.at[1]) * d.n[0] - (u - d.at[0]) * d.n[1]);
  return a > -0.5 && a < 1.2 && s < d.width / 2 + pad;
});

const laid = new WeakMap<Plan, DrumEdge[]>();
export function drumEdges(p: Plan): DrumEdge[] {
  const had = laid.get(p);
  if (had) return had;
  const out: DrumEdge[] = [], t = tallLaid(p), drums = t?.rooms.filter((r) => r.drum && !r.hall) ?? [], halls = t?.rooms.filter((r) => r.hall) ?? [];
  if (drums.length) for (const r of p.rooms) for (const ring of r.poly) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const n = Math.max(1, Math.ceil(len / 0.25)), nx = -dz / len, nz = dx / len, at = (k: number): XZ => [a[0] + (dx * k) / n, a[1] + (dz * k) / n];
    let from = -1, side = 1, hall = false;
    const end = (k: number) => {
      if (from >= 0) out.push({ a: at(from), b: at(k), room: r.i, out: [-nx * side, -nz * side], open: !hall && (isCirculation(r.kind) || r.kind === 'stairs' || r.kind === 'lounge'), ...(hall && { hall }) });
      from = -1;
    };
    for (let k = 0; k < n; k++) {
      const [x, z] = at(k + 0.5), s = inPoly(r.poly, x + nx * 0.15, z + nz * 0.15) ? -1 : 1;
      const qx = x + nx * s * 0.3, qz = z + nz * s * 0.3;
      const by = halls.some((d) => inPoly(d.poly, qx, qz));
      const meets = !inDoor(p, x, z, 0.1) && inTall(p, qx, qz) && !(by && inTall(p, x, z, 0.05)) && (by || drums.some((d) => inPoly(d.poly, qx, qz))) && !t!.open.some((o) => inRing(o.ring, x, z));
      if (from >= 0 && (!meets || s !== side || by !== hall)) end(k);
      if (meets && from < 0) { from = k; side = s; hall = by; }
    }
    end(n);
  });
  laid.set(p, out);
  return out;
}

export function drumStrip(p: Plan): Carve | null {
  const list = drumEdges(p).filter((e) => !e.hall).flatMap((e) => {
    const q = (c: XZ, s: number): XZ => [c[0] + e.out[0] * s, c[1] + e.out[1] * s], h = p.rooms[e.room]?.h ?? p.height;
    return prisms([[q(e.a, -0.2), q(e.b, -0.2), q(e.b, STRIP), q(e.a, STRIP)]], 0.015, h - 0.015);
  });
  if (list.length) for (const d of coredOf(p.floor)?.doors ?? []) {
    const c = p.frame.toLocal(...d.at);
    if (!tallLaid(p)?.rooms.some((r) => r.drum && edgeDist(r.poly, ...c) < 0.3)) continue;
    const s = p.frame.toLocal(...d.stand), g = Math.hypot(s[0] - c[0], s[1] - c[1]) || 1, nx = (s[0] - c[0]) / g, nz = (s[1] - c[1]) / g, w = d.width / 2 + 0.15;
    const q = (f: number, k: number): XZ => [c[0] + nx * f - nz * k, c[1] + nz * f + nx * k], h = p.rooms[p.roomAt(...s)]?.h ?? p.height;
    list.push(...prisms([[q(-0.2, -w), q(0.8, -w), q(0.8, w), q(-0.2, w)]], 0.015, h - 0.015));
  }
  return carving(list, []);
}

export const onDrumStrip = (p: Plan, x: number, z: number, pad = 0) => drumEdges(p).some((e) => !e.hall && segDist(x, z, e.a, e.b).d < STRIP + pad);

export function drumFinish<F extends { floor: Mat; fc: number; rc: number; roof?: Mat; ceil: string }>(p: Plan, fin: F[]) {
  for (const i of new Set(drumEdges(p).filter((e) => e.open).map((e) => e.room))) fin[i] = { ...fin[i], floor: 'concrete', fc: CONCRETE, ceil: 'plain', roof: 'concrete', rc: CONCRETE };
}

const both = (M: Mesher, m: Mat, c: number, a: XZ, b: XZ, y: number, h: number) => {
  M.quad(m, c, [a[0], y, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, h, 0]);
  M.quad(m, c, [b[0], y, b[1]], [a[0] - b[0], 0, a[1] - b[1]], [0, h, 0]);
};
function beam(M: Mesher, m: Mat, c: number, a: XZ, b: XZ, y: number, h: number, d: number) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  M.place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(-dz, dx));
  M.box(m, c, 0, y, 0, len + 0.02, h, d);
  M.place();
}

export function drawDrum(p: Plan, M: Mesher, solid: Solid, low = false, height = (_id: string) => 2.4, hall = false) {
  M.place();
  for (const e of drumEdges(p)) {
    if (!!e.hall !== hall) continue;
    const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.hypot(dx, dz), h = p.rooms[e.room]?.h ?? p.height;
    const at = (k: number, s: number): XZ => [e.a[0] + (dx * k) / len + e.out[0] * s, e.a[1] + (dz * k) / len + e.out[1] * s];
    const a = at(0, 0.12), b = at(len, 0.12), n = Math.max(1, Math.round(len / 1.4));
    if (e.hall) {
      beam(M, 'concrete', CONCRETE, at(0, 0.1), at(len, 0.1), 0, h, 0.16);
      beam(M, 'paint', RED, at(0, 0.2), at(len, 0.2), h - 0.3, 0.28, 0.12);
      const k = at(len / 2, 0.1);
      solid(k[0], 0, k[1], len + 0.05, h, 0.16, Math.atan2(-dz, dx), GROUP.static, 'interior');
      continue;
    }
    beam(M, 'concrete', CONCRETE, at(0, 0.15), at(len, 0.15), -0.2, 0.21, 0.24);
    beam(M, 'concrete', CONCRETE, at(0, 0.2), at(len, 0.2), h - 0.02, 0.3, 0.4);
    beam(M, 'paint', RED, at(0, 0.12), at(len, 0.12), -0.5, 0.3, 0.16);
    beam(M, 'paint', shade(RED, 0.85), at(0, 0.15), at(len, 0.15), -0.54, 0.04, 0.24);
    beam(M, 'paint', RED, at(0, 0.13), at(len, 0.13), h - 0.3, 0.28, 0.2);
    beam(M, 'paint', shade(RED, 0.85), at(0, 0.15), at(len, 0.15), h - 0.34, 0.04, 0.26);
    M.rod('metal', STEEL, [a[0], GUARD, a[1]], [b[0], GUARD, b[1]], 0.05);
    M.rod('metal', STEEL, [a[0], 0.1, a[1]], [b[0], 0.1, b[1]], 0.03);
    for (let k = 0; k <= n; k++) { const q = at((len * k) / n, 0.12); M.box('metal', STEEL, q[0], 0, q[1], 0.04, GUARD, 0.04); }
    const wire = low ? 0.2 : 0.1;
    for (let y = 0.1 + wire; y < GUARD - 0.04; y += wire) both(M, 'metal', MESH, a, b, y, 0.008);
    for (let k = wire; k < len; k += wire) both(M, 'metal', MESH, at(k, 0.12), at(k + 0.008, 0.12), 0.1, GUARD - 0.1);
    if (!e.open) {
      both(M, 'glass', 0xc4d6dc, a, b, GUARD + 0.05, h - 0.4 - GUARD);
      for (let k = 0; k <= n; k++) { const q = at((len * k) / n, 0.12); M.box('paint', RED, q[0], 0, q[1], 0.07, h - 0.3, 0.07); }
    }
    const m = at(len / 2, 0.12);
    solid(m[0], 0, m[1], len + 0.05, e.open ? 1.2 : h, 0.1, Math.atan2(-dz, dx), GROUP.static, 'interior');
    if (e.open) solid(m[0], 1.2, m[1], len + 0.05, Math.min(RAIL_TOP, Math.max(h, 2)) - 1.2, 0.1, Math.atan2(-dz, dx), GROUP.static, RAIL_GUARD);
  }
  if (hall) return;
  for (const d of coredOf(p.floor)?.doors ?? []) {
    const c = p.frame.toLocal(...d.at);
    if (!tallLaid(p)?.rooms.some((r) => r.drum && edgeDist(r.poly, ...c) < 0.3)) continue;
    const s = p.frame.toLocal(...d.stand), g = Math.hypot(s[0] - c[0], s[1] - c[1]) || 1, nx = (s[0] - c[0]) / g, nz = (s[1] - c[1]) / g, w = d.width / 2;
    const at = (f: number, k: number): XZ => [c[0] + nx * f - nz * k, c[1] + nz * f + nx * k];
    const top = height(d.id);
    beam(M, 'concrete', CONCRETE, at(0.5, -w), at(0.5, w), -0.2, 0.215, 0.9);
    beam(M, 'paint', RED, at(0.12, -w - 0.1), at(0.12, w + 0.1), -0.5, 0.3, 0.16);
    beam(M, 'paint', RED, at(0.12, -w - 0.15), at(0.12, w + 0.15), top, 0.25, 0.16);
    for (const k of [-1, 1]) {
      const q = at(0.12, k * (w + 0.08));
      M.place(q[0], 0, q[1], Math.atan2(-nz, nx));
      M.box('paint', RED, 0, 0, 0, 0.16, top, 0.14);
      M.place();
    }
  }
}
