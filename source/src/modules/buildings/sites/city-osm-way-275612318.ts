import { MODE, SURF, at, cloneStyle, pt2, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const BLUE: Surf = { s: SURF.siding, c: 0x5f7ba3 };
const GREIGE: Surf = { s: SURF.siding, c: 0x9a8c82 };
const FRAME: Surf = { s: SURF.plain, c: 0xcfc8b8 };
const DARK: Surf = { s: SURF.plain, c: 0x2e2c2d };
const AC: Surf = { s: SURF.plain, c: 0xc8c6c0 };
const GRILLE: Surf = { s: SURF.louver, c: 0x6e6e6c };
const FASCIA = 0.85, LONG = 20;

interface Bay { s0: number; s1: number; rows: [number, number][]; slider: boolean }

const groundAt = (k: MassSite, e: Edge, s: number) => { const [x, z] = pt2(e, s, 0.8); return k.groundY(x, z); };
const inCourt = (w: Wall) => [7, 8, 9, 10, 11, 12, 13, 14].includes(w.i);
const endWall = (e: Edge) => e.len >= 9.5 && e.len < LONG && Math.abs(e.nz) > 0.9;
const halfPeak = (e: Edge) => Math.min(2.6, e.len / 2 - 3.6);
const opened = new WeakSet<Edge>();

function stack(k: MassSite, e: Edge, c: number, slider: boolean): [number, number][] {
  const top = k.mass.y1 - FASCIA - 0.12, span = top - groundAt(k, e, c) - (slider ? 0.1 : 0.35);
  const n = span > 5.6 ? 3 : 2, h = Math.min(1.6, Math.round((span / n) * 5.6) / 10), pitch = Math.floor(((span - h) / (n - 1)) * 5) / 5, foot = top - h - pitch * (n - 1);
  return Array.from({ length: n }, (_, i) => [foot + i * pitch, foot + i * pitch + h + (slider && i === 0 ? Math.min(0.5, pitch - h - 0.4) : 0)]);
}

function baysOf(k: MassSite, w: Wall): Bay[] {
  const len = w.e.len, doors = D.doorsOn(k, w), r = w.runs[0], court = inCourt(w);
  if (len < 4.5 || !r || r.hide > k.mass.y0 || r.clear < 2.5) return [];
  const out: Bay[] = [];
  const add = (c: number, width: number, i: number) => {
    const slider = court && i % 2 === 0;
    out.push({ s0: c - width / 2, s1: c + width / 2, rows: stack(k, w.e, c, slider), slider });
  };
  if (len >= LONG) {
    const n = Math.floor((len - 1) / 4.3), pitch = (len - 1.4) / n;
    for (let i = 0; i < n; i++) {
      const c = 0.7 + pitch * (i + 0.5);
      if (!doors.some((d) => Math.abs(d.s - c) < 1.35 + d.w / 2 + 0.6)) add(c, 2.7, i);
    }
    return out;
  }
  const width = len >= 9.5 ? 2.8 : len >= 6.6 ? 2.3 : 2.6, edge = len >= 9.5 ? 0.7 : 0.55;
  const cs = len >= 6.6 ? [edge + width / 2, len - edge - width / 2] : [len / 2];
  cs.forEach((c, i) => {
    for (const d of doors) {
      const need = width / 2 + d.w / 2 + 0.7;
      if (Math.abs(c - d.s) < need) c = d.s < c ? d.s + need : d.s - need;
    }
    if (c - width / 2 < 0.4 || c + width / 2 > len - 0.4 || out.some((o) => Math.abs((o.s0 + o.s1) / 2 - c) < width + 0.6)) return;
    add(c, width, i);
  });
  return out;
}

function peak(k: MassSite, e: Edge) {
  const slab = k.detail.roof.slab;
  if (!slab || !opened.has(e)) return;
  const m = k.m, c = e.len / 2, hw = halfPeak(e), up = 0.6, { y0, y1, depth: o } = slab;
  for (const q of [-1, 1]) {
    const s = c + q * hw;
    m.paint(slab.side).faceTo([at(e, s, y0, o), at(e, c, y0 + up, o), at(e, c, y1 + up, o), at(e, s, y1, o)], e.nx, 0, e.nz);
    m.paint(k.detail.style.roof).faceTo([at(e, s, y1, 0), at(e, c, y1 + up, 0), at(e, c, y1 + up, o), at(e, s, y1, o)], 0, 1, 0);
    if (k.lod < 2) {
      m.paint(slab.under).faceTo([at(e, s, y0, 0), at(e, c, y0 + up, 0), at(e, c, y0 + up, o), at(e, s, y0, o)], 0, -1, 0);
      m.paint(slab.side).faceTo([at(e, s, y1, 0), at(e, c, y1 + up, 0), at(e, c, y1, 0)], -e.nx, 0, -e.nz);
    }
  }
}

function draw(k: MassSite) {
  const { m, lod } = k, under = k.mass.y1 - FASCIA, st = k.detail.style;
  const brick: Surf = { s: st.wall.s, c: st.wall.c };
  for (const w of k.detail.walls) {
    const e = w.e, doors = D.doorsOn(k, w), own = e.len < LONG, o = lod ? 0.06 : 0.03;
    peak(k, e);
    baysOf(k, w).forEach(({ s0, s1, rows, slider }, i) => {
      const paint = (Math.floor(i / 2) + w.i) % 2 ? GREIGE : BLUE;
      if (lod) {
        const bw = s1 - s0, fh = Math.round((rows[1][0] - rows[0][0]) * 10) / 10, h = Math.round((rows[1][1] - rows[1][0]) * 10) / 10, { frame, room } = st.win;
        const id = k.kit.id(`el${bw}|${fh}|${h}|${frame}|${room}`, { mode: MODE.punched, floorH: fh, w: bw, h, sill: 0, recess: 0.05, cols: 1, rows: 1, trim: frame, trimBits: 0, frame, frameW: 0.07, seed: 3, lit: 0.9, room, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: 0 });
        m.paint(paint, id, bw).wall(e, s0, s1, rows[0][0], under, i * bw, 0, o);
        return;
      }
      rows.forEach(([y0, y1], j) => {
        k.pane(e, s0, s1, y0, y1, o, st.win, MODE.punched);
        const top = rows[j + 1]?.[0] ?? under;
        if (top > y1 + 0.2) m.paint(paint).wall(e, s0, s1, y1, top, s0, y1, o);
        m.paint(FRAME);
        for (const s of slider && j === 0 ? [(s0 + s1) / 2] : [s0 + 0.6, s1 - 0.6]) m.wall(e, s - 0.05, s + 0.05, y0, y1, 0, 0, 0.05);
        m.wall(e, s0, s1, y1 - 0.06, y1 + 0.02, 0, 0, 0.055);
        m.wall(e, s0, s1, y0 - 0.02, y0 + 0.06, 0, 0, 0.055);
        const s = own && i ? s0 - 0.6 : s1 + 0.6;
        if ((i + j + w.i) % 3 === 0 && s > 0.6 && s + 0.6 < e.len && !doors.some((d) => Math.abs(d.s - s) < 1.5)) {
          const y = y0 + 0.45;
          m.paint(AC).relief(e, s - 0.33, s + 0.33, y, y + 0.42, 0.3);
          m.paint(GRILLE).wall(e, s - 0.28, s + 0.28, y + 0.05, y + 0.37, 0, 0, 0.31);
        }
      });
      const lo = rows[0][0] - 0.1;
      m.paint(brick).relief(e, s0 - 0.22, s0, lo, under, 0.12);
      m.relief(e, s1, s1 + 0.22, lo, under, 0.12);
    });
    if (lod === 0) for (const d of doors) {
      const y = d.ground + d.rise + d.h + 0.6;
      m.paint(DARK);
      for (const q of [-0.7, 0.7]) m.beam(at(e, d.s + q, y, 0.95), at(e, d.s + q, y + 0.9, 0.02), 0.04);
    }
  }
}

export default {
  id: 'osm:way/275612318',
  keepCorrections: true,
  arrange(city, model, reg) {
    for (const d of model.detail ?? []) {
      const st = cloneStyle(d.style);
      st.win = { ...st.win, mode: MODE.none, w: 2.7, h: 1.5, sill: 0.5, cols: 1, rows: 1, trimBits: 0, fit: 1, recess: 0.1 };
      st.bay = 4.3; st.bands = false; st.plinthH = 0;
      if (st.ground) st.ground = { ...st.ground, win: { ...st.win }, bay: 4.3 };
      reg(d, st);
      d.style = st;
      for (const w of d.walls) { w.style = st; w.bays = undefined; }
      const slab = d.roof.slab;
      if (slab) d.roof = { ...d.roof, slab: { ...slab, strips: slab.strips.flatMap((t) => {
        const { e, q } = t, c = e.len / 2, a = c - halfPeak(e), b = c + halfPeak(e);
        if (!endWall(e) || t.s0 > a - 0.5 || t.s1 < b + 0.5) return [t];
        opened.add(e);
        return [{ ...t, s1: a, cap1: false, q: [q[0], pt2(e, a, 0), pt2(e, a, slab.depth), q[3]] }, { ...t, s0: b, cap0: false, q: [pt2(e, b, 0), q[1], q[2], pt2(e, b, slab.depth)] }];
      }) } };
    }
    D.prepare(city, model, reg, { doors: 'none', bands: true });
  },
  draw,
} satisfies Site;
