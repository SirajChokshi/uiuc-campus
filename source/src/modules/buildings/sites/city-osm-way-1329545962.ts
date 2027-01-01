
import { MODE, SURF, at, cloneStyle, shade, type City, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import type { Fit } from '../place.ts';
import * as D from './_city-0-kit.ts';

const STONE: Surf = { s: SURF.stone, c: 0xcfc6b2 };
const TRIM = 0xe6e1d6, DARK: Surf = { s: SURF.plain, c: 0x2e2c2a }, UNIT: Surf = { s: SURF.plain, c: 0xc9c6bd };
const STACKS: [number, number][] = [[606.2, -1420.6], [626.4, -1420.5], [606.4, -1409.6], [626.6, -1409.5]];

function entries(k: MassSite) {
  for (const d of k.doors) {
    const main = d.main;
    D.stoop(k, d, { width: main ? 3.2 : 1.9, landing: main ? 1.3 : 1.0, rails: main ? 'both' : 'none', rail: 'iron' });
    const top = D.entrance(k, d, { kind: 'modern', head: 'plain', transom: main ? 0.35 : false, sidelights: main, color: TRIM });
    D.hood(k, d, { kind: 'canopy', y: top ?? undefined, width: main ? 3.6 : 1.9, depth: main ? 1.5 : 0.9, color: 0x5a4a3c });
  }
}

function stacks(k: MassSite) {
  const m = k.m, R = k.detail.roof, brick = k.detail.style.wall;
  for (const [x, z] of STACKS) {
    const y = R.heightAt(x, z), top = y + 1.15;
    m.paint(brick).box(x, y - 0.3, z, 1.3, top - y + 0.3, 0.7, 1, 0, k.lod ? 1 : 3);
    if (k.lod) continue;
    m.paint(STONE).box(x, top, z, 1.44, 0.12, 0.84, 1, 0, 0);
    m.paint(DARK);
    for (const o of [-0.35, 0, 0.35]) m.box(x + o, top + 0.12, z, 0.2, 0.22, 0.24);
  }
}

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

function lay(city: City, model: Model, w: Wall, door: number) {
  const st = w.style, fit = fitOf(w), y0 = model.base, fh = st.floorH;
  const like: Win = { ...st.win, trimBits: 0 }, stair: Win = { ...like, w: 1.1 };
  const ids = [city.addStyle(like), city.addStyle(stair)];
  const grid = (a: number, b: number, n: number, row: number, win: Win, id: number) => {
    const base = y0 + row * fh, rows = st.floors - row, top = y0 + st.floors * fh;
    fit.cuts.push({ s0: a, s1: b, y0: base, y1: top });
    fit.panels.push({ src: {}, index: fit.panels.length, s0: a, s1: b, y0: base, y1: top, wall: st.wall, depth: 0, win, id, rows, n, bw: (b - a) / n, a, base, pattern: 'punched', blank: false });
  };
  for (const [a, b] of [[0.6, door - 1.9], [door + 1.9, w.e.len - 0.6]]) grid(a, b, Math.max(1, Math.round((b - a) / 4)), 0, like, ids[0]);
  grid(door - 1, door + 1, 1, 1, stair, ids[1]);
}

export default {
  id: 'osm:way/1329545962',
  style(st) {
    if (!st.ground) return;
    st.floors += 1;
    delete st.ground;
  },
  arrange(city, model, reg) {
    const d = model.detail![0], blank = cloneStyle(d.style);
    blank.win.mode = MODE.none;
    reg(d, blank);
    for (const o of model.doors ?? []) { lay(city, model, o.wall, o.s); o.wall.style = blank; }
    D.prepare(city, model, reg, { doors: 'all', bands: true, trim: true, cornice: true });
  },
  draw(k) {
    D.budget(k, [7000, 800, 150]);
    entries(k);
    if (k.lod === 2) return;
    stacks(k);
    const walls = D.outerWalls(k), wins = D.windows(k, walls), brick = k.detail.style.wall;
    D.eaves(k, walls, { fascia: 0.24, frieze: 0.2, brackets: 'none', color: TRIM, soffit: 0xd8d2c6 });
    D.course(k, walls, { y: k.model.base + 0.55, h: 0.12, d: 0.06, color: STONE });
    D.sill(k, wins, { kind: 'stone', color: STONE });
    D.head(k, wins, { kind: 'soldier', color: { s: brick.s, c: shade(brick.c, 0.82) } });
    if (k.lod) return;
    for (const w of wins) {
      if (!w.floor || w.width < 1.5 || (Math.round(w.s) * 7 + w.floor * 3 + Math.round(w.wall.e.len)) % 5) continue;
      const e = w.wall.e, y = w.sill - 0.62;
      k.m.paint(UNIT).relief(e, w.s - 0.32, w.s + 0.32, y, y + 0.38, 0.22);
      k.m.paint(DARK).wall(e, w.s - 0.26, w.s + 0.26, y + 0.06, y + 0.32, 0, 0, 0.225);
    }
    const d = D.mainDoor(k);
    if (d) {
      const e = d.wall.e, G = (s: number, o: number): P3 => { const p = at(e, s, 0, o); p[1] = k.groundY(p[0], p[2]) + 0.05; return p; };
      k.m.paint({ s: SURF.concrete, c: 0xb8b3a9 }).faceTo([G(d.s - 0.9, 1), G(d.s + 0.9, 1), G(d.s + 0.9, 4.5), G(d.s - 0.9, 4.5)], 0, 1, 0);
    }
  },
  collide: entries,
} satisfies Site;
