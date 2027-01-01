import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type Site, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = { s: SURF.plain, c: 0xf2f0ea };

function shell(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, caps = '') {
  const m = k.m;
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  for (const [s, g] of [[s0, -1], [s1, 1]]) m.faceTo([at(e, s, y0, 0), at(e, s, y0, d), at(e, s, y1, d), at(e, s, y1, 0)], e.tx * g, 0, e.tz * g);
  for (const c of caps) { const y = c === 't' ? y1 : y0; m.faceTo([at(e, s0, y, 0), at(e, s1, y, 0), at(e, s1, y, d), at(e, s0, y, d)], 0, c === 't' ? 1 : -1, 0); }
}

function casings(k: MassSite, walls: Wall[]) {
  const m = k.m;
  for (const w of walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id) continue;
    const a = p.a + (p.bw - p.win.w) / 2, b = a + p.win.w, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
    m.paint(WHITE).wall(w.e, a - 0.08, b + 0.08, y0 - 0.13, y1 + 0.09, 0, 0, 0.05);
    m.paint(p.wall, p.id, p.bw).wall(w.e, a, b, y0, y1, p.bw * (p.index % 20) + a - p.a, p.win.sill, 0.1);
  }
}

function portico(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return null;
  const p = D.porch(k, door, { width: 3.0, depth: 1.8, height: 2.5, roof: 'flat', posts: k.lod === 1 ? 'square' : 'round', rail: 'none', stair: 2.2, color: WHITE, roofColor: WHITE });
  if (!p) D.stoop(k, door, { rails: 'none' });
  if (k.lod === 1) {
    const e = door.wall.e, y = door.ground + door.rise, h = door.w / 2;
    k.m.paint(WHITE).wall(e, door.s - h - 0.3, door.s + h + 0.3, y, y + door.h + 0.3, 0, 0, 0.01);
    k.m.paint({ s: SURF.plain, c: 0x2e3a34 }).wall(e, door.s - h, door.s + h, y, y + door.h, 0, 0, 0.04);
  } else D.entrance(k, door, { kind: 'pilaster', head: 'cornice', color: WHITE });
  return p && { p, e: door.wall.e };
}

function bay(k: MassSite) {
  if (k.mass.part !== 0) return;
  const m = k.m, st = k.detail.style, e = edgeAB([1316.2, 998.4], [1316.2, 1006.8]), B = k.mass.y0, c = 4.2, a = c - 1.4, b = c + 1.4, d = 0.5, top = B + 2.75;
  if (k.col) { m.ebox(e, a, b, B - 0.5, top, 0, d); return; }
  const w = 0.72, h = 1.55;
  if (k.lod) {
    m.paint(st.wall); shell(k, e, a, b, B - 0.5, B + 0.95, d);
    m.paint(WHITE); shell(k, e, a, b, B + 0.95, top, d);
    const pitch = 0.88, row = k.kit.id('f308-bay-row', { ...st.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.04, cols: 2, rows: 4, group: 1, trimBits: 0, band: 0, lift: 0, frame: WHITE.c, frameW: 0.06 });
    m.paint(WHITE, row, pitch).wall(e, c - 1.24, c + 1.24, B + 1.05, B + 1.05 + h, (pitch - w) / 2, 0, d + 0.02);
    m.paint(WHITE); shell(k, e, a - 0.1, b + 0.1, top, top + 0.14, d + 0.1, k.lod === 1 ? 'b' : '');
  } else {
    m.paint(st.wall).ebox(e, a, b, B - 0.5, B + 0.95, 0, d, 3);
    m.paint(WHITE).ebox(e, a, b, B + 0.95, top, 0, d, 3);
    const id = k.kit.id('f308-bay', { ...st.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.04, cols: 2, rows: 4, group: 1, trimBits: 0, band: 0, lift: 0, frame: WHITE.c, frameW: 0.06 });
    m.paint(WHITE, id, w);
    for (let i = 0; i < 3; i++) { const u = c + (i - 1) * 0.88 - w / 2; m.wall(e, u, u + w, B + 1.05, B + 1.05 + h, 0, 0, d + 0.02); }
    m.paint(WHITE).ebox(e, a - 0.1, b + 0.1, top, top + 0.14, 0, d + 0.1);
  }
  const y = top + 0.14, y2 = y + 0.4;
  m.paint({ s: SURF.plain, c: 0xd6d4cc });
  m.faceTo([at(e, a - 0.1, y, d + 0.1), at(e, b + 0.1, y, d + 0.1), at(e, b - 0.4, y2, 0), at(e, a + 0.4, y2, 0)], e.nx, 1, e.nz);
  m.faceTo([at(e, a - 0.1, y, 0), at(e, a - 0.1, y, d + 0.1), at(e, a + 0.4, y2, 0)], -e.tx, 1, -e.tz);
  m.faceTo([at(e, b + 0.1, y, 0), at(e, b + 0.1, y, d + 0.1), at(e, b - 0.4, y2, 0)], e.tx, 1, e.tz);
}

function draw(k: MassSite) {
  bay(k);
  const r = portico(k), m = k.m;
  if (r) {
    const { p, e } = r, [x, z] = pt2(e, (p.s0 + p.s1) / 2, p.depth / 2 + 0.04), w = p.s1 - p.s0;
    m.paint(WHITE);
    if (k.lod === 2) shell(k, e, p.s0 - 0.08, p.s1 + 0.08, p.top - 0.02, p.top + 0.28, p.depth + 0.1, 't');
    else if (k.lod === 1) {
      shell(k, e, p.s0 - 0.08, p.s1 + 0.08, p.top - 0.02, p.top + 0.28, p.depth + 0.1);
      shell(k, e, p.s0 - 0.18, p.s1 + 0.18, p.top + 0.28, p.top + 0.38, p.depth + 0.2, 't');
    } else {
      m.box(x, p.top - 0.02, z, w + 0.16, 0.3, p.depth + 0.12, 1, 0, 0);
      m.box(x, p.top + 0.28, z, w + 0.36, 0.1, p.depth + 0.32, 1, 0, 0);
    }
  }
  if (k.mass.part !== 0) return;
  const S = D.wallsFacing(k, 'S'), W = D.wallsFacing(k, 'W');
  D.eaves(k, S, { frieze: 0.3, color: WHITE });
  if (k.lod === 1) casings(k, S);
  else D.surround(k, D.windows(k, S), { head: false, sill: 'stone', casing: 0.07, color: WHITE });
  if (k.lod < 2) for (const w of W) {
    const e = w.e, T = k.mass.y1, c = e.len / 2;
    m.paint(WHITE);
    if (k.lod) { m.wall(e, -0.25, 0.7, T - 0.3, T, 0, 0, 0.25); m.wall(e, e.len - 0.7, e.len + 0.25, T - 0.3, T, 0, 0, 0.25); continue; }
    m.ebox(e, -0.25, 0.7, T - 0.3, T, 0, 0.25); m.ebox(e, e.len - 0.7, e.len + 0.25, T - 0.3, T, 0, 0.25);
    if (k.lod === 0) m.wall(e, c - 0.1, c + 0.1, T + 2.3, T + 2.8, 0, 0, 0.03);
  }
  const ws = D.windows(k, W).filter((q) => q.y0 < k.mass.y1 - 0.5 && q.y0 > k.mass.y0 + 3.2 && !q.o);
  for (const up of [true]) {
    const g = ws.filter((q) => q.y0 > k.mass.y0 + 3.2 === up);
    if (!g.length) continue;
    const e = g[0].wall.e, a = Math.min(...g.map((q) => q.s0)), b = Math.max(...g.map((q) => q.s1)), y0 = g[0].y0, y1 = g[0].y1;
    if (k.lod === 1) {
      m.paint(WHITE);
      m.wall(e, a - 0.1, b + 0.1, y1, y1 + 0.12, 0, 0, 0.06); m.wall(e, a - 0.2, b + 0.2, y0 - 0.13, y0, 0, 0, 0.1);
      m.wall(e, a - 0.1, a, y0, y1, 0, 0, 0.06); m.wall(e, b, b + 0.1, y0, y1, 0, 0, 0.06);
    } else D.surround(k, D.opening(g[0].wall, a, b, y0, y1), { head: false, sill: 'stone', casing: 0.1, color: WHITE });
    if (k.lod < 2) {
      m.paint(WHITE);
      const o = [...g].sort((u, v) => u.s0 - v.s0);
      for (let i = 1; i < o.length; i++) if (k.lod) m.wall(e, o[i - 1].s1, o[i].s0, y0, y1, 0, 0, 0.05); else m.relief(e, o[i - 1].s1, o[i].s0, y0, y1, 0.05, true);
    }
  }
}

export default {
  id: 'osm:way/904620229', keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw, collide: (k: MassSite) => { portico(k); bay(k); },
} satisfies Site;
