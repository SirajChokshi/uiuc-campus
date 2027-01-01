
import * as P from '../realism/mf-parts.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import { board as printed } from '../realism/mf-craft-signs.ts';
import { stalls } from '../realism/mf-craft-garage.ts';
import { place, type WindowOpts } from '../realism/mf-craft-windows.ts';
import type { KitWall } from '../realism/mf-site-kit.ts';
import { SURF, type P3, type Surf } from '../mesh.ts';
import { laid, type Face, type Layout } from './_301-east-clark-street--planned-parenthood-champaign-hea-layout.ts';
import { entry, furnish, ground, pen, slab, wallPack } from './_301-east-clark-street--planned-parenthood-champaign-hea-kit.ts';

const white = P.paint(0xeeeeea), maroon = P.paint(0x6a2224), red = P.paint(0x7c2226), grey = P.paint(0x9a9ea2, SURF.metal);
const wood = P.paint(0x77736d, SURF.wood), ply = P.paint(0x8f8270, SURF.wood), cable = P.paint(0x1e1f21);
const F = 2.9, W = 8.8, LEN = 30.2, EAVE = 5.8, K = 0.66, T = 0.18, O = 0.4, R = 0.25, D = 1.35, SET = 0.0;
const STACKS = [7.6, 22.4], HALF = 2.6, BAYD = 1.2, DECK = 2.0;

const WINGS: [number, number, number, number, number[]][] = [[1.3, 9.8, 1.9, 7.8, [3.6, 7.4]], [9.8, 24.6, 0.9, 22.6, [12.4, 17.6, 22.4]]];
const KW = 0.2, EH = 2.0;
const wing = (o: number) => EAVE - KW * o;
const under = (d: number) => EAVE + (W / 2 - Math.abs(W / 2 - d)) * K;
const rise = (half: number) => half * 0.8;

const hung: WindowOpts = { kind: 'hung', depth: 0.07, frame: 0xeeeeea, frameW: 0.05, reveal: 0xeeeeea, trim: 0xeeeeea, casing: 0.08, sill: false, blinds: 0.7, blindKind: 'fine', blindSurf: 0xe6e4de, lit: 0.5 };
const gridded: WindowOpts = { ...hung, upper: [3, 3] };
const plain: WindowOpts = { ...hung, plain: true, blinds: 0 };
const slider: WindowOpts = { ...hung, kind: 'slide', lights: 2, depth: 0.1, casing: 0.07, blindKind: 'vertical', blinds: 0.6 };

function roof(L: Layout, f: Face) {
  const S = L.shell, A = (s: number, d: number): P3 => [s, under(d) + T, -d];
  const slope = (p: P3[]) => L.slope(0, p.map((q) => S.at(f, ...q)));
  const gaps: [boolean, [number, number][]][] = [
    [true, STACKS.map((c) => [c - HALF, c + HALF])],
    [false, [[LEN - WINGS[1][1], LEN - WINGS[0][0]]]],
  ];
  for (const [west, list] of gaps) {
    const d = (v: number) => (west ? v : W - v);
    slope([A(-R, d(0)), A(LEN + R, d(0)), A(LEN + R, W / 2), A(-R, W / 2)]);
    let u = -R;
    for (const [p, q] of [...list, [LEN + R, 0]]) {
      slope([A(u, d(-O)), A(p, d(-O)), A(p, d(0)), A(u, d(0))]);
      S.edgeOn(f, white, A(u, d(-O)), A(p, d(-O)), T, [0, west ? 1 : -1], A(u, d(0)), A(p, d(0)));
      u = q;
    }
    for (const [s, i, n] of [[-R, 0, -1], [LEN + R, LEN, 1]]) S.edgeOn(f, white, A(s, d(-O)), A(s, W / 2), T, [n, 0], A(i, d(-O)), A(i, W / 2));
  }
}

function crossGable(L: Layout, f: Face, s: number, half: number, skin: Surf) {
  const S = L.shell, a = s - half, b = s + half, up = rise(half), k = up / half, ov = 0.25, fr = D + ov, bk = -up / K - 0.2, t = 0.16;
  S.on(f, skin, [[a, EAVE, D], [b, EAVE, D], [s, EAVE + up, D]], [0, 0, 1]);
  S.box(f, white, a, b, EAVE - 0.2, EAVE + 0.02, D - 0.05, D + 0.02, 't');
  S.box(f, P.dim(white, 0.85), a, b, EAVE - 0.05, EAVE, 0, D - 0.05, 'klrtf');
  S.box(f, skin, s, b, -0.6, EAVE - 0.05, 0, BAYD, 'ktb');
  for (const [x, m] of [[a, -1], [b, 1]]) {
    S.on(f, white, [[x, EAVE - 0.2, 0], [x, EAVE - 0.2, D], [x, EAVE + 0.02, D], [x, EAVE + 0.02, 0]], [m, 0, 0]);
    const e = x + m * ov, lo = EAVE + t - ov * k, hi = EAVE + t + up;
    const p: P3 = [e, lo, bk], q: P3 = [e, lo, fr], r: P3 = [s, hi, fr], u: P3 = [s, hi, bk];
    L.slope(0, [p, q, r, u].map((v) => S.at(f, ...v)));
    S.edgeOn(f, white, q, r, t + 0.04, [0, 1], [e, lo, D], [s, hi, D]);
    S.edgeOn(f, white, p, q, t + 0.04, [m, 0], [x, lo, bk], [x, lo, D]);
  }
}

function eastWing(L: Layout, f: Face, [s0, s1, d, c, cols]: (typeof WINGS)[number], i: number) {
  const S = L.shell, skin = f.finish, top = wing(d), ov = 0.3, t = T;
  const bay = f.bay(s0, s1, 0, top + 0.02, d);
  for (const x of cols) for (const v of [0, F]) place(L.m, bay.e, { s0: x - s0 - 0.475, s1: x - s0 + 0.475, y0: v + 0.9, y1: v + 2.35 }, { ...plain, mount: 'face' }, f.mi);
  S.box(f, skin, s0, s1, -0.6, 0.01, 0, d, 'ktb');
  const inner = i ? WINGS[0][2] : 0;
  S.on(f, skin, [[s0, top, 0], [s0, top, d], [s0, EAVE, 0]], [-1, 0, 0]);
  S.on(f, skin, [[s1, top, inner], [s1, top, d], [s1, wing(inner), inner]], [1, 0, 0]);
  const slope = (p: P3[]) => L.slope(0, p.map((q) => S.at(f, ...q)));
  const Y = (s: number, o: number): P3 => [s, wing(o) + t, o];
  const a = s0 - (i ? 0 : 0.25), b = s1 + (i ? 0.25 : 0), fr = d + ov;
  const up = rise(EH), k = up / EH, g0 = c - EH, g1 = c + EH, bk = -up / K - 0.2, hi = EAVE + up;
  slope([Y(a, 0), Y(b, 0), Y(b, d), Y(a, d)]);
  for (const [p, q] of [[a, g0], [g1, b]]) {
    if (q - p < 0.05) continue;
    slope([Y(p, d), Y(q, d), Y(q, fr), Y(p, fr)]);
    S.edgeOn(f, white, Y(p, fr), Y(q, fr), t, [0, 1], Y(p, d), Y(q, d));
  }
  if (!i) S.edgeOn(f, white, Y(a, 0), Y(a, fr), t, [-1, 0], Y(s0, 0), Y(s0, fr));
  const o0 = i ? 0 : WINGS[1][2] + ov;
  S.edgeOn(f, white, Y(b, o0), Y(b, d), t, [1, 0], Y(s1, o0), Y(s1, d));
  S.on(f, skin, [[g0, top, d], [g1, top, d], [g1, EAVE, d], [c, hi, d], [g0, EAVE, d]], [0, 0, 1]);
  S.on(f, skin, [[g0, top, 0], [g0, top, d], [g0, EAVE, d], [g0, EAVE, 0]], [-1, 0, 0]);
  S.on(f, skin, [[g1, top, 0], [g1, top, d], [g1, EAVE, d], [g1, EAVE, 0]], [1, 0, 0]);
  for (const [x, m] of [[g0, -1], [g1, 1]]) {
    const e = x + m * 0.25, lo = EAVE + t - 0.25 * k, o = d + ov + 0.02;
    const p: P3 = [e, lo, bk], q: P3 = [e, lo, o], r: P3 = [c, hi + t, o], u: P3 = [c, hi + t, bk];
    slope([p, q, r, u]);
    S.edgeOn(f, white, q, r, t + 0.04, [0, 1], [e, lo, d], [c, hi + t, d]);
    if (m < 0 || i) S.edgeOn(f, white, [e, lo, 0], q, t, [m, 0], [x, lo, 0], [x, lo, o]);
  }
}

function roundVent(w: KitWall, s: number, y: number, r: number, o = 0) {
  pen(w, (g) => {
    g.use(P.paint(0xc9ccd0)); g.disc(s, y, o, o + 0.03, r, 16);
    g.use(P.paint(0x8d9298)); g.disc(s, y, o + 0.03, o + 0.035, r * 0.82, 16);
    if (g.lod > 0) return;
    g.use(P.paint(0xbfc3c7));
    for (let i = -3; i <= 3; i++) {
      const v = (i / 4) * r * 0.8, h = Math.sqrt(Math.max(0, (r * 0.82) ** 2 - v * v));
      g.q([s - h, y + v - 0.03, o + 0.06], [s + h, y + v - 0.03, o + 0.06], [s + h, y + v + 0.03, o + 0.04], [s - h, y + v + 0.03, o + 0.04], [0, 0.4, 1]);
    }
  });
}

function guard(g: P.Brush, pts: [number, number][], y: number) {
  g.use(maroon);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], L = Math.hypot(s1 - s0, o1 - o0);
    const A = (t: number, v: number): P3 => [s0 + (s1 - s0) * t, y + v, o0 + (o1 - o0) * t];
    const ns = -(o1 - o0) / L, no = (s1 - s0) / L;
    for (let j = 0; j < 5; j++) {
      const v = 0.2 + j * 0.2;
      if (g.lod > 0) { if (j % 2) continue; const p = [A(0, v - 0.08), A(1, v - 0.08), A(1, v), A(0, v)]; g.face(p, [ns, 0, no]); g.face(p, [-ns, 0, -no]); }
      else g.bar(A(0, v), A(1, v), 0.05, j === 4 ? 0.07 : 0.05);
    }
    const n = Math.max(1, Math.round(L / 1.3));
    for (let j = i ? 1 : 0; j <= n; j++) {
      const p = A(j / n, 0);
      if (g.lod > 0) g.strip(p[0], y, y + 1.05, p[2], 0.12, ns, no);
      else g.bar(p, A(j / n, 1.06), 0.11, 0.11, 1, true);
    }
  }
}

function deck(w: KitWall, s: number, half: number, g0: number) {
  const a = s - half, b = s + half, po = D - SET - 0.08;
  const posts = [a + 0.3, s, b - 0.3];
  const parts: [number, number, number][] = [[a, s, 0], [s, b, BAYD]];
  pen(w, (g) => {
    for (const y of [0.3, F + 0.1]) {
      for (const [p, q, o0] of parts) {
        g.use(wood); g.box(p, q, y - 0.28, y - 0.02, o0, DECK, 0);
        if (g.close) for (let o = o0 + 0.01; o < DECK - 0.1; o += 0.15) { g.use(wood, 0.85 + 0.25 * P.hash(o, y + s)); g.q([p, y, o], [q, y, o], [q, y, o + 0.14], [p, y, o + 0.14], [0, 1, 0]); }
        else { g.use(wood, 0.95); g.q([p, y, o0], [q, y, o0], [q, y, DECK], [p, y, DECK], [0, 1, 0]); }
      }
      if (g.lod === 0) { g.use(wood, 0.7); g.front(a, b, y - 0.15, y - 0.135, DECK + 0.005); }
      guard(g, [[a + 0.07, 0.06], [a + 0.07, DECK - 0.07], [b - 0.07, DECK - 0.07], [b - 0.07, BAYD + 0.06]], y);
    }
    g.use(wood, 0.85); g.cube(a + 0.1, b - 0.1, EAVE - 0.3, EAVE - 0.05, po - 0.08, po + 0.08, 0);
    g.use(white); g.box(s - 0.02, s + 0.1, 0, EAVE - 0.05, BAYD - 0.12, BAYD + 0.02, 0); g.box(b - 0.1, b + 0.02, 0, EAVE - 0.05, BAYD - 0.12, BAYD + 0.02, 0);
    for (const x of posts) { g.use(wood, 0.9 + 0.15 * P.hash(x, s)); g.cube(x - 0.08, x + 0.08, g0 - 0.3, EAVE - 0.05, po - 0.08, po + 0.08, 0); }
  }, (g) => { g.solid(a, b, g0 - 0.3, F + 1.1, 0, DECK); g.solid(s, b, F + 1.1, EAVE, 0, BAYD); });
  for (const y of [0.3, F + 0.1]) {
    furnish(w, a + 1.2, s - 0.1, 0, DECK - 0.15, y, 0.7);
    if (w.kit.close) craft.seat(w, [a + 0.7, y, 1.2], { kind: 'folding', cloth: red, face: [-0.4, 1], solid: false, over: true });
    Lights.wash(w, a + 0.25, y + 1.9, 0.3, { range: 2.5, intensity: 1.2 });
  }
  pen(w, (g) => { for (const y of [0.3, F + 0.1]) bulkhead(g, a + 0.25, y + 1.9); });
}

function bulkhead(g: P.Brush, s: number, y: number) {
  const oval = (rx: number, ry: number) => Array.from({ length: g.close ? 12 : 6 }, (_, i): [number, number] => { const t = (i / (g.close ? 12 : 6)) * 6.2832; return [s + Math.cos(t) * rx, y + Math.sin(t) * ry]; });
  if (g.lod === 0) { g.use(P.paint(0xcfcfc8)); g.slab(oval(0.1, 0.15), 0, 0.04); }
  g.use(P.paint(0xfff2dc, SURF.lamp));
  if (g.lod === 0) g.slab(oval(0.075, 0.12), 0.04, 0.09); else g.front(s - 0.07, s + 0.07, y - 0.1, y + 0.1, 0.08);
}

function service(w: KitWall, s: number) {
  pen(w, (g) => {
    g.use(ply); slab(g, s - 1.05, s + 1.05, 0.55, 2.15, 0, 0.03);
    g.use(grey, 0.95); slab(g, s - 0.95, s - 0.45, 0.8, 2.05, 0.03, 0.25);
    g.use(grey, 1.05); slab(g, s - 0.42, s + 0.3, 0.85, 1.95, 0.03, 0.17);
    g.use(grey, 0.85); slab(g, s + 0.36, s + 0.9, 0.75, 2.0, 0.03, 0.2);
    if (g.lod > 0) { g.use(grey, 0.8); g.front(s - 0.8, s - 0.55, 2.05, EAVE - 0.3, 0.06); return; }
    g.use(P.MAT.dark); g.front(s - 0.71, s - 0.69, 0.85, 2.0, 0.255); g.front(s - 0.07, s - 0.05, 0.9, 1.9, 0.175);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
      const x = s - 0.24 + i * 0.36, y = 1.05 + j * 0.35;
      g.use(grey, 0.6); g.disc(x, y, 0.17, 0.19, 0.11, 10);
      g.use(P.paint(0xc4ccce, SURF.glass)); g.disc(x, y, 0.19, 0.28, 0.09, 10);
      if (g.close) { g.use(P.MAT.dark); g.front(x - 0.035, x + 0.035, y - 0.01, y + 0.025, 0.285); }
    }
    g.use(grey, 0.9);
    for (const x of [s - 0.8, s - 0.7, s - 0.6]) g.tube([[x, 2.0, 0.1], [x, EAVE - 0.45, 0.1]], 0.035, 6, false);
    for (const x of [s - 0.85, s - 0.7, s - 0.55, s - 0.3, s - 0.1, s + 0.1, s + 0.6]) g.tube([[x, 0.9, 0.1], [x, -0.8, 0.1]], 0.025, 5, false);
    g.use(P.MAT.dark); slab(g, s - 0.9, s - 0.5, EAVE - 0.5, EAVE - 0.3, 0, 0.18);
    g.use(cable);
    for (const [cx, cy, r] of [[s - 0.45, EAVE - 0.95, 0.3], [s - 0.55, EAVE - 2.4, 0.28]]) {
      for (let c = 0; c < (g.close ? 3 : 1); c++) {
        const n = g.close ? 14 : 8;
        g.tube(Array.from({ length: n + 1 }, (_, i): P3 => { const t = (i / n) * 6.2832; return [cx + c * 0.05 + Math.cos(t) * r * 0.7, cy - c * 0.06 + Math.sin(t) * r * 1.3, 0.2 + c * 0.02]; }), 0.012, 4, false);
      }
    }
    g.tube([[s - 0.7, EAVE - 0.4, 0.18], [s - 0.45, EAVE - 0.56, 0.2]], 0.018, 4, false);
  });
}

export default laid({
  id: 'osm:way/245375016',
  lay(L) {
    L.reroof(0);
    L.lift(0, under(W / 2) + 0.02);
    for (const d of L.m.doors ?? []) if (d.main) { d.ground += 0.1; d.rise = 0; }
    for (const side of ['N', 'S']) L.on(side)?.trimTo([0, W / 2, W], (x) => under(x) + 0.02);
    const col = (f: Face | undefined, s: number, o = hung, y = 0.9, w = 0.95, h = 1.45) => { for (const v of [0, F]) f?.craft(s, v + y, w, h, o); };
    col(L.named.get('N'), 1.9, gridded, 0.9, 0.95, 1.5);
    col(L.named.get('S'), 6.9, plain);
    for (const side of ['W', 'E']) L.on(side)?.trimTo([0, LEN], () => EAVE + 0.02);
    const wf = L.on('W'), ef = L.on('E');
    if (wf) {
      roof(L, wf);
      for (const s of STACKS) {
        crossGable(L, wf, s, HALF, wf.finish);
        for (const y of [0.3, F + 0.1]) wf.craft(s - 1.2, y + 0.05, 1.8, 2.05, slider);
      }
    }
    if (ef) WINGS.forEach((q, i) => eastWing(L, ef, q, i));
    const w = L.named.get('W'), e = L.named.get('E');
    w?.craft(15.1, F + 0.9, 0.95, 1.45, hung); col(w, 12.9); col(w, 17.3); col(w, 28.0);
    col(e, 28.8, plain);
  },
  build(k, L) {
    for (const w of k.walls) {
      if (k.lod > 0) break;
      pen(w, (g) => {
        g.use(white); slab(g, -0.02, 0.1, -0.2, EAVE, 0, 0.02); slab(g, w.length - 0.1, w.length + 0.02, -0.2, EAVE, 0, 0.02);
        g.use(P.paint(0x8f8b83, SURF.concrete));
        for (const [a, b] of w.clear(0, 0.2, 0.1, w.length - 0.1, 0.1)) slab(g, a, b, -0.5, 0.18, 0, 0.025);
      });
    }
    for (const { wall, door } of k.doors) {
      entry(wall, door, { kind: 'steel', color: red, frame: white, frameW: 0.07, depth: 0.07, layout: [{ h: 1, flush: true }], kick: false, casing: 'none', handle: 'knob' });
      if (door.main) wall.box(P.MAT.concrete, door.s0 - 0.2, door.s1 + 0.2, door.floor - 0.5, door.floor, 0, 0.6, { over: true, solid: true });
      pen(wall, (g) => bulkhead(g, door.s0 - 0.4, door.floor + 2.15));
      Lights.wash(wall, door.s0 - 0.4, door.floor + 2.15, 0.3, { range: 3.5, intensity: 1.8 });
    }
    const wk = L.kit(k, 'W'), ek = L.kit(k, 'E');
    const gut = (w: KitWall, p: number, q: number, out = O, y = under(-O)) => P.gutter(w, { kind: 'box', out, y: y + T - 0.02, surf: white, s0: p, s1: q });
    if (wk) {
      let u = -R;
      for (const [p, q] of [...STACKS.map((c) => [c - HALF, c + HALF]), [LEN + R, 0]]) { gut(wk, u, p); u = q; }
      for (const x of [STACKS[0] - HALF - 0.25, wk.length - 0.3]) P.downspout(wk, x, { surf: white, kind: 'box', out: O + 0.08, y1: under(-O) + 0.05, over: true });
      for (const s of STACKS) {
        deck(wk, s, HALF, ground(k, wk, s, 1));
        roundVent(wk, s, EAVE + rise(HALF) * 0.45, 0.3, D);
      }
    }
    if (ek) {
      gut(ek, -R, WINGS[0][0] - 0.25); gut(ek, WINGS[1][1] + 0.25, LEN + R);
      P.downspout(ek, ek.length - 0.3, { surf: white, kind: 'box', out: O + 0.08, y1: under(-O) + 0.05, over: true });
      WINGS.forEach(([s0, s1, d, c], i) => {
        const g0 = ground(k, ek, (s0 + s1) / 2, d), top = wing(d);
        gut(ek, s0, c - EH, d + 0.3, wing(d + 0.3));
        roundVent(ek, c, EAVE + rise(EH) * 0.4, 0.26, d);
        pen(ek, (g) => {
          g.use(P.paint(0x8f8b83, SURF.concrete)); slab(g, s0 - 0.02, s1 + (i ? 0.02 : 0), -0.5, 0.18, 0, d + 0.025);
          g.use(white);
          if (!i) slab(g, s0 - 0.02, s0 + 0.1, 0.18, top, d - 0.12, d + 0.02);
          slab(g, s1 - 0.1, s1 + 0.02, 0.18, top, d - 0.12, d + 0.02);
        }, (g) => g.solid(s0, s1, g0 - 0.3, top, 0, d));
      });
    }
    const n = L.kit(k, 'N');
    if (n) {
      roundVent(n, W / 2, EAVE + 1.5, 0.4);
      wallPack(n, W / 2, EAVE + 0.75);
      Lights.wash(n, W / 2, EAVE + 0.6, 0.4, { shape: 'down', spread: 110, range: 7, intensity: 1.6 });
      pen(n, (g) => {
        g.use(P.paint(0xc8cbcd, SURF.metal)); slab(g, 6.05, 6.7, 0.65, 1.6, 0, 0.14);
        if (g.lod > 0) return;
        g.use(P.paint(0x6f7376));
        for (let i = 1; i < 6; i++) g.front(6.08, 6.67, 0.65 + i * 0.158, 0.662 + i * 0.158, 0.145);
        for (const x of [6.26, 6.48]) g.front(x, x + 0.012, 0.68, 1.57, 0.147);
        g.use(white); g.front(6.27, 6.49, 1.66, 1.94, 0.015);
        g.use(P.paint(0x2c4a80)); g.front(6.27, 6.49, 1.88, 1.94, 0.02);
        if (g.close) { g.use(P.MAT.dark); for (let i = 0; i < 4; i++) g.front(6.31, 6.45, 1.7 + i * 0.04, 1.712 + i * 0.04, 0.02); }
      });
      n.castLight(7.6, 2.3, 0.9, { intensity: 1.2, range: 8 });
      const s = 4.6, o = 4.2, g0 = ground(k, n, s, o);
      n.box(P.paint(0x2a2c2e), s - 0.55, s + 0.55, g0 - 0.2, g0 + 0.8, o - 0.12, o + 0.12, { solid: true, back: true });
      n.box(P.paint(0x2a2c2e), s - 0.85, s + 0.85, g0 + 0.8, g0 + 1.8, o - 0.15, o + 0.15, { solid: true, back: true });
      printed(n, [{ text: 'smile', face: 'bold', size: 2.2, color: 0xb0245a }, { text: 'Student Living', face: 'sans', size: 0.7, color: 0x55585c }, { text: '301 E. Clark', face: 'bold', size: 0.8, color: 0x33363a, gap: 0.3 }], s, g0 + 1.3, 1.6, 0.9,
        { bg: 0xf4f4f0, o: o + 0.15, foot: { text: 'smilestudentliving.com', bg: 0xb0245a, fg: 0xffffff, h: 0.18 }, over: true });
    }
    const s = L.kit(k, 'S');
    if (s) { stalls(s, 0.4, s.length - 0.4, { from: 0.8, length: 5.0, over: true }); roundVent(s, W / 2, EAVE + 1.5, 0.4); }
    const w = L.kit(k, 'W');
    if (w) service(w, 1.6);
  },
});
