import { SURF, at, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2eee6 };
const LOUVRE: Surf = { s: SURF.louver, c: 0xc4c0b8 };
const STUCCO: Surf = { s: SURF.stucco, c: 0xd6cbb6 };

function piers(k: MassSite) {
  for (const c of k.model.columns ?? []) {
    if (!c.under || c.mass !== k.index) continue;
    const e = c.wall.e, top = c.y0 + c.h;
    for (const s of c.at) {
      const [x, , z] = at(e, s, 0, c.out), g = k.groundY(x, z);
      const ring = (y: number, h: number, grow: number, open = 0) => k.m.box(x, y, z, (c.r + grow) * 2, h, (c.r + grow) * 2, e.tx, e.tz, open);
      if (!k.lod) { k.m.paint(STUCCO); ring(g - 0.6, 1.6, 0.07, 3); }
      k.m.paint(WHITE); ring(g + 1.0, 0.16, 0.12, k.lod ? 3 : 0); ring(top - 0.3, 0.3, 0.1, k.lod ? 3 : 2);
      if (k.lod === 0) ring(top - 0.42, 0.12, 0.05, 2);
    }
  }
}

function disc(e: Edge, s: number, y: number, r: number, o: number, n: number): P3[] {
  return Array.from({ length: n }, (_, i) => at(e, s + r * Math.cos((i / n) * Math.PI * 2), y + r * Math.sin((i / n) * Math.PI * 2), o));
}

function louvre(k: MassSite, e: Edge, s: number, y: number, r: number) {
  if (k.lod > 0) { k.m.paint({ s: SURF.plain, c: 0xd8d4cc }).faceTo(disc(e, s, y, r, 0.08, 6), e.nx, 0, e.nz); return; }
  const n = 14;
  k.m.paint(WHITE).faceTo(disc(e, s, y, r, 0.06, n), e.nx, 0, e.nz);
  k.m.paint(LOUVRE).faceTo(disc(e, s, y, r * 0.78, 0.09, n), e.nx, 0, e.nz);
}

function hood(k: MassSite, e: Edge) {
  const c = e.len / 2, a = c - 3.4, b = c + 3.4, y = k.top - 0.3, d = 0.7;
  k.m.paint(WHITE).ebox(e, a, b, y - 0.18, y, 0, d);
  const L = at(e, a - 0.1, y, d + 0.1), R = at(e, b + 0.1, y, d + 0.1), l = at(e, a + 0.6, y + 0.5, 0), r = at(e, b - 0.6, y + 0.5, 0);
  k.m.paint(k.detail.style.roof);
  k.m.faceTo([L, R, r, l], e.nx, 1, e.nz);
  k.m.faceTo([at(e, a - 0.1, y, 0), L, l], -e.tx, 1, -e.tz);
  k.m.faceTo([at(e, b + 0.1, y, 0), R, r], e.tx, 1, e.tz);
}

function lobby(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const e = d.wall.e, y = d.ground + d.rise, h = d.w / 2, top = y + d.h, side = 0.8;
  const frame = (a: number, b: number, lo: number, hi: number) => { if (k.lod) k.m.wall(e, a, b, lo, hi, 0, 0, 0.08); else k.m.relief(e, a, b, lo, hi, 0.08); };
  k.m.paint(WHITE);
  frame(d.s - h - side - 0.12, d.s + h + side + 0.12, top + 0.02, top + 0.75);
  frame(d.s - h - side - 0.12, d.s - h - 0.02, y, top + 0.02);
  frame(d.s + h + 0.02, d.s + h + side + 0.12, y, top + 0.02);
  k.m.paint({ s: SURF.glass, c: 0x3d4c56 });
  k.m.wall(e, d.s - h - side, d.s - h - 0.14, y + 0.2, top - 0.05, 0, 0, 0.1);
  k.m.wall(e, d.s + h + 0.14, d.s + h + side, y + 0.2, top - 0.05, 0, 0, 0.1);
  if (k.lod) { k.m.wall(e, d.s - h - side, d.s + h + side, top + 0.12, top + 0.65, 0, 0, 0.1); return; }
  for (let i = 0; i < 4; i++) {
    const w = (d.w + side * 2) / 4, s = d.s - h - side + i * w;
    k.m.wall(e, s + 0.05, s + w - 0.05, top + 0.12, top + 0.65, 0, 0, 0.1);
  }
}

function gablet(k: MassSite) {
  const r = k.detail.roof, x = -1551.9, z = 897.4, back = 892, top = r.heightAt(x, 895.6) + 0.05, y = r.heightAt(x, z) - 0.1, hw = (top - y) * 1.7;
  if (!(top - y > 0.3)) return;
  const A: P3 = [x, top, z], B: P3 = [x, top, back];
  k.m.paint(STUCCO).faceTo([[x - hw, y, z], [x + hw, y, z], A], 0, 0, 1);
  k.m.paint(k.detail.style.roof);
  for (const g of [-1, 1]) k.m.faceTo([[x + g * (hw + 0.3), y - 0.15, z + 0.25], [x, top + 0.02, z + 0.25], B, [x + g * (hw + 0.3), y - 0.15, back]], g, 1, 0);
  if (k.lod === 0) {
    k.m.paint(WHITE);
    for (const g of [-1, 1]) k.m.faceTo([[x + g * (hw + 0.3), y - 0.33, z + 0.25], [x, top - 0.16, z + 0.25], [x, top + 0.03, z + 0.25], [x + g * (hw + 0.3), y - 0.14, z + 0.25]], 0, 0, 1);
  }
}

const STACKS: [number, number, number, number, number][] = [
  [-1633.0, 862.45, 1.6, 15, 18.8],
  [-1633.0, 865.85, 1.6, 15, 18.8],
  [-1618.7, 862.45, 1.6, 15, 18.8],
  [-1618.7, 865.85, 1.6, 15, 18.8],
  [-1604.0, 862.45, 1.6, 15, 18.8],
  [-1604.0, 865.85, 1.6, 15, 18.8],
  [-1589.3, 862.45, 1.6, 15, 18.8],
  [-1589.3, 865.85, 1.6, 15, 18.8],
  [-1574.8, 862.45, 1.6, 15, 18.8],
  [-1574.8, 865.85, 1.6, 15, 18.8],
  [-1567.0, 862.45, 1.6, 15, 18.8],
  [-1567.0, 865.85, 1.6, 15, 18.8],
  [-1552.8, 862.45, 1.6, 15, 18.8],
  [-1552.8, 865.85, 1.6, 15, 18.8],
  [-1638.7, 864.15, 2.1, 15.5, 18.8],
  [-1547.5, 864.15, 2.1, 15.5, 18.8],
  [-1549.0, 886.25, 1.7, 6.5, 9.4],
];
function stacks(k: MassSite) {
  const b = k.model.base, m = k.m, wall = k.detail.style.wall;
  if (k.lod === 2) {
    m.paint(wall);
    for (let i = 0; i < STACKS.length; i++) {
      const [x, z, w, lo, hi] = STACKS[i];
      if (i < 14) { m.box(x, b + lo, (z + STACKS[i + 1][1]) / 2, w, hi - lo, STACKS[i + 1][1] - z + w, 1, 0, 3); i++; }
      else m.box(x, b + lo, z, w, hi - lo, w, 1, 0, 3);
    }
    return;
  }
  for (const [x, z, w, lo, hi] of STACKS) {
    if (k.lod === 1) { m.paint(wall).box(x, b + lo, z, w, hi - lo, w, 1, 0, 3); continue; }
    m.paint(wall).box(x, b + lo, z, w, hi - lo - 0.25, w, 1, 0, 3);
    m.paint({ s: SURF.concrete, c: 0xa8a49b }).box(x, b + hi - 0.25, z, w + 0.16, 0.27, w + 0.16, 1, 0, k.lod ? 1 : 0);
    if (k.lod === 0) for (const o of [-w / 4, w / 4]) m.paint({ s: SURF.plain, c: 0x8e5440 }).cyl(x + o, b + hi, z, 0.22, 0.21, 0.55, 6);
  }
}

interface Strip { w: Wall; s0: number; s1: number; y0: number; y1: number; d: number; surf: Surf }
const STRIPS = new WeakMap<object, Strip[]>();

function takeBands(model: Model) {
  model.detail?.forEach((det, i) => {
    const q = model.masses[i], out: Strip[] = [];
    for (const w of det.walls) {
      const fit = w.fit;
      if (!fit?.bands.length) continue;
      for (const B of fit.bands) {
        const mid = (B.y0 + B.y1) / 2;
        const gaps: [number, number][] = [
          ...fit.cuts.filter((c) => !c.coat && c.y0 < mid && c.y1 > mid).map((c): [number, number] => [c.s0, c.s1]),
          ...(model.doors ?? []).filter((o) => o.wall === w && o.ground - 1 < mid && o.ground + o.rise + o.h > mid).map((o): [number, number] => [o.s - o.w / 2 - 0.1, o.s + o.w / 2 + 0.1]),
          ...(B.y0 < q.y0 + 4 ? w.taken : []),
        ].sort((a, b) => a[0] - b[0]);
        let a = B.s0;
        for (const [g0, g1] of [...gaps, [B.s1, B.s1] as [number, number]]) {
          const z = Math.min(g0, B.s1);
          if (z - a >= 0.05) {
            const last = out[out.length - 1];
            if (last && last.w === w && last.y0 === B.y0 && Math.abs(last.s1 - a) < 0.01) last.s1 = z;
            else out.push({ w, s0: a, s1: z, y0: B.y0, y1: B.y1, d: B.depth, surf: B.surf });
          }
          a = Math.max(a, g1);
        }
      }
      fit.bands = [];
    }
    STRIPS.set(det, out);
  });
}

function bands(k: MassSite) {
  for (const B of STRIPS.get(k.detail) ?? []) {
    const e = B.w.e;
    k.m.paint(B.surf);
    if (k.lod === 0) k.m.relief(e, B.s0 < 0.01 ? -B.d : B.s0, B.s1 > e.len - 0.01 ? e.len + B.d : B.s1, B.y0, B.y1, B.d);
    else if (k.lod === 1 || B.y1 - B.y0 > 0.2) k.m.wall(e, B.s0, B.s1, B.y0, B.y1, B.s0, 0, B.d);
  }
}

export default {
  id: 'osm:way/332091184',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); takeBands(model); },
  draw(k) {
    const p = k.mass.part;
    bands(k);
    if (p === 0) stacks(k);
    if (k.lod === 2) return;
    if (p === 8) { piers(k); return; }
    if (p === 3) { lobby(k); return; }
    if (p === 5) { gablet(k); return; }
    if (p === 0) {
      for (const w of k.detail.walls) for (const c of w.fit?.crests ?? []) {
        if (c.kind === 'gable') louvre(k, w.e, (c.s0 + c.s1) / 2, c.y + c.rise * 0.4, 0.55);
      }
      return;
    }
    if (p !== 1 && p !== 2 && p !== 6 && p !== 9) return;
    for (const { end } of k.detail.gables ?? []) {
      const rise = end.top - end.base, bay = p === 1 || p === 2;
      if (rise < 2) continue;
      if (bay && (p === 1 ? end.e.nx > -0.9 : end.e.nx < 0.9)) continue;
      louvre(k, end.e, end.apex, end.base + rise * (bay ? 0.52 : 0.45), bay ? 0.6 : 0.75);
      if (bay) hood(k, end.e);
    }
  },
} satisfies Site;
