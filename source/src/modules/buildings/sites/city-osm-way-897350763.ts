import * as D from './_city-0-kit.ts';
import { SURF, at, pt2, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe9 };
const SHUTTER: Surf = { s: SURF.louver, c: 0x56626c };
const BRICK: Surf = { s: SURF.brick, c: 0xb56a52 };
const CAP: Surf = { s: SURF.concrete, c: 0xb5ab98 };
const STONE: Surf = { s: SURF.stone, c: 0xc9b998 };

const C = 6.6, HW = 2.95, RISE = 1.65, G0 = C - HW, G1 = C + HW, X1 = 10.65;
const FR = 1.65, LIP = 0.2, OUT = FR + LIP, KICK = 0.15;

function porch(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, col = !!k.col, st = k.detail.style, R = k.detail.roof;
  const F = d.ground + d.rise + 0.02, foot = d.ground - 0.6;
  const P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  const E = R.eave, pitch = (R.heightAt(...pt2(e, C, -3)) - R.heightAt(...pt2(e, C, -1))) / 2;
  const ext = (o: number) => E - KICK * o;
  const base = ext(OUT), slope = RISE / HW, g = (s: number) => base + RISE - slope * Math.abs(s - C);
  const ceil = base - 0.24, beam = ceil - 0.2, po = FR - 0.1;
  const far = !col && lod > 1;

  const a = 3.6, mid = 8.9, b = 10.8, deep = 2.1, shallow = 1.8;
  m.paint(STONE);
  if (far) m.ebox(e, a, b, foot, F, 0, deep, 1);
  else {
    m.ebox(e, a, mid, foot, F, 0, deep, 1);
    m.ebox(e, mid, b, foot, F, 0, shallow, 1);
    const n = Math.max(2, Math.ceil((F - d.ground) / 0.19));
    m.paint(CAP);
    for (let i = 1; i < n; i++) m.ebox(e, b + (i - 1) * 0.3, b + i * 0.3, foot, F - ((F - d.ground) * i) / n, 0.2, shallow - 0.1, 1);
    if (!col) {
      m.ebox(e, a - 0.04, mid + 0.04, F - 0.08, F + 0.01, 0, deep + 0.04);
      m.ebox(e, mid + 0.04, b + 0.04, F - 0.08, F + 0.01, 0, shallow + 0.04);
    }
  }
  m.paint(WHITE);
  for (const s of [4.98, 8.7, X1 - 0.1]) {
    if (far) { m.wall(e, s - 0.1, s + 0.1, F, beam, 0, 0, po); continue; }
    m.ebox(e, s - 0.09, s + 0.09, F, beam, po - 0.09, po + 0.09, 3);
    if (!col && lod === 0) { m.ebox(e, s - 0.12, s + 0.12, F, F + 0.22, po - 0.12, po + 0.12, 1); m.ebox(e, s - 0.115, s + 0.115, beam - 0.1, beam, po - 0.115, po + 0.115, 2); }
  }
  if (col) return;

  if (far) m.wall(e, G0, X1, beam, ceil, 0, 0, FR);
  else {
    m.ebox(e, G0, X1, beam, ceil, FR - 0.18, FR, 2);
    for (const s of [G0, X1 - 0.18]) m.ebox(e, s, s + 0.18, beam, ceil, 0, FR - 0.18, 2);
    m.faceTo([P(G0, ceil, 0), P(X1, ceil, 0), P(X1, ceil, FR), P(G0, ceil, FR)], 0, -1, 0);
  }
  m.wall(e, G0, X1, ceil, base, 0, 0, FR);
  if (!far) {
    m.faceTo([P(G0, ceil, 0), P(G0, ceil, FR), P(G0, base, FR), P(G0, base, 0)], -e.tx, 0, -e.tz);
    m.faceTo([P(X1, ceil, 0), P(X1, ceil, FR), P(X1, ext(FR), FR), P(X1, E, 0)], e.tx, 0, e.tz);
  }
  m.paint(R.walls[0]?.surf ?? st.wall).faceTo([P(G0, base, FR), P(G1, base, FR), P(C, g(C), FR)], e.nx, 0, e.nz);

  const up = 0.03, Q = (s: number, o: number) => P(s, g(s) + up, o), X = (s: number, o: number) => P(s, ext(o) + up, o);
  const back = -(base + RISE - E) / pitch, inset = (E - base) / slope, L = G0 - LIP, lo = -LIP * slope / pitch;
  m.paint(st.roof);
  m.faceTo([Q(L, OUT), Q(C, OUT), Q(C, back), Q(L, lo)], -e.tx, 2, -e.tz);
  m.faceTo([Q(C, OUT), Q(G1, OUT), Q(G1 - inset, 0), Q(C, back)], e.tx, 2, e.tz);
  m.faceTo([X(G1 - inset, 0), X(X1 + LIP, 0), X(X1 + LIP, OUT), X(G1, OUT)], e.nx, 4, e.nz);
  if (far) return;

  m.paint(WHITE);
  const rim = (p: P3, q: P3, p2: P3, q2: P3, ns: number, no: number, T = 0.17) => {
    const dn = (r: P3): P3 => [r[0], r[1] - T, r[2]];
    m.faceTo([dn(p), dn(q), q, p], e.tx * ns + e.nx * no, 0, e.tz * ns + e.nz * no);
    m.faceTo([dn(p), dn(q), dn(q2), dn(p2)], 0, -1, 0);
  };
  rim(Q(L, 0.3), Q(L, OUT), Q(G0, 0.3), Q(G0, OUT), -1, 0, 0.22);
  rim(Q(L, OUT), Q(C, OUT), Q(L, FR), Q(C, FR), 0, 1);
  rim(Q(C, OUT), Q(G1, OUT), Q(C, FR), Q(G1, FR), 0, 1);
  rim(X(G1, OUT), X(X1 + LIP, OUT), X(G1, FR), X(X1 + LIP, FR), 0, 1, 0.22);
  rim(X(X1 + LIP, OUT), X(X1 + LIP, 0.3), X(X1, OUT), X(X1, 0.3), 1, 0, 0.22);
}

function windowsOn(k: MassSite, w: Wall, shutters: boolean) {
  const { m, lod } = k, e = w.e;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const c = p.a + p.bw / 2, a = c - p.win.w / 2, b = c + p.win.w / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h, t = 0.08;
    if (shutters) { m.paint(SHUTTER).relief(e, a - t - 0.38, a - t, y0, y1, 0.05, lod > 0); m.relief(e, b + t, b + t + 0.38, y0, y1, 0.05, lod > 0); }
    m.paint(WHITE).relief(e, a - t - 0.03, b + t + 0.03, y0 - 0.07, y0, 0.08, true);
    m.relief(e, a - t, b + t, y1, y1 + 0.1, 0.04, true);
    m.wall(e, a - t, a, y0, y1, 0, 0, 0.03); m.wall(e, b, b + t, y0, y1, 0, 0, 0.03);
    if (p.win.w > 2) for (const sg of [-1, 1]) {
      const u = c + sg * 0.52, v = c + sg * p.win.w / 2, h = (y0 + y1) / 2;
      m.wall(e, u - 0.05, u + 0.05, y0, y1, 0, 0, 0.03);
      m.wall(e, Math.min(u, v), Math.max(u, v), h - 0.03, h + 0.03, 0, 0, 0.025);
    }
  }
}

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  const d = D.mainDoor(k);
  if (!d) return;
  porch(k, d);
  D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.12, d: 0.05, color: WHITE });
  if (k.col) return;
  const { m, lod } = k, B0 = k.mass.y0;
  const w = k.detail.walls.find((w) => w.e.nx < -0.9);
  if (lod < 2) { windowsOn(k, d.wall, true); if (w) windowsOn(k, w, false); }
  if (w) {
    const g = w.e, c = g.len / 2 - 1.15, top = k.detail.roof.top + 0.5, y = k.mass.y1 + 0.3, y2 = y + 0.55;
    const Q = (s: number, h: number, o: number) => at(g, c + s, h, o);
    if (lod > 1) { m.paint(BRICK).ebox(g, c - 0.45, c + 0.45, B0 - 0.5, top, -0.2, 0.5, 1); return; }
    m.paint(BRICK).ebox(g, c - 0.6, c + 0.6, B0 - 0.5, y, -0.2, 0.5, 1);
    m.ebox(g, c - 0.35, c + 0.35, y, top, -0.2, 0.45, 1);
    if (lod < 2) {
      for (const s of [-1, 1]) m.faceTo([Q(s * 0.6, y, 0.5), Q(s * 0.35, y2, 0.46), Q(s * 0.35, y2, 0), Q(s * 0.6, y, 0)], g.tx * s, 0.5, g.tz * s);
      m.faceTo([Q(-0.6, y, 0.5), Q(0.6, y, 0.5), Q(0.35, y2, 0.46), Q(-0.35, y2, 0.46)], g.nx, 0, g.nz);
      m.paint(CAP).ebox(g, c - 0.4, c + 0.4, top, top + 0.1, -0.25, 0.5);
    }
  }
}

export default {
  id: 'osm:way/897350763',
  arrange(city, model, reg) {
    for (const o of D.prepare(city, model, reg, { doors: 'main', noSteps: true })) {
      model.terraces = [...(model.terraces ?? []), { at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 2, hd: 1 }];
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
