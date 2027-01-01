import { SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const E = edgeAB([-1609.5, 1699.5], [-1607.64, 1684.7]);
const STEEL: Surf = { s: SURF.plain, c: 0x232326 };
const ROOF: Surf = { s: SURF.seam, c: 0x2e2f33 };
const UNDER: Surf = { s: SURF.plain, c: 0x1c1c1e };
const SOLDIER: Surf = { s: SURF.brick, c: shade(0xa8694f, 0.86) };
const BLOCK: Surf = { s: SURF.plain, c: 0xd8d0c2 };

function panes(w: Wall) {
  const out: { s0: number; s1: number; y0: number; y1: number }[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win?.mode) continue;
    for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, y0 = p.base + p.win.sill;
      out.push({ s0: c - p.win.w / 2, s1: c + p.win.w / 2, y0, y1: y0 + p.win.h });
    }
  }
  return out;
}

function canopies(k: MassSite) {
  const { m } = k, b = k.model.base, S0 = 2.9, W = 3.4, O0 = 1.3, O1 = 5.1, eave = b + 2.8, peak = b + 3.55, lip = eave - 0.16;
  const P = (s: number, y: number, o: number): P3 => at(E, s, y, o);
  for (let i = 0; i <= 3; i++) for (const o of [O0 + 0.3, O1 - 0.1]) {
    const s = Math.min(12.9, Math.max(3.06, S0 + i * W)), [x, , z] = P(s, 0, o);
    if (k.lod === 2 && !k.col) continue;
    m.paint(STEEL).ebox(E, s - 0.06, s + 0.06, k.groundY(x, z) - 0.2, eave, o - 0.06, o + 0.06, 3);
  }
  if (k.col) return;
  for (let i = 0; i < 3; i++) {
    const a = S0 + i * W, c = a + W, apex = P(a + W / 2, peak, (O0 + O1) / 2);
    const q = [P(a, eave, O0), P(c, eave, O0), P(c, eave, O1), P(a, eave, O1)];
    const dir = [[-E.nx, -E.nz], [E.tx, E.tz], [E.nx, E.nz], [-E.tx, -E.tz]];
    for (let j = 0; j < 4; j++) {
      const u = q[j], v = q[(j + 1) % 4], [dx, dz] = dir[j];
      m.paint(ROOF).faceTo([u, v, apex], dx, 2, dz);
      if (k.lod === 2) continue;
      m.paint(STEEL).faceTo([u, v, [v[0], lip, v[2]], [u[0], lip, u[2]]], dx, 0, dz);
      if (k.lod === 0) m.beam([u[0], u[1] + 0.02, u[2]], [apex[0], apex[1] + 0.02, apex[2]], 0.05);
    }
    if (k.lod < 2) m.paint(UNDER).faceTo(q.map(([x, , z]): P3 => [x, lip + 0.02, z]), 0, -1, 0);
  }
}

function lintel(k: MassSite, e: Edge, s0: number, s1: number, y: number, h: number) {
  k.m.paint(STEEL).relief(e, s0 - 0.12, s1 + 0.12, y, y + h, 0.12, k.lod > 0);
  if (k.lod === 0) k.m.relief(e, s0 - 0.14, s1 + 0.14, y + h - 0.05, y + h, 0.16);
}

function front(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx > 0.9 && q.e.len > 12);
  if (!w || k.lod === 2) return;
  const e = w.e, list = panes(w);
  for (const p of list) lintel(k, e, p.s0, p.s1, p.y1, 0.28);
  if (k.lod || !list.length) return;
  const y = k.mass.y1 - 0.7;
  k.m.paint(SOLDIER).wall(e, 0, e.len, y - 0.2, y, 0, y, 0.015);
  k.m.paint(BLOCK);
  for (const s of [list[0].s0 - 0.32, ...list.slice(1).map((p, i) => (list[i].s1 + p.s0) / 2), list[list.length - 1].s1 + 0.32]) k.m.relief(e, s - 0.3, s + 0.3, y - 0.2, y, 0.05, true);
}

function tower(k: MassSite) {
  if (k.lod === 2) return;
  const b = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const r of w.runs) {
      if (r.hide > b + 1) continue;
      lintel(k, e, r.s0 + 0.12, r.s1 - 0.12, b + 3.62, 0.3);
    }
    if (k.lod || e.nx > 0.9) continue;
    for (const p of panes(w)) {
      k.m.paint(SOLDIER).relief(e, p.s0 - 0.1, p.s1 + 0.1, p.y1, p.y1 + 0.22, 0.04, true);
      k.m.relief(e, p.s0 - 0.1, p.s1 + 0.1, p.y0 - 0.14, p.y0, 0.06);
    }
  }
}

export default {
  id: 'osm:way/611843879',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 0) { canopies(k); front(k); }
    else if (k.mass.part === 1) tower(k);
  },
  collide(k) { if (k.mass.part === 0) canopies(k); },
} satisfies Site;
