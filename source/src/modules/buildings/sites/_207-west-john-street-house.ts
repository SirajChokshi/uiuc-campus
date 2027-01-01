
import type { DoorOpts } from '../realism/mf-craft-doors.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { material, SURF as S, type Surf } from './_api.ts';
import { B, L, R, LAMP, crossEaves, pillar, Rails, SLAB, T, balusters, brush, caseWin, cheek, chimney, cooler, craft, dim, divide, downlight, fitted, flight, gableRoof, hipShed, inset, laid, mailbox, mat, meters, paint, porchLight, porchPost, rails, roofOn, shed, shut, type Brush, type Entry, type Face, type Look, type Opening, type Work } from './_207-west-john-street-kit.ts';

export interface House {
  num: string; trim: number; sash?: number; door: number; floor: number; storey: number; rows: number;
  base: [string, string]; over?: number;
  porch: { depth: number; roof: 'hip' | 'gable' | 'shed'; span?: [number, number]; piers?: boolean; rail?: boolean; seat?: 'rocker' | 'slat' | 'adirondack'; tapered?: boolean; wide?: boolean; cross?: number };
    front: [number, number][][];
    sashSize?: [number, number];
    wing?: { side: 'L' | 'R'; c: number; hw: number; rise: number; out?: number };
    gable?: [number, number];
  deck?: boolean; dormerW?: number;
  shutters?: number; dormer?: boolean; chimney?: [number, number]; leaf?: DoorOpts;
  extra?: (W: Work, H: Built) => void;
}
export interface Built { W: Work; F: Face; Bk: Face; Lf: Face; Rt: Face; E: Entry; trim: Surf; wall: Surf; roof: Surf; base: Surf; look: Look; H: House }

export function win(h: Built, F: Face, c: number, w: number, y: number, tall = 1.5, shutters = false): Opening {
  const sz: [number, number] | undefined = h.H.sashSize && [h.H.sashSize[0], Math.min(h.H.sashSize[1], F.top - 0.6 - y)];
  if (sz && w > 1.3 && tall > 1.2) {
    const [sw, st] = sz, d = sw / 2 + 0.07, A = F.one(c - d, sw, y, st, h.look), Z = F.one(c + d, sw, y, st, h.look);
    craft(h.W, F, (g) => {
      caseWin(g, [A.s0, Z.s1, A.h0, A.h1], h.trim, 0.1);
      g.use(h.trim).front(A.s1, Z.s0, A.h0, A.h1, g.hi ? 0.035 : 0.04);
      for (const o of [A, Z]) divide(g, o, paint(h.look.frame!));
    }, F.i, F === h.F ? 1 : 0);
    return Z;
  }
  if (sz && tall > 1.2) { w = sz[0]; tall = sz[1]; }
  const look = w > 1.3 ? { ...h.look, cols: 2 } : h.look, o = F.one(c, w, y, tall, look);
  craft(h.W, F, (g) => {
    caseWin(g, o, h.trim, 0.1);
    divide(g, o, paint(look.frame!));
    if (shutters && h.H.shutters !== undefined) shutter(g, o, paint(h.H.shutters));
  }, F.i, F === h.F ? 1 : 0);
  return o;
}

function shutter(g: Brush, o: Opening, look: Surf) {
  const w = Math.min(0.42, (o.s1 - o.s0) / 2);
  for (const a of [o.s0 - 0.1 - w, o.s1 + 0.1]) {
    g.use(look).box(a, a + w, o.h0, o.h1, 0, 0.035, 0.006);
    if (g.close) g.use({ c: dim(look, 0.85).c, s: S.louver }).front(a + 0.05, a + w - 0.05, o.h0 + 0.07, o.h1 - 0.07, 0.04);
  }
}

export function dress(h: Built, F: Face, ends: [boolean, boolean] = [true, true], frieze = true) {
  const fl = h.H.floor - 0.1;
  F.coat(0, F.len, F.foot, fl, h.base);
  craft(h.W, F, (g) => {
    g.use(h.trim);
    for (const [a, z] of F.free(fl - 0.1, fl + 0.1)) g.box(a, z, fl - 0.04, fl + 0.1, 0, 0.035, 0.006, L | R | T | B);
    const ceil = frieze ? F.top - 0.2 : F.top - 0.05;
    if (ends[0]) g.box(-0.025, 0.12, fl + 0.1, ceil, 0, 0.025, 0.005, L | R);
    if (ends[1]) g.box(F.len - 0.12, F.len + 0.025, fl + 0.1, ceil, 0, 0.025, 0.005, L | R);
    if (frieze) g.box(0, F.len, F.top - 0.42, ceil, 0, 0.03, 0, B);
    if (!g.hi) return;
    const gm = F.g(F.len / 2);
    g.use(h.base, 0.8);
    for (const [a, z] of F.free(gm, gm + 0.2)) g.q([a, gm - 0.3, 0.012], [z, gm - 0.3, 0.012], [z, gm + 0.16, 0.012], [a, gm + 0.16, 0.012], [0, 0, 1], 0.7, 1);
    if (F === h.F || fl - gm < 0.5) return;
    for (const o of F.holes) {
      if (o.h0 > h.H.floor + 2) continue;
      const m = (o.s0 + o.s1) / 2, y = fl - 0.36;
      g.use(h.trim, 0.9).box(m - 0.4, m + 0.4, y - 0.04, y + 0.28, 0, 0.03, 0, L | R | T);
      g.use(paint(0x2c3236, S.glass)).front(m - 0.35, m + 0.35, y, y + 0.24, 0.036);
      if (g.close) { g.use(h.trim, 0.9); for (const u of [-0.12, 0.12]) g.front(m + u - 0.015, m + u + 0.015, y, y + 0.24, 0.042); }
    }
  }, F.i, 1);
}

export function porch(h: Built) {
  const { W, E, trim, H } = h, { F, c, floor, head } = E, P = H.porch, D = P.depth;
  const [a, z] = P.span ?? [0.15, F.len - 0.15], ins = P.piers ? 0.24 : 0.14;
  const [d0, d1, , top] = inset(E, { kind: 'glazed', color: H.door, frame: trim, handle: 'knob', kick: true, metal: paint(0xc2a05a, S.metal), ...H.leaf }, 0.14, trim);
  const sw = 0.75, land = D, g0 = F.g(c, D + 1.2);
  const end = flight(W, F, c - sw, c + sw, land, floor, g0, { i: F.i, from: D - 0.01 });
  const deck = paint(0x8b8780);
  craft(W, F, (g) => {
    g.use(h.base).box(a, z, g0 - 0.8, floor - 0.12, 0, D - 0.04, 0, L | R);
    g.use(deck).box(a - 0.03, z + 0.03, floor - 0.12, floor, 0, D + 0.02, 0.01, L | R | T | B);
    if (g.close) { g.use(deck, 0.8); for (let d = 0.14; d < D; d += 0.14) g.q([a, floor + 0.003, d], [z, floor + 0.003, d], [z, floor + 0.003, d + 0.01], [a, floor + 0.003, d + 0.01], [0, 1, 0]); }
  }, F.i, 1);
  W.on((k, b) => { if (k.lod > 1) F.box(b.paint(h.base), a, z, g0 - 0.8, floor, 0, D, 1); }, F.i);
  W.solid((b) => F.box(b, a, z, g0 - 0.8, floor, 0, D), F.i);
  const beam = Math.max(top + 0.18, Math.min(head + 0.3, H.rows > 1 ? H.floor + H.storey - 0.1 : F.top - 0.9)), eave = beam + 0.22, po = D - ins;
  const ps = [a + ins, z - ins];
  for (const s of [c - sw - ins, c + sw + ins]) if (s - ps[0] > 0.6 && ps[1] - s > 0.6) ps.push(s);
  ps.sort((p, q) => p - q);
  for (let i = 0; i + 1 < ps.length; i++) if (ps[i + 1] - ps[i] > (P.wide ? 6 : 4.2)) ps.splice(i + 1, 0, (ps[i] + ps[i + 1]) / 2);
  const segs: [[number, number], [number, number]][] = [];
  if (P.rail !== false) {
    for (let i = 0; i + 1 < ps.length; i++) if (!(ps[i] < c && ps[i + 1] > c)) segs.push([[ps[i] + ins - 0.04, po], [ps[i + 1] - ins + 0.04, po]]);
    segs.push([[ps[0], 0.02], [ps[0], po - ins + 0.04]], [[ps[ps.length - 1], 0.02], [ps[ps.length - 1], po - ins + 0.04]]);
  }
  for (const s of ps) W.solid((b) => F.box(b, s - 0.1, s + 0.1, floor, beam, po - 0.1, po + 0.1), F.i);
  for (const [p, q] of segs) W.solid((b) => F.box(b, Math.min(p[0], q[0]) - 0.04, Math.max(p[0], q[0]) + 0.04, floor, floor + 0.9, Math.min(p[1], q[1]) - 0.04, Math.max(p[1], q[1]) + 0.04), F.i);
  const rise = Math.max(0.3, Math.min(P.roof === 'gable' ? (z - a) * 0.3 : 0.6, (H.rows > 1 ? H.floor + H.storey + 0.75 : F.top) - eave - 0.25));
  F.on((k, b) => {
    b.paint(trim);
    if (k.lod > 1) F.quad(b, a, z, beam, eave, po + 0.1); else F.box(b, a, z, beam, eave, po - 0.1, po + 0.1);
    if (k.lod < 2) for (const s of [ps[0], ps[ps.length - 1]]) F.box(b, s - 0.1, s + 0.1, beam, eave, 0, po - 0.1);
    if (P.roof === 'hip') {
      hipShed(b, F, a - 0.25, z + 0.25, D + 0.25, eave, rise, h.roof, trim, k.lod);
      if (P.cross) {
        const hw = P.cross, lo = eave + 0.02, up = F.top - 0.45 - lo;
        b.paint(h.wall); F.prism(b, [[c - hw, lo], [c + hw, lo], [c, lo + up]], D + 0.2, D + 0.2);
        gableRoof(b, F, c, hw, lo, up, D + 0.2, () => 0, 0.15, h.roof, trim, k.lod, 0.1);
      }
    }
    else if (P.roof === 'shed') {
      shed(b, F, a - 0.2, z + 0.2, D + 0.25, eave + rise, eave, h.roof, trim, k.lod);
      b.paint(trim);
      for (const [s, u] of [[a + 0.04, -1], [z - 0.04, 1]]) b.faceTo([F.p(s, eave, 0), F.p(s, eave, po + 0.1), F.p(s, eave + rise, 0)], F.e.tx * u, 0, F.e.tz * u);
      F.flat(b, a, z, eave, 0, po, -1);
    } else {
      const m = (a + z) / 2, hw = (z - a) / 2;
      F.flat(b, a, z, eave, 0, po + 0.1, -1);
      F.prism(b.paint(h.wall), [[a, eave], [z, eave], [m, eave + rise]], po + 0.1, po + 0.1);
      gableRoof(b, F, m, hw, eave, rise, po + 0.1, () => 0, 0.2, h.roof, trim, k.lod);
    }
    const g = brush(k, b, F);
    for (const s of ps) {
      if (k.lod > 1) { g.use(trim).front(s - 0.12, s + 0.12, floor, beam, po + 0.1); continue; }
      if (P.tapered) {
        g.use(h.base).cube(s - 0.22, s + 0.22, floor, floor + 0.85, po - 0.22, po + 0.22, 0.01, L | R);
        g.use(SLAB).cube(s - 0.25, s + 0.25, floor + 0.85, floor + 0.93, po - 0.25, po + 0.25, 0.01);
        g.use(trim); pillar(g, s, po, floor + 0.93, beam, 0.16, 0.1);
      } else if (P.piers) {
        g.use(h.base).cube(s - 0.2, s + 0.2, floor, floor + 0.9, po - 0.2, po + 0.2, 0.01, L | R);
        g.use(SLAB).cube(s - 0.23, s + 0.23, floor + 0.9, floor + 0.97, po - 0.23, po + 0.23, 0.01);
        porchPost(g, s, po, floor + 0.97, beam, trim, 0.11);
      } else porchPost(g, s, po, floor, beam, trim, 0.1);
    }
    for (const [p, q] of segs) balusters(g, p, q, floor, trim, 0.9, P.tapered ? 0.2 : 0.13, P.tapered ? 0.09 : 0.04);
    if (!g.hi) return;
    if (g.close) { g.use(trim, 0.85); for (let s = a + 0.3; s < z; s += 0.3) g.q([s, eave - 0.004, 0], [s + 0.012, eave - 0.004, 0], [s + 0.012, eave - 0.004, po - 0.1], [s, eave - 0.004, po - 0.1], [0, -1, 0]); }
    downlight(g, c, eave, D / 2, 0.12);
    g.use(trim);
    g.box(d0 - 0.1, d0, floor, top, 0, 0.03, 0.005, L | R); g.box(d1, d1 + 0.1, floor, top, 0, 0.03, 0.005, L | R); g.box(d0 - 0.12, d1 + 0.12, top, top + 0.13, 0, 0.045, 0.006);
    const side = d1 + 0.6 < F.len - 0.2 ? d1 + 0.32 : d0 - 0.32;
    porchLight(g, side, head - 0.25);
    g.use(LAMP).lathe(side, 0.17, [[0.07, head - 0.4], [0.1, head - 0.13]], 6, 1, true);
    mailbox(g, side, floor + 1.15);
    mat(g, c, floor + 0.004);
  });
  const side0 = d1 + 0.6 < F.len - 0.2 ? d1 + 0.32 : d0 - 0.32;
  F.on((k) => Signs.plaque(Signs.frame(k, F.e, F.base), H.num, c, beam + 0.11, { kind: 'number', w: 0.56, h: 0.2, o: po + 0.1, depth: 0.02 }));
  W.light(F.p(side0, head - 0.3, 0.6), { intensity: 2.2, range: 8 });
  const left = c - a, right = z - c, spot = left > right ? (a + c - sw) / 2 : (z + c + sw) / 2;
  if (Math.max(left, right) > 2.6) rails(W, F, (r) => {
    Rails.seat(r, [spot - 0.45, floor, 0.75], { kind: P.seat ?? 'rocker', face: [0.2, 1] });
    Rails.seat(r, [spot + 0.5, floor, 0.8], { kind: P.seat ?? 'rocker', face: [-0.3, 1] });
  }, { i: F.i, upto: 0 });
  return end;
}

export function dormer(h: Built, F: Face, c: number, hw = 1.3, back = 1.1) {
  const n = hw > 1.6 ? 3 : 2;
  const { W } = h, o = -back, foot = roofOn(F, c, o), top = foot + 1.25, depth = 3.2;
  const D = F.out(o);
  laid(W, D, c, hw * 1.2, foot + 0.3, 0.75, { ...h.look, cols: n, rows: 1 }, h.trim, F.i);
  F.on((k, b) => {
    b.paint(h.wall);
    F.quad(b, c - hw, c + hw, foot - 0.2, top, o);
    cheek(b, F, c - hw, o - depth, o, foot - 0.2, top, -1); cheek(b, F, c + hw, o - depth, o, foot - 0.2, top, 1);
    hipShed(b, F.out(o - depth), c - hw - 0.25, c + hw + 0.25, depth + 0.25, top, 0.7, h.roof, h.trim, k.lod, 0.12);
  });
}

export function gableDormer(h: Built, F: Face, c: number, hw: number, rise: number) {
  const o = -0.5, foot = roofOn(F, c, o), E = foot + 0.7, pitch = Math.max(0.3, (roofOn(F, c, -2.5) - roofOn(F, c, -1)) / 1.5);
  const back = (y: number) => o - Math.max(0, y - foot) / pitch - 0.4;
  laid(h.W, F.out(o), c, 1.5, foot + 0.25, 1.1, { ...h.look, cols: 2, rows: 2 }, h.trim, F.i);
  F.on((k, b) => {
    b.paint(h.wall);
    F.prism(b, [[c - hw, foot - 0.3], [c + hw, foot - 0.3], [c + hw, E], [c - hw, E]], o, o);
    F.prism(b, [[c - hw, E], [c + hw, E], [c, E + rise]], o, o);
    for (const u of [-1, 1]) cheek(b, F, c + u * hw, back(E), o, foot - 0.3, E, u);
    gableRoof(b, F, c, hw, E, rise, o, back, 0.3, h.roof, h.trim, k.lod ? 2 : 0);
  });
}

export function wing(h: Built, F: Face, c: number, hw: number, rise: number, out = 0) {
  const E = F.top, pitch = Math.max(0.3, (roofOn(F, c, -2) - roofOn(F, c, -0.5)) / 1.5);
  let crest = 0;
  if (out) for (let d = 0.1; d < 8 && roofOn(F, c, -d) > roofOn(F, c, -crest) + 1e-3; d += 0.1) crest = d;
  const back = (y: number) => { const d = Math.max(0, y - E) / pitch + 0.4; return -(out ? Math.min(d, crest) : d); };
  crossEaves(F, c - hw, c + hw);
  laid(h.W, out ? F.out(out) : F, c, 0.7, E + 0.15, Math.min(1.0, rise * 0.45), { ...h.look, cols: 1, rows: 2 }, h.trim, F.i);
  F.on((k, b) => {
    b.paint(h.wall);
    if (!out) F.prism(b, [[c - hw, E - 0.45], [c + hw, E - 0.45], [c + hw, E], [c - hw, E]], 0.04, 0.04);
    F.prism(b, [[c - hw, E], [c + hw, E], [c, E + rise]], out + 0.04, out + 0.04);
    gableRoof(b, F, c, hw, E, rise, out + 0.1, back, out ? 0.45 : 0.3, h.roof, h.trim, k.lod);
  });
}

export function backDoor(h: Built, F: Face, c: number) {
  const { W, trim, H } = h, fl = H.floor, g0 = F.g(c, 1.5);
  F.keep.push([c - 0.7, c + 0.7, -1, fl + 2.3]);
  shut(W, F, c, 0.9, fl, 2.05, { kind: 'glazed', color: H.door, frame: trim, casing: 'plain', casingColor: trim }, F.i);
  if (H.deck) {
    const wood = paint(0x8a7560), a = c - 1.2, z = c + 3.0, D = 2.6;
    flight(W, F, c - 0.7, c + 0.7, D, fl, F.g(c, D + 1), { i: F.i, from: D - 0.01, look: wood });
    W.solid((b) => F.box(b, a, z, g0 - 0.8, fl, 0, D), F.i);
    const runs: [[number, number], [number, number]][] = [[[a + 0.05, 0.05], [a + 0.05, D - 0.05]], [[a + 0.05, D - 0.05], [c - 0.75, D - 0.05]], [[c + 0.75, D - 0.05], [z - 0.05, D - 0.05]], [[z - 0.05, D - 0.05], [z - 0.05, 0.05]]];
    for (const [p, q] of runs) W.solid((b) => F.box(b, Math.min(p[0], q[0]) - 0.04, Math.max(p[0], q[0]) + 0.04, fl, fl + 0.9, Math.min(p[1], q[1]) - 0.04, Math.max(p[1], q[1]) + 0.04), F.i);
    craft(W, F, (g) => {
      g.use(wood, 0.7).box(a + 0.05, z - 0.05, g0 - 0.8, fl - 0.15, 0, D - 0.05, 0, L | R);
      g.use(wood).box(a, z, fl - 0.15, fl, 0, D, 0, L | R | T);
      if (g.close) { g.use(wood, 0.7); for (let d = 0.15; d < D; d += 0.15) g.q([a, fl + 0.004, d], [z, fl + 0.004, d], [z, fl + 0.004, d + 0.012], [a, fl + 0.004, d + 0.012], [0, 1, 0]); }
      for (const [p, q] of runs) { g.use(wood); pillar(g, q[0], q[1], fl, fl + 1.0, 0.05); pillar(g, p[0], p[1], fl, fl + 1.0, 0.05); balusters(g, p, q, fl, wood, 0.95, 0.14); }
    }, F.i, 1);
  } else flight(W, F, c - 0.7, c + 0.7, 1.1, fl, g0, { i: F.i });
  const y = fl + 2.3;
  F.on((k, b) => {
    if (k.lod > 1) return;
    shed(b, F, c - 0.85, c + 0.85, 0.9, y + 0.2, y, h.roof, trim, k.lod, 0.1);
    if (k.lod) return;
    const g = brush(k, b, F);
    g.use(trim);
    for (const s of [c - 0.72, c + 0.72]) { g.bar([s, y - 0.5, 0.03], [s, y + 0.05, 0.75], 0.07); g.bar([s, y - 0.55, 0.04], [s, y + 0.2, 0.04], 0.08); }
    porchLight(g, c - 1.05, fl + 1.85);
  });
}

export function house(id: string, front: [number, number], H: House) {
  return fitted(id, (W) => {
    const F = W.face(...front), others = W.faces.filter((f) => f !== F);
    const dot = (f: Face) => f.e.nx * F.e.nx + f.e.nz * F.e.nz, crs = (f: Face) => f.e.nx * F.e.tx + f.e.nz * F.e.tz;
    const Bk = others.reduce((p, q) => (dot(q) < dot(p) ? q : p)), Lf = others.reduce((p, q) => (crs(q) < crs(p) ? q : p)), Rt = others.reduce((p, q) => (crs(q) > crs(p) ? q : p));
    const o = W.m.doors![0], E = W.entry(o, H.floor, 0.95, 2.1, H.door, 'glazed_wood');
    const h: Built = { W, F, Bk, Lf, Rt, E, H, trim: paint(H.trim), wall: F.wall, roof: F.d.style.roof, base: material(H.base[0], H.base[1], paint(0x9a948a, S.concrete)),
      look: { frame: H.sash ?? 0xeceae4, cols: 1, rows: 2, recess: 0.12, frameW: 0.05, lit: 0.45 } };
    porch(h);
    H.front.forEach((row, r) => { for (const [c, w] of row) win(h, F, c, w, H.floor + r * H.storey + (r ? 0.95 : 0.75), r ? 1.4 : 1.5, r > 0 || H.rows === 1); });
    const y = (r: number) => H.floor + r * H.storey + 0.75;
    for (const [S1, flip] of [[Lf, 0], [Rt, 1]] as [Face, number][]) {
      const n = Math.max(2, Math.min(3, Math.round(S1.len / 4.2)));
      for (let i = 0; i < n; i++) for (let r = 0; r < H.rows; r++) {
        let c = (S1.len * (i + 0.5)) / n + (flip ? 0.3 : -0.2) * (i % 2); const v = (i + r + flip) % 3;
        const G = H.wing;
        if (G?.out && (G.side === 'R') === !!flip) {
          const lim = G.hw + 1.05;
          if (Math.abs(c - G.c) < lim) {
            const [p, q] = c < G.c ? [0, G.c - G.hw] : [G.c + G.hw, S1.len];
            if (q - p >= 2) win(h, S1, (p + q) / 2, 0.9, y(r));
            continue;
          }
        }
        if (v === 2) win(h, S1, c, 0.7, y(r) + 0.5, 1.0); else win(h, S1, c, v === 1 ? 1.6 : 0.9, y(r));
      }
    }
    backDoor(h, Bk, Bk.len * 0.3);
    for (let r = 0; r < H.rows; r++) { win(h, Bk, Bk.len * 0.7, 1.6, y(r)); if (r) win(h, Bk, Bk.len * 0.3, 0.9, y(r) + 0.2, 1.3); }
    const hip = F.d.roof.shape !== 'gabled';
    for (const f of W.faces) {
      const eaved = hip || roofOn(f, f.len / 2, -0.05) < f.top + 0.3;
      dress(h, f, [true, true], eaved);
    }
    const m = Lf.len / Math.max(2, Math.min(3, Math.round(Lf.len / 4.2))), gm = Lf.g(m);
    craft(W, Lf, (g) => { meters(g, m, gm, 1, 1, 3); cooler(g, m + 0.9, gm, 0.9); }, Lf.i);
    if (H.dormer) dormer(h, F, F.len / 2, H.dormerW ?? 1.3);
    if (H.gable) gableDormer(h, F, F.len / 2, ...H.gable);
    if (H.wing) wing(h, H.wing.side === 'L' ? Lf : Rt, H.wing.c, H.wing.hw, H.wing.rise, H.wing.out);
    if (H.chimney) chimney(W, H.chimney[0], H.chimney[1], F.top, (F.d.roof.heightAt(...H.chimney) - W.base) + 1.0, material('brick_wirecut', '#8a5442', paint(0x8a5442, S.brick)));
    H.extra?.(W, h);
  });
}
