import { SURF, at, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const DARK: Surf = { s: SURF.metal, c: 0x2c2e31 };
const COPING: Surf = { s: SURF.metal, c: 0x5e4a3e };
const STACK: Surf = { s: SURF.metal, c: 0x6f7376 };

const ROWS: [number, number, number, number][] = [[4, -1295.3, 1908.5, 1915], [6, -1294.6, 1938.5, 1945], [6, -1294.3, 1952.5, 1958.5]];

function stacks(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  for (const [p, x, z0, z1] of ROWS) {
    if (p !== k.mass.part) continue;
    const len = z1 - z0;
    if (k.lod > 0) {
      const sheet = (a: number, b: number, lo: number, hi: number) => {
        const q: P3[] = [[x, lo, a], [x, hi, a], [x, hi, b], [x, lo, b]];
        m.faceTo(q, 1, 0, 0); m.faceTo(q, -1, 0, 0);
      };
      m.paint(DARK); sheet(z0 - 0.3, z1 + 0.3, y - 0.1, y + 0.5);
      m.paint(STACK);
      if (k.lod === 2) sheet(z0, z1, y + 0.5, y + 2);
      else for (let i = 0, n = Math.round(len / 0.8); i <= n; i += 2) { const z = z0 + (len * i) / n; sheet(z - 0.25, z + 0.25, y + 0.5, y + 2.1 + ((i * 7) % 3) * 0.12); }
      continue;
    }
    m.paint(DARK).box(x, y - 0.1, (z0 + z1) / 2, 0.9, 0.6, len + 0.6);
    const n = Math.round(len / 0.8);
    for (let i = 0; i <= n; i++) {
      const z = z0 + (len * i) / n, h = 1.6 + ((i * 7) % 3) * 0.12;
      m.paint(STACK).cyl(x, y + 0.5, z, 0.17, 0.15, h, 8, false);
      m.paint(DARK).cyl(x, y + 0.5 + h, z, 0.15, 0.15, 0.08, 8);
    }
  }
}

function frame(k: MassSite, w: Wall) {
  const wins = D.windows(k, w, { where: (o) => o.height > 3 && o.o === 0 });
  if (wins.length < 2) return;
  const wall = D.palette(w).wall, top = wins[0].y1, foot = k.mass.foot - 0.3;
  const at0 = wins[0].s0 - 0.3, at1 = wins[wins.length - 1].s1 + 0.3;
  const mids = wins.slice(1).map((o, i) => (wins[i].s1 + o.s0) / 2);
  const gap = wins[1].s0 - wins[0].s1;
  D.pilasters(k, w, { at: mids, y0: foot, y1: top + 0.1, width: Math.min(0.5, gap - 0.08), d: 0.22, kind: 'plain', color: wall });
  D.pilasters(k, w, { at: [at0, at1], y0: foot, y1: top + 0.1, width: 0.5, d: 0.22, kind: 'plain', color: wall });
  D.course(k, w, { s0: Math.max(0, at0 - 0.25), s1: Math.min(w.e.len, at1 + 0.25), y: top + 0.3, h: 0.4, d: 0.22, color: wall });
}

function vestibule(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d || !(d.seat && d.seat > 1)) return;
  const e = d.wall.e, o = d.seat, y = k.model.base + 4.8;
  const c = (-1287.3 - e.a[0]) * e.tx + (1916.86 - e.a[1]) * e.tz, hw = 2.1;
  const put = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) => {
    const [x, , z] = at(e, (s0 + s1) / 2, 0, (o0 + o1) / 2);
    k.m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, k.lod ? 1 : 0);
  };
  k.m.paint(DARK);
  put(c - hw - 0.12, c + hw + 0.12, y - 0.4, y + 0.15, 0, o + 0.12);
  if (k.lod < 2) for (const s of [c - hw, c + hw]) put(s - 0.1, s + 0.1, k.mass.foot - 0.3, y - 0.4, o - 0.1, o + 0.08);
}

function build(k: MassSite) {
  const p = k.mass.part;
  if (p === 3) return;
  stacks(k);
  if (k.lod === 2) { if (p === 2) vestibule(k); return; }
  const walls = D.outerWalls(k);
  if (p === 0) for (const w of walls) frame(k, w);
  if (p === 2) vestibule(k);
  if (p !== 0) D.cornice(k, walls, { kind: 'modern', h: 0.22, d: 0.07, color: COPING });
  if (k.lod > 0) return;
  if (p === 1 || p === 2) D.surround(k, D.windows(k, walls), { sill: { kind: 'metal', color: DARK }, head: { kind: 'soldier', h: 0.3, d: 0.03 }, casing: false });
  else if (p >= 4) D.sill(k, D.windows(k, walls), { kind: 'brick', h: 0.15, d: 0.06 });
}

export default {
  id: 'osm:way/1553404885',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', trim: true, bands: true }); },
  draw: build,
} satisfies Site;
