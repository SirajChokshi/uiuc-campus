import { SURF, at, type Detail, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WALL: Surf = { s: SURF.plain, c: 0x4a4e53 };
const FASCIA: Surf = { s: SURF.plain, c: 0xaeb3b6 };
const VENT: Surf = { s: SURF.louver, c: 0x80858a };
const FRAME: Surf = { s: SURF.plain, c: 0x7c8388 };
const DOOR: Surf = { s: SURF.plain, c: 0x3a3f44 };
const DOORBAR: Surf = { s: SURF.plain, c: 0x5c6166 };
const DEPTH = 2.1, EAVE = 1.1, DROP = 1.0, INSET = 3.0, OUT = 0.12, STEPS = 24, ROW = 1.45;

function segment(half: number, rise: number) {
  const R = (half * half + rise * rise) / (2 * rise);
  return (x: number) => 0.7 * Math.max(0, Math.sqrt(Math.max(0, R * R - x * x)) - (R - rise)) + 0.3 * rise * Math.sqrt(Math.max(0, 1 - (x / half) ** 2));
}

type Glazing = { id: number; bay: number; pitch: number; pad: number };

function glazingOf(d: Detail): Glazing | undefined {
  return (d as Detail & { crescent?: Glazing }).crescent;
}

function crescent(k: MassSite, e: Edge, g: Glazing | undefined) {
  const m = k.m, eave = k.detail.roof.eave, half = e.len / 2, f = segment(half, k.detail.roof.top - eave);
  const top = (s: number) => eave + f(s - half);
  const o = k.lod === 2 ? 0.1 : 0.04, fo = k.lod === 2 ? 0.18 : OUT, sill = eave - DROP;
  const n = k.lod === 2 ? 12 : STEPS, a = INSET, b = e.len - INSET;
  const strip = (u: number, v: number, lo0: number, lo1: number, hi0: number, hi1: number, d: number) =>
    m.faceTo([at(e, u, lo0, d), at(e, v, lo1, d), at(e, v, hi1, d), at(e, u, hi0, d)], e.nx, 0, e.nz);
  const depth = (s: number) => EAVE + (DEPTH - EAVE) * Math.sin((Math.PI / 2) * Math.min(1, Math.min(s, e.len - s) / 14));
  const under = (s: number) => top(s) - depth(s);
  const ext = k.lod === 2 ? 0 : 0.08;

  if (g) {
    m.paint(WALL, g.id, g.bay);
    const cuts = [a];
    for (let i = 1; i < n; i++) { const s = (e.len * i) / n; if (s > a + 0.05 && s < b - 0.05) cuts.push(s); }
    cuts.push(b);
    const v = (s: number, y: number) => m.v(...at(e, s, y, o), e.nx, 0, e.nz, s - a, y - sill + g.pad);
    for (let i = 0; i < cuts.length - 1; i++) {
      const p = cuts[i], q = cuts[i + 1];
      m.q(v(p, sill), v(q, sill), v(q, under(q) + 0.1), v(p, under(p) + 0.1));
    }
  }

  m.paint(FASCIA);
  for (let i = 0; i < n; i++) {
    const p = i ? (e.len * i) / n : -ext, q = i < n - 1 ? (e.len * (i + 1)) / n : e.len + ext;
    const cp = Math.max(0, p), cq = Math.min(e.len, q);
    strip(p, q, under(cp), under(cq), top(cp) + 0.04, top(cq) + 0.04, fo);
    if (k.lod < 2) {
      m.faceTo([at(e, p, under(cp), 0), at(e, q, under(cq), 0), at(e, q, under(cq), fo), at(e, p, under(cp), fo)], 0, -1, 0);
      m.faceTo([at(e, p, top(cp) + 0.04, -0.05), at(e, q, top(cq) + 0.04, -0.05), at(e, q, top(cq) + 0.04, fo), at(e, p, top(cp) + 0.04, fo)], 0, 1, 0);
    }
  }
  if (k.lod === 2) return;
  m.paint(VENT);
  const vy = under(half) + 0.55;
  m.wall(e, half - 6, half + 6, vy, vy + 0.5, 0, 0, fo + 0.03);
  m.paint(FRAME);
  m.relief(e, a, b, sill - 0.06, sill + 0.06, o + 0.05, true);
  m.relief(e, a - 0.05, a + 0.05, sill, under(a), o + 0.05, true);
  m.relief(e, b - 0.05, b + 0.05, sill, under(b), o + 0.05, true);
  if (g) {
    for (let s = a + g.pitch; s < b - 0.1; s += g.pitch) m.wall(e, s - 0.04, s + 0.04, sill, under(s) + 0.05, 0, 0, o + 0.035);
    for (let y = sill + ROW; y < under(half) - 0.2; y += ROW) {
      let l = half;
      while (l > a && under(l - 0.2) > y) l -= 0.2;
      l = Math.max(a, l - 0.2);
      m.wall(e, l, e.len - l, y - 0.04, y + 0.04, 0, 0, o + 0.04);
    }
  }
}

function overhead(k: MassSite, e: Edge, a: number, b: number, y: number, h: number, off: number) {
  const m = k.m, C = 4, R = 4, t = 0.07, cw = (b - a) / C, rh = (h - 0.3) / R;
  m.paint(DOORBAR);
  m.wall(e, a, b, y, y + 0.3, 0, 0, off);
  for (let j = 0; j < R; j++) {
    const y0 = y + 0.3 + j * rh, y1 = y0 + rh;
    m.paint(DOORBAR).wall(e, a, b, y1 - t, y1, 0, 0, off);
    for (let i = 0; i < C; i++) {
      const s0 = a + i * cw, s1 = s0 + cw;
      m.paint(DOORBAR).wall(e, s0, s0 + t / 2, y0, y1 - t, 0, 0, off);
      m.wall(e, s1 - t / 2, s1, y0, y1 - t, 0, 0, off);
      m.paint(DOOR).wall(e, s0 + t / 2, s1 - t / 2, y0, y1 - t, 0, 0, off);
    }
  }
}

export default {
  id: 'osm:way/1127856717',
  keepCorrections: true,
  style(st, { mass }) {
    if (mass.part !== 0) return;
    st.wall = { ...WALL };
    st.trim = { s: SURF.plain, c: 0x5c6166 };
  },
  arrange(city, model) {
    const i = model.masses.findIndex((q) => q.part === 0), d = model.detail![i], r = d.roof;
    const { cx, cz, ux, uz, hl, hw } = r.box, f = segment(hw, r.top - r.eave);
    const across = (x: number, z: number) => -(x - cx) * uz + (z - cz) * ux;
    const heightAt = (x: number, z: number) => r.eave + f(across(x, z));
    const P = (a: number, b: number): P3 => [cx + ux * a - uz * b, r.eave + f(b), cz + uz * a + ux * b];
    const faces: P3[][] = [];
    for (let j = 0; j < STEPS; j++) {
      const b0 = -hw + (2 * hw * j) / STEPS, b1 = -hw + (2 * hw * (j + 1)) / STEPS;
      faces.push([P(-hl, b0), P(hl, b0), P(hl, b1), P(-hl, b1)]);
    }
    const walls: typeof r.walls = [];
    for (const w of d.walls) {
      const e = w.e;
      if (Math.abs(e.nx * ux + e.nz * uz) < 0.9) continue;
      for (let j = 0; j < STEPS; j++) {
        const s0 = (e.len * j) / STEPS, s1 = (e.len * (j + 1)) / STEPS, A = at(e, s0, r.eave), B = at(e, s1, r.eave);
        walls.push({ e, pts: [A, B, [B[0], heightAt(B[0], B[2]), B[2]], [A[0], heightAt(A[0], A[2]), A[2]]] });
      }
      if (w.fit) w.fit.crossings = [];
    }
    const L = d.gables?.find((g) => g.lights)?.lights;
    if (L) {
      const span = 2 * hw - 2 * INSET, bay = span / 6, h = r.top - r.eave + DROP;
      const id = city.addStyle({ ...L.win, w: bay, h, floorH: h + 2 * L.win.sill, cols: 1, rows: 1, frameW: 0.03, recess: 0.05 });
      (d as Detail & { crescent?: Glazing }).crescent = { id, bay, pitch: bay / 7, pad: L.win.sill };
    }
    d.gables = undefined;
    d.roof = { ...r, faces, walls, heightAt };
  },
  draw(k) {
    if (k.mass.part !== 0) return;
    const { ux, uz } = k.detail.roof.box, eave = k.detail.roof.eave, g = glazingOf(k.detail), m = k.m;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (Math.abs(e.nx * ux + e.nz * uz) >= 0.9) { crescent(k, e, g); continue; }
      m.paint(FASCIA);
      if (k.lod === 2) m.wall(e, 0, e.len, eave - EAVE, eave + 0.04, 0, 0, 0.1);
      else m.ebox(e, -OUT, e.len + OUT, eave - EAVE, eave + 0.04, 0, 0.08);
      if (k.lod > 0) continue;
      for (const d of k.doors) {
        if (d.wall !== w || d.leaf !== 'overhead') continue;
        overhead(k, e, d.s - d.w / 2, d.s + d.w / 2, d.ground + d.rise, d.h, (d.seat ?? 0) + 0.13);
      }
    }
  },
} satisfies Site;
