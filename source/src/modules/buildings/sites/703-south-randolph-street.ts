
import { site as unloadSite, type KitSite as UnloadSite } from '../realism/mf-site-kit.ts';
import { deck, stairRails } from '../realism/fvl/porch-kit/base.ts';
import { balustrade, bracket, column } from '../realism/fvl/porch-kit/parts.ts';
import { boardsOf, coatOf, tone } from '../realism/mf-craft-entry2-core.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { material, SURF as S, type P3 } from './_api.ts';
import { B, IRON, L, R, T, Rails, cheek, chimney, crossEaves, downlight, fitted, gableRoof, inset, mat, paint, porchLight, rails, roofOn, slab, type Face, type Plane } from './_703-south-randolph-street-kit.ts';
import { CAST, backDoor, doorCase, dress, gableLaps, gasMeter, letter, pen, postbox, sashes, service, setSash, sided, steps, vent, type Home } from './_703-south-randolph-street-house.ts';

const F0 = 0.7, RED = paint(0x5e3a32), FLOOR = paint(0x8a857c), SILL = F0 + 0.7, TALL = 1.65;

function overPorch(F: Face, D: number) {
  const r = F.d.roof, mid = F.e.a[0] - 9;
  const mv = ([x, y, z]: P3): P3 => [x > mid ? x + D : x, y, z];
  F.d.roof = {
    ...r, faces: r.faces.map((f) => f.map(mv)), ridges: r.ridges.map(([p, q]): [P3, P3] => [mv(p), mv(q)]),
    eaves: r.eaves.map((v) => ({ ...v, q: v.q.map(mv) })), heightAt: (x, z) => r.heightAt(x > mid + D ? x - D : Math.min(x, mid), z),
  };
}

function dormer(h: Home, F: Face, c: number, o: number) {
  const { W } = h, hw = 1.45, foot = roofOn(F, c, o), top = foot + 0.95, P = F.out(o);
  const pitch = (roofOn(F, c, o - 1.5) - foot) / 1.5, meet = (y: number) => o - (y - foot) / pitch;
  const r = setSash(h, P, c, 1.9, foot + 0.2, 0.6, { kind: 'fixed', lights: [{ kind: 'fixed' }, { kind: 'fixed' }], mullion: 0.1 });
  const t = 0.12, ov = 0.22, lo = top + t, hi = lo + 0.6, e = hw + ov, g = 0.6, fr = o + ov, bk = fr - 0.95;
  const at = (s: number, y: number, d: number) => F.p(c + s, y, d);
  const Lf = at(-e, lo, fr), Rf = at(e, lo, fr), Lr = at(-g, hi, bk), Rr = at(g, hi, bk);
  F.on((k, b) => {
    b.paint(h.lap);
    for (const u of [-1, 1]) cheek(b, F, c + u * hw, meet(top) - 0.2, o, foot - 0.3, top, u);
    const y0 = meet(lo) - 0.3, y1 = meet(hi) - 0.3;
    slab(b, [Lf, Rf, Rr, Lr], t, h.roof, h.trim, h.trim, k.lod);
    slab(b, [Lf, Lr, at(-g, hi, y1), at(-e, lo, y0)], t, h.roof, h.trim, h.trim, k.lod);
    slab(b, [Rf, at(e, lo, y0), at(g, hi, y1), Rr], t, h.roof, h.trim, h.trim, k.lod);
    slab(b, [Lr, Rr, at(g, hi, y1), at(-g, hi, y1)], t, h.roof, h.trim, h.trim, 2);
  });
  pen(W, P, (g) => sided(g, h, F.base, c - hw, c + hw, foot - 0.3, top, r), 0, 2);
}

function bay(h: Home, F: Face, c: number, hw: number, D: number, rise: number) {
  const { W } = h, E = F.top, fl = F0 - 0.1, g0 = F.g(c, D);
  const pitch = (roofOn(F, c, -2) - roofOn(F, c, -0.5)) / 1.5;
  crossEaves(F, c - hw, c + hw);
  F.keep.push([c - hw, c + hw, -1, E]);
  const front = F.out(D), left = F.across(c - hw, 0, D, -1), right = F.across(c + hw, 0, D, 1);
  const r = setSash(h, front, c, 0.85, SILL, TALL);
  const back = (y: number) => -Math.max(0, y - E) / pitch - 0.3;
  W.solid((b) => F.box(b, c - hw, c + hw, g0 - 0.8, E, 0, D));
  F.on((k, b) => {
    F.prism(b.paint(h.lap), [[c - hw, E], [c + hw, E], [c, E + rise]], D, D);
    gableRoof(b, F, c, hw, E, rise, D, back, 0.35, h.roof, h.trim, k.lod, 0.16);
  });
  const wall = (P: Plane, s0: number, s1: number, hole?: typeof r) => pen(W, P, (g) => {
    g.use(h.base).front(s0, s1, g0 - 0.8, fl, 0, 0.75, 1);
    sided(g, h, F.base, s0, s1, fl, E, hole);
    if (g.lod > 1) return;
    g.wood(tone(h.trim, 0.94), 1).box(s0, s1, fl - 0.05, fl + 0.1, 0, 0.04, 0.006, L | R | T | B);
    g.wood(h.trim, 2);
    if (P !== right) g.box(s0 - 0.03, s0 + 0.11, fl + 0.1, E - 0.2, 0, 0.03, 0.005, L | R);
    if (P !== left) g.box(s1 - 0.11, s1 + 0.03, fl + 0.1, E - 0.2, 0, 0.03, 0.005, L | R);
    g.wood(h.trim, 1).box(s0, s1, E - 0.4, P === front ? E + 0.04 : E - 0.2, 0, 0.035, 0, B | T);
    if (P === front && g.hi) gableLaps(g, h.lap, F.base, c, hw, E + 0.04, rise - 0.04);
  }, 0, 2);
  wall(front, c - hw, c + hw, r); wall(left, 0, D); wall(right, 0, D);
}

const unloadMade = () => (fitted('osm:way/618856506', (W) => {
  const F = W.face(-1548.6, -139), Sth = W.face(-1558, -134.9), N = W.face(-1558, -143.2), Bk = W.face(-1567, -139);
  const E = W.entry(W.m.doors![0], F0, 0.95, 2.1, RED.c, 'glazed_wood');
  const h: Home = { W, lap: F.wall, trim: RED, roof: F.d.style.roof, base: material('concrete', '#a39d92', paint(0xa39d92, S.concrete)), sash: 0xece8de, floor: F0, door: RED.c, upper: [3, 1] };
  const { c, floor } = E, D = 2.3, a = 0, z = F.len, ins = 0.12, po = D - ins, sw = 0.75;
  const door = inset(E, { kind: 'toplight', lights: [3, 1], color: RED.c, frame: RED, handle: 'knob', kick: true, metal: paint(0xc2a05a, S.metal) }, 0.12, RED, FLOOR);

  overPorch(F, D);
  sashes(h, F, 6.0, 1.75, SILL, TALL, 2);
  dormer(h, F, F.len / 2, 0.1);
  const bc = 8.6, bw = 1.6;
  bay(h, Sth, bc, bw, 0.65, 1.35);
  sashes(h, Sth, 15.6, 0.85, SILL, TALL); sashes(h, Sth, 12.4, 0.85, SILL, TALL); sashes(h, Sth, 4.2, 0.85, SILL, TALL);
  sashes(h, N, 3.2, 0.85, SILL, TALL, 1, { plain: true }); sashes(h, N, 8.0, 1.6, SILL, TALL, 2, { plain: true });
  sashes(h, N, 12.4, 0.7, SILL + 0.6, 1.05, 1, { plain: true }); sashes(h, N, 15.8, 0.85, SILL, TALL, 1, { ac: true });
  backDoor(h, Bk, 2.5);
  sashes(h, Bk, 5.9, 1.6, SILL, TALL, 2, { plain: true });

  dress(h, F, { always: true, vents: false, frieze: [] });
  dress(h, Sth, { always: true, frieze: [[0, bc - bw], [bc + bw, Sth.len]], skip: [[bc - bw, bc + bw, -1, F.top]] });
  dress(h, N); dress(h, Bk);
  const gn = N.g(5.4), gb = Bk.g(4.3);
  pen(W, N, (g) => { service(g, 5.4, gn, 1, N.top - 0.55); vent(g, 10.6, F0 + 0.45); }, 0, 0);
  pen(W, Bk, (g) => gasMeter(g, 4.3, gb), 0, 0);
  chimney(W, -1559.5, -139.05, F.top, F.d.roof.heightAt(-1559.5, -139.05) - W.base + 1.0, material('brick_wirecut', '#8a5442', paint(0x8a5442, S.brick)));
  const vents = [5, 8, 11, 14].map((s): [number, number] => [s, roofOn(N, s, -3)]);
  pen(W, N, (g) => { g.use(paint(0x4a4038)); for (const [s, y] of vents) g.cube(s - 0.18, s + 0.18, y - 0.1, y + 0.14, -3.18, -2.82, 0, L | R | T); }, 0, 0);

  const fl = steps(W, F, c, sw * 2, floor, { from: D - 0.05, landing: D, rails: 'none', cheeks: { shape: 'slope', w: 0.2, h: 0.1, surf: CAST, cap: false } });
  const g0 = fl.ground, eave = F.top, beam = eave - 0.3;
  const ps = [a + ins, c - sw - 0.08, c + sw + 0.08, z - ins], pr = 0.1;
  const runs: [number, number, number, number][] = [[ps[0], po, ps[1], po], [ps[2], po, ps[3], po], [ps[0], 0.02, ps[0], po], [ps[3], 0.02, ps[3], po]];
  W.solid((b) => {
    F.box(b, a, z, g0 - 0.8, floor, 0, D);
    for (const s of ps) F.box(b, s - pr, s + pr, floor, beam, po - pr, po + pr);
    for (const [s0, o0, s1, o1] of runs) F.box(b, s0 - 0.04, s1 + 0.04, floor, floor + 0.94, o0 - 0.04, o1 + 0.04);
    for (const s of [fl.s0 + 0.08, fl.s1 - 0.08]) F.box(b, s - 0.04, s + 0.04, g0, floor + 0.9, D, fl.end - fl.t * 0.5);
  });
  F.on((k, b) => {
    F.flat(b.paint(RED), a, z, eave - 0.02, 0, D, -1);
    if (k.lod < 2) return;
    F.quad(b.paint(RED), a, z, beam, eave, D);
    F.box(b.paint(h.base), a, z, g0 - 0.8, floor, 0, D, 1);
    b.paint(RED);
    for (const s of ps) F.quad(b, s - pr, s + pr, floor, eave, po + pr);
  });
  const wood = coatOf(RED), boards = boardsOf(FLOOR), side = door[1] + 0.4;
  pen(W, F, (g) => {
    g.wood(RED, 1).cube(a, z, beam, eave, D - 0.24, D, 0, L | R | B);
    g.wood(RED, 3);
    for (const s of [ps[0], ps[3]]) g.cube(s - 0.12, s + 0.12, beam, eave, 0, D - 0.24, 0, L | R | B);
    g.wood(RED, 1).box(a, z, beam + 0.06, eave, 0, 0.05, 0, B);
    doorCase(g, door, RED);
    if (!g.hi) {
      g.use(h.base).box(a, z, g0 - 0.8, floor, 0, D, 0);
      g.use(RED);
      for (const s of ps) g.cube(s - pr, s + pr, floor, beam, po - pr, po + pr, 0, L | R);
      for (const [s0, o0, s1, o1] of runs) {
        g.bar([s0, floor + 0.9, o0], [s1, floor + 0.9, o1], 0.1, 0.08);
        const n = Math.round(Math.hypot(s1 - s0, o1 - o0) / 0.5);
        for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; g.strip(s0 + (s1 - s0) * u, floor + 0.1, floor + 0.9, o0 + (o1 - o0) * u, 0.12, o1 > o0 ? 1 : 0, o1 > o0 ? 0 : 1); }
      }
      return;
    }
    g.boards(paint(0xd9d3c6), 3).soffit(a, z, eave - 0.03, 0, D - 0.24);
    const K = g.latheKit();
    deck(K, a, z, D + 0.01, g0, floor + 0.006, h.base, 'boards', wood, boards, g.close);
    g.latheKit(RED);
    for (const s of ps) column(K.frame(s, po), 'chamfered', floor, beam, pr, g.close);
    for (const [s0, o0, s1, o1] of runs) {
      const len = Math.hypot(s1 - s0, o1 - o0), ds = (s1 - s0) / len, dout = (o1 - o0) / len, lead = o0 < 0.1 ? 0 : pr;
      balustrade(K.frame(s0 + ds * lead, o0 + dout * lead, ds, dout), 'square', len - lead - pr, floor, g.close);
    }
    for (const [s, d] of [[ps[0], 1], [ps[1], -1], [ps[1], 1], [ps[2], -1], [ps[2], 1], [ps[3], -1]]) bracket(K.frame(s + d * pr, po, d, 0), 'scroll', beam, 0.32, g.close);
    stairRails(K.frame(0, 0), { a: fl.s0, b: fl.s1, g: g0, n: fl.n, r: fl.r, t: fl.t, land: fl.land }, po, { column: 'plain', baluster: 'square', bracket: 'none', cornice: 'board' }, wood, g.close);
    g.m.style = g.m.bay = 0;
    downlight(g, c, eave - 0.03, D * 0.6, 0.13);
    porchLight(g, side, floor + 1.95, IRON, 0.02);
    postbox(g, side, floor + 1.2);
    mat(g, c, floor + 0.003);
  });
  letter(W, F, (on) => Signs.lettering(on, '703', side, floor + 1.55, { face: 'serifBold', h: 0.13, style: 'raised', depth: 0.01, color: 0x2a2320, on: h.lap.c, o: 0.026 }));
  W.light(F.p(side, floor + 1.9, 0.6), { intensity: 1.8, range: 7 });
  W.light(F.p(c, eave - 0.3, D + 0.4), { intensity: 2.4, range: 10 });
  rails(W, F, (r) => {
    Rails.seat(r, [5.3, floor, 0.8], { kind: 'rocker', face: [0.25, 1] });
    Rails.table(r, [6.05, floor, 0.7], { kind: 'round', size: 0.25 });
    Rails.seat(r, [6.8, floor, 0.8], { kind: 'rocker', face: [-0.25, 1] });
    Rails.extra(r, [4.3, floor, 0.45], 'pot');
  }, { upto: 0 });
})) as Partial<UnloadSite>;
export default unloadSite({
  id: 'osm:way/618856506',
  style: (...a: Parameters<NonNullable<UnloadSite['style']>>) => unloadMade().style!(...a),
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
  build: (...a: Parameters<NonNullable<UnloadSite['build']>>) => unloadMade().build!(...a),
});
