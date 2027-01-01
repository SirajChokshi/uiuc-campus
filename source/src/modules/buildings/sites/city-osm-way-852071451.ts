import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Win } from './_api.ts';
import * as K from './_city-0-kit.ts';

const FRAME = 0xc2c7c2;
const STEEL: Surf = { s: SURF.plain, c: FRAME };
const STONE: Surf = { s: SURF.dressed, c: 0xcfc8b8 };
const AWNING: Surf = { s: SURF.plain, c: 0xa9b8bf };
const UNDER: Surf = { s: SURF.plain, c: 0x6d7472 };
const DARK: Surf = { s: SURF.plain, c: 0x2a3032 };
const D = 0.16, FH = 3.2, H = 2.0, SILL = 1.0, PITCH = 4.3;

interface Bay { a: number; b: number; door: boolean }

function bays(len: number, door?: { s: number; w: number }): Bay[] {
  const out: Bay[] = [];
  const fill = (s0: number, s1: number) => {
    const n = Math.max(1, Math.round((s1 - s0) / PITCH)), p = (s1 - s0) / n, w = Math.min(3.0, p - 1.1);
    if (w < 1.2) return;
    for (let i = 0; i < n; i++) { const c = s0 + p * (i + 0.5); out.push({ a: c - w / 2, b: c + w / 2, door: false }); }
  };
  if (!door) { fill(0, len); return out; }
  const half = Math.max(1.3, door.w / 2 + 0.45);
  fill(0, door.s - half - 0.5);
  out.push({ a: door.s - half, b: door.s + half, door: true });
  fill(door.s + half + 0.5, len);
  return out;
}

function pier(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, foot: number, brick: Surf, lod: number) {
  if (s1 - s0 < 0.2) return;
  const dark: Surf = { s: brick.s, c: shade(brick.c, 0.8) }, light: Surf = { s: brick.s, c: shade(brick.c, 1.04) };
  m.paint(dark).relief(e, s0, s1, y0, y1, D, lod > 0);
  for (let y = foot + 0.3; y < y1 - 0.25; y += 0.45) {
    if (y < y0) continue;
    m.paint(light);
    if (lod === 0) m.relief(e, s0, s1, y, y + 0.35, D + 0.03, true);
    else m.wall(e, s0, s1, y, y + 0.35, s0, y, D + 0.02);
  }
}

function awning(m: MeshBuf, e: Edge, a: number, b: number, y: number, o: number) {
  const lo = y - 0.72, out = o + 0.55;
  const P = (u: number, v: number, lift = 0) => at(e, a + (b - a) * u, y + (lo - y) * v + lift * 0.6, o + (out - o) * v + lift * 0.8);
  const face = (u0: number, u1: number, v0: number, v1: number, lift: number) => m.faceTo([P(u0, v0, lift), P(u1, v0, lift), P(u1, v1, lift), P(u0, v1, lift)], e.nx, 0.8, e.nz);
  m.paint(DARK).wall(e, a, b, y - 0.9, y, 0, 0, o + 0.01);
  m.paint(AWNING); face(0, 1, 0, 1, 0);
  m.paint(UNDER).faceTo([P(0, 0, -0.01), P(1, 0, -0.01), P(1, 1, -0.01), P(0, 1, -0.01)], -e.nx, -0.8, -e.nz);
  m.paint(STEEL);
  face(0, 0.08, 0, 1, 0.012); face(0.92, 1, 0, 1, 0.012); face(0.47, 0.53, 0, 1, 0.012);
  face(0, 1, 0, 0.08, 0.012); face(0, 1, 0.92, 1, 0.012); face(0, 1, 0.47, 0.53, 0.012);
}

function group(k: MassSite, like: Win, e: Edge, bay: Bay, y: number, seed: number, open: boolean) {
  const m = k.m, w = bay.b - bay.a, sw = Math.round((w / 3) * 100) / 100, a = (bay.a + bay.b) / 2 - 1.5 * sw;
  const o = k.lod === 0 ? 0.02 : k.lod === 1 ? 0.05 : 0.1;
  const win: Win = { ...like, floorH: FH, w: sw, h: H, sill: 0.6, recess: 0.04, cols: 2, rows: 4, trimBits: 0, frame: FRAME, frameW: 0.04, seed, group: 1 };
  const id = k.kit.id(`seed-house|${sw}|${seed}`, win);
  m.paint(STEEL, id, sw).wall(e, a, a + 3 * sw, y, y + H, 0, 0.6, o);
  if (k.lod === 2) return;
  m.paint(STEEL);
  for (const s of [a + sw, a + 2 * sw]) {
    if (k.lod === 0) m.relief(e, s - 0.06, s + 0.06, y, y + H, o + 0.05);
    else m.wall(e, s - 0.08, s + 0.08, y, y + H, 0, 0, o + 0.03);
  }
  if (k.lod === 0) {
    for (const s of [a, a + 3 * sw]) m.relief(e, s - 0.04, s + 0.04, y, y + H, o + 0.04);
    m.relief(e, a, a + 3 * sw, y + H - 0.04, y + H + 0.03, o + 0.04);
  }
  if (open && k.lod === 0) awning(m, e, a + sw + 0.08, a + 2 * sw - 0.08, y + H - 0.06, o + 0.01);
}

export default {
  id: 'osm:way/852071451',
  keepCorrections: true,
  arrange(city, model, reg) {
    K.prepare(city, model, reg, { doors: 'none' });
    for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) if (p.win) { p.id = 0; p.wall = w.style.wall; }
  },
  draw(k: MassSite) {
    const like = (k.model.detail ?? []).flatMap((d) => d.walls.flatMap((w) => w.fit?.panels ?? [])).find((p) => p.win)?.win;
    if (!like) return;
    const m = k.m, brick = k.detail.style.wall, foot = k.mass.y0, top = k.top - 0.1;
    const floors = k.mass.part === 1 ? 3 : 2;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (e.len < 4) continue;
      const run = w.runs.reduce((p, q) => (q.s1 - q.s0 > p.s1 - p.s0 ? q : p), w.runs[0]);
      if (!run) continue;
      const first = run.hide > foot ? floors - 1 : 0;
      if (first && k.mass.part !== 1) continue;
      const door = k.doors.find((o) => o.wall === w);
      const list = bays(e.len, door);
      const y0 = first ? Math.max(run.hide, foot + first * FH) : foot - 0.3;
      if (k.lod < 2) {
        let s = 0;
        for (const b of list) { pier(m, e, s, b.a - 0.06, y0, top, foot, brick, k.lod); s = b.b + 0.06; }
        pier(m, e, s, e.len, y0, top, foot, brick, k.lod);
      }
      const sunny = e.nz > 0.5 || e.nx < -0.5, wins: K.Opening[] = [];
      const soldier: Surf = { s: brick.s, c: shade(brick.c, 0.82) };
      list.forEach((b, i) => {
        let y = y0;
        const fill = (to: number) => { if (k.lod === 0 && to > y + 0.05) m.paint(brick).relief(e, b.a - 0.06, b.b + 0.06, y, to, 0.09); };
        for (let f = first; f < floors; f++) {
          if (f === 0 && b.door && door) { y = door.ground + door.rise + door.h + 0.45; continue; }
          const sill = foot + f * FH + (first ? 0.75 : SILL);
          fill(sill - 0.1);
          group(k, like, e, b, sill, 1 + ((i + f) % 3), sunny && f > 0 && (i + f) % 4 !== 3);
          wins.push(K.opening(w, b.a, b.b, sill, sill + H));
          y = sill + H;
          if (k.lod === 0) { m.paint(soldier).relief(e, b.a - 0.06, b.b + 0.06, y + 0.03, y + 0.25, 0.11); y += 0.25; }
        }
        fill(top);
      });
      K.budget(k, Infinity);
      K.sill(k, wins, { kind: 'stone', h: 0.12, d: 0.2, ext: 0.05, color: STONE });
      if (k.lod === 0 && !first && !door && list.length > 1) {
        const s = (list[0].b + list[1].a) / 2;
        m.paint({ s: SURF.plain, c: 0xb9b4a8 }).ebox(e, s - 0.05, s + 0.05, foot - 0.2, top - 0.6, D + 0.03, D + 0.12);
      }
    }
    for (const o of k.doors) K.entrance(k, o, { kind: 'casing', width: 0.14, d: 0.14, color: { s: SURF.plain, c: 0x5a4a40 } });
  },
} satisfies Site;
