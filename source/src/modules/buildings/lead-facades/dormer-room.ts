import type { XZ } from '../../../core/data.ts';
import { pt2 } from '../mesh.ts';
import { inMass, type Detail, type Model } from '../model.ts';
import type { Edge } from '../poly.ts';



interface Gen { model: Model }
interface Taken { x: number; z: number; ux: number; uz: number; a: number; b: number; y0: number; y1: number; stack?: boolean }
const rooms = new WeakMap<Gen, Taken[]>();
const roomOf = (c: Gen) => { let r = rooms.get(c); if (!r) rooms.set(c, (r = [])); return r; };

const reach = (t: Taken, nx: number, nz: number) => Math.abs(t.ux * nx + t.uz * nz) * t.a + Math.abs(-t.uz * nx + t.ux * nz) * t.b;
function meet(p: Taken, q: Taken) {
  if (p.y1 < q.y0 || q.y1 < p.y0) return false;
  const dx = q.x - p.x, dz = q.z - p.z;
  if (Math.abs(dx) > 8 || Math.abs(dz) > 8) return false;
  for (const [nx, nz] of [[p.ux, p.uz], [-p.uz, p.ux], [q.ux, q.uz], [-q.uz, q.ux]]) if (Math.abs(dx * nx + dz * nz) >= reach(p, nx, nz) + reach(q, nx, nz)) return false;
  return true;
}

const stackAt = (d: Detail, x: number, z: number, w: number): Taken => {
  const y = d.roof.heightAt(x, z);
  return { x, z, ux: d.roof.box.ux, uz: d.roof.box.uz, a: w / 2, b: 0.4, y0: y - 1.5, y1: Math.max(y + 1.2, d.roof.top + 0.6), stack: true };
};

export function roomForDormer(c: Gen, d: Detail, e: Edge, s: number, inset: number, y: number, h: number): boolean {
  const R = d.roof, room = roomOf(c), back = Math.max(1.2, Math.min(3.5, R.box.hw - inset * 0.5));
  let deep = 0.6;
  while (deep < back && R.heightAt(...pt2(e, s, -inset - deep)) < y + h + 0.3) deep += 0.2;
  const [x, z] = pt2(e, s, -inset - deep / 2), me: Taken = { x, z, ux: e.tx, uz: e.tz, a: 0.9, b: deep / 2 + 0.1, y0: y - 0.3, y1: y + h + 0.6 };
  if (room.some((o) => meet(me, o))) return false;
  const m = c.model;
  for (let i = 0; i < m.masses.length; i++) for (const el of m.detail![i].elements ?? []) {
    if (!Array.isArray(el.at) || el.kind.toLowerCase() !== 'chimney' || el.count === 0) continue;
    const [u, v] = el.at;
    if (Math.abs(u - x) < 8 && Math.abs(v - z) < 8 && inMass(m.masses[i], u, v) && meet(me, stackAt(m.detail![i], u, v, 1))) return false;
  }
  room.push(me);
  return true;
}

export function roomForChimney(c: Gen, d: Detail, x: number, z: number, w: number): XZ {
  const room = roomOf(c), { ux, uz } = d.roof.box, m = c.model, q = m.masses[m.detail!.indexOf(d)];
  let at = stackAt(d, x, z, w);
  const hit = (t: Taken) => room.some((o) => !o.stack && meet(t, o));
  if (hit(at)) search: for (let k = 1; k <= 12; k++) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const t = k * 0.4, u = x + (ux * i - uz * j) * t, v = z + (uz * i + ux * j) * t;
    if (![[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([p, r]) => inMass(q, u + p, v + r))) continue;
    const next = stackAt(d, u, v, w);
    if (!room.some((o) => meet(next, o))) { at = next; break search; }
  }
  room.push(at);
  return [at.x, at.z];
}
