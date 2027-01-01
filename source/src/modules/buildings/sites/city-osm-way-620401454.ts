import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 }, RED: Surf = { s: SURF.plain, c: 0x8c2a3a }, SASH: Surf = { s: SURF.plain, c: 0xf2f0ea };
const ROOF: Surf = { s: SURF.shingle, c: 0x6f665f }, WOOD: Surf = { s: SURF.wood, c: 0x8a6c55 }, STACK: Surf = { s: SURF.stucco, c: 0x9a958a }, CAP: Surf = { s: SURF.plain, c: 0x3a3a3a };

const N = edgeAB([1331.2, -528.3], [1322.2, -528.2]), W = edgeAB([1322.2, -528.2], [1322.4, -516.1]);
const WID = 9, LEN = 12.1, G = 4.9, PORCH = 4.5, WING = 8.1, OUT = 0.9;
const P = (u: number, y: number, v: number): P3 => at(N, u, y, -v);
const face = (k: MassSite, p: P3[], nu: number, ny: number, nv: number) => k.m.faceTo(p, N.tx * nu - N.nx * nv, ny, N.tz * nu - N.nz * nv);

const F = 1, L = 2, R = 4, T = 8, U = 16, ALL = 31;
function blk(k: MassSite, p: Surf, e: Edge, a: number, b: number, y0: number, y1: number, d: number, f = ALL, o0 = 0) {
  const m = k.m.paint(p), Q = (s: number, y: number, o: number) => at(e, s, y, o);
  if (f & F) m.wall(e, a, b, y0, y1, a, y0, d);
  if (f & L) m.faceTo([Q(a, y0, o0), Q(a, y0, d), Q(a, y1, d), Q(a, y1, o0)], -e.tx, 0, -e.tz);
  if (f & R) m.faceTo([Q(b, y0, o0), Q(b, y0, d), Q(b, y1, d), Q(b, y1, o0)], e.tx, 0, e.tz);
  if (f & T) m.faceTo([Q(a, y1, o0), Q(b, y1, o0), Q(b, y1, d), Q(a, y1, d)], 0, 1, 0);
  if (f & U) m.faceTo([Q(a, y0, o0), Q(b, y0, o0), Q(b, y0, d), Q(a, y0, d)], 0, -1, 0);
}
function solid(k: MassSite, p: Surf, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, open = 1) {
  const c = P((u0 + u1) / 2, y0, (v0 + v1) / 2);
  k.m.paint(p).box(c[0], y0, c[2], u1 - u0, y1 - y0, v1 - v0, N.tx, N.tz, open);
}

let WIN: Win;
function lights(k: MassSite, e: Edge, c: number, y0: number, y1: number, w: number, n = 1, hung = true, o = 0, cw = 0.13) {
  const gap = 0.14, tot = n * w + (n - 1) * gap, a = c - tot / 2, b = c + tot / 2;
  if (k.lod === 2) { k.pane(e, a, b, y0, y1, o + 0.03, WIN, MODE.punched, RED); return; }
  blk(k, RED, e, a - cw, b + cw, y0 - cw * 0.8, y1 + cw * 1.2, o + 0.03, F);
  for (let i = 0; i < n; i++) {
    const s = a + i * (w + gap);
    k.pane(e, s, s + w, y0, y1, o + 0.05, WIN, MODE.punched, SASH);
    if (k.lod) continue;
    const d = o + 0.075;
    if (hung) blk(k, SASH, e, s, s + w, (y0 + y1) / 2 - 0.035, (y0 + y1) / 2 + 0.035, d, F);
    if (k.close) {
      blk(k, SASH, e, s, s + 0.06, y0, y1, d, F); blk(k, SASH, e, s + w - 0.06, s + w, y0, y1, d, F);
      blk(k, SASH, e, s, s + w, y0, y0 + 0.07, d, F); blk(k, SASH, e, s, s + w, y1 - 0.06, y1, d, F);
    }
  }
  if (k.lod) return;
  const d = o + 0.1;
  blk(k, RED, e, a - cw - 0.04, b + cw + 0.04, y1, y1 + cw * 1.3, d + 0.02, ALL, o);
  blk(k, RED, e, a - cw - 0.03, b + cw + 0.03, y0 - cw * 0.8, y0, d + 0.03, ALL, o);
  blk(k, RED, e, a - cw, a, y0, y1, d, F | L | R, o);
  blk(k, RED, e, b, b + cw, y0, y1, d, F | L | R, o);
  for (let i = 1; i < n; i++) blk(k, RED, e, a + i * (w + gap) - gap, a + i * (w + gap), y0, y1, d, F | L | R, o);
}

function lip(k: MassSite, u0: number, v0: number, u1: number, v1: number, y: number, nu: number, nv: number, t = 0.18) {
  if (k.lod === 2) return;
  k.m.paint(WHITE);
  face(k, [P(u0, y - t, v0), P(u1, y - t, v1), P(u1, y, v1), P(u0, y, v0)], nu, 0, nv);
}
function soffit(k: MassSite, u0: number, u1: number, v0: number, v1: number, y: number) {
  if (k.lod === 2) return;
  k.m.paint(WHITE).faceTo([P(u0, y, v0), P(u1, y, v0), P(u1, y, v1), P(u0, y, v1)], 0, -1, 0);
}
function hip(k: MassSite, u0: number, u1: number, v0: number, v1: number, y: number, pitch: number, skip = '', t = 0.18) {
  const h = Math.min(u1 - u0, v1 - v0) / 2, top = y + h * pitch;
  const A = P(u0, y, v0), B = P(u1, y, v0), C = P(u1, y, v1), E = P(u0, y, v1);
  const a = P(u0 + h, top, v0 + h), b = P(u1 - h, top, v0 + h), c = P(u1 - h, top, v1 - h), e = P(u0 + h, top, v1 - h);
  k.m.paint(ROOF);
  const q = (p: P3, r: P3, s: P3, w: P3, nu: number, nv: number) => face(k, Math.hypot(s[0] - w[0], s[2] - w[2]) < 0.01 ? [p, r, s] : [p, r, s, w], nu, 1, nv);
  q(A, B, b, a, 0, -1); q(B, C, c, b, 1, 0); q(C, E, e, c, 0, 1); q(E, A, a, e, -1, 0);
  if (!skip.includes('n')) lip(k, u0, v0, u1, v0, y, 0, -1, t);
  if (!skip.includes('w')) lip(k, u1, v0, u1, v1, y, 1, 0, t);
  if (!skip.includes('s')) lip(k, u1, v1, u0, v1, y, 0, 1, t);
  if (!skip.includes('e')) lip(k, u0, v1, u0, v0, y, -1, 0, t);
  soffit(k, u0, u1, v0, v1, y - t);
}

function roof(k: MassSite) {
  const st = k.detail.style, y = k.top, o = 0.45, eave = y, t = 0.2, pitch = 0.78, hv = PORCH - 0.1, sv = LEN + o;
  hip(k, -o, WID + o, hv, sv, eave, pitch, 'en', t);
  lip(k, G, hv, WID + o, hv, eave, 0, -1, t);
  hip(k, 3.5, WID + OUT + o, WING - o, sv, eave + 0.004, pitch, 'e', t);

  const c = G / 2, rise = 2.7, sl = rise / c, back = hv + 4.6, rk = -0.4, py = eave + (c + o) * sl;
  k.m.paint(st.wall);
  face(k, [P(0, y, 0), P(G, y, 0), P(G, eave + o * sl, 0), P(c, py, 0), P(0, eave + o * sl, 0)], 0, 0, -1);
  face(k, [P(G, y - 0.5, 0), P(G, y - 0.5, back), P(G, eave + o * sl, back), P(G, eave + o * sl, 0)], 1, 0, 0);
  face(k, [P(0, y, 0), P(0, y, back), P(0, eave + o * sl, back), P(0, eave + o * sl, 0)], -1, 0, 0);
  k.m.paint(ROOF);
  face(k, [P(-o, eave, rk), P(-o, eave, back), P(c, py, back), P(c, py, rk)], -1, 1, 0);
  face(k, [P(G + o, eave, rk), P(G + o, eave, back), P(c, py, back), P(c, py, rk)], 1, 1, 0);
  lip(k, -o, rk, -o, sv, eave, -1, 0, t);
  lip(k, G + o, rk, G + o, back, eave, 1, 0, t);
  soffit(k, -o, 0, rk, hv, eave - t);
  soffit(k, G, G + o, rk, hv, eave - t);
  if (k.lod < 2) {
    k.m.paint(WHITE);
    for (const ue of [-o, G + o]) {
      face(k, [P(ue, eave - t, rk), P(c, py - t, rk), P(c, py, rk), P(ue, eave, rk)], 0, 0, -1);
      face(k, [P(ue, eave - t, rk), P(ue, eave - t, 0), P(c, py - t, 0), P(c, py - t, rk)], ue < c ? 1 : -1, -1, 0);
    }
    const sk = eave, d = 0.36, up = 0.62, i0 = (up / sl) - o + 0.05;
    k.m.paint(ROOF);
    face(k, [P(-o, sk, -d), P(G + o, sk, -d), P(G - i0, sk + up, 0), P(i0, sk + up, 0)], 0, 1, -1);
    lip(k, -o, -d, G + o, -d, sk, 0, -1, t);
    soffit(k, -o, G + o, -d, 0, sk - t);
  }
  lights(k, N, c, y + 1.0, y + 1.85, 0.62, 1, false, 0, 0.12);

  const lo = y - 0.12, hi = y + 0.85, pu = WID + 0.5, pv = -0.55, pe = PORCH + 1.6, run = 2.4;
  const A = P(G, lo, pv), B = P(pu, lo, pv), C = P(pu, lo, pe), a = P(G, hi, pv + run), b = P(pu - run, hi, pv + run), cc = P(pu - run, hi, pe), g = P(G, hi, pe);
  k.m.paint(ROOF);
  face(k, [A, B, b, a], 0, 1, -1);
  face(k, [B, C, cc, b], 1, 1, 0);
  face(k, [a, b, cc, g], 0, 1, 0);
  lip(k, G, pv, pu, pv, lo, 0, -1, 0.16); lip(k, pu, pv, pu, hv + 0.25, lo, 1, 0, 0.16);
  soffit(k, G, pu, pv, hv + 0.25, lo - 0.16);
  if (k.lod < 2) { k.m.paint(WHITE); face(k, [P(G, lo - 0.16, 0), P(G, lo - 0.16, pv), P(G, lo, pv), P(G, lo + ((hi - lo) * -pv) / run, 0)], -1, 0, 0); }
  if (k.lod < 2) { k.m.paint(WHITE); face(k, [P(WID - 0.1, lo - 0.16, hv + 0.25), P(pu, lo - 0.16, hv + 0.25), P(pu, lo, hv + 0.25), P(WID - 0.1, lo + ((hi - lo) * 0.6) / run, hv + 0.25)], 0, 0, 1); }

  const cu = c + 0.6, cv = 3.2, ct = py + 0.45;
  solid(k, STACK, cu - 0.28, cu + 0.28, py - 1.2, ct, cv - 0.28, cv + 0.28, 0);
  if (k.lod < 2) {
    solid(k, CAP, cu - 0.14, cu + 0.14, ct, ct + 0.14, cv - 0.14, cv + 0.14, 3);
    solid(k, CAP, cu - 0.3, cu + 0.3, ct + 0.14, ct + 0.2, cv - 0.3, cv + 0.3, 0);
  }
}

function wing(k: MassSite) {
  const st = k.detail.style, B = k.model.base, y = k.top, u1 = WID + OUT, pl = B + st.plinthH;
  const e = edgeAB(pt2(N, u1, -WING), pt2(N, u1, -LEN)), f = edgeAB(pt2(N, WID, -WING), pt2(N, u1, -WING)), r = edgeAB(pt2(N, u1, -LEN), pt2(N, WID, -LEN));
  if (k.col) { solid(k, st.wall, WID - 0.1, u1, B - 0.6, y, WING, LEN); return; }
  for (const q of [e, f, r]) {
    k.m.paint(st.plinth).wall(q, 0, q.len, B - 0.7, pl, 0, 0);
    k.m.paint(st.wall).wall(q, 0, q.len, pl, y, 0, 0);
    if (k.lod < 2) blk(k, WHITE, q, 0, q.len, y - 0.5, y - 0.2, 0.03, F);
  }
  lights(k, e, e.len / 2, B + 1.35, B + 3.05, 0.9);
  if (k.lod === 0) for (const s of [0, e.len - 0.13]) blk(k, WHITE, e, s, s + 0.13, pl, y - 0.5, 0.03, F | L | R);
}

function deck(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  D.steps(k, d.wall, { s0: d.s - 0.75, s1: d.s + 0.75, top: d.ground + d.rise, ground: d.ground, landing: 1.2, tread: 0.28, open: 'wood', rails: 'both', rail: 'picket', color: WOOD, railColor: WOOD });
}

function build(k: MassSite) {
  const st = k.detail.style, B = k.model.base, y = k.top;
  WIN = { ...st.win, frame: SASH.c };
  deck(k);
  wing(k);
  if (k.col) return;
  roof(k);
  lights(k, N, G / 2, B + 1.35, B + 3.05, 0.85, 2);
  const d = D.mainDoor(k), ds = d ? d.s : 5.75;
  lights(k, N, 7.65, B + 1.5, B + 2.95, 1.75, 1, false, 0, 0.11);
  lights(k, W, 2.3, B + 1.5, B + 2.95, 1.1, 3, false, 0, 0.11);
  lights(k, W, 6.4, B + 1.35, B + 3.05, 0.85, 2);
  if (k.lod === 2) return;
  if (d) {
    const f = d.ground + d.rise, h = f + d.h, a = ds - d.w / 2, b = ds + d.w / 2;
    blk(k, RED, N, a - 0.2, a - 0.04, f, h, 0.16, k.lod ? F : F | L | R);
    blk(k, RED, N, b + 0.04, b + 0.2, f, h, 0.16, k.lod ? F : F | L | R);
    if (k.lod === 0) { blk(k, SASH, N, a, b, f, f + 0.4, 0.08, F | T); blk(k, SASH, N, a, a + 0.1, f, h, 0.08, F); blk(k, SASH, N, b - 0.1, b, f, h, 0.08, F); }
    blk(k, RED, N, a - 0.2, b + 0.2, h + 0.02, h + 0.2, 0.17, k.lod ? F : ALL);
  }
  blk(k, WHITE, N, 0, G, y - 0.5, y - 0.2, 0.03, F);
  blk(k, WHITE, N, G, WID, y - 0.55, y, 0.03, F);
  blk(k, WHITE, W, 0, PORCH, y - 0.55, y, 0.03, F);
  blk(k, WHITE, W, PORCH, WING, y - 0.5, y, 0.03, F);
  for (const w of k.detail.walls) {
    if (w.e.nz < -0.5 || w.e.nx < -0.5) continue;
    blk(k, WHITE, w.e, 0, w.e.len, y - 0.5, y, 0.03, F);
    for (const o of D.windows(k, [w])) {
      const e = w.e;
      blk(k, RED, e, o.s0 - 0.13, o.s1 + 0.13, o.y1, o.y1 + 0.16, 0.06, k.lod ? F : F | U);
      blk(k, RED, e, o.s0 - 0.13, o.s1 + 0.13, o.y0 - 0.1, o.y0, 0.08, k.lod ? F : F | T);
      blk(k, RED, e, o.s0 - 0.12, o.s0, o.y0, o.y1, 0.05, F);
      blk(k, RED, e, o.s1, o.s1 + 0.12, o.y0, o.y1, 0.05, F);
      if (o.width > 1.5) blk(k, RED, e, o.s - 0.08, o.s + 0.08, o.y0, o.y1, 0.04, F);
    }
  }
  if (k.lod) return;
  const pl = B + st.plinthH;
  blk(k, WHITE, N, 0, 0.14, pl, y - 0.5, 0.03, F | R);
  blk(k, WHITE, N, WID - 0.16, WID, pl, y - 0.55, 0.04, F | L);
  blk(k, WHITE, W, 0, 0.16, pl, y - 0.55, 0.04, F | R);
  blk(k, WHITE, W, PORCH - 0.1, PORCH + 0.1, pl, y - 0.5, 0.05, F | L | R);
  blk(k, WHITE, W, 0.2, 0.28, B - 0.1, y - 0.28, 0.12, F | L | R, 0.04);
}

export default {
  id: 'osm:way/620401454',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, noLamp: true }); },
  draw: build,
  collide: build,
} satisfies Site;
