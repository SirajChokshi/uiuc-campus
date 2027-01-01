import { gablesOf } from '../gable.ts';
import { forced, layout } from '../model.ts';
import { cloneStyle, edgeAB, pt2, type Detail, type Edge, type MassSite, type Model, type Reg, type Site, type Wall } from './_api.ts';

const SILL = 4.1, TALL = 1.3, PAD = 0.15;
type Run = Wall['runs'][number];
type Infill = Detail['roof']['walls'][number];

function joinEnds(model: Model, reg: Reg) {
  const i = model.masses.findIndex((q) => q.part === 0), j = model.masses.findIndex((q) => q.part === 1);
  const A = model.masses[i], B = model.masses[j], a = model.detail?.[i], b = model.detail?.[j];
  if (!A || !B || !a || !b || B.y1 <= A.y1) return;
  const isEnd = (e: Edge) => Math.abs(e.nx) > 0.9;
  const st = cloneStyle(a.style);
  st.win = { ...a.style.win, h: TALL, sill: PAD, floorH: TALL + 2 * PAD, base: undefined, band: 0, lift: 0, uneven: 0, fit: 0, deep: undefined, splay: undefined, slab: undefined, recess: Math.min(a.style.win.recess || 0.1, 0.25) };
  const id = reg(a, st)[0], y = A.y0 + SILL, cell = st.win.w + 2 * PAD;
  const gables: NonNullable<Detail['gables']> = [], infill: Infill[] = [];
  const H = (x: number, z: number) => (z >= A.box.minZ ? a.roof.heightAt(x, z) : b.roof.heightAt(x, z));
  for (const w of a.walls) {
    if (!isEnd(w.e)) continue;
    const o = b.walls.find((v) => v.e.nx * w.e.nx > 0.9);
    if (!o) continue;
    const first = o.e.a[1] * w.e.tz < w.e.a[1] * w.e.tz;
    const e = first ? edgeAB(o.e.a, w.e.b) : edgeAB(w.e.a, o.e.b);
    const runs: Run[] = [];
    for (const v of first ? [o, w] : [w, o]) {
      const off = (v.e.a[1] - e.a[1]) * e.tz;
      for (const r of v.runs) {
        const last = runs[runs.length - 1];
        if (last && last.hide === r.hide) { last.s1 = r.s1 + off; last.g0 = Math.min(last.g0, r.g0); last.g1 = Math.max(last.g1, r.g1); last.clear = Math.min(last.clear, r.clear); }
        else runs.push({ ...r, s0: r.s0 + off, s1: r.s1 + off });
      }
    }
    w.e = e; w.runs = runs;
    o.runs = o.runs.map((r) => ({ ...r, hide: B.y1 + 1, own: true, clear: 0 }));
    const cut = (A.box.minZ - e.a[1]) * e.tz, pieces: Infill[] = [];
    for (const [s0, s1] of [[0, cut], [cut, e.len]]) {
      const [x0, z0] = pt2(e, s0), [x1, z1] = pt2(e, s1);
      pieces.push({ e, pts: [[x0, A.y1, z0], [x1, A.y1, z1], [x1, H(x1, z1), z1], [x0, H(x0, z0), z0]] });
    }
    infill.push(...pieces);
    const g = gablesOf({ ...a.roof, walls: pieces })[0];
    if (!g) continue;
    for (const r of runs) {
      if (r.hide > -Infinity) continue;
      const [n, bw, s] = layout(r.s0, r.s1, w.style.bay, w.style.margin, w.style.win, forced(w, r));
      for (let k = 0; k < n; k++) {
        const c = s + (k + 0.5) * bw, half = st.win.w / 2;
        if ([c - half, c + half].some((t) => H(...pt2(e, t)) < y + TALL + 0.45)) continue;
        gables.push({ end: g, under: a.style.wall, lights: { id, win: st.win, pat: a.style.pattern, a: c - cell / 2, n: 1, bw: cell, y: y - PAD } });
      }
    }
  }
  a.roof = { ...a.roof, walls: infill, ridges: [[[A.box.minX, a.roof.top, A.box.minZ], [A.box.maxX, a.roof.top, A.box.minZ]]] };
  b.roof = { ...b.roof, walls: [] };
  a.gables = gables;
}

function finishEnds(k: MassSite) {
  const q = k.mass, st = k.detail.style;
  if (q.part === 1 && k.lod < 2 && st.plinthH > 0.15) {
    const ring = q.poly[0], y = q.y0 + st.plinthH, foot = Math.min(q.y0, q.foot) - 1.5;
    k.m.paint(st.plinth, 0, k.gr).sweep(ring, k.lod ? [[0.05, foot], [0.05, y]] : [[0.07, foot], [0.07, y - 0.05], [0, y]], (i) => Math.abs(k.detail.walls[i]?.e.nx ?? 0) < 0.9);
    return;
  }
  const B = k.model.masses.find((v) => v.part === 1);
  if (q.part !== 0 || !B || k.lod > 0 || !k.fine) return;
  k.m.paint(k.detail.style.trim);
  for (const w of k.detail.walls) {
    if (Math.abs(w.e.nx) < 0.9) continue;
    const s = w.e.tz > 0 ? 0 : w.e.len - 0.12;
    k.m.ebox(w.e, s, s + 0.12, q.y1, B.y1 - 0.1, 0, 0.04, 3);
  }
}

export default {
  id: 'osm:way/904620300', keepCorrections: true,
  arrange(_city, model, reg) {
    joinEnds(model, reg);
    const A = model.masses.find((q) => q.part === 0), i = model.masses.findIndex((q) => q.part === 2), d = model.detail?.[i];
    if (!A || !d) return;
    const x = model.masses[i].box.maxX, z0 = A.box.maxZ, z1 = model.masses[i].box.maxZ + 0.4, y = model.masses[i].y1;
    const drop = (0.4 * (d.roof.top - y)) / ((x - model.masses[i].box.minX) / 2);
    d.roof = { ...d.roof, eaves: [...d.roof.eaves, { q: [[x, y, z1], [x, y, z0], [x + 0.4, y - drop, z0], [x + 0.4, y - drop, z1]], rake: false }] };
  },
  draw: finishEnds,
} satisfies Site;
