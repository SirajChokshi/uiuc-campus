import type { XZ } from '../../../../../core/data.ts';
import type { P3 } from '../../../mesh.ts';
import type { RoofPlan } from '../../../roof.ts';
import type { Solar } from './facts.ts';

export interface Strip { q: P3[]; level: boolean }

export interface Ground {
  R: RoofPlan;
  area: number;
  open(x: number, z: number): boolean;
  level(x: number, z: number): boolean;
  deck: number;
}

const MOD = 1.1;

interface Frame2 { x: number; z: number; ux: number; uz: number; g: number }
const P = (f: Frame2, a: number, b: number): XZ => [f.x + f.ux * a - f.uz * b, f.z + f.uz * a + f.ux * b];

function slopeFrame(R: RoofPlan, x: number, z: number): Frame2 | undefined {
  for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
    const u = x + i, v = z + j, k = 0.4, h = R.heightAt(u, v);
    const d = (a: number, b: number) => { const p = (R.heightAt(u + a, v + b) - h) / k, q = (h - R.heightAt(u - a, v - b)) / k; return Math.abs(p) < Math.abs(q) ? p : q; };
    const gx = d(k, 0), gz = d(0, k), g = Math.hypot(gx, gz);
    if (g > 0.03 && g < 2) return { x: u, z: v, ux: gz / g, uz: -gx / g, g };
  }
  return undefined;
}

function deckFrame(R: RoofPlan, x: number, z: number): Frame2 {
  let { ux, uz } = R.box;
  if (Math.abs(ux) < Math.abs(uz)) [ux, uz] = [-uz, ux];
  if (ux > 0) { ux = -ux; uz = -uz; }
  return { x, z, ux, uz, g: 0 };
}

function fill(G: Ground, f: Frame2, ha: number, hb: number, pitch: number, deep: number, max = Infinity, order?: (a: number, b: number) => number): Strip[] {
  const level = f.g === 0, R = G.R, h0 = R.heightAt(f.x, f.z);
  const nr = Math.max(1, Math.round((2 * hb + (pitch - deep)) / pitch)), nc = Math.max(1, Math.round((2 * ha) / MOD));
  const cells: { i: number; j: number; a: number; b: number; k: number }[] = [];
  for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
    const a = (i - (nc - 1) / 2) * MOD, b = (j - (nr - 1) / 2) * pitch;
    const fits = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([s, t]) => {
      const [x, z] = P(f, a + (s * MOD) / 2, b + (t * deep) / 2);
      return G.open(x, z) && (level ? G.level(x, z) : Math.abs(R.heightAt(x, z) - h0 - (b + (t * deep) / 2) * f.g) < 0.12);
    });
    if (fits) cells.push({ i, j, a, b, k: order ? order(a, b) : Math.hypot(a / ha, b / hb) });
  }
  const kept = cells.length > max ? cells.sort((p, q) => p.k - q.k).slice(0, max) : cells;
  kept.sort((p, q) => p.j - q.j || p.i - q.i);
  const out: Strip[] = [];
  for (let s = 0; s < kept.length;) {
    let e = s;
    while (e + 1 < kept.length && kept[e + 1].j === kept[s].j && kept[e + 1].i === kept[e].i + 1 && e - s < 9) e++;
    if (e === s && nc > 3) { s++; continue; }
    const a0 = kept[s].a - MOD / 2, a1 = kept[e].a + MOD / 2, b = kept[s].b;
    const at = (a: number, v: number, lift: number): P3 => { const [x, z] = P(f, a, v); return [x, (level ? G.deck : h0 + v * f.g) + lift, z]; };
    out.push({ level, q: level ? [at(a0, b + deep / 2, 0.6), at(a1, b + deep / 2, 0.6), at(a1, b - deep / 2, 0.25), at(a0, b - deep / 2, 0.25)] : [at(a0, b + deep / 2, 0.1), at(a1, b + deep / 2, 0.1), at(a1, b - deep / 2, 0.1), at(a0, b - deep / 2, 0.1)] });
    s = e + 1;
  }
  return out;
}

const extent = (f: Frame2, R: RoofPlan): [number, number] => {
  const o = R.box, along = Math.abs(f.ux * o.ux + f.uz * o.uz) > 0.7;
  return along ? [o.hl, o.hw] : [o.hw, o.hl];
};

export function arrayOf(G: Ground, s: Solar, at?: XZ): Strip[] {
  const R = G.R, o = R.box, [x, z] = at ?? [o.cx, o.cz];
  const flat = G.level(x, z);
  const f = flat ? deckFrame(R, x, z) : slopeFrame(R, x, z);
  if (!f) return [];
  const deep = flat ? 1.6 : 1.7 * Math.sqrt(1 / (1 + f.g * f.g)), pitch = flat ? 2.3 : deep + 0.08;
  const [ea, eb] = extent(f, R);
  if (s.w && s.d) {
    const alongX = Math.abs(f.ux) >= Math.abs(f.uz);
    const [A, B] = alongX ? [s.w, s.d] : [s.d, s.w];
    const one = fill(G, f, A / 2, B / 2, pitch, deep);
    const size = (l: Strip[]) => l.reduce((t, k) => t + Math.hypot(k.q[1][0] - k.q[0][0], k.q[1][2] - k.q[0][2]), 0);
    const got = size(one), want = ((s.w * s.d) / pitch) * 0.8;
    if (got >= want) return one;
    const two = fill(G, f, B / 2, A / 2, pitch, deep);
    return size(two) > got * 1.25 ? two : one;
  }
  if (s.strips) {
    const n = s.strips, gap = Math.max(pitch, Math.min(3, (eb * 1.6) / n));
    return fill(G, f, Math.min(ea * 0.7, 14), ((n - 1) * gap + deep) / 2, gap, deep);
  }
  if (s.cover) {
    const g = { ...f, x: o.cx, z: o.cz }, max = Math.round((G.area * s.cover) / (MOD * pitch));
    const ca = (x - o.cx) * g.ux + (z - o.cz) * g.uz, cb = -(x - o.cx) * g.uz + (z - o.cz) * g.ux;
    return fill(G, g, ea, eb, pitch, deep, max, (a, b) => Math.hypot(a - ca, (b - cb) * 1.5));
  }
  if (s.area) {
    const max = Math.round(s.area / (MOD * (flat ? 1.8 : deep)));
    if (s.fields && s.fields > 1 && flat) {
      const along = Math.abs(f.ux * o.ux + f.uz * o.uz) > 0.7, out: Strip[] = [];
      for (let i = 0; i < s.fields; i++) {
        const t = ((i + 0.5) / s.fields - 0.5) * 2 * o.hl, g = { ...f, x: o.cx + o.ux * t, z: o.cz + o.uz * t };
        out.push(...fill(G, g, along ? ea / s.fields : ea, along ? eb : eb / s.fields, pitch, deep, Math.round(max / s.fields)));
      }
      return out;
    }
    const foot = (s.area * pitch) / deep, ha = Math.min(ea, Math.sqrt(foot * 1.6) * 0.75), hb = Math.min(eb, Math.max(deep, (foot / (4 * ha)) * 1.6));
    return fill(G, f, ha, hb, pitch, deep, max);
  }
  return [];
}
