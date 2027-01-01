import { SURF, at, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';


function mullions(k: MassSite, wins: D.Opening[], each: number, color: number) {
  if (k.col || k.lod > 1) return;
  const m = k.m;
  m.paint({ s: SURF.plain, c: color });
  for (const w of wins) {
    const n = Math.round(w.width / each), o = w.o + (k.lod === 0 && k.fine ? -Math.min(0.06, (w.win?.recess ?? 0.1) * 0.6) : 0.03);
    for (let i = 1; i < n; i++) { const s = w.s0 + (w.width * i) / n; m.wall(w.wall.e, s - 0.06, s + 0.06, w.y0, w.y1, 0, 0, o); }
  }
}

function build(k: MassSite) {
  const d = D.mainDoor(k), front = D.frontWall(k);
  if (d) {
    const f = D.stoop(k, d, { width: 2.2, landing: 1.0, rails: 'none', color: { s: SURF.concrete, c: 0xb0aa9e } });
    D.entrance(k, d, { kind: 'casing', head: 'cornice', width: 0.16, color: 0xf2f0ea });
    if (f) for (const s of [f.s0 - 0.18, f.s1 + 0.18]) {
      const e = d.wall.e, m = k.m, top = f.top + 0.45, out = f.landing + 0.3;
      m.paint({ s: SURF.brick, c: 0xb08a74 }); m.ebox(e, s - 0.18, s + 0.18, d.ground - 0.5, top, out - 0.36, out, 1);
      if (k.col || k.lod === 2) continue;
      m.paint({ s: SURF.stone, c: 0xb8b2a6 }); m.ebox(e, s - 0.21, s + 0.21, top, top + 0.07, out - 0.39, out + 0.03, 0);
      const [x, , z] = at(e, s, top, out - 0.18);
      m.paint({ s: SURF.plain, c: 0x2a2a2a }); m.box(x, top + 0.07, z, 0.06, 0.08, 0.06, 1, 0, 3);
      m.paint({ s: SURF.lamp, c: 0xe8dcc0 }); m.box(x, top + 0.15, z, 0.14, 0.18, 0.14, 1, 0, 3);
      m.paint({ s: SURF.plain, c: 0x2a2a2a }); m.cyl(x, top + 0.33, z, 0.13, 0.02, 0.1, 4, false);
    }
  }
  const wins = D.windows(k, front);
  mullions(k, wins, 0.75, 0xf2f0ea);
  if (!k.col && k.lod === 0) {
    k.m.paint({ s: SURF.plain, c: 0xf2f0ea });
    for (const w of wins) {
      const n = Math.round(w.width / 0.75), u = w.width / n, o = w.o + (k.fine ? -Math.min(0.06, (w.win?.recess ?? 0.1) * 0.6) : 0.03);
      for (let i = 0; i < n; i++) for (const t of [1, 2]) { const s = w.s0 + u * (i + t / 3); k.m.wall(w.wall.e, s - 0.018, s + 0.018, w.y0 + w.height / 2, w.y1, 0, 0, o); }
    }
  }
  for (const w of wins) if (w.o > 0.3 && !k.col) {
    const e = w.wall.e, m = k.m, a = w.s0 - 0.3, b = w.s1 + 0.3, y = w.y1 + 0.2;
    m.paint({ s: SURF.plain, c: 0xf2f0ea }); m.ebox(e, a, b, y - 0.12, y, 0, w.o + 0.1, 2);
    m.paint({ s: SURF.shingle, c: 0x4a4a50 });
    m.faceTo([at(e, a, y, w.o + 0.1), at(e, b, y, w.o + 0.1), at(e, b - 0.3, y + 0.3, 0), at(e, a + 0.3, y + 0.3, 0)], 0, 1, 0);
    if (k.lod === 0) for (const [s, g] of [[a + 0.1, -1], [b - 0.1, 1]]) {
      const q = (o0: number, o1: number, y0: number, y1: number, d: number) => [at(e, s + g * d, y0, o0), at(e, s + g * d, y0, o1), at(e, s + g * d, y1, o1), at(e, s + g * d, y1, o0)];
      m.paint({ s: SURF.plain, c: 0xf2f0ea }); m.faceTo(q(0.08, w.o - 0.08, w.y0 - 0.06, w.y1 + 0.06, 0.012), e.tx * g, 0, e.tz * g);
      m.paint({ s: SURF.glass, c: 0x3c464e }); m.faceTo(q(0.15, w.o - 0.15, w.y0 + 0.02, w.y1 - 0.02, 0.02), e.tx * g, 0, e.tz * g);
    }
    m.paint({ s: SURF.shingle, c: 0x4a4a50 });
    for (const [s, g] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, y, 0), at(e, s, y, w.o + 0.1), at(e, s - g * 0.3, y + 0.3, 0)], e.tx * g, 1, e.tz * g);
    m.paint({ s: SURF.plain, c: 0xf2f0ea }); m.ebox(e, a + 0.08, b - 0.08, w.y0 - 0.2, w.y0 - 0.1, 0, w.o + 0.03, 0);
    if (d) { m.paint(D.palette(w.wall).wall); m.ebox(e, a + 0.1, b - 0.1, w.y0 - 0.85, w.y0 - 0.2, 0, w.o - 0.02, 3); m.paint(D.palette(w.wall).base); m.ebox(e, a + 0.1, b - 0.1, d.ground - 0.3, w.y0 - 0.85, 0, w.o - 0.02, 3); }
  }
  D.surround(k, wins, { casing: 0.12, head: 'cap', sill: 'wood', color: 0xf2f0ea });
  if (k.mass.part === 0) D.eaves(k, D.outerWalls(k), { frieze: 0.25, color: 0xf2f0ea });
}

export default {
  id: 'osm:way/897350436',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
