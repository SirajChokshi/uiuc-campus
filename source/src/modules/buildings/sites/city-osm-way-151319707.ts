import { forced, layout } from '../model.ts';
import { MODE, SURF, TRIM, at, mixc, pt2, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xd8dcda };
const FASCIA: Surf = { s: SURF.plain, c: 0xc9cecd };
const CAP: Surf = { s: SURF.plain, c: 0xb4baba };
const RAIL: Surf = { s: SURF.plain, c: 0x8d9596 };
const PALE_RAIL: Surf = { s: SURF.plain, c: 0xb9bfbf };
const JOINT: Surf = { s: SURF.plain, c: 0xa8aeae };
const SAGE: Surf = { s: SURF.concrete, c: 0x8a948c };
const MILK = 0xd3e0dc, MILK_LOW = 0xc2cfc9, BEHIND = 0xa9b8b5;
const FRAME: Surf = { s: SURF.plain, c: 0xdfe6e3 };
const GLASS = 0x4f7a68;
const PAVE: Surf = { s: SURF.concrete, c: 0xa9a59d }, POT: Surf = { s: SURF.concrete, c: 0x8f8a80 }, SOIL: Surf = { s: SURF.gravel, c: 0x5a4a3a };
const LEAF: Surf = { s: SURF.foliage, c: 0x5d7a3c }, BLOOM: Surf = { s: SURF.plain, c: 0xd8b84a };
const POTS = [6.4, 9.0, 11.6], POT_OUT = 1.5;

const front = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);
}
function lid(m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, k, 0);
}
function block(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, d: number, lod: number, caps = true) {
  if (b - a < 0.01 || y1 - y0 < 0.01) return;
  if (lod === 2) { front(m, e, a, b, y0, y1, d + 0.06); return; }
  front(m, e, a, b, y0, y1, d);
  cheek(m, e, a, y0, y1, 0, d, -1);
  cheek(m, e, b, y0, y1, 0, d, 1);
  if (caps) { lid(m, e, a, b, y1, 0, d, 1); lid(m, e, a, b, y0, 0, d, -1); }
}
function strip(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number, lod: number) {
  if (lod < 2 && b - a > 0.01) front(m, e, a, b, y0, y1, o);
}

function clear(a: number, b: number, gaps: [number, number][]): [number, number][] {
  let out: [number, number][] = [[a, b]];
  for (const [g0, g1] of gaps) out = out.flatMap(([p, q]): [number, number][] => (g1 <= p || g0 >= q ? [[p, q]] : [[p, Math.min(q, g0)], [Math.max(p, g1), q]].filter(([u, v]) => v - u > 0.05) as [number, number][]));
  return out;
}
const r2 = (v: number) => Math.round(v * 50) / 50;

function curtain(k: MassSite, e: Edge, win: Win, a: number, b: number, y0: number, y1: number, g: { s0: number; bw: number; foot: number; sill: number; head: number; shift: number }, o = 0.02) {
  if (b - a < 0.02 || y1 - y0 < 0.02) return;
  const bw = r2(g.bw), sill = r2(g.sill - g.foot), h = r2(g.head - g.sill);
  const id = k.kit.id(`par-lounge|${bw}|${sill}|${h}|${win.seed}`, {
    ...win, mode: MODE.ribbon, w: bw, sill, h, floorH: sill + h + 0.6, cols: 1, rows: 1, recess: 0.04, group: 1, band: 0, lift: 0,
    trimBits: TRIM.spandrel, accent: 0x9fb3a8, frame: 0xc4cac8, frameW: 0.03, lit: 1, glass: GLASS,
  });
  k.m.paint(FASCIA, id, g.bw).wall(e, a, b, y0, y1, a - g.s0 + g.shift * g.bw, y0 - g.foot, k.lod === 2 ? o + 0.04 : o);
}

const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function apron(k: MassSite, e: Edge, a: number, b: number, reach: (s: number) => number) {
  const m = k.m, n = Math.max(1, Math.round((b - a) / 1.5)), rows = 3;
  const P = (i: number, j: number, dy = 0.03): P3 => { const s = a + ((b - a) * i) / n, o = (reach(s) * j) / rows; return at(e, s, ground(k, e, s, o) + dy, o); };
  m.paint(PAVE);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < rows; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
    m.faceTo([P(i, rows), P(i + 1, rows), P(i + 1, rows, -0.3), P(i, rows, -0.3)], e.nx, 0, e.nz);
  }
  for (const [i, g] of [[0, -1], [n, 1]]) m.faceTo([P(i, 0), P(i, rows), P(i, rows, -0.3), P(i, 0, -0.3)], e.tx * g, 0, e.tz * g);
}

function planter(k: MassSite, e: Edge, s: number) {
  const m = k.m, [x, z] = pt2(e, s, POT_OUT), y = k.groundY(x, z);
  if (k.col) { m.cyl(x, y - 0.3, z, 0.85, 0.85, 0.85, 8); return; }
  const n = k.lod ? 8 : 14;
  m.paint(POT); m.cyl(x, y - 0.3, z, 0.6, 0.9, 0.8, n, false);
  m.cyl(x, y + 0.44, z, 0.9, 0.9, 0.07, n);
  m.paint(SOIL); m.cyl(x, y + 0.5, z, 0.82, 0.82, 0.02, n);
  for (let i = 0; i < 16; i++) {
    const q = i * 2.4 + s, r = 0.68 * Math.sqrt(i / 16), h = 0.1 + ((i * 7) % 5) * 0.025, cx = x + Math.cos(q) * r, cz = z + Math.sin(q) * r;
    m.paint({ s: SURF.foliage, c: mixc(LEAF.c, 0x3f5a2c, (i % 3) / 2) }); m.cyl(cx, y + 0.5, cz, 0.26, 0.14, h, 6);
    if (i % 2) { m.paint(i % 4 === 1 ? BLOOM : { s: SURF.plain, c: 0xe6e0cc }); m.cyl(cx, y + 0.49 + h, cz, 0.08, 0.04, 0.05, 5); }
  }
}

const apronWall = (k: MassSite) => (k.mass.kind === 'connector' ? k.detail.walls.find((w) => !w.ring && w.e.nz > 0.7 && w.e.len > 12) : undefined);

function draw(k: MassSite) {
  const { m, lod, mass: q, detail: d } = k, top = k.top;
  if (q.kind === 'penthouse') return;
  const main = k.model.doors?.find((o) => o.main);
  const lobby = main ? main.ground + main.rise : q.y0 + 2.6;
  const aw = apronWall(k);
  if (aw && lod === 0) {
    apron(k, aw.e, 0, aw.e.len, (s) => 3.9 + s * 0.16);
    for (const s of POTS) planter(k, aw.e, s);
  }
  for (const w of d.walls) {
    if (w.ring) continue;
    const e = w.e, st = w.style, doors: Door[] = k.doors.filter((o) => o.wall === w);
    const gaps = doors.map((o): [number, number] => [o.s - o.w / 2 - 0.25, o.s + o.w / 2 + 0.25]);
    for (const r of w.runs) {
      if (r.hide >= q.y1 - 0.3) continue;
      const covered = r.hide > q.y0;
      const a = r.s0, b = r.s1, L = b - a;
      const wing = q.kind === 'connector';
      if (st.win.mode !== MODE.curtain) {
        if (wing && st.wall.s === SURF.panel_translucent) {
          const y0 = lobby + 0.2, y1 = top - 0.16, p0 = a + 0.5, cols = Math.round((b - p0) / 1.2), cw = (b - p0) / cols;
          const lines = [y0, y0 + 1.0, top - 0.95, y1], tone = (c: number): Surf => ({ s: SURF.plain, c });
          m.paint(tone(mixc(MILK, MILK_LOW, 0.4))); front(m, e, a, b, r.g0 - 0.6, top, lod === 2 ? 0.06 : 0.02);
          m.paint(FASCIA);
          block(m, e, a - 0.12, b, y1, top + 0.04, 0.1, lod);
          block(m, e, a - 0.12, p0, r.g0 - 0.6, y1, 0.1, lod, false);
          block(m, e, p0, b, r.g0 - 0.6, y0, 0.08, lod, false);
          if (lod === 2) continue;
          if (lod === 0) {
            const bands = 6, bh = (y1 - y0) / bands;
            for (let j = 0; j < bands; j++) { m.paint(tone(mixc(MILK_LOW, MILK, j / (bands - 1)))); front(m, e, p0, b, y0 + j * bh, y0 + (j + 1) * bh, 0.03); }
            const ghost = (u: number, v: number, h0: number, h1: number, upright: boolean) => {
              for (const [grow, f, o] of [[0.14, 0.15, 0.036], [0.07, 0.3, 0.04], [0, 0.45, 0.044]]) {
                m.paint(tone(mixc(mixc(MILK, MILK_LOW, 0.4), BEHIND, f)));
                if (upright) front(m, e, u - grow, v + grow, h0, h1, o); else front(m, e, u, v, h0 - grow, h1 + grow, o);
              }
            };
            for (let i = 2; i < cols; i += 3) ghost(p0 + i * cw - 0.1, p0 + i * cw + 0.1, y0, y1, true);
            for (const h of [y0 + 1.0, (y0 + y1) / 2 + 0.2, top - 0.95]) ghost(p0, b, h - 0.06, h + 0.06, false);
          }
          m.paint(FRAME);
          for (let i = 1; i < cols; i++) { const s = p0 + i * cw; front(m, e, s - 0.02, s + 0.02, y0, y1, 0.055); }
          for (const y of lines.slice(1, 3)) front(m, e, p0, b, y - 0.025, y + 0.025, 0.06);
        } else if (!covered) { m.paint(FASCIA); block(m, e, a, b, top - 0.5, top + 0.04, 0.1, lod); }
        continue;
      }
      const [n, bw, s0] = layout(a, b, st.bay, st.margin, st.win, forced(w, r));
      const entry = doors.find((o) => o.main && o.s > a && o.s < b);
      if (e.nz < -0.7) {
        const low = Math.min(top - 0.8, q.y0 + st.win.sill + st.win.h + 0.02);
        m.paint(SAGE); block(m, e, a, b, low, top - 0.8, 0.06, lod, false);
        m.paint(FASCIA); block(m, e, a, b, top - 0.8, top + 0.05, 0.12, lod);
        for (const [p, z] of clear(a, b, gaps)) block(m, e, p, z, r.g0 - 0.6, q.y0 + 0.45, 0.1, lod);
        if (lod === 2) continue;
        m.paint(PALE_RAIL);
        for (const [p, z] of clear(a, b, gaps)) block(m, e, p, z, q.y0 + 3.155, q.y0 + 3.245, 0.09, lod, false);
        m.paint(WHITE);
        for (let i = 0; i <= n; i++) {
          const s = Math.min(b - 0.08, Math.max(a + 0.08, s0 + i * bw));
          const hit = doors.find((o) => Math.abs(o.s - s) < o.w / 2 + 0.35);
          block(m, e, s - 0.08, s + 0.08, hit ? hit.ground + hit.rise + hit.h + 0.3 : r.g0 - 0.6, top + 0.15, 0.3, lod === 0 ? 0 : 2);
        }
        continue;
      }
      if (entry) {
        const y = entry.ground + entry.rise, p = entry.s - entry.w / 2, z = entry.s + entry.w / 2, sh = entry.shade;
        const under = sh ? sh.y : top - 0.8, D0 = sh ? sh.depth : 0.5, bar = y + entry.h + 0.16;
        if (lod === 0) apron(k, e, a - 0.2, b + 0.2, () => 2.0);
        const g = { s0: p, bw: entry.w / 4, foot: y, sill: y + 0.1, head: under, shift: 4 };
        const l0 = a + 0.22, r1 = b - 0.5;
        curtain(k, e, st.win, l0, p, y + 0.1, under, g);
        curtain(k, e, st.win, z, r1, y + 0.1, under, g);
        curtain(k, e, st.win, p - 0.05, z + 0.05, bar, under, g, 0.13);
        m.paint(FASCIA);
        block(m, e, r1, b + 0.1, y - 0.5, under, 0.12, lod, false);
        block(m, e, a - 0.16, l0, y - 0.5, under, 0.16, lod, false);
        if (lod === 2) continue;
        m.paint(CAP); block(m, e, a - 0.18, b + 0.12, top - 0.03, top + 0.06, D0 + 0.02, lod, false);
        m.paint(JOINT);
        for (let i = 1; i < 6; i++) { const s = a + (L * i) / 6; strip(m, e, s - 0.015, s + 0.015, under + 0.04, top - 0.03, D0 + 0.012, lod); }
        m.paint(WHITE);
        for (const x of [p - 0.04, z + 0.04]) block(m, e, x - 0.1, x + 0.1, y - 0.1, under, 0.23, lod, false);
        block(m, e, p, z, y + entry.h - 0.03, bar + 0.04, 0.23, lod);
        for (let i = 1; i < 4; i++) { const s = p + (entry.w * i) / 4; block(m, e, s - 0.05, s + 0.05, bar, under, 0.2, lod, false); }
        const lw = entry.w / 4;
        for (let i = 0; i < 4; i++) {
          const u = p + i * lw, v = u + lw;
          curtain(k, e, st.win, u, v, y + 0.1, y + entry.h, g, 0.115);
          m.paint(WHITE);
          front(m, e, u, u + 0.15, y, y + entry.h, 0.13); front(m, e, v - 0.15, v, y, y + entry.h, 0.13);
          front(m, e, u + 0.15, v - 0.15, y, y + 0.3, 0.13); front(m, e, u + 0.15, v - 0.15, y + entry.h - 0.16, y + entry.h, 0.13);
          front(m, e, u + 0.15, v - 0.15, y + 0.98, y + 1.06, 0.14);
        }
        for (const [u, v] of [[l0, p], [z, r1]]) {
          block(m, e, u, v, y - 0.5, y + 0.22, 0.12, lod, false);
          block(m, e, u, v, y + entry.h - 0.03, bar + 0.04, 0.14, lod, false);
        }
        continue;
      }
      const low = top - (wing ? 0.75 : 0.55);
      m.paint(FASCIA); block(m, e, a, b, low, top + 0.04, 0.1, lod);
      if (lod === 0) {
        m.paint(CAP); block(m, e, a, b, top - 0.04, top + 0.07, 0.13, lod, false);
        m.paint(JOINT); for (let i = 1; i < n; i++) { const s = s0 + i * bw; front(m, e, s - 0.015, s + 0.015, low, top - 0.04, 0.11); }
      }
      const kick = wing ? lobby + 0.2 : Math.max(r.g1, lobby - 0.6) + 0.35;
      const sill = kick + (wing ? 0.45 : 0.7);
      const g = { s0, bw, foot: wing ? lobby : kick - 0.3, sill, head: low, shift: (w.i * 7 + Math.round(a)) % 40 };
      if (covered) curtain(k, e, st.win, a, b, r.hide, low, g);
      else {
        const tight = doors.map((o): [number, number] => [o.s - o.w / 2 - 0.12, o.s + o.w / 2 + 0.12]);
        for (const [p, z] of clear(a, b, tight)) curtain(k, e, st.win, p, z, kick, low, g);
        for (const o of doors) if (o.s > a && o.s < b) {
          const t = o.ground + o.rise + o.h + 0.15, u = o.s - o.w / 2 - 0.12, v = Math.min(b, o.s + o.w / 2 + 0.12);
          curtain(k, e, st.win, u, v, t, low, g);
          if (lod < 2) { m.paint(WHITE); block(m, e, u, v, t - 0.12, t + 0.05, 0.2, lod); }
        }
        const open = clear(a, b, gaps);
        m.paint(FASCIA);
        for (const [p, z] of open) block(m, e, p, z, r.g0 - 0.6, kick, 0.1, lod, lod === 0);
        if (lod < 2) {
          m.paint(wing ? WHITE : RAIL);
          const rails = [sill, wing ? low - 0.7 : low - 1.6];
          for (const y of rails) for (const [p, z] of clear(a, b, y > kick + 2 ? [] : gaps)) block(m, e, p, z, y - 0.035, y + 0.035, 0.07, lod === 0 ? 0 : 2, false);
        }
      }
      if (lod === 2) continue;
      m.paint(WHITE);
      const hw = wing ? 0.07 : 0.1;
      for (let i = 0; i <= n; i++) {
        const s = Math.min(b - hw, Math.max(a + hw, s0 + i * bw));
        const hit = doors.find((o) => Math.abs(o.s - s) < o.w / 2 + 0.35);
        const y0 = hit ? hit.ground + hit.rise + hit.h + 0.2 : covered ? r.hide : r.g0 - 0.6;
        block(m, e, s - hw, s + hw, y0, wing ? low : top + 0.1, wing ? 0.16 : 0.34, lod, !wing);
      }
    }
  }
}

export default {
  id: 'osm:way/151319707',
  keepCorrections: true,
  arrange(_city, model) {
    for (const o of model.doors ?? []) {
      if (o.leaf === 'glass') o.color = 0xd6d8d6;
      if (o.main && o.shade && !o.shade.posts.length) {
        const top = model.masses[o.mass].y1, y = Math.max(o.ground + o.rise + o.h + 0.8, top - 0.8);
        o.shade = { ...o.shade, s0: -0.16, s1: o.wall.e.len + 0.1, y, depth: 0.5, fascia: top - y, surf: { ...WHITE }, under: { ...FASCIA } };
      }
    }
  },
  draw,
  collide(k) {
    const aw = apronWall(k);
    if (aw) for (const s of POTS) planter(k, aw.e, s);
  },
} satisfies Site;
