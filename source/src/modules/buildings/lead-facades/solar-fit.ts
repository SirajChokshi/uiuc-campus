import type { XZ } from '../../../core/data.ts';
import type { P3 } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Model } from '../model.ts';
import { distToRing, obbPoint } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';



const SIZES: [number, number][] = [[1.6, 1.4], [1.6, 1.0], [1.2, 1.0], [1.5, 0.6], [1.0, 0.8], [1.0, 0.55], [0.6, 0.8]];
const MARGIN = 0.3;

interface Slope { ux: number; uz: number; g: number }

function slopeAt(R: RoofPlan, x: number, z: number): Slope | undefined {
  const k = 0.15, h = R.heightAt(x, z);
  const d = (a: number, b: number) => { const p = (R.heightAt(x + a, z + b) - h) / k, q = (h - R.heightAt(x - a, z - b)) / k; return Math.abs(p) > Math.abs(q) ? p : q; };
  const gx = d(k, 0), gz = d(0, k), g = Math.hypot(gx, gz);
  return g < 0.04 || g > 2 ? undefined : { ux: gx / g, uz: gz / g, g };
}

interface Lay { q: P3[]; x: number; z: number; s: Slope; a: number; b: number }

const on = (x: number, z: number, s: Slope, i: number, j: number): XZ => [x - s.uz * i + s.ux * j, z + s.ux * i + s.uz * j];

export function fitSolar(m: Model, q: Mass, d: Detail, n: number, where: XZ | undefined, draw: (q: P3[]) => void): boolean {
  const R = d.roof;
  if (!R.faces.length || R.shape === 'round' || R.shape === 'dome' || R.variant === 'conical') return false;
  const others = m.masses.filter((o) => o !== q && o.y1 > R.eave + 0.3 && o.box.maxX > q.box.minX && o.box.minX < q.box.maxX && o.box.maxZ > q.box.minZ && o.box.minZ < q.box.maxZ);
  const laid: Lay[] = [];
  const lay = (x: number, z: number, s: Slope, a: number, b: number): Lay | undefined => {
    if (laid.some((l) => { const dx = x - l.x, dz = z - l.z; return Math.abs(-dx * l.s.uz + dz * l.s.ux) < a + l.a + 0.1 && Math.abs(dx * l.s.ux + dz * l.s.uz) < b + l.b + 0.1; })) return undefined;
    const h = R.heightAt(x, z);
    for (const i of [-1, -0.5, 0, 0.5, 1]) for (const j of [-1, -0.5, 0, 0.5, 1]) {
      const [u, v] = on(x, z, s, i * (a + MARGIN), j * (b + MARGIN));
      if (!inMass(q, u, v) || Math.abs(R.heightAt(u, v) - h - j * (b + MARGIN) * s.g) > 0.06) return undefined;
      if (others.some((o) => inMass(o, u, v) && o.y0 < h + 1)) return undefined;
    }
    const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): P3 => { const [u, v] = on(x, z, s, i * a, j * b); return [u, R.heightAt(u, v) + 0.1, v]; });
    return { q: quad, x, z, s, a, b };
  };
  const same = (s: Slope, t: Slope) => s.ux * t.ux + s.uz * t.uz > 0.98;

  let first: Lay | undefined;
  if (where) {
    const [x, z] = where;
    const home = slopeAt(R, x, z) ?? [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].map(([i, j]) => slopeAt(R, x + i, z + j)).find((s) => s);
    if (!home) return false;
    let cost = Infinity;
    for (const [a, b] of SIZES) {
      const lost = (1 - (a * b) / (SIZES[0][0] * SIZES[0][1])) * 3;
      for (let i = -3; i <= 3; i += 0.5) for (let j = -3; j <= 3; j += 0.5) {
        const c = lost + Math.hypot(i, j);
        if (c >= cost) continue;
        const [u, v] = on(x, z, home, i, j), s = slopeAt(R, u, v);
        if (!s || !same(s, home)) continue;
        const l = lay(u, v, home, a, b);
        if (l) { first = l; cost = c; }
      }
    }
    if (!first) return false;
    laid.push(first);
  } else {
    if (R.flat.length) return false;
    const { hl, hw } = R.box, step = Math.max(0.5, hl / 30), spots: { x: number; z: number; s: Slope }[] = [];
    for (let i = -hl; i <= hl; i += step) for (let j = -hw; j <= hw; j += step) {
      const [x, z] = obbPoint(R.box, i, j);
      if (!inMass(q, x, z) || distToRing(q.poly[0], x, z) < 0.8) continue;
      const s = slopeAt(R, x, z);
      if (s) spots.push({ x, z, s });
    }
    spots.sort((p, r) => p.s.uz - r.s.uz);
    for (const [a, b] of SIZES) {
      for (const { x, z, s } of spots) {
        if (laid.length >= n) break;
        const l = lay(x, z, s, a, b);
        if (l) laid.push(l);
      }
      if (laid.length) break;
    }
    if (!laid.length) return false;
  }
  for (const l of laid) draw(l.q);
  return true;
}
