import { MODE, SURF, at, pt2, type Door, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2f0ea };
const GLASS: Surf = { s: SURF.glass, c: 0x5d6872 };
const STEP: Surf = { s: SURF.plain, c: 0x7d8599 };
const CLOTH: Surf = { s: SURF.plain, c: 0xe6dcc0 }, STRIPE: Surf = { s: SURF.plain, c: 0xcfc2a0 };
function dropLamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8, seat = d.seat ?? 0;
  const [cx, cz] = pt2(e, s, seat + 0.12);
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const q = m.idx[i] * 10;
    if (Math.abs(f[q] - cx) > 0.4 || Math.abs(f[q + 2] - cz) > 0.4 || f[q + 1] < y - 0.05 || f[q + 1] > y + 0.4) continue;
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf !== SURF.lamp && sf !== SURF.metal) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], oo = dx * e.nx + dz * e.nz - seat;
      inside = Math.abs(dx * e.tx + dz * e.tz - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && oo > -0.03 && oo < 0.28;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
  }
}

function dormer(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, R = k.detail.roof, s = d.s, o = -1.3;
  const P = (u: number, y: number, v: number): P3 => at(e, s + u, y, o + v);
  const c = P(0, 0, 0), foot = R.heightAt(c[0], c[2]), hw = 1.45, top = foot + 1.2, back = -3;
  m.paint(k.detail.style.wall);
  m.ebox(e, s - hw, s + hw, foot - 0.4, top, o + back, o, 3);
  const y0 = foot + 0.15, y1 = top - 0.15;
  for (const g of [-1, 1]) {
    const a = s + g * 0.55 - 0.42, b = a + 0.84;
    k.pane(e, a, b, y0, y1, o + 0.02, { ...k.detail.style.win, frame: WHITE.c }, MODE.punched);
    if (k.lod === 0) {
      m.paint(WHITE);
      for (let i = 1; i < 3; i++) m.wall(e, a + i * 0.28 - 0.015, a + i * 0.28 + 0.015, y0, y1, 0, 0, o + 0.03);
      m.wall(e, a - 0.08, a, y0, y1, 0, 0, o + 0.03); m.wall(e, b, b + 0.08, y0, y1, 0, 0, o + 0.03); m.wall(e, a - 0.08, b + 0.08, y1, y1 + 0.08, 0, 0, o + 0.03);
      m.wall(e, a, b, y1 - 0.27, y1 - 0.24, 0, 0, o + 0.032);
    }
  }
  m.paint(WHITE);
  if (k.lod < 2) m.ebox(e, s - 1.08, s + 1.08, y0 - 0.08, y0, o, o + 0.08, 0);
  const w = hw + 0.45, f = 0.45, lip = top + 0.16;
  m.ebox(e, s - w, s + w, top, lip, o + back, o + f, 2);
  m.paint(k.detail.style.roof);
  const r = 0.6, rf = -0.8, ry = lip + 0.4;
  m.faceTo([P(-w, lip, f), P(w, lip, f), P(r, ry, rf), P(-r, ry, rf)], e.nx, 2, e.nz);
  for (const g of [-1, 1]) m.faceTo([P(g * w, lip, f), P(g * w, lip, back), P(g * r, ry, back), P(g * r, ry, rf)], e.tx * g, 2, e.tz * g);
  m.faceTo([P(-r, ry, rf), P(r, ry, rf), P(r, ry, back), P(-r, ry, back)], 0, 1, 0);
}

function front(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, s = d.s, y = d.ground + d.rise, h = d.w / 2, L = e.len;
  const wins = D.windows(k, d.wall);
  if (wins.length < 2) return;
  const [A, B] = wins[0].s < wins[1].s ? wins : [wins[1], wins[0]];
  const sill = A.y0, head = A.y1, wall = d.wall.style.wall;
  dropLamp(k, d);
  m.paint(WHITE);
  for (const w of [A, B]) {
    const seat = w.win && m.facade ? m.facade.seat(w.win) : 0, o = w.o + (seat ? seat - 0.025 : 0.02);
    for (const i of [1, 2]) { const c = w.s0 + (w.width * i) / 3; m.wall(e, c - 0.07, c + 0.07, w.y0, w.y1, 0, 0, o); }
  }
  const g = 1.0, leaf = 0.12;
  m.paint(WHITE); m.wall(e, s - g, s + g, y, Math.max(head + 0.1, y + d.h + 0.1), 0, 0, leaf);
  m.paint(GLASS);
  m.wall(e, s - h + 0.14, s + h - 0.14, y + 1.0, head - 0.12, 0, 0, leaf + 0.01);
  for (const q of [-1, 1]) { const c = s + q * (h + 0.25); m.wall(e, c - 0.13, c + 0.13, sill + 0.05, head - 0.12, 0, 0, leaf + 0.01); }
  if (k.lod === 0) {
    m.paint(WHITE);
    for (const q of [-1, 1]) { const c = s + q * (h + 0.25); m.wall(e, c - 0.13, c + 0.13, (sill + head) / 2, (sill + head) / 2 + 0.04, 0, 0, leaf + 0.02); }
    m.paint({ s: SURF.plain, c: 0xc9c6be });
    for (const q of [-1, 1]) m.wall(e, s + q * h - 0.01, s + q * h + 0.01, y, head, 0, 0, leaf + 0.015);
  }
  for (const [a, b] of [[0, A.s0], [A.s1, s - g], [s + g, B.s0], [B.s1, L]]) {
    m.paint(wall); m.ebox(e, a - (a === 0 ? 0.12 : 0.04), b + (b === L ? 0.12 : 0.04), d.ground - 0.4, sill - 0.08, -0.5, 0.2, 3);
    m.paint(WHITE); m.ebox(e, a + 0.05, b - 0.05, sill, head, 0, 0.16, 3);
  }
  m.paint(WHITE);
  for (const [a, b] of [[-0.16, s - g + 0.06], [s + g - 0.06, L + 0.16]]) m.ebox(e, a, b, sill - 0.1, sill, -0.5, 0.25, 0);
  const v0 = head - 0.05, v1 = head + 0.28, out = 0.26;
  m.paint(WHITE); m.ebox(e, 0, L, v1, k.mass.y1 - 0.1, 0, 0.16, 3);
  m.paint(CLOTH); m.ebox(e, 0.05, L - 0.05, v0, v1, 0, out, 0);
  if (k.lod === 0) {
    m.paint(STRIPE);
    for (let c = 0.16; c < L - 0.2; c += 0.16) m.wall(e, c, c + 0.07, v0, v1, 0, 0, out + 0.008);
  }
}

function steps(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, s = d.s, y = d.ground + d.rise, hw = 1.05, land = 0.45, t = 0.32;
  const [x, z] = pt2(e, s, 1.8), g = Math.min(d.ground, k.groundY(x, z)), n = Math.max(2, Math.ceil((y - g) / 0.18)), r = (y - g) / n, end = land + (n - 1) * t;
  m.paint(STEP);
  m.ebox(e, s - hw, s + hw, g - 0.5, y, 0, land, 1);
  if (k.col || k.lod > 1) m.faceTo([at(e, s - hw, y, land), at(e, s + hw, y, land), at(e, s + hw, g, end), at(e, s - hw, g, end)], 0, 1, 0);
  else for (let i = 1; i < n; i++) m.ebox(e, s - hw, s + hw, g - 0.5, y - i * r, land + (i - 1) * t, land + i * t, 1);
  return end;
}

export default {
  id: 'osm:way/1001858891',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSteps: true, drop: ['brackets'] });
  },
  draw(k) {
    const d = D.mainDoor(k);
    if (!d) return;
    const end = steps(k, d);
    if (k.lod < 2) {
      const e = d.wall.e, a = end - 0.05, b = 10.4, n = k.lod ? 3 : 8;
      const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
      k.m.paint({ s: SURF.concrete, c: 0xb8b4ac });
      for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n; k.m.faceTo([G(d.s - 0.75, p), G(d.s + 0.75, p), G(d.s + 0.75, q), G(d.s - 0.75, q)], 0, 1, 0); }
    }
    dormer(k, d);
    k.m.paint({ s: SURF.plain, c: 0xd8d6d0 }); k.m.box(1472.5, k.model.base + 4, 695.6, 0.6, 2.1, 0.6, 1, 0, 1);
    if (k.lod < 2) front(k, d);
  },
  collide(k) { const d = D.mainDoor(k); if (d) steps(k, d); },
} satisfies Site;
