
import * as P from '../realism/mf-parts.ts';
import { SURF, type P3 } from '../mesh.ts';
import { laid, winsOf, type Face } from './_310-east-clark-street-layout.ts';
import { band, board, doorLamp, entry, flushTrim, gallery, ground, infill, item, light, panelSign, pen, post, slopeX, unitDoor } from './_310-east-clark-street-kit.ts';

const white = P.paint(0xefefec), grey = P.paint(0xa9a8a3, SURF.metal), wood = P.paint(0x8a8174, SURF.wood), bars = P.paint(0x5f5a53, SURF.wood), F = 2.7, BAY = 4.2, D = 1.8;
const XW = -609.9, XR = -602.4, XE = -592.4, XV = -595.4, ZN = -906.0, ZE = -893.4, ZW = -891.4, ZV = -890.6;
const T = 0.32, O = 0.3;
const west = (x: number) => 8.1 + T + ((x - XW) / (XR - XW)) * 3.3;
const east = (x: number) => 8.1 + T + ((XE - x) / (XE - XR)) * 2.9;
const wing = (x: number) => 6.0 + T + ((XV - x) / (XV - XR)) * 1.7;

export default laid({
  id: 'osm:way/521304739',
  look: { frame: 0xefefec },
  lay(L) {
    const S = L.shell;
    for (const p of [0, 1, 2]) { L.reroof(p); L.shedFrom(p, p === 2 ? 8.6 : 12); }
    for (const f of L.walls()) L.take(f, undefined, f.side + f.mass.part);
    const under = (f: Face, h: (x: number) => number) => infill(f, [0, f.len], (s) => h(f.e.a[0] + f.e.tx * s) - T + 0.02);

    slopeX(L, 1, XW - O, XR + 0.12, ZN - O, ZW + O, west(XW - O), west(XR + 0.12));
    for (const [z, i, d] of [[ZW + O, ZW, 1], [ZN - O, ZN, -1]]) S.edge(white, [XW - O, west(XW - O), z], [XR + 0.12, west(XR + 0.12), z], T, [0, d], [XW - O, west(XW - O), i], [XR + 0.12, west(XR + 0.12), i]);
    S.edge(white, [XW - O, west(XW - O), ZN - O], [XW - O, west(XW - O), ZW + O], T, [-1, 0], [XW, west(XW), ZN - O], [XW, west(XW), ZW + O]);
    S.edge(white, [XR + 0.12, west(XR + 0.12), ZN - O], [XR + 0.12, west(XR + 0.12), ZW + O], T, [1, 0], [XR, west(XR), ZN - O], [XR, west(XR), ZW + O]);
    slopeX(L, 0, XR, XE + O, ZN - O, ZE + O, east(XR), east(XE + O));
    for (const [z, i, d] of [[ZE + O, ZE, 1], [ZN - O, ZN, -1]]) S.edge(white, [XR, east(XR), z], [XE + O, east(XE + O), z], T, [0, d], [XR, east(XR), i], [XE + O, east(XE + O), i]);
    S.edge(white, [XE + O, east(XE + O), ZN - O], [XE + O, east(XE + O), ZE + O], T, [1, 0], [XE, east(XE), ZN - O], [XE, east(XE), ZE + O]);

    const c = XR - 1.45, zc = ZW, zf = ZV + O, xe = XV + O;
    slopeX(L, 2, XR, xe, ZE, zf, wing(XR), wing(xe));
    slopeX(L, 2, c, XR, zc, zf, wing(c), wing(XR));
    S.edge(white, [c, wing(c), zf], [xe, wing(xe), zf], T, [0, 1], [c, wing(c), ZV], [xe, wing(xe), ZV]);
    S.edge(white, [xe, wing(xe), ZE], [xe, wing(xe), zf], T, [1, 0], [XV, wing(XV), ZE], [XV, wing(XV), zf]);
    S.edge(white, [c, wing(c), zc], [c, wing(c), zf], T, [-1, 0]);
    S.poly(P.paint(0xcbcbc8), [[c, wing(c) - T, zc], [XR, wing(XR) - T, zc], [XR, wing(XR) - T, ZV], [c, wing(c) - T, ZV]], [0, -1, 0]);

    const v = L.named.get('S2');
    if (v) {
      under(v, wing);
      for (const o of [0.12, -0.55]) {
        const a = -1.4, b = 0.05, y = (s: number) => wing(XR + s) - T + 0.01;
        const q = (s: number, dn: number, oo: number): P3 => [s, y(s) - dn, oo];
        const w = 0.06, h = 0.26;
        S.on(v, white, [q(a, 0, o + w), q(b, 0, o + w), q(b, h, o + w), q(a, h, o + w)], [0, 0, 1]);
        S.on(v, white, [q(a, 0, o - w), q(b, 0, o - w), q(b, h, o - w), q(a, h, o - w)], [0, 0, -1]);
        S.on(v, white, [q(a, h, o - w), q(b, h, o - w), q(b, h, o + w), q(a, h, o + w)], [0, -1, 0]);
        S.on(v, white, [q(a, 0, o - w), q(a, 0, o + w), q(a, h, o + w), q(a, h, o - w)], [-1, 0, 0]);
      }
    }
    const ve = L.named.get('E2');
    ve?.win(1.5, 0.5, 0.9, 1.7, { hung: true });
    L.named.get('W2')?.raise(ZE - ZW, ZV - ZE, wing(XR) - T + 0.02);

    for (const n of ['S1', 'N1']) { const f = L.named.get(n); if (f) under(f, west); }
    L.named.get('S1')?.win(XR - XW - 0.75, 6.3, 1.0, 1.15, { cols: 1 });
    for (const n of ['S0', 'N0']) { const f = L.named.get(n); if (f) under(f, east); }
    const skin = L.detailOf(1).style.wall, hi = west(XR) - T + 0.02;
    S.poly(skin, [[XR, wing(XR) - T, ZW], [XR, wing(XR) - T, ZE], [XR, hi, ZE], [XR, hi, ZW]], [1, 0, 0]);
    S.poly(skin, [[XR, east(XR) - T, ZE], [XR, east(XR) - T, ZN], [XR, hi, ZN], [XR, hi, ZE]], [1, 0, 0]);

    const g0 = L.named.get('E0');
    if (g0) for (let i = 1; i < 3; i++) S.box(g0, g0.finish, i * BAY - 0.08, i * BAY + 0.08, 2 * F - 0.25, g0.top - 0.2, -D, -0.15, 'kt');

    const w = L.named.get('W1');
    if (w) { for (const s of [2.8, 10.4]) w.col(s, 0.9, 3, F, 1.4, 1.3, { cols: 2 }); w.col(6.6, 1.3, 3, F, 0.8, 0.9, { hung: true }); }
    const n0 = L.named.get('N0'), n1 = L.named.get('N1');
    if (n0) { n0.col(3.0, 1.0, 3, F, 1.5, 1.3); n0.col(7.4, 1.0, 3, F, 1.0, 1.3, { hung: true }); }
    if (n1) { n1.col(2.2, 1.4, 3, F, 0.8, 0.9, { hung: true }); n1.col(5.0, 1.0, 3, F, 1.5, 1.3); }
  },
  build(k, L) {
    for (const w of k.walls) {
      flushTrim(w, winsOf(L, w), white);
      const f = L.byWall.get(w.raw);
      if (w.side === 'N') { const x = w === L.kit(k, 'N0') ? 0 : w.length - 0.08; if (k.lod === 0) board(w, white, x, x + 0.08, 0.3, w.top, 0.03); }
      else if (f && w !== L.kit(k, 'E1')) for (const r of w.runs) {
        const lo = Math.max(0.3, r.y0);
        if (k.lod > 0) break;
        if (r.s0 < 0.05) board(w, white, -0.03, 0.08, lo, f.crest(0.08), 0.03);
        if (r.s1 > w.length - 0.05) board(w, white, w.length - 0.08, w.length + 0.03, lo, f.crest(w.length - 0.08), 0.03);
      }
      if (w !== L.kit(k, 'E0')) band(w, P.paint(0x6c6862, SURF.concrete), -0.5, 0.3, 0.03);
    }
    for (const { wall, door } of k.doors) {
      entry(wall, door, { kind: 'steel', color: 0xc9c7c1, frame: 0xd9d8d3, layout: [{ h: 1, flush: true }], kick: false, closer: false, handle: 'knob', casing: 'plain', casingW: 0.07, casingColor: white });
      doorLamp(wall, door.s1 + 0.4, door.floor + 2.0, 0, 'globe'); wall.castLight(door.s1 + 0.4, 1.9, 0.6, { intensity: 1.6, range: 8 });
    }
    const e = L.kit(k, 'E0');
    if (e) {
      const y = 2 * F + 0.05;
      pen(e, (g) => { g.use(white); g.box(0, e.length, e.top - 0.3, e.top, -0.25, 0.04, 0); });
      for (let i = 1; i < 3; i++) post(e, grey, i * BAY, -0.1, 0, e.top - 0.2, 0.1);
      for (let i = 0; i < 3; i++) {
        const s = i * BAY + 1.05, c = i * BAY + 2.85;
        gallery(e, i ? i * BAY + 0.08 : 0.25, i < 2 ? (i + 1) * BAY - 0.08 : e.length - 0.25, y, -D, 0, wood, bars);
        light(e, { s0: c - 0.7, s1: c + 0.7, y0: y + 0.85, y1: y + 2.1 }, white, -D, 0.08, 1);
        unitDoor(e, s, y, P.paint(0xe4e2dc), white, -D); doorLamp(e, s + 0.8, y + 1.9, -D);
        if (i % 2) item(e, 'mat', s, y, -D + 0.45);
      }
      e.castLight(6.3, y + 2, -0.8, { intensity: 1.6, range: 9 });
      P.gutter(e, { out: O, y: east(XE + O) - 0.02, surf: white });
    }
    const v = L.kit(k, 'S2');
    if (v) panelSign(v, ['310 E. Clark', '1 bdrm | 1 bath'], v.length - 1.4, 2.6, 1.7, 1.1, 0xf2f2ee, 0x1f5c47, 0, { head: { text: 'Green Street Realty', bg: 0xf2f2ee, fg: 0x1f5c47, h: 0.2 }, foot: { text: '217.356.8750', bg: 0xf2f2ee, fg: 0x1f5c47, h: 0.22 } });
    const ve = L.kit(k, 'E2');
    if (ve) { P.gutter(ve, { out: O, y: wing(XV + O) - 0.02, surf: white }); P.downspout(ve, 0.3, { surf: white, out: O + 0.08, y1: wing(XV + O) - 0.14 }); }

    const s = L.kit(k, 'S1');
    if (s) {
      const H = 1.5, zinc = P.paint(0x8e9396, SURF.metal), wire = P.paint(0x8a8f92);
      const pts: [number, number][] = [[0.1, 0.05], [0.1, 3.6], [s.length - 0.9, 3.6], [s.length - 0.9, 0.05]];
      pen(s, (g) => {
        for (let i = 0; i + 1 < pts.length; i++) {
          const [a, b] = [pts[i], pts[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const ns = -(b[1] - a[1]) / len, no = (b[0] - a[0]) / len;
          const ga = ground(k, s, ...a), gb = ground(k, s, ...b);
          const A = (u: number, y: number): P3 => [a[0] + ((b[0] - a[0]) * u) / len, ga + ((gb - ga) * u) / len + y, a[1] + ((b[1] - a[1]) * u) / len];
          g.use(zinc);
          g.bar(A(0, H), A(len, H), 0.04, 0.04, 1, true);
          const n = Math.max(1, Math.round(len / 2.4));
          for (let j = i ? 1 : 0; j <= n; j++) g.bar(A((len * j) / n, -0.2), A((len * j) / n, H + 0.04), j === 0 || j === n ? 0.06 : 0.045, undefined, 1, true);
          if (g.lod > 0) continue;
          const gap = g.close ? 0.13 : 0.26, t = g.close ? 0.005 : 0.008, lo = 0.05, hh = H - lo;
          g.use(wire);
          for (let d = -hh; d < len; d += gap) {
            const u0 = Math.max(0, d), u1 = Math.min(len, d + hh);
            if (u1 - u0 < 0.05) continue;
            for (const m of [1, -1]) {
              const U = (u: number) => (m > 0 ? u : len - u), v0 = lo + u0 - d, v1 = lo + u1 - d;
              const q = [A(U(u0), v0 - t), A(U(u1), v1 - t), A(U(u1), v1 + t), A(U(u0), v0 + t)];
              g.face(q, [ns, 0, no]); g.face(q, [-ns, 0, -no]);
            }
          }
        }
      }, (g) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], g0 = ground(k, s, ...a); g.solid(Math.min(a[0], b[0]) - 0.04, Math.max(a[0], b[0]) + 0.04, g0 - 0.3, g0 + H, Math.min(a[1], b[1]) - 0.04, Math.max(a[1], b[1]) + 0.04); } });
    }
    const w = L.kit(k, 'W1');
    if (w) { P.gutter(w, { out: O, y: west(XW - O) - 0.02, surf: white }); P.downspout(w, 0.4, { surf: white, out: O + 0.08, y1: west(XW - O) - 0.14 }); }
  },
});
