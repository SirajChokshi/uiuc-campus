
import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const X0 = 1139.8, X1 = 1152.0, ZF = -472, CX = (X0 + X1) / 2, EAVE = 8.0;
const F = edgeAB([X0, ZF], [X1, ZF]), C = CX - X0, L = X1 - X0;
const DEP = 2.5, PD = 3.0, RET = 1.4, BACK = -7.9, PW = 3.0, STAIR = 1.0;
const CEIL = 4.05, BEAM = 4.45, ENT = 7.25, RISE = 1.85;
const BIG = [-2.55, -1.4, 1.4, 2.55];
const SMALL: [number, number][] = [[0.2, DEP - 0.2], [L + RET - 0.2, DEP - 0.2], [L + RET - 0.2, -0.6], [L + RET - 0.2, -4.1], [L + RET - 0.2, BACK + 0.25], [L + 0.4, DEP - 0.2]];

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xc9c6be };
const DECK: Surf = { s: SURF.wood, c: 0x8d8a86 };
const BRICK: Surf = { s: SURF.brick, c: 0x8e5a48 };
const GLASS: Surf = { s: SURF.glass, c: 0x34404a };
const BASE: Surf = { s: SURF.concrete, c: 0xbdb8ac };
const WALK: Surf = { s: SURF.concrete, c: 0xb3afa6 };
const STONE: Surf = { s: SURF.stone, c: 0xcfc6b0 };

const P = (s: number, y: number, o: number) => at(F, s, y, o);

function arch(k: MassSite, e: Edge, c: number, y: number, rx: number, ry: number, o: number, n = 8) {
  const pts: P3[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push(at(e, c + Math.cos(a) * rx, y + Math.sin(a) * ry, o)); }
  k.m.faceTo(pts, e.nx, 0, e.nz);
}
function disc(k: MassSite, c: number, y: number, r: number, o: number, n = 14) {
  k.m.faceTo(Array.from({ length: n }, (_, i) => P(c + Math.cos((i / n) * 2 * Math.PI) * r, y + Math.sin((i / n) * 2 * Math.PI) * r, o)), 0, 0, 1);
}

function column(k: MassSite, s: number, o: number, y0: number, y1: number, r: number, ionic: boolean) {
  const { m, lod } = k, [x, z] = pt2(F, s, o);
  m.paint(WHITE);
  if (lod === 2) { if (ionic) m.wall(F, s - r, s + r, y0, y1, 0, 0, o); return; }
  m.cyl(x, y0, z, r, r * 0.85, y1 - y0, lod ? 6 : ionic ? 14 : 8, false);
  if (lod) { if (ionic) m.wall(F, s - r * 1.4, s + r * 1.4, y1 - 0.32, y1, 0, 0, o + r); return; }
  const b = r * 1.25;
  m.ebox(F, s - b, s + b, y0, y0 + 0.12, o - b, o + b, 1);
  if (ionic) {
    m.cyl(x, y0 + 0.12, z, r * 1.15, r * 1.02, 0.14, 10, false);
    m.ebox(F, s - r * 1.2, s + r * 1.2, y1 - 0.34, y1 - 0.08, o - r * 0.9, o + r * 0.9);
    for (const q of [-1, 1]) {
      const u = s + q * r * 1.15, v = y1 - 0.24;
      disc(k, u, v, 0.14, o + r * 0.95, 8);
      m.paint(SOFFIT); disc(k, u, v, 0.06, o + r * 0.95 + 0.01, 6); m.paint(WHITE);
    }
    m.ebox(F, s - r * 1.3, s + r * 1.3, y1 - 0.08, y1, o - r * 1.2, o + r * 1.2);
  } else m.ebox(F, s - b, s + b, y1 - 0.12, y1, o - b, o + b, 2);
}

function stairs(k: MassSite, floor: number, g: number) {
  const n = Math.max(1, Math.ceil((floor - g) / 0.18)), r = (floor - g) / n, t = 0.32, a = C - STAIR, b = C + STAIR;
  k.m.paint(DECK);
  if (k.col) { k.m.faceTo([P(a, floor, PD), P(b, floor, PD), P(b, g, PD + n * t), P(a, g, PD + n * t)], 0, 1, 0); return; }
  if (k.lod === 2) return;
  for (let i = 1; i < n; i++) k.m.ebox(F, a, b, g - 0.5, floor - i * r, PD + (i - 1) * t, PD + i * t, 1);
}

function walk(k: MassSite, floor: number, g: number) {
  const from = PD + (Math.max(1, Math.ceil((floor - g) / 0.18)) - 1) * 0.32 - 0.1, to = -452.6 - ZF, n = k.lod ? 1 : 6;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(F, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  k.m.paint(WALK);
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
    k.m.faceTo([G(C - 0.75, a), G(C + 0.75, a), G(C + 0.75, b), G(C - 0.75, b)], 0, 1, 0);
  }
}

function stroke(k: MassSite, q: number, top: number, pts: [number, number][], w0: number, w1: number) {
  const [A, B, D2, E] = pts, n = 6;
  const at2 = (t: number): [number, number] => {
    const u = 1 - t, f = (i: number) => u * u * u * A[i] + 3 * u * u * t * B[i] + 3 * u * t * t * D2[i] + t * t * t * E[i];
    return [f(0), f(1)];
  };
  const side = (i: number): [P3, P3] => {
    const t = i / n, [x, y] = at2(t), [x0, y0] = at2(Math.max(0, t - 0.02)), [x1, y1] = at2(Math.min(1, t + 0.02));
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, h = (w0 * 1.5 + (w1 - w0 * 1.5) * t) / 2 / l, nx = -(y1 - y0) * h, ny = (x1 - x0) * h;
    return [P(C + q * (x + nx), top + y + ny, PD + 0.03), P(C + q * (x - nx), top + y - ny, PD + 0.03)];
  };
  for (let i = 0; i < n; i++) { const [a, b] = side(i), [c, d] = side(i + 1); k.m.faceTo([a, c, d, b], 0, 0, 1); }
}
const SCROLLS: [[number, number][], number, number][] = [
  [[[0.35, 0.12], [0.75, 0.25], [0.85, 0.7], [0.72, 1.02]], 0.13, 0.03],
  [[[0.5, 0.1], [1.0, 0.25], [1.15, 0.55], [1.05, 0.84]], 0.12, 0.03],
  [[[0.65, 0.1], [1.2, 0.2], [1.45, 0.42], [1.4, 0.64]], 0.11, 0.03],
  [[[0.9, 0.12], [1.5, 0.1], [1.7, 0.48], [2.05, 0.34]], 0.1, 0.05],
  [[[2.05, 0.34], [2.25, 0.28], [2.05, 0.1], [1.9, 0.22]], 0.06, 0.03],
  [[[1.5, 0.1], [1.8, 0.08], [2.2, 0.1], [2.5, 0.12]], 0.08, 0.02],
];

function solids(k: MassSite, floor: number, g: number) {
  const m = k.m;
  m.paint(BASE);
  if (k.lod === 2 && !k.col) {
    m.wall(F, 0, L + RET, g - 0.8, floor, 0, 0, DEP);
    m.faceTo([P(L + RET, g - 0.8, DEP), P(L + RET, g - 0.8, BACK), P(L + RET, floor, BACK), P(L + RET, floor, DEP)], 1, 0, 0);
    m.faceTo([P(0, g - 0.8, DEP), P(0, g - 0.8, 0), P(0, floor, 0), P(0, floor, DEP)], -1, 0, 0);
    return;
  }
  m.ebox(F, 0, L + RET, g - 0.8, floor - 0.02, 0, DEP, 3);
  m.ebox(F, L, L + RET, g - 0.8, floor - 0.02, BACK, 0, 3);
  m.ebox(F, C - PW, C + PW, g - 0.8, floor - 0.02, DEP, PD, 3);
  m.paint(DECK);
  for (const [a, b, p, q] of [[0, L + RET, 0, DEP], [L, L + RET, BACK, 0], [C - PW, C + PW, DEP, PD]]) m.faceTo([P(a, floor, p), P(b, floor, p), P(b, floor, q), P(a, floor, q)], 0, 1, 0);
  stairs(k, floor, g);
}

function rails(k: MassSite, floor: number) {
  const w = D.wallsFacing(k, 'S')[0];
  if (!w) return;
  const run = (...pts: [number, number][]) => D.railing(k, w, { path: pts.map(([s, o]) => [s, floor, o] as [number, number, number]), kind: 'picket', h: 0.9, pitch: 2.2, color: WHITE });
  const f = DEP - 0.2, e = L + RET - 0.2;
  run([0.2, 0.05], [0.2, f], [C - 2.55, f]);
  run([C + 2.55, f], [e, f], [e, BACK + 0.25], [L + 1.0, BACK + 0.25]);
}

type Fit = NonNullable<Wall['fit']>;
const taken = new WeakMap<Wall, Pick<Fit, 'dormers' | 'bows'>>();

function fittings(k: MassSite, roof: Surf) {
  const { m, lod } = k, far = lod === 2;
  for (const w of k.detail.walls) {
    const t = taken.get(w);
    if (!t) continue;
    for (const { s0, s1, inset, y, head, rise, back, surf, lights: l } of t.dormers) {
      const e = edgeAB(pt2(w.e, 0, -inset), pt2(w.e, w.e.len, -inset)), T = back - inset, c = (s0 + s1) / 2, foot = y - 0.6;
      const ov = far ? 0 : 0.12, drop = (rise / ((s1 - s0) / 2)) * ov, E = (s: number, h: number, o: number) => at(e, s, h, o);
      m.paint(surf);
      if (l?.id && !far && l.pat === 'arched') {
        m.wall(e, s0, s1, foot, head, s0, 0);
        const r = 0.42, lo = y + 0.15, spring = head - 0.28, o = lod ? 0.05 : 0.02;
        if (lod) { k.pane(e, c - r, c + r, lo, spring + r * 0.9, o, l.win, MODE.arched, surf); } else {
          m.paint(WHITE).wall(e, c - r - 0.1, c + r + 0.1, lo - 0.1, spring, 0, 0, o);
          arch(k, e, c, spring, r + 0.1, r + 0.1, o, 8);
          k.pane(e, c - r, c + r, lo, spring, o + 0.02, l.win, MODE.punched);
          m.paint(GLASS); arch(k, e, c, spring, r, r, o + 0.02, 8);
          m.paint(WHITE);
          for (const [p, q] of [[s0, s0 + 0.14], [s1 - 0.14, s1]]) m.relief(e, p, q, foot, head, o + 0.05);
        }
        if (!lod) {
          m.wall(e, c - r, c + r, lo + 0.62, lo + 0.68, 0, 0, o + 0.035);
          m.relief(e, c - r - 0.15, c + r + 0.15, lo - 0.14, lo - 0.04, 0.1);
          for (const [p, q] of [[s0 - 0.1, s0 + 0.26], [s1 - 0.26, s1 + 0.1]]) m.ebox(e, p, q, head - 0.12, head, 0, 0.16);
        }
      } else if (l?.id && !far) {
        const a = Math.max(s0, l.a), b = Math.min(s1, l.a + l.n * l.bw), lo = Math.max(foot, l.y), hi = Math.min(head, l.y + l.win.floorH);
        m.wall(e, s0, s1, foot, head, s0, 0);
        m.paint(surf, l.id, l.bw).wall(e, a, b, lo, hi, a - l.a, lo - l.y, 0.02);
        m.paint(surf);
      } else m.wall(e, s0, s1, foot, head, s0, 0);
      m.faceTo([E(s0, head, 0), E(s1, head, 0), E(c, head + rise, 0)], e.nx, 0, e.nz);
      for (const [s, q] of [[s0, -1], [s1, 1]]) {
        m.paint(surf).faceTo([E(s, foot, 0), E(s, foot, -T), E(s, head, -T), E(s, head, 0)], e.tx * q, 0, e.tz * q);
        const x = s + q * ov, yy = head - drop, f = ov * 1.3;
        m.paint(roof).faceTo([E(x, yy + 0.06, f), E(c, head + rise + 0.06, f), E(c, head + rise + 0.06, -T), E(x, yy + 0.06, -T)], 0, 1, 0);
        if (far) continue;
        m.paint(WHITE).faceTo([E(x, yy - 0.08, f), E(c, head + rise - 0.08, f), E(c, head + rise + 0.08, f), E(x, yy + 0.08, f)], e.nx, 0, e.nz);
        if (!lod) m.faceTo([E(x, yy - 0.08, f), E(c, head + rise - 0.08, f), E(c, head + rise - 0.08, 0), E(x, yy - 0.08, 0)], 0, -1, 0);
      }
    }
    for (const B of t.bows) {
      if (far && !k.col && w.e.nx < -0.9) continue;
      const e = w.e, y0 = B.grounded ? Math.min(B.y0, k.model.base - 0.8) : B.y0, pts = B.outline.map(([s, o]) => pt2(e, s, o));
      for (let i = 1; i < pts.length; i++) {
        const f = edgeAB(pts[i - 1], pts[i]), l = B.faces[i - 1];
        if (k.col || !l?.id) { m.paint(B.surf).wall(f, 0, f.len, y0, B.y1, 0, 0); continue; }
        if (far) {
          const hi = l.y + l.win.floorH * B.rows, u = -l.a + (i % 7) * l.bw;
          m.paint(B.surf, l.id, l.bw).wall(f, 0, f.len, l.y, Math.min(hi, B.y1), u, 0);
          if (l.y > y0 + 0.01) m.paint(B.surf).wall(f, 0, f.len, y0, l.y, 0, 0);
          if (B.y1 > hi + 0.01) m.paint(B.surf).wall(f, 0, f.len, hi, B.y1, 0, 0);
          continue;
        }
        const end = l.a + l.n * l.bw, top = Math.min(B.y1, l.y + l.win.floorH * B.rows);
        m.paint(B.surf, l.id, l.bw).wall(f, l.a, end, l.y, top, (i % 7) * l.bw, 0);
        m.paint(B.surf);
        if (l.y > y0) m.wall(f, l.a, end, y0, l.y, 0, 0);
        if (B.y1 > top + 0.01) m.wall(f, l.a, end, top, B.y1, 0, 0);
        if (l.a > 0.005) m.wall(f, 0, l.a, y0, B.y1, 0, 0);
        if (end < f.len - 0.005) m.wall(f, end, f.len, y0, B.y1, 0, 0);
        if (!far && !k.col) m.paint(WHITE).wall(f, 0, f.len, B.y1 - 0.15, B.y1 + 0.05, 0, 0, 0.05);
      }
      m.paint({ s: SURF.concrete, c: roof.c }).faceTo(B.outline.map(([s, o]) => at(e, s, B.y1, o)), 0, 1, 0);
    }
  }
}

function draw(k: MassSite) {
  const { m, lod } = k, y = k.model.base, st = k.detail.style;
  const roof: Surf = { s: st.roof.s, c: st.roof.c }, wall: Surf = { s: st.wall.s, c: st.wall.c };
  if (k.mass.part === 1 || k.mass.part === 2) { if (!lod) D.eaves(k, D.outerWalls(k), { frieze: 0.3, color: WHITE }); return; }
  if (k.mass.part !== 0) return;
  fittings(k, roof);
  const d = D.mainDoor(k);
  if (!d) return;
  const g = d.ground, floor = g + d.rise + 0.02, ceil = Math.max(y + CEIL, floor + d.h + 0.75), beam = ceil + (BEAM - CEIL);
  solids(k, floor, g);
  if (lod < 2) walk(k, floor, g);
  if (lod < 2) {
    m.paint(WHITE);
    m.ebox(F, -0.03, L + RET + 0.03, floor - 0.16, floor - 0.005, 0, DEP + 0.03, 3);
    m.ebox(F, L, L + RET + 0.03, floor - 0.16, floor - 0.005, BACK - 0.03, 0, 3);
    m.ebox(F, C - PW - 0.03, C + PW + 0.03, floor - 0.16, floor - 0.005, DEP, PD + 0.03, 3);
  }
  if (lod === 0) for (const s of [1.9, L - 1.9]) {
    m.paint(WHITE).wall(F, s - 0.7, s + 0.7, g + 0.08, floor - 0.24, 0, 0, DEP + 0.02);
    m.paint(GLASS).wall(F, s - 0.62, s + 0.62, g + 0.14, floor - 0.3, 0, 0, DEP + 0.03);
  }

  const ov = 0.3, up = beam + 0.5, R = L + RET + ov, O = DEP + ov;
  m.paint(WHITE);
  if (lod === 2) {
    m.wall(F, 0, L + RET, ceil, beam, 0, 0, DEP);
    m.faceTo([P(L + RET, ceil, DEP), P(L + RET, ceil, BACK), P(L + RET, beam, BACK), P(L + RET, beam, DEP)], 1, 0, 0);
  } else {
    m.ebox(F, 0, L + RET, ceil, beam, 0, DEP, 2);
    m.ebox(F, L, L + RET, ceil, beam, BACK, 0, 2);
  }
  if (lod < 2) { m.paint(SOFFIT); m.faceTo([P(-ov, beam - 0.01, 0), P(R, beam - 0.01, 0), P(R, beam - 0.01, O), P(-ov, beam - 0.01, O)], 0, -1, 0); m.faceTo([P(L, beam - 0.01, BACK), P(R, beam - 0.01, BACK), P(R, beam - 0.01, 0), P(L, beam - 0.01, 0)], 0, -1, 0); }
  m.paint(roof);
  m.faceTo([P(-ov, beam, O), P(R, beam, O), P(L, up, 0), P(1.2, up, 0)], 0, 1, 0.3);
  m.faceTo([P(-ov, beam, O), P(1.2, up, 0), P(-ov, beam, 0)], -0.3, 1, 0);
  m.faceTo([P(R, beam, O), P(R, beam, BACK), P(L, up, BACK), P(L, up, 0)], 0.3, 1, 0);
  m.paint(WHITE).faceTo([P(L, beam, BACK), P(R, beam, BACK), P(L, up, BACK)], 0, 0, -1);
  for (const [s, o] of SMALL) column(k, s, o, floor, ceil, 0.13, false);
  if (lod < 2) rails(k, floor);

  const ent = y + ENT, top = y + EAVE, a = C - PW, b = C + PW, co = PD - 0.4;
  for (const q of BIG) column(k, C + q, co, floor, ent, 0.33, true);
  m.paint(WHITE).ebox(F, a, b, ent, top, 0, PD, lod === 2 ? 3 : 2);
  if (lod < 2) {
    m.ebox(F, a - 0.3, b + 0.3, top - 0.14, top + 0.04, 0, PD + 0.3);
    if (!lod) {
      m.ebox(F, a - 0.08, b + 0.08, ent + 0.42, ent + 0.5, 0, PD + 0.08);
      for (let s = a; s < b - 0.05; s += 0.2) m.wall(F, s, s + 0.1, top - 0.26, top - 0.14, 0, 0, PD + 0.06);
    }
  }
  const pk = top + RISE, back = -3.4;
  m.paint(wall).faceTo([P(a, top, PD), P(b, top, PD), P(C, pk, PD)], 0, 0, 1);
  for (const q of [-1, 1]) {
    const s = C + q * (PW + 0.35);
    m.paint(roof).faceTo([P(s, top - 0.05, back), P(C, pk + 0.15, back), P(C, pk + 0.15, PD + 0.35), P(s, top - 0.05, PD + 0.35)], q, 1.4, 0);
    m.paint(WHITE);
    m.faceTo([P(s, top - 0.25, PD + 0.36), P(C, pk - 0.12, PD + 0.36), P(C, pk + 0.15, PD + 0.36), P(s, top - 0.02, PD + 0.36)], 0, 0, 1);
    if (lod < 2) m.faceTo([P(s, top - 0.25, PD), P(C, pk - 0.12, PD), P(C, pk - 0.12, PD + 0.36), P(s, top - 0.25, PD + 0.36)], 0, -1, 0);
    if (lod === 0) {
      for (const [pts, w0, w1] of SCROLLS) stroke(k, q, top, pts, w0, w1);
      for (let u = 0.15; u < 2.9; u += 0.24) {
        const h = pk - 0.12 - ((RISE + 0.13) * u) / (PW + 0.35), x = C + q * u;
        m.wall(F, x - 0.05, x + 0.05, h - 0.1, h, 0, 0, PD + 0.12);
      }
    }
  }
  const oc = top + 0.75;
  if (lod < 2) { m.paint(WHITE); disc(k, C, oc, 0.56, PD + 0.04, lod ? 8 : 16); }
  m.paint(GLASS); disc(k, C, oc, 0.4, PD + 0.06, lod === 2 ? 4 : lod ? 8 : 16);
  if (!lod) { m.paint(WHITE); m.wall(F, C - 0.02, C + 0.02, oc - 0.4, oc + 0.4, 0, 0, PD + 0.08); m.wall(F, C - 0.4, C + 0.4, oc - 0.02, oc + 0.02, 0, 0, PD + 0.08); }

  const bal = y + 4.7;
  if (lod < 2) {
    m.paint(WHITE).ebox(F, C - 2.2, C + 2.2, beam - 0.1, bal, 0, 2.0, 0);
    const w = d.wall;
    D.railing(k, w, { path: [[C - 2.1, bal, 0.05], [C - 2.1, bal, 1.9], [C + 2.1, bal, 1.9], [C + 2.1, bal, 0.05]], kind: 'picket', h: 0.85, pitch: 2.1, color: WHITE });
  }

  const wins = D.windows(k, d.wall);
  if (lod < 2) {
    const fan = (c: number, t: number, hw: number) => {
      const ry = Math.min(0.5, ceil - t - 0.2, hw * 0.6);
      m.paint(WHITE).relief(F, c - hw - 0.14, c + hw + 0.14, t, t + 0.1, 0.1, lod > 0);
      arch(k, F, c, t + 0.1, hw + 0.14, ry + 0.12, 0.04, lod ? 5 : 8);
      m.paint(GLASS); arch(k, F, c, t + 0.1, hw, ry, 0.06, lod ? 5 : 8);
      if (!lod) { m.paint(WHITE); for (const f of [0.25, 0.5, 0.75]) { const an = f * Math.PI; m.beam(P(c, t + 0.1, 0.07), P(c + Math.cos(an) * hw, t + 0.1 + Math.sin(an) * ry, 0.07), 0.03); } }
    };
    fan(d.s, g + d.rise + d.h, d.w / 2 + 0.2);
    m.paint(WHITE);
    for (const q of [-1, 1]) { const s = d.s + q * (d.w / 2 + 0.17); m.relief(F, s - 0.17, s + 0.17, floor, g + d.rise + d.h, 0.1, lod > 0); }
    for (const o of wins) {
      if (o.y1 < ceil) { fan(o.s, o.y1, o.width / 2); if (lod) continue; D.casing(k, [o], { width: 0.14, color: WHITE }); D.sill(k, [o], { kind: 'wood', color: WHITE }); }
      else if (!lod) D.surround(k, [o], { head: 'cap', casing: 0.14, sill: 'wood', color: WHITE });
    }
  }

  const walls = D.outerWalls(k);
  if (lod < 2) D.eaves(k, walls, { frieze: 0.5, color: WHITE });
  if (lod < 2) for (const w of walls) {
    const e = w.e;
    m.paint(WHITE);
    for (const s of [0, e.len - 0.4]) m.relief(e, s, s + 0.4, y + 0.9, y + EAVE - 0.5, 0.06, lod > 0);
  }
  const east = D.wallsFacing(k, 'E')[0];
  if (east) {
    if (!lod) D.surround(k, D.windows(k, east), { head: 'cap', casing: 0.14, sill: 'wood', color: WHITE });
    const e = east.e, c = 6.3;
    if (lod === 2) { m.paint(BRICK).wall(e, c - 0.6, c + 0.6, y - 0.5, y + EAVE, 0, 0, 0.3); return; }
    m.paint(BRICK).relief(e, c - 0.75, c + 0.75, y - 0.5, y + 4.6, 0.5);
    m.relief(e, c - 0.5, c + 0.5, y + 4.6, y + EAVE, 0.45);
    if (lod < 2) m.paint(STONE).ebox(e, c - 0.8, c + 0.8, y + 4.6, y + 4.8, 0, 0.55);
  }
}

export default {
  id: 'osm:way/245375031',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', cornice: true, noSign: true });
    for (const d of model.detail ?? []) for (const w of d.walls) if (w.fit && (w.fit.dormers.length || w.fit.bows.length)) {
      taken.set(w, { dormers: w.fit.dormers, bows: w.fit.bows });
      w.fit = { ...w.fit, dormers: [], bows: [], cuts: w.e.nx > 0.9 ? w.fit.cuts.filter((c) => !c.coat) : w.fit.cuts };
    }
    (model.terraces ??= []).push({ at: [CX, ZF + 1.5], tx: 1, tz: 0, hw: 3, hd: 2 });
  },
  draw,
  collide(k) {
    fittings(k, WHITE);
    const d = k.mass.part === 0 ? D.mainDoor(k) : undefined;
    if (!d) return;
    const floor = d.ground + d.rise + 0.02;
    solids(k, floor, d.ground);
    for (const q of BIG) k.m.ebox(F, C + q - 0.25, C + q + 0.25, floor, k.model.base + ENT, PD - 0.65, PD - 0.15, 3);
    rails(k, floor);
  },
} satisfies Site;
