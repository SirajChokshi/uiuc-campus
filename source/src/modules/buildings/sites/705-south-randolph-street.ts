
import { site as unloadSite, type KitSite as UnloadSite } from '../realism/mf-site-kit.ts';
import { tone } from '../realism/mf-craft-entry2-core.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { material, SURF as S, type P3 } from './_api.ts';
import { B, L, R, T, Rails, fitted, inset, mat, paint, rails, type Face } from './_705-south-randolph-street-kit.ts';
import { CAST, backDoor, doorCase, dress, fan, gableLaps, gasMeter, laps, letter, pen, postbox, sashes, service, steps, trough, vent, type Home, type Pen } from './_705-south-randolph-street-house.ts';

const F0 = 0.75, FH = 2.9, WHITE = paint(0xe9e7e0), GREEN = 0x2c4436;

function porchRoof(h: Home, F: Face) {
  const D = 2.5, out = 2.8, a = -0.3, z = F.len + 0.3, c = 7.5, t = 0.16, wall = 3.75;
  const shedAt = (o: number) => wall + t + (D - o) * 0.2;
  const lo = shedAt(out), pitch = 0.46, ridge = lo + (z - c) * pitch;
  const valley = (o: number) => c - (ridge - shedAt(o)) / pitch;
  const under = lo - t;
  F.on((k, b) => {
    const P = (s: number, y: number, o: number) => F.p(s, y, o);
    const v0 = valley(0), v1 = valley(out);
    b.paint(h.roof, FIN.slope);
    b.faceTo([P(a, shedAt(0), 0), P(v0, shedAt(0), 0), P(v1, lo, out), P(a, lo, out)], 0, 1, 0);
    b.faceTo([P(v0, shedAt(0), 0), P(c, ridge, 0), P(c, ridge, out), P(v1, lo, out)], 0, 1, 0);
    b.faceTo([P(c, ridge, 0), P(z, lo, 0), P(z, lo, out), P(c, ridge, out)], 0, 1, 0);
    b.paint(h.lap);
    b.faceTo([P(0, wall, 0), P(0, wall, D), P(0, shedAt(D) - t + 0.02, D), P(0, shedAt(0) - t + 0.02, 0)], -F.e.tx, 0, -F.e.tz);
    if (k.lod > 1) { F.prism(b, [[v1, under], [z, under], [c, ridge - t]], D, D); return; }
  });
  pen(h.W, F, (g) => {
    const v0 = valley(0), v1 = valley(out), gf = D + 0.02;
    g.use(h.lap).face([[v1, under, gf], [F.len, under, gf], [F.len, lo + 0.3 * pitch - t, gf], [c, ridge - t, gf]], [0, 0, 1]);
    if (g.hi) gableLaps(g, h.lap, F.base, c, z - c - 0.1, under, ridge - t - under + 0.04, gf);
    g.wood(h.trim, 1);
    g.front(a, v1, under, lo, out);
    g.q([v1, under, out], [c, ridge - t, out], [c, ridge, out], [v1, lo, out], [0, 0, 1]);
    g.q([c, ridge - t, out], [z, under, out], [z, lo, out], [c, ridge, out], [0, 0, 1]);
    g.wood(h.trim, 3);
    g.q([a, shedAt(0) - t, 0], [a, under, out], [a, lo, out], [a, shedAt(0), 0], [-1, 0, 0], 0.95);
    g.side(z, under, lo, 0, out, 1, 0.95);
    g.wood(tone(h.trim, 0.97), 1);
    g.q([a, shedAt(0) - t, 0], [v0, shedAt(0) - t, 0], [v1, under, out], [a, under, out], [0, -1, 0], 0.8, 0.95);
    g.q([v0, shedAt(0) - t, 0], [c, ridge - t, 0], [c, ridge - t, out], [v1, under, out], [0, -1, 0], 0.85);
    g.q([c, ridge - t, 0], [z, under, 0], [z, under, out], [c, ridge - t, out], [0, -1, 0], 0.85);
    g.boards(tone(h.trim, 0.98), 3).soffit(6.5, F.len, under, 0, gf);
    if (g.hi) trough(g, a, v1 - 0.12, lo - 0.01, out, h.trim);
  });
  return under;
}

function entryPost(g: Pen, h: Home, base: number, s: number, o: number, y0: number, y1: number, t: number) {
  const mid = y0 + 0.85, u = t + 0.025;
  g.wood(h.trim, 2).cube(s - t, s + t, mid, y1, o - t, o + t, 0.006, L | R);
  if (g.hi) {
    g.use(h.lap, 0.9).cube(s - u + 0.012, s + u - 0.012, y0, mid, o - u + 0.012, o + u - 0.012, 0, L | R);
    for (const [ds, dout] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) g.turned(s - dout * u, o + ds * u, ds, dout, () => laps(g, h.lap, base, -u - 0.01, u + 0.01, y0, mid, [], y0, -0.012));
  } else g.use(h.lap).cube(s - u, s + u, y0, mid, o - u, o + u, 0, L | R);
  g.wood(h.trim, 1).cube(s - u - 0.015, s + u + 0.015, mid, mid + 0.04, o - u - 0.015, o + u + 0.015, 0.006);
}

const unloadMade = () => (fitted('osm:way/618856510', (W) => {
  const F = W.face(-1548.2, -129.5, 0), N = W.face(-1552, -130.8, 0), Bk = W.face(-1557.2, -126, 0), Sth = W.face(-1552, -121.5, 0);
  const P = W.face(-1545.7, -125, 1), PN = W.face(-1547, -128.0, 1), PS = W.face(-1547, -121.5, 1);
  const E = W.entry(W.m.doors![0], F0, 0.95, 2.1, GREEN, 'wood');
  const h: Home = { W, lap: F.wall, trim: WHITE, roof: F.d.style.roof, base: material('brick_flecked', '#8c5040', paint(0x8c5040, S.brick)), sash: 0xeceae4, floor: F0, door: GREEN };
  const fixed = { kind: 'fixed' as const, frameW: 0.06, mullion: 0.14, lights: [{ kind: 'fixed' as const }, { kind: 'fixed' as const, blinds: 0.2 }, { kind: 'fixed' as const }] };

  sashes(h, P, P.len / 2, 5.1, F0 + 0.8, 1.7, 3, fixed);
  sashes(h, PS, PS.len / 2, 1.5, F0 + 0.85, 1.6, 1, { ...fixed, lights: [{ kind: 'fixed' }] });

  const up = F0 + FH + 0.95;
  sashes(h, F, 2.7, 1.75, up, 1.35, 2);
  sashes(h, F, 7.9, 1.3, up + 0.2, 1.15, 2);
  const y1 = F0 + 0.75;
  sashes(h, N, 2.6, 0.85, y1, 1.5); sashes(h, N, 6.6, 1.6, y1, 1.5, 2);
  sashes(h, N, 2.6, 0.85, up, 1.35); sashes(h, N, 6.6, 0.85, up, 1.35);
  sashes(h, Sth, 2.4, 1.6, y1, 1.5, 2, { plain: true }); sashes(h, Sth, 6.4, 0.85, y1, 1.5, 1, { plain: true });
  sashes(h, Sth, 2.4, 0.85, up, 1.35, 1, { plain: true }); sashes(h, Sth, 6.4, 0.85, up, 1.35, 1, { ac: true });
  backDoor(h, Bk, 2.6);
  sashes(h, Bk, 6.4, 1.6, y1, 1.5, 2, { plain: true }); sashes(h, Bk, 2.6, 0.85, up, 1.3, 1, { plain: true }); sashes(h, Bk, 6.4, 0.85, up, 1.35, 1, { plain: true });

  const { c, floor } = E, a = 6.5, z = F.len, D = 2.5;
  const door = inset(E, { kind: 'panel', color: GREEN, frame: WHITE, handle: 'knob', metal: paint(0xb8b8b4, S.metal), layout: [{ h: 0.6, cols: 1, flush: true }, { h: 0.4, cols: 1, flush: true }], flat: true }, 0.12, WHITE, CAST);

  dress(h, F, { always: true, vents: false, frieze: [[0, F.len]] });
  dress(h, N, { always: true, frieze: [] }); dress(h, Bk); dress(h, Sth, { ends: [true, false], frieze: [] });
  dress(h, P, { always: true, vents: false, frieze: [] }); dress(h, PS, { ends: [false, true], vents: false, frieze: [] });
  dress(h, PN, { always: true, ends: [false, false], vents: false, frieze: [] });

  const R0 = F.d.roof;
  if (!R0.eaves.some((v) => Math.abs(v.q[0][0] - F.e.a[0]) < 0.05 && Math.abs(v.q[1][0] - F.e.a[0]) < 0.05)) {
    const y = F.top, ov = 0.35, drop = 0.18;
    F.d.roof = { ...R0, eaves: [...R0.eaves, { q: [F.p(0, y, 0), F.p(z, y, 0), F.p(z, y - drop, ov), F.p(0, y - drop, ov)], rake: false }] };
  }

  const gm = N.g(4.4), gs = Sth.g(4.4);
  pen(W, N, (g) => { service(g, 4.5, gm, 2, N.top - 0.6); vent(g, 8.2, F0 + 0.4); }, 0, 0);
  pen(W, Sth, (g) => gasMeter(g, 4.4, gs), 0, 0);

  const under = porchRoof(h, F);
  const t = 0.13, ps = z - t - 0.02, po = D - t - 0.02, beam = under - 0.26;
  const g0 = F.g(c, D + 1.6);
  const fl = steps(W, F, c, 1.4, floor, { from: D - 0.05, landing: D, rails: 'none' });
  W.solid((b) => { F.box(b, a, z, g0 - 0.8, floor, 0, D); F.box(b, ps - t, ps + t, floor, beam, po - t, po + t); });
  F.on((k, b) => {
    if (k.lod < 2) return;
    F.box(b.paint(h.base), a, z, g0 - 0.8, floor, 0, D, 1);
    F.box(b.paint(WHITE), ps - t, ps + t, floor, under, po - t, po + t);
  });
  pen(W, F, (g) => {
    g.use(h.base).box(a, z, g0 - 0.8, floor - 0.1, 0, D - 0.03, 0, R, 0.95);
    g.use(CAST).box(a, z + 0.02, floor - 0.1, floor, 0, D + 0.02, 0.012, R | T | B);
    entryPost(g, h, F.base, ps, po, floor, beam, t);
    g.boards(WHITE, 2).cube(a, z, beam, under, po - t, po + t, 0, L | R | B);
    g.wood(WHITE, 3).cube(ps - t, ps + t, beam, under, 0, po - t, 0, L | R | B);
    doorCase(g, door, WHITE);
    if (!g.hi) return;
    fan(g, 7.85, under, 1.2, WHITE);
    mat(g, c, floor);
  });
  pen(W, PN, (g) => { for (let i = 0; i < 4; i++) postbox(g, 1.95, floor + 0.8 + i * 0.36, 0.32, 0.22, 0.06); }, PN.i, 0);
  letter(W, F, (on) => ['7', '0', '5'].forEach((n, i) => Signs.lettering(on, n, ps, floor + 1.75 - i * 0.15, { face: 'serif', h: 0.11, style: 'raised', depth: 0.008, color: 0x232323, on: WHITE.c, o: po + t })));
  W.light(F.p(7.85, under - 0.7, 1.4), { intensity: 2.2, range: 9 });

  const rs = fl.s1 - 0.08, low = fl.ground + fl.r;
  const path: P3[] = [[rs, floor, D - 0.45], [rs, floor, D], [rs, low + fl.r * 0.5, fl.end - fl.t * 0.5]];
  rails(W, F, (r) => Rails.handrail(r, path, { surf: paint(0xd2d2ce, S.metal), fill: 'low', low: 0.2, ends: 'post', ext: 0, r: 0.022 }));
})) as Partial<UnloadSite>;
export default unloadSite({
  id: 'osm:way/618856510',
  style: (...a: Parameters<NonNullable<UnloadSite['style']>>) => unloadMade().style!(...a),
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
  build: (...a: Parameters<NonNullable<UnloadSite['build']>>) => unloadMade().build!(...a),
});
