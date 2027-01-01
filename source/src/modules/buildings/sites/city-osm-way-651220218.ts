import { SURF, at, type Detail, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const PAD: Surf = { s: SURF.concrete, c: 0xa6a29a };
const JOINT: Surf = { s: SURF.plain, c: 0x8a867e };
const LOT: Surf = { s: SURF.concrete, c: 0x8a857b };
const FRAME: Surf = { s: SURF.plain, c: 0x6a6e70 };
const SEAL: Surf = { s: SURF.plain, c: 0x2e3032 };

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);

const curb = (x: number) => -925.2 + (x - 844.2) * (3.8 / 33.9);

function pave(k: MassSite, [a, b, c, d]: XZ[], surf: Surf, joints = false, taper = false) {
  const fine = k.lod === 0 || k.col, step = fine ? 3.2 : k.lod === 1 ? 10 : 40, lift = k.lod === 2 && !k.col ? 0.15 : 0.06;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dep = Math.hypot(d[0] - a[0], d[1] - a[1]);
  const nu = Math.max(1, Math.ceil(len / step)), nv = Math.max(1, Math.ceil(dep / step));
  const vs = Array.from({ length: nv + 1 }, (_, j) => j / nv);
  if (taper && fine) vs.splice(nv, 0, 1 - 0.5 / dep);
  const G = (u: number, v: number, up = 0): P3 => {
    const x = (a[0] + (b[0] - a[0]) * u) * (1 - v) + (d[0] + (c[0] - d[0]) * u) * v;
    const z = (a[1] + (b[1] - a[1]) * u) * (1 - v) + (d[1] + (c[1] - d[1]) * u) * v;
    return [x, k.groundY(x, z) + (taper && fine && v === 1 ? 0.025 : lift) + up, z];
  };
  k.m.paint(surf);
  for (let i = 0; i < nu; i++) for (let j = 0; j < vs.length - 1; j++) {
    const u0 = i / nu, u1 = (i + 1) / nu, v0 = vs[j], v1 = vs[j + 1];
    k.m.faceTo([G(u0, v0), G(u1, v0), G(u1, v1), G(u0, v1)], 0, 1, 0);
    if (k.col || k.lod > 0) continue;
    if (j === vs.length - 1) { const p = G(u0, 1), q = G(u1, 1); k.m.faceTo([p, q, [q[0], q[1] - 0.3, q[2]], [p[0], p[1] - 0.3, p[2]]], d[0] - a[0], 0, d[1] - a[1]); }
    if (!joints) continue;
    k.m.paint(JOINT);
    const t = 0.02 / len, w = 0.02 / dep;
    if (i) k.m.faceTo([G(u0 - t, v0, 0.01), G(u0 + t, v0, 0.01), G(u0 + t, v1, 0.01), G(u0 - t, v1, 0.01)], 0, 1, 0);
    if (j && j < nv) k.m.faceTo([G(u0, v0 - w, 0.01), G(u1, v0 - w, 0.01), G(u1, v0 + w, 0.01), G(u0, v0 + w, 0.01)], 0, 1, 0);
    k.m.paint(surf);
  }
}

function grounds(k: MassSite) {
  pave(k, [[844.4, -901.6], [875.1, -901.6], [875.1, -896.5], [844.4, -896.33]], PAD, true, true);
  pave(k, [[848.5, -901.6], [848.5, -923.1], [844.6, -923.1], [844.5, -901.6]], PAD, true, true);
  if (k.lod === 2 && !k.col) return;
  pave(k, [[859.0, -916.1], [875.8, -916.1], [875.8, curb(875.8) - 0.25], [859.0, curb(859.0) - 0.25]], LOT, false, true);
  if (k.lod === 0 || k.col) pave(k, [[873.5, -916.1], [873.7, -901.6], [875.8, -901.6], [875.8, -916.1]], LOT);
}

function raiseFront(d: Detail) {
  const R = d.roof, front = d.walls.find((w) => w.e.nz > 0.9)?.e;
  if (!R.lopsided || !front) return;
  const H = R.top - R.eave, LIFT = 2.5, run = 7.7;
  const back = (x: number, z: number) => -((x - front.a[0]) * front.nx + (z - front.a[1]) * front.nz);
  const up = (x: number, y: number, z: number) => (back(x, z) < run - 0.3 ? y + LIFT * Math.max(0, 1 - (y - R.eave) / H) : y);
  const move = (p: P3): P3 => [p[0], up(p[0], p[1], p[2]), p[2]];
  const walls = R.walls.map((w) => ({ ...w, pts: w.pts.map((p, i) => (i < 2 ? p : move(p))) }));
  d.roof = { ...R, faces: R.faces.map((f) => f.map(move)), walls, withGable: undefined, heightAt: (x, z) => up(x, R.heightAt(x, z), z) };
}

function door(k: MassSite, e: Edge, c: number, w: number, y: number, h: number) {
  if (k.lod === 2) return;
  const a = c - w / 2, z = c + w / 2, top = y + h, j = 0.16;
  k.m.paint(FRAME);
  if (k.lod === 1) {
    quad(k, e, a - j, a, y, top + j, 0.22); quad(k, e, z, z + j, y, top + j, 0.22); quad(k, e, a, z, top, top + j, 0.22);
    return;
  }
  k.m.relief(e, a - j, a, y - 0.1, top + j, 0.26);
  k.m.relief(e, z, z + j, y - 0.1, top + j, 0.26);
  k.m.relief(e, a, z, top, top + j, 0.26);
  k.m.relief(e, a - j - 0.05, z + j + 0.05, top + j, top + j + 0.05, 0.32);
  k.m.paint(SEAL); quad(k, e, a, z, y, y + 0.12, 0.115);
  k.m.ebox(e, c - 0.15, c + 0.15, y + 0.75, y + 0.8, 0.1, 0.16);
}

function gutter(k: MassSite) {
  const e = k.detail.walls.find((w) => w.e.nz > 0.9)?.e;
  if (!e || k.lod === 2) return;
  const y = k.detail.roof.eave + 2.5, b = k.model.base;
  k.m.paint({ s: SURF.plain, c: 0x9a9b98 });
  if (k.lod === 1) { quad(k, e, 0, e.len, y - 0.2, y, 0.2); return; }
  k.m.relief(e, 0, e.len, y - 0.2, y - 0.03, 0.2);
  k.m.ebox(e, 0.2, 0.3, b + 0.3, y - 0.2, 0.08, 0.18, 3);
  k.m.beam(at(e, 0.25, b + 0.34, 0.13), at(e, 0.25, b + 0.1, 0.5), 0.1);
}

export default {
  id: 'osm:way/651220218',
  keepCorrections: true,
  arrange(_city, model) { const i = model.masses.findIndex((q) => q.part === 0); if (i >= 0) raiseFront(model.detail![i]); },
  collide(k) { if (k.mass.part === 0) grounds(k); },
  draw(k) {
    for (const d of k.doors) door(k, d.wall.e, d.s, d.w, d.ground + d.rise, d.h);
    if (k.mass.part === 0) { grounds(k); gutter(k); }
  },
} satisfies Site;
