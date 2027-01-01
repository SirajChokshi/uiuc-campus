import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

type Q = [number, number];
const SIDING: Surf = { s: SURF.siding, c: 0xb3aa9e };
const INNER: Surf = { s: SURF.siding, c: 0x9c948a };
const PALE: Surf = { s: SURF.plain, c: 0xdcd8cd };
const RAIL: Surf = { s: SURF.plain, c: 0x7a756d };
const SLAB: Surf = { s: SURF.concrete, c: 0xa8a49b };
const BAND: Surf = { s: SURF.plain, c: 0xbdb8ae };
const FENCE: Surf = { s: SURF.wood, c: 0x7a746c };
const F = 3.1;

const frame = (e: Edge, p: Q, q: Q) => edgeAB(pt2(e, p[0], p[1]), pt2(e, q[0], q[1]));

function fin(m: MeshBuf, e: Edge, p: Q, q: Q, y0: number, y1: number, t = 0.12) {
  const f = frame(e, p, q), L = f.len;
  m.paint(SIDING).faceTo([at(f, 0, y0, t), at(f, L, y0, t), at(f, L, y1, t), at(f, 0, y1, t)], f.nx, 0, f.nz);
  m.paint(INNER).faceTo([at(f, 0, y0, -t), at(f, L, y0, -t), at(f, L, y1, -t), at(f, 0, y1, -t)], -f.nx, 0, -f.nz);
  m.paint(PALE);
  m.faceTo([at(f, L, y0, -t), at(f, L, y0, t), at(f, L, y1, t), at(f, L, y1, -t)], f.tx, 0, f.tz);
  m.faceTo([at(f, 0, y0, -t), at(f, 0, y0, t), at(f, 0, y1, t), at(f, 0, y1, -t)], -f.tx, 0, -f.tz);
}

function railing(k: MassSite, w: Wall, y: number, ...pts: Q[]) {
  D.railing(k, w, { path: pts.map(([s, o]): D.FloorPt => [s, y, o]), kind: 'picket', h: 1.0, pitch: 3.5, color: RAIL });
}

function slab(m: MeshBuf, e: Edge, pts: Q[], y: number, t = 0.22, band = BAND) {
  const top = pts.map(([s, o]) => at(e, s, y, o)), bot = pts.map(([s, o]) => at(e, s, y - t, o));
  const cx = top.reduce((a, p) => a + p[0], 0) / top.length, cz = top.reduce((a, p) => a + p[2], 0) / top.length;
  m.paint(SLAB).faceTo(top, 0, 1, 0); m.faceTo(bot, 0, -1, 0);
  m.paint(band);
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    m.faceTo([bot[i], bot[j], top[j], top[i]], (top[i][0] + top[j][0]) / 2 - cx, 0, (top[i][2] + top[j][2]) / 2 - cz);
  }
}

function cap(k: MassSite, e: Edge, pts: Q[], y: number, rise: number) {
  const m = k.m, c: Q = [pts.reduce((a, p) => a + p[0], 0) / 4, pts.reduce((a, p) => a + p[1], 0) / 4];
  const out = pts.map(([s, o], i): Q => { const ds = s - c[0], dO = o - c[1], l = Math.hypot(ds, dO); return [s + (ds / l) * 0.4, i < 2 ? -0.6 : o + (dO / l) * 0.4]; });
  slab(m, e, out, y + 0.22, 0.24, PALE);
  const r = out.map(([s, o]): P3 => at(e, s, y + 0.23, o));
  const mid = (a: Q, b: Q, t: number) => at(e, a[0] + (b[0] - a[0]) * t, y + 0.23 + rise, -0.8);
  const r0 = mid(out[0], out[1], 0.3), r1 = mid(out[0], out[1], 0.7);
  m.paint(k.detail.style.roof);
  m.faceTo([r[0], r[3], r0], 0, 1, 0); m.faceTo([r[3], r[2], r1, r0], 0, 1, 0); m.faceTo([r[2], r[1], r1], 0, 1, 0);
  m.faceTo([r[0], r0, r1, r[1]], 0, 1, 0);
}

function strip(k: MassSite, e: Edge, s: number, w: number, win: Win, acs: boolean) {
  const m = k.m, y = k.model.base, a = s - w / 2, b = s + w / 2;
  m.paint(PALE).wall(e, a, b, y, acs ? k.mass.y1 : y + 2 * F + 2.3, 0, 0, 0.02);
  for (let i = 0; i < 3; i++) {
    const lo = y + i * F + 0.85;
    k.pane(e, a + 0.04, b - 0.04, lo, lo + 1.4, 0.04, win, MODE.punched);
    if (acs && k.lod < 2) {
      m.paint({ s: SURF.plain, c: 0xc4c2bb }).relief(e, s - 0.34, s + 0.34, lo + 1.48, lo + 1.9, 0.3, k.lod > 0);
      if (!k.lod) m.paint({ s: SURF.louver, c: 0x7d7c78 }).wall(e, s - 0.29, s + 0.29, lo + 1.53, lo + 1.85, 0, 0, 0.305);
    }
  }
}

const ca = Math.cos(0.22), sa = Math.sin(0.22), SW = 3.3, SD = 2.1;
const L = (u: number, v: number): Q => [1.8 + u * ca - v * sa, -0.3 + u * sa + v * ca];
const back = (u: number): Q => L(u, -L(u, 0)[1] / ca);

function stack(k: MassSite, w: Wall, win: Win) {
  const e = w.e, m = k.m, y = k.model.base, top = k.mass.y1;
  const A0 = back(0), B0 = back(SW), C = L(SW, SD), E = L(0, SD);
  fin(m, e, A0, E, y - 0.6, top);
  fin(m, e, C, B0, y - 0.6, top);
  const pts = [A0, B0, C, E];
  slab(m, e, pts, y + 0.3, 0.9, SLAB);
  for (const i of [1, 2]) { slab(m, e, pts, y + i * F + 0.1, 0.3); railing(k, w, y + i * F + 0.1, L(0.12, SD - 0.1), L(SW - 0.12, SD - 0.1)); }
  cap(k, e, pts, top - 0.2, 0.55);
  for (let i = 0; i < 3; i++) k.pane(e, A0[0] + 0.7, A0[0] + 2.4, y + i * F + 0.3, y + i * F + 2.3, 0.03, win, MODE.punched);
  const a = B0[0] + 0.1, b = a + 1.6, f = L(SW, 1.1 / ca - L(SW, 0)[1] / ca);
  for (const i of [1, 2]) {
    const h = y + i * F + 0.1;
    k.pane(e, a + 0.35, b - 0.35, h, h + 2.05, 0.03, win, MODE.punched);
    slab(m, e, [[a, 0], [b, 0], [b, 1.1], f], h, 0.25);
    railing(k, w, h, [f[0] + 0.12, 1.05], [b - 0.05, 1.05], [b - 0.05, 0]);
  }
  k.pane(e, a + 0.4, b - 0.4, y + 0.85, y + 2.25, 0.03, win, MODE.punched);
}

function open(k: MassSite, w: Wall, a: number, len: number, win: Win, fence: boolean) {
  const e = w.e, m = k.m, y = k.model.base, d = 1.6, b = a + len;
  for (const i of [1, 2]) {
    const h = y + i * F + 0.1;
    slab(m, e, [[a, 0], [b, 0], [b, d], [a, d]], h, 0.25);
    m.paint(PALE).ebox(e, a, a + 0.1, h, h + 1.05, 0, d, 1);
    railing(k, w, h, [a + 0.1, d - 0.06], [b - 0.06, d - 0.06], [b - 0.06, 0]);
  }
  for (let i = 0; i < 3; i++) k.pane(e, a + len / 2 - 0.8, a + len / 2 + 0.8, y + i * F + 0.2, y + i * F + 2.2, 0.03, win, MODE.punched);
  if (!fence) return;
  m.paint(FENCE).ebox(e, a, a + 0.08, y - 0.4, y + 1.8, 0, d + 0.2, 1);
  m.ebox(e, a, b, y - 0.4, y + 1.8, d + 0.2, d + 0.28, 1);
  m.ebox(e, b - 0.08, b, y - 0.4, y + 1.8, 0, d + 0.2, 1);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const win: Win = { ...k.detail.style.win, frame: 0x6a6a68 };
  D.entrance(k, D.mainDoor(k), { kind: 'casing', head: 'plain', color: PALE });
  const y = k.model.base, top = k.mass.y1, m = k.m;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nz > 0.9) {
      if (k.lod === 2) {
        const pts = [back(0), back(SW), L(SW, SD), L(0, SD)];
        slab(m, e, pts, top, top - y + 0.5, SIDING);
        const f = frame(e, pts[3], pts[2]);
        m.paint({ s: SURF.plain, c: 0x5e5a55 });
        for (let i = 0; i < 3; i++) m.wall(f, 0.2, f.len - 0.2, y + i * F + (i ? 1.1 : 0.3), y + i * F + 2.8, 0, 0, 0.03);
        continue;
      }
      stack(k, w, win);
      strip(k, e, 9.0, 0.95, win, true);
      m.paint(PALE).relief(e, e.len - 0.3, e.len - 0.2, y, top, 0.1, true);
      D.eaves(k, w, { fascia: 0.24, frieze: 0.12, color: PALE });
    } else if (e.nx > 0.9) {
      if (k.lod === 2) {
        for (const i of [1, 2]) m.paint(PALE).ebox(e, 0.1, 3.5, y + i * F - 0.1, y + i * F + 1.1, 0, 1.6, 2);
        continue;
      }
      open(k, w, 0.1, 3.4, win, true);
      const d = 0.6;
      m.paint(SIDING).ebox(e, 5.8, 8.4, y - 0.4, top, 0, d, 1);
      cap(k, e, [[5.8, 0], [8.4, 0], [8.4, d], [5.8, d]], top - 0.2, 0.3);
      strip(k, frame(e, [0, d], [e.len, d]), 7.1, 1.1, win, false);
      open(k, w, 8.7, 2.6, win, false);
    }
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const y = k.model.base;
  for (const { e } of k.detail.walls) {
    if (e.nz > 0.9) for (const [p, q] of [[back(0), L(0, SD)], [back(SW), L(SW, SD)]]) { const f = frame(e, p, q); k.m.ebox(f, 0, f.len, y - 0.5, y + 3, -0.12, 0.12, 1); }
    else if (e.nx > 0.9) { k.m.ebox(e, 0.1, 3.5, y - 0.5, y + 1.8, 0, 1.85, 1); k.m.ebox(e, 5.8, 8.4, y - 0.5, y + 3, 0, 0.6, 1); }
  }
}

export default { id: 'osm:way/651220160', keepCorrections: true, arrange(city, model, reg) { D.prepare(city, model, reg, { noSign: true }); }, draw, collide } satisfies Site;
