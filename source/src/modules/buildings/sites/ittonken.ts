import { site, type KitWall, type Surf, type P3, type XZ, type KitDoor, SiteKit } from '../realism/mf-site-kit.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { SURF, at, pt2, shade } from './_api.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import { bareEntry } from '../realism/mf-craft-entry2.ts';
import { hideDoorLamp, part } from '../realism/mf-parts-core.ts';
import { carve } from '../realism/mf-craft-windows-core.ts';
import { SIGN_GLOW } from '../realism/mf-craft-signs-glow.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as G from '../realism/mf-craft-garage.ts';
import * as P from '../realism/mf-parts.ts';
import * as R from '../realism/mf-craft-rails.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';

const SPLIT = 3.7, GREY = 0x55606b, WHITE = 0xe6e7e4, DOOR = 7.0, WINS = [2.5, 11.2, 16.2];
const BAY0 = 3.2, BAY1 = 13.2, BAY_DEPTH = 1.7, BAY_DOOR = 1.6;
const pick = (k: SiteKit, hi: string, lo: string) => (deep(k) && k.close ? hi : lo);

function kanji(w: KitWall, ch: string, x: number, y: number, h: number, color: number, o: number) {
  for (const [p, holes] of KANJI[ch]) Signs.shape(w, put(p, x, y, h), { color, o, over: true, holes: holes.map((q) => put(q, x, y, h)) });
}
function pill(x0: number, x1: number, y0: number, y1: number, n = 8): Pt[] {
  const r = (y1 - y0) / 2, c = (y0 + y1) / 2, out: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (i / n) * Math.PI; out.push([x1 - r + r * Math.cos(t), c + r * Math.sin(t)]); }
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 + (i / n) * Math.PI; out.push([x0 + r + r * Math.cos(t), c + r * Math.sin(t)]); }
  return out;
}

function clearOf(a: number, b: number, y0: number, y1: number, holes: Hole[]): [number, number][] {
  const out: [number, number][] = [];
  let u = a;
  for (const h of holes.filter((h) => h[2] < y1 - 0.01 && h[3] > y0 + 0.01).sort((p, q) => p[0] - q[0])) {
    if (h[0] - u > 0.02) out.push([u, Math.min(b, h[0])]);
    u = Math.max(u, h[1]);
  }
  if (b - u > 0.02) out.push([u, b]);
  return out;
}

function crag(k: SiteKit, w: KitWall, c: Surf, a: number, b: number, y0: number, y1: number, holes: Hole[], relief: boolean) {
  if (k.lod === 2 || k.raw.col) return;
  const o = 0.02;
  for (const [p, q] of clearOf(a, b, y0, y1, holes)) w.box(c, p, q, y0, y1, 0, o, { over: true, under: y0 > 0.5 });
  if (!relief || !k.close || !deep(k)) return;
  const g = sheet(k, w, c), rows = Math.max(1, Math.round((y1 - y0) / 0.2)), H = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    const ya = y0 + r * H + 0.006, yb = ya + H - 0.012;
    for (const [p, q] of clearOf(a, b, ya, yb, holes)) for (let u = Math.floor(p / 0.4) * 0.4 - (r % 2) * 0.2; u < q; u += 0.4) {
      const l = Math.max(p, u + 0.006), m = Math.min(q, u + 0.394);
      if (m - l < 0.12) continue;
      const sd = u * 7.3 + r * 3.1 + y0, R = (i: number) => hash1(sd + i * 1.7), t = shade(c.c, 0.95 + 0.07 * R(0));
      const W = m - l, h = yb - ya;
      const P: P3[] = [
        [l, ya, o + 0.003 + 0.01 * R(1)], [m, ya, o + 0.003 + 0.01 * R(2)], [m, yb, o + 0.003 + 0.01 * R(3)], [l, yb, o + 0.003 + 0.01 * R(4)],
        [l + W * (0.15 + 0.2 * R(5)), ya + h * (0.3 + 0.4 * R(6)), o + 0.02 + 0.018 * R(7)],
        [l + W * (0.62 + 0.22 * R(8)), ya + h * (0.3 + 0.4 * R(9)), o + 0.02 + 0.018 * R(10)],
      ];
      for (const [i, j, n] of [[0, 1, 5], [0, 5, 4], [1, 2, 5], [2, 3, 4], [2, 4, 5], [3, 0, 4]]) {
        const [A, B, C] = [P[i], P[j], P[n]];
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, col = shade(t, 0.96 + 0.07 * R(20 + i + n));
        const V = (q: P3) => g.v(q[0], q[1], q[2], col, nx * 1.2, ny * 1.2, nz);
        g.t(V(A), V(B), V(C));
      }
    }
  }
}

function smooth(k: SiteKit, w: KitWall, c: Surf, a: number, b: number, y0: number, y1: number, holes: Hole[], joints: boolean) {
  if (k.raw.col) return;
  const cuts = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]]).filter((y) => y > y0 && y < y1)])].sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) for (const [p, q] of clearOf(a, b, cuts[i], cuts[i + 1], holes)) w.face(c, [p, q, cuts[i], cuts[i + 1]], 0.008, OVER);
  if (!joints || !deep(k)) return;
  const j = k.shade(c, 0.93), rows = Math.max(1, Math.round((y1 - y0) / 0.2)), H = (y1 - y0) / rows;
  const g = k.close && a < 20 ? sheet(k, w, c) : null;
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * H;
    for (const [p, q] of clearOf(a, b, y, y + H, holes)) {
      if (!g) { if (r) w.face(j, [p, q, y - 0.004, y + 0.004], 0.011, OVER); continue; }
      for (let u = Math.floor(p / 0.8) * 0.8 - (r % 2) * 0.4; u < q; u += 0.8) {
        const l = Math.max(p, u), m = Math.min(q, u + 0.8);
        if (m - l < 0.02) continue;
        const o = 0.012;
        g.q(g.v(l, y, o + 0.003, j.c), g.v(m, y, o + 0.003, j.c), g.v(m, y + 0.008, o + 0.003, j.c), g.v(l, y + 0.008, o + 0.003, j.c));
        if (u >= p) g.q(g.v(l, y, o + 0.003, j.c), g.v(l + 0.008, y, o + 0.003, j.c), g.v(l + 0.008, y + H, o + 0.003, j.c), g.v(l, y + H, o + 0.003, j.c));
      }
    }
  }
}

function clad(k: SiteKit, w: KitWall, a: number, b: number, holes: Hole[], fine: boolean, grey = true) {
  const T = w.top, rw = k.surf('split_face_block', '#e0e1de'), rg = k.surf('split_face_block', '#5a6570');
  const sw = paint(0xdedfdb), sg = paint(GREY);
  if (k.lod === 2) { if (grey) w.face(paint(GREY), [a, b, SPLIT, T], 0.03, OVER); return; }
  const near = fine ? 13 : -1, cut = Math.min(b, Math.max(a, near));
  const band = (c: Surf, y0: number, y1: number) => { if (cut > a) crag(k, w, c, a, cut, y0, y1, holes, true); if (b > cut) crag(k, w, c, cut, b, y0, y1, holes, false); };
  if (grey && shell(k)) {
    const B = k.raw.model.base, top = T - 0.26, ys = [SPLIT, ...holes.map((h) => h[3]).filter((y) => y > SPLIT && y < top), top].sort((p, q) => p - q);
    for (let i = 0; i < ys.length - 1; i++) for (const [p, q] of clearOf(a, b, ys[i], ys[i + 1], holes)) carve(k.raw.m, w.raw.e, { s0: p, s1: q, y0: ys[i] + B, y1: ys[i + 1] + B }, -0.005, 0.005);
  }
  band(rw, -0.3, 1.1);
  smooth(k, w, sw, a, b, 1.1, 3.1, holes, fine);
  band(rw, 3.1, SPLIT);
  if (!grey) { smooth(k, w, sw, a, b, SPLIT, T, holes, false); return; }
  if (k.lod === 1) {
    if (k.raw.col) return;
    const B = k.raw.model.base, o = carve(k.raw.m, w.raw.e, { s0: a, s1: b, y0: SPLIT + B, y1: T + B }, -0.05, 0.05).face ?? 0;
    w.face(sg, [a, b, SPLIT, 5.1], o, OVER); w.face(rg, [a, b, 5.1, 5.9], o, OVER); w.face(sg, [a, b, 5.9, T], o, OVER);
    return;
  }
  smooth(k, w, sg, a, b, SPLIT, 5.1, holes, fine);
  band(rg, 5.1, 5.9);
  smooth(k, w, sg, a, b, 5.9, T, holes, fine);
}

function chochin(k: SiteKit, w: KitWall, s: number, y: number, o: number, words: string) {
  const r = 0.14, top = y - 0.1, H = 0.6, red = 0xc8231e;
  if (k.lod) { lathe(k, w, s, o, [[0.08, top - H], [r, top - H * 0.8], [r, top - H * 0.2], [0.08, top]], red, 6, true); return; }
  const prof: [number, number][] = [];
  const n = k.close ? 16 : 6;
  for (let i = 0; i <= n; i++) { const t = i / n; prof.push([0.08 + (r - 0.08) * Math.pow(Math.sin(Math.PI * t), 0.35) - (k.close && i % 2 ? 0.006 : 0), top - H + t * H]); }
  lathe(k, w, s, o, prof, red, k.close ? 16 : 10, true);
  for (const yy of [top - H - 0.04, top - 0.01]) lathe(k, w, s, o, [[0, yy], [0.085, yy], [0.085, yy + 0.05], [0, yy + 0.05]], 0x1a1a1a, 10);
  w.beam(paint(0x1a1a1a), [s, y + 0.05, o], [s, top, o], 0.015, OVER);
  if (!k.close || k.raw.col) return;
  const m = k.raw.m, n0 = m.nv, e = w.raw.e, c = w.at(s, 0, o);
  kanji(w, words[0], s, top - H * 0.33, 0.14, 0x151515, o);
  kanji(w, words[1], s, top - H * 0.67, 0.14, 0x151515, o);
  for (let i = n0; i < m.nv; i++) {
    const u = (m.f[i * 10] - c[0]) * e.tx + (m.f[i * 10 + 2] - c[2]) * e.tz, d = Math.sqrt(Math.max(0, r * r - u * u)) + 0.006;
    m.f[i * 10] += e.nx * d; m.f[i * 10 + 2] += e.nz * d;
  }
}

function sconce(k: SiteKit, w: KitWall, s: number, y: number) {
  if (k.lod) return;
  const b = paint(0x1c1c1c);
  w.box(b, s - 0.05, s + 0.05, y - 0.1, y + 0.12, 0, 0.03, OVER);
  w.beam(b, [s, y + 0.05, 0], [s, y + 0.05, 0.14], 0.025, OVER);
  lathe(k, w, s, 0.16, [[0, y - 0.17], [0.05, y - 0.15], [0.075, y + 0.08]], 0xffd9a0, 8, true);
  lathe(k, w, s, 0.16, [[0.1, y + 0.08], [0.06, y + 0.14], [0.015, y + 0.2], [0, y + 0.2]], 0x1c1c1c, 8);
  lathe(k, w, s, 0.16, [[0, y - 0.2], [0.06, y - 0.16], [0.06, y - 0.14]], 0x1c1c1c, 8);
  Lights.wash(w, s, y - 0.1, 0.3, { shape: 'both', range: 2.6, intensity: 0.9 });
}

function signboard(k: SiteKit, w: KitWall, x0: number, y: number) {
  const dark = paint(0x1b1d22), opt = { face: 'bold' as const, h: 0.95, w: 5.0 };
  const tw = Signs.measure('Ittonken', opt).w, tx = x0 + 2.0;
  if (k.lod === 2) { w.face(paint(0xeeeeee), [tx, tx + tw, y - 0.1, y + 0.7], 0.1, OVER); return; }
  Signs.lettering(w, 'Ittonken', tx + tw / 2, y + 0.35, { ...opt, style: 'channel', color: 0xffffff, side: 0x1b1d22, depth: 0.14, gap: 0.03, lit: true, o: 0.04, on: GREY, over: true });
  const bar = pill(tx - 0.05, tx + tw, y - 0.62, y - 0.2);
  const back = shell(k) ? 0.1 : 0.14, face = deep(k) ? (shell(k) ? 0.155 : 0.146) : 0.17;
  w.face(dark, pill(tx - 0.08, tx + tw + 0.03, y - 0.65, y - 0.17), back, { depth: shell(k) ? 0.08 : 0.12, over: true });
  Signs.shape(w, bar, { color: 0xf4f4f2, o: face, lit: true, over: true });
  const b = art(k, w, deep(k) ? (shell(k) ? 0.185 : 0.152) : 0.2);
  b.text('RAMEN . BBQ . STIR-FRY', tx + 1.25 + (tw - 1.45) / 2, y - 0.41, { face: 'bold', w: tw - 1.5, h: 0.22, color: 0x1b1d22, keep: 0.15 });
  if (k.close) [...'一豚軒'].forEach((ch, i) => kanji(w, ch, tx + 0.35 + i * 0.32, y - 0.41, 0.29, 0x1b1d22, b.o));
  const cx = x0 + 0.95, cy = y + 0.05;
  emblem(k, w, EMB_B, cx, cy, back);
  if (deep(k)) returns(k, w, EMB_S, cx, cy, 0.03, back, 0x1b1d22);
  emblem(k, w, pick(k, EMB, EMB_M), cx, cy, deep(k) ? face : 0.18, true);
}

function canopy(k: SiteKit, w: KitWall, c: number) {
  const black = paint(0x1d1e23), a = c - 2.0, b = c + 2.0, y0 = 2.42, y1 = 3.08, y2 = 3.72, D = 1.2, i = 0.85, R = 0.3;
  w.box(black, a, b, y0, y1, 0, D, OVER);
  w.quad(k.shade(black, 1.25), [[a, y1, D], [b, y1, D], [b - i, y2, R], [a + i, y2, R]], [0, 1, 1], OVER);
  w.quad(black, [[a + i, y2, 0], [b - i, y2, 0], [b - i, y2, R], [a + i, y2, R]], [0, 1, 0], OVER);
  w.quad(k.shade(black, 1.1), [[a, y1, 0], [a, y1, D], [a + i, y2, R], [a + i, y2, 0]], [-1, 1, 0], OVER);
  w.quad(k.shade(black, 1.1), [[b, y1, 0], [b, y1, D], [b - i, y2, R], [b - i, y2, 0]], [1, 1, 0], OVER);
  downlight(k, w, c, y0, 0.6);
  Lights.downlight(w, c, y0 - 0.05, 0.7, { range: 5, spread: 80, back: 1 });
  if (!deep(k) || k.raw.col) return;
  const g = sheet(k, w, black), n = 4, st = (b - a) / n, sub = k.close ? 6 : 2;
  for (let p = 0; p < n; p++) {
    const id: number[] = [];
    for (let r = 0; r <= 2; r++) for (let j = 0; j <= sub; j++) {
      const f = j / sub, give = Math.sin(Math.PI * f) * (r === 1 ? 1 : 0.3);
      id.push(g.v(a + (p + f) * st, y0 + ((y1 - y0) * r) / 2, D + 0.004 + 0.02 * (1 - give), shade(black.c, 1.0 + 0.35 * (1 - give) + 0.1 * r), -Math.cos(Math.PI * f) * 0.35, 0, 1));
    }
    for (let r = 0; r < 2; r++) for (let j = 0; j < sub; j++) { const q = r * (sub + 1) + j; g.q(id[q], id[q + 1], id[q + sub + 2], id[q + sub + 1]); }
  }
  for (const u of [a + 0.1, c - 1.0, c + 1.0, b - 0.1]) for (const h of [y0 + 0.1, y0 + 0.33, y1 - 0.1]) w.face(paint(0xe8e8e6), [u - 0.022, u + 0.022, h - 0.022, h + 0.022], D + 0.03, OVER);
  const F = [FL0, FL1, FL2, FL3, FL4, FL5, FL6], cnt = 15, o = D + 0.08;
  const sag = (t: number) => y1 + 0.06 - 0.2 * 4 * t * (1 - t);
  const X = (t: number) => a - 0.1 + (b - a + 0.2) * t;
  for (let j = 0; j < 10; j++) w.beam(paint(0x8a8478), [X(j / 10), sag(j / 10), o - 0.01], [X(j / 10 + 0.1), sag(j / 10 + 0.1), o - 0.01], 0.012, OVER);
  for (let j = 0; j < cnt; j++) { const t = (j + 0.5) / cnt; emblem(k, w, F[(j * 3) % 7], X(t), sag(t), o, false, 1, 0.95 + 0.15 * hash1(j)); }
}

function hoodOver(k: SiteKit, w: KitWall, c: number, side: number) {
  const blue = paint(0x5aa3d6, SURF.glass), rib = paint(0x1c232a);
  const p = c - 1.5, q = c + 1.5, top = 3.95, out = 0.95, drop = 0.42, seg = k.lod ? 2 : 6;
  const at3 = (u: number, j: number, lift = 0): P3 => { const t = (j / seg) * Math.PI / 2; return [u, top - drop * (1 - Math.cos(t)) + lift, 0.02 + out * Math.sin(t)]; };
  for (let j = 0; j < seg; j++) {
    const t = ((j + 0.5) / seg) * Math.PI / 2, dir: P3 = [0, Math.cos(t), Math.sin(t)];
    w.quad(blue, [at3(p, j), at3(q, j), at3(q, j + 1), at3(p, j + 1)], dir, OVER);
    if (!k.lod) {
      w.quad(paint(0x6aa8d4), [at3(p, j, -0.015), at3(q, j, -0.015), at3(q, j + 1, -0.015), at3(p, j + 1, -0.015)], [0, -dir[1], -dir[2]], OVER);
      if (k.close) for (let r = 0; r <= 3; r++) { const u = p + (r * (q - p)) / 3; w.beam(rib, at3(u, j, 0.005), at3(u, j + 1, 0.005), 0.04, OVER); }
    }
  }
  const lo = top - drop;
  if (!k.lod) w.box(rib, p, q, lo - 0.03, lo + 0.01, out, out + 0.04, OVER);
  if (deep(k)) {
    for (let r = 0; r <= 3; r++) {
      const u = p + (r * (q - p)) / 3;
      w.beam(rib, [u, lo - 0.01, 0], [u, lo - 0.01, out], 0.035, OVER);
      w.beam(rib, [u, lo - 0.01, 0.03], [u, top, 0.03], 0.04, OVER);
    }
  }
  if (k.lod < 2) for (let j = 0; j < 4; j++) chochin(k, w, p + 0.12 + j * ((q - p - 0.24) / 3), lo - 0.02, out - 0.12, ['拉面', '料理'][(j + side) % 2]);
  Lights.wash(w, c, lo - 0.4, 0.6, { color: 0xff6a48, range: 3, intensity: 0.7 });
}

function bay(k: SiteKit, e: KitWall, door?: KitDoor) {
  const P2 = (u: number, o: number): XZ => { const p = e.at(u, 0, o); return [p[0], p[2]]; };
  const A = BAY0, B = BAY1, D = BAY_DEPTH, CH = 1.1, SILL = 0.8, HEAD = 2.95, TOP = 6.5;
  const ring: [number, number][] = [[A, 0], [A + CH, D], [B - CH, D], [B, 0]];
  const rw = k.surf('split_face_block', '#d6d7d4'), fr = paint(0xe4e6e6), sh = paint(0x34363a, SURF.shingle), trim = paint(0xd8dadb);
  const gap: [number, number] | null = door ? [door.s - BAY_DOOR / 2, door.s + BAY_DOOR / 2] : null;
  const base = (r: [number, number][]) => k.prism(rw, r.map(([u, o]) => P2(u, o)), -0.8, SILL, { solid: true, over: true });
  if (gap) { base([ring[0], ring[1], [gap[0], D], [gap[0], 0]]); base([[gap[1], 0], [gap[1], D], ring[2], ring[3]]); } else base(ring);
  if (gap && door) {
    const [a, b] = gap, top = door.floor, land = 0.45, run = 0.9, flare = 0.5, c = paint(0xa9a59c, SURF.concrete);
    const foot = Math.min(top - 0.02, ground(k, e, door.s, D + run) - 0.02), low = Math.min(foot, ground(k, e, door.s, D) - 0.03), l = D + land, end = D + run;
    const flares: [P3[], P3][] = [[a, -1], [b, 1]].flatMap(([u, sg]): [P3[], P3][] => {
      const v = u + sg * flare;
      return [[[[u, top, D], [u, top, l], [v, low, l], [v, low, D]], [sg * 0.3, 1, 0]], [[[u, top, l], [u, foot, end], [v, low, end], [v, low, l]], [sg * 0.3, 1, 0.1]]];
    });
    part(e, [a - flare, b + flare, low - 0.6, HEAD, 0, end], OVER, (g) => {
      if (k.lod === 2) return;
      g.use(c).cheek([[0, low - 0.6], [end, low - 0.6], [end, foot], [l, top], [0, top]], a, b);
      for (const [q, n] of flares) g.face(q, n);
    }, (g) => {
      g.solid(a, b, low - 0.6, HEAD, 0, D + 0.1); g.solid(a, b, low - 0.6, top, D + 0.1, l); g.ramp(a, b, top, foot, l, end);
      for (const [q, n] of flares) g.face(q, n);
    });
  }
  for (let i = 0; i < 3; i++) {
    const f = span(e, P2(...ring[i]), P2(...ring[i + 1])), L = f.length, x0 = ring[i][0];
    const runs: [number, number][] = gap && i === 1 ? [[0, gap[0] - x0], [gap[1] - x0, L]] : [[0, L]];
    for (const [a, b] of runs) {
      crag(k, f, rw, a, b, -0.1, SILL, [], true);
      glazing(k, f, a, b, SILL, HEAD, -0.04, fr, 1.45, 0, true);
      if (!k.lod) f.box(fr, a - 0.03, b + 0.03, SILL - 0.04, SILL + 0.04, -0.08, 0.06, OVER);
    }
    if (gap && i === 1 && door) craftDoor(f, { s0: gap[0] - x0, s1: gap[1] - x0, y0: door.floor, y1: HEAD }, { kind: 'storefront', color: 0xe4e6e6, leaves: 2, inside: true, handle: 'pull', transom: 0.5, over: true, solid: false, o: -0.04 });
    f.box(trim, -0.04, L + 0.04, HEAD, HEAD + 0.1, -0.1, 0.12, OVER);
  }
  const lo: [number, number][] = [[A - 0.08, 0], [A + CH - 0.05, D + 0.12], [B - CH + 0.05, D + 0.12], [B + 0.08, 0]];
  const hi: [number, number][] = [[A - 0.08, 0], [A + CH + 0.3, 0.62], [B - CH - 0.3, 0.62], [B + 0.08, 0]];
  const y0 = HEAD + 0.1;
  for (let i = 0; i < 3; i++) {
    const [p, q, r, s] = [lo[i], lo[i + 1], hi[i + 1], hi[i]];
    const du = q[0] - p[0], dd = q[1] - p[1];
    e.quad(sh, [[p[0], y0, p[1]], [q[0], y0, q[1]], [r[0], TOP, r[1]], [s[0], TOP, s[1]]], [-dd, 0.4 * Math.hypot(du, dd), du], OVER);
    if (!k.lod && i) e.beam(paint(0x2a2c30), [p[0], y0, p[1]], [s[0], TOP, s[1]], 0.07, OVER);
  }
  e.quad(paint(0x2e3034, SURF.membrane), hi.map(([u, o]): P3 => [u, TOP, o]), [0, 1, 0], OVER);
  e.quad(trim, lo.map(([u, o]): P3 => [u, y0 - 0.01, o]), [0, -1, 0], OVER);
  if (!k.lod) e.box(paint(0x2a2c30), hi[1][0], hi[2][0], TOP - 0.03, TOP + 0.04, 0.56, 0.66, OVER);
}

function planter(k: SiteKit, w: KitWall, a: number, b: number, D: number) {
  const st = k.surf('limestone_coursed', '#8f8a82'), y = 0.24, t = 0.2;
  w.box(paint(0x4a3a2c), a, b, -0.6, 0.18, 0, D - t, { over: true, under: false });
  w.box(st, a, b, -0.6, y, D - t, D, { solid: true, over: true, under: false });
  for (const u of [a, b - t]) w.box(st, u, u + t, -0.6, y, 0, D - t, { solid: true, over: true, under: false });
}

export default site({
  id: 'osm:way/546424241',
  far: true,
  noPosters: true,
  arrange(_, m) {

    for (const o of m.doors ?? []) {
      if (o.wall.e.nx <= 0.9) continue;
      const e = o.wall.e;
      o.seat = BAY_DEPTH;
      bareEntry(m, o);
      o.declared = { at: pt2(e, o.s, BAY_DEPTH + 0.1), y: o.ground + o.rise, yaw: yawFromDir(e.nx, e.nz), width: BAY_DOOR, height: o.h, leaf: o.leaf, color: o.color, leaves: 2, hinge: -1 };
    }
  },
  build(k) {
    const e0 = k.wall('E'), n0 = k.wall('N'), w0 = k.wall('W'), s0 = k.wall('S');
    if (!e0 || !n0 || !w0 || !s0) return;
    for (const q of k.walls) strip(k, q);
    const e = plane(e0), n = plane(n0), w = plane(w0), s = plane(s0);
    const T = e.top, cap = paint(0x3d444b), black = paint(0x17181c), conc = paint(0xa9a59c, SURF.concrete);
    k.box(paint(0x3a3c3f, SURF.membrane), -1403.2, -20.3, T, T + 0.03, 12.2, 16.4);
    for (const q of [e, n, w, s]) q.box(cap, -0.06, q.length + 0.06, T - 0.1, T + 0.06, -0.35, 0.06, { back: true, over: true });

    const d = n0.doors[0] ?? { s: DOOR, s0: DOOR - 1, s1: DOOR + 1, y0: 0, y1: 2.3, floor: 0, main: true, o: 0 };
    hideDoorLamp(n0, d.s0 - 2, d.s1 + 2, -0.5, 3.5, 3);
    const F = Math.max(0, d.floor), WH = 2.1, WW = 1.35;
    const holes: Hole[] = [[d.s0 - 0.02, d.s1 + 0.02, -1, F + 2.32], ...WINS.map((c): Hole => [c - WW / 2, c + WW / 2, 1.15, 1.15 + WH])];
    const STAFF = 34;
    holes.push([STAFF - 0.6, STAFF + 0.6, -1, 2.6]);
    clad(k, n, 0, n.length, holes, true);
    const gl = WINS.map((c) => sunkWin(k, n, c, 1.15, WW, WH, { kind: 'fixed', frame: 0xe2e4e4, frameW: 0.06, depth: 0.1, reveal: paint(WHITE), lit: 1, blinds: c === WINS[0] ? 0 : 1, blindKind: 'fine', blindSurf: 0xcfc4ae }));
    n.box(conc, 0, 22, -0.6, F, 0, 1.6, { solid: true, over: true, under: false });
    if (deep(k)) for (let u = 1.5; u < 22; u += 1.5) n.quad(k.shade(conc, 0.8), [[u, F + 0.004, 0], [u + 0.012, F + 0.004, 0], [u + 0.012, F + 0.004, 1.6], [u, F + 0.004, 1.6]], [0, 1, 0], OVER);
    if (deep(k)) n.quad(conc, [[d.s0, F, -0.3], [d.s1, F, -0.3], [d.s1, F, 0.05], [d.s0, F, 0.05]], [0, 1, 0], OVER);
    const fit = craftDoor(n, d, { kind: 'storefront', color: 0xe6e7e4, leaves: 2, inside: true, handle: 'pull', metal: 0x2a2a2c, stile: 0.08, bottom: 0.24, closer: false, over: true });
    k.standIn('ittonken', () => {
      signboard(k, n, 0.45, 5.25);
      canopy(k, n, d.s);
      hoodOver(k, n, WINS[0] + 0.1, 0); hoodOver(k, n, WINS[1], 1);
      if (!deep(k)) return;
      if (fit) {
        if (k.close) emblem(k, n, POST, d.s, F, fit.glass + 0.004);
        const off = shell(k) ? 0.016 : 0.004;
        n.face(paint(0x14161c), [d.s + 0.28, d.s + 0.72, F + 1.5, F + 1.7], fit.glass + off, OVER);
        emblem(k, n, OPEN, d.s + 0.5, F + 1.6, fit.glass + off + (shell(k) ? 0.016 : 0.006), true);
        for (const sg of [-1, 1]) {
          const u = d.s + sg * 0.11, iron = paint(0x262628);
          n.box(iron, u - 0.016, u + 0.016, F + 0.8, F + 1.4, fit.glass + 0.07, fit.glass + 0.1, OVER);
          for (const y of [0.88, 1.3]) n.box(iron, u - 0.012, u + 0.012, F + y, F + y + 0.025, fit.glass, fit.glass + 0.08, OVER);
        }
      }
      emblem(k, n, OPEN2, WINS[0] - 0.25, 1.7, gl[0] + 0.012, true);
      for (const u of [0.3, d.s - 2.6, d.s + 2.45]) sconce(k, n, u, 2.75);
      bench(k, n, 3.9, F, 0.15, black, true);
      const mb = d.s1 + 0.8, bronze = paint(0x3a2c22);
      n.box(bronze, mb - 0.17, mb + 0.17, 1.45, 1.87, 0, 0.13, OVER);
      n.quad(k.shade(bronze, 1.3), [[mb - 0.19, 1.97, 0], [mb + 0.19, 1.97, 0], [mb + 0.19, 1.85, 0.17], [mb - 0.19, 1.85, 0.17]], [0, 1, 0.7], OVER);
      n.face(paint(0x8a6a3a), [mb - 0.12, mb + 0.12, 1.51, 1.77], 0.135, OVER);
      n.face(black, [mb - 0.1, mb + 0.1, 1.79, 1.82], 0.136, OVER);
      emblem(k, n, SUN, d.s1 + 0.35, 0.85, 0.075);
      Signs.lettering(n, 'WELCOME', d.s0 - 0.55, 1.3, { face: 'sans', h: 0.1, w: 0.7, color: 0x222222, style: 'flat', o: 0.02, over: true });
      for (const u of [4.1, 9.6]) emblem(k, n, FINE, u, 1.45, 0.022);
      n.box(black, 6.0, 6.18, T + 0.06, T + 0.2, -0.1, 0.12, OVER);
    });
    n.castLight(d.s, 2.4, 3.2, { color: 0xffc890, intensity: 0.9, range: 12 });

    const old = e0.doors[0];
    if (old) hideDoorLamp(e0, old.s0 - 2, old.s1 + 2, -0.5, 3.5, 3);
    clad(k, e, 0, e.length, [[BAY0, BAY1, -1, 3.1]], false);
    bay(k, e, old);
    planter(k, e, BAY1 + 0.2, e.length - 0.1, 1.5);
    if (k.lod === 2) return;

    const steel = paint(0x5b6268);
    G.serviceDoor(n, STAFF, { kind: 'steel', surf: steel, frame: cap, canopy: 0.8, lamp: true, over: true });
    for (const c of [26, 44]) { wallPack(k, n, c, 4.4, 0.02); Lights.downlight(n, c, 4.2, 0.4, { range: 6, intensity: 1.2 }); }
    for (const c of [23, 47]) P.downspout(n, c, { y0: ground(k, n, c), y1: T - 0.15, kind: 'box', hopper: true, surf: cap });
    service(k, plane(n0, 0.02), 40, ground(k, n, 40), 3, T - 0.5);
    P.meter(plane(n0, 0.02), 30, ground(k, n, 30) + 0.8, { kind: 'gas', ground: ground(k, n, 30) });
    P.vent(n, 51, 4.4, { kind: 'louvre', width: 1.2, h: 0.8 });

    const gw = ground(k, w, 6);
    clad(k, w, 0, w.length, [[3.9, 7.7, -1, gw + 3.7], [9.6, 10.8, -1, gw + 2.5]], false);
    G.garageDoor(w, 5.8, { kind: 'ribbed', width: 3.4, h: 3.4, y: gw, surf: paint(0xc9ccce), frame: cap, lamp: true, bollards: true, apron: 1.5 });
    G.serviceDoor(w, 10.2, { kind: 'steel', surf: steel, frame: cap, lamp: true });

    clad(k, s, 10.4, s.length, [], false);
    for (const c of [22, 38, 50]) { wallPack(k, s, c, 4.4, 0.02); Lights.downlight(s, c, 4.2, 0.4, { range: 6, intensity: 1.2 }); }
    for (const c of [14, 44]) P.downspout(s, c, { y0: ground(k, s, c), y1: T - 0.15, kind: 'box', hopper: true, surf: cap });
    P.vent(s, 30, 4.4, { kind: 'louvre', width: 1.0, h: 0.7 });

    for (const [x, z] of [[-1414, -24], [-1414, -17], [-1420, -24], [-1420, -17]]) rtu(k, x, z, 0);
    for (const [x, z] of [[-1428, -20], [-1438, -22]]) P.roofVent(k, x, z, { kind: 'mushroom', h: 1.1, width: 1.0 });
  },
});

const KANJI: Record<string, [Pt[], Pt[][]][]> = {"一":[[[[-0.4,0.05],[-0.39,-0.05],[0.4,-0.03],[0.38,0.07]],[]]],"豚":[[[[-0.39,0.37],[-0.39,-0.04],[-0.45,-0.39],[-0.43,-0.42],[-0.34,-0.45],[-0.3,-0.35],[-0.27,-0.44],[-0.15,-0.44],[-0.1,-0.39],[-0.08,-0.3],[-0.0,-0.35],[0.02,-0.44],[0.15,-0.45],[0.23,-0.4],[0.27,-0.23],[0.35,-0.3],[0.4,-0.3],[0.44,-0.2],[0.36,-0.15],[0.26,-0.03],[0.39,0.14],[0.31,0.19],[0.22,0.1],[0.16,0.19],[0.2,0.25],[0.4,0.25],[0.39,0.36],[-0.05,0.36],[-0.05,0.26],[0.06,0.25],[-0.08,0.13],[-0.1,0.38]],[[[0.15,-0.2],[0.14,-0.33],[0.12,-0.35],[0.02,-0.33]],[[-0.27,-0.13],[-0.2,-0.14],[-0.2,-0.33],[-0.3,-0.35]],[[0.12,-0.05],[0.01,-0.17],[-0.09,-0.23],[-0.08,-0.11],[-0.02,-0.16]],[[-0.27,0.07],[-0.2,0.07],[-0.21,-0.02],[-0.27,-0.02]],[[0.08,0.1],[0.07,0.06],[-0.08,-0.06],[-0.09,0.06],[-0.03,0.02]],[[-0.27,0.27],[-0.2,0.27],[-0.21,0.18],[-0.27,0.18]]]]],"軒":[[[[-0.42,0.33],[-0.42,0.23],[-0.27,0.22],[-0.27,0.2],[-0.41,0.19],[-0.41,-0.17],[-0.27,-0.2],[-0.42,-0.2],[-0.43,-0.3],[-0.27,-0.31],[-0.27,-0.45],[-0.17,-0.45],[-0.15,-0.31],[-0.01,-0.3],[-0.02,-0.2],[-0.16,-0.19],[-0.02,-0.17],[-0.01,-0.07],[0.13,-0.07],[0.14,-0.45],[0.24,-0.45],[0.25,-0.07],[0.43,-0.05],[0.42,0.04],[0.25,0.05],[0.25,0.25],[0.4,0.26],[0.41,0.35],[0.01,0.37],[-0.01,0.34],[-0.15,0.34],[-0.17,0.4],[-0.26,0.4],[-0.27,0.34]],[[[-0.16,0.22],[0.13,0.26],[0.14,0.05],[-0.01,0.05],[-0.02,0.2],[-0.15,0.2]]]]],"拉":[[[[0.4,0.25],[0.2,0.25],[0.15,0.41],[0.05,0.38],[0.07,0.25],[-0.19,0.25],[-0.19,0.4],[-0.3,0.4],[-0.3,0.26],[-0.42,0.24],[-0.41,0.15],[-0.3,0.14],[-0.3,-0.02],[-0.44,-0.08],[-0.4,-0.19],[-0.3,-0.16],[-0.3,-0.34],[-0.42,-0.34],[-0.4,-0.44],[-0.25,-0.45],[-0.2,-0.4],[-0.19,-0.11],[-0.09,-0.05],[-0.11,0.05],[-0.19,0.03],[-0.19,0.15],[0.25,0.14],[0.14,-0.31],[0.05,-0.3],[0.1,-0.29],[0.11,-0.25],[0.05,0.12],[0.01,0.13],[-0.07,0.1],[0.0,-0.3],[-0.13,-0.31],[-0.13,-0.42],[0.42,-0.42],[0.42,-0.31],[0.27,-0.3],[0.37,0.09],[0.36,0.12],[0.33,0.14],[0.4,0.15]],[]]],"面":[[[[-0.42,0.37],[-0.42,0.26],[-0.1,0.25],[-0.12,0.2],[-0.37,0.2],[-0.38,0.18],[-0.38,-0.45],[-0.28,-0.45],[-0.26,-0.41],[0.25,-0.41],[0.26,-0.45],[0.36,-0.45],[0.36,0.19],[0.0,0.2],[0.03,0.26],[0.41,0.26],[0.42,0.36]],[[[-0.06,-0.25],[0.05,-0.24],[0.05,-0.29],[-0.06,-0.3]],[[-0.06,-0.09],[0.05,-0.08],[0.05,-0.13],[-0.06,-0.13]],[[0.17,0.08],[0.25,0.08],[0.25,-0.3],[0.17,-0.29]],[[-0.06,0.08],[0.05,0.08],[0.05,0.04],[-0.06,0.03]],[[-0.26,0.08],[-0.18,0.08],[-0.18,-0.3],[-0.26,-0.29]]]]],"料":[[[[-0.4,0.32],[-0.41,0.3],[-0.35,0.12],[-0.41,0.11],[-0.41,0.03],[-0.29,0.0],[-0.44,-0.25],[-0.37,-0.32],[-0.27,-0.21],[-0.26,-0.45],[-0.16,-0.45],[-0.16,-0.19],[-0.07,-0.26],[-0.01,-0.19],[-0.01,-0.16],[-0.16,-0.02],[-0.16,0.01],[-0.03,0.01],[-0.01,0.04],[0.15,-0.1],[0.0,-0.15],[0.02,-0.24],[0.22,-0.21],[0.23,-0.45],[0.33,-0.45],[0.34,-0.19],[0.45,-0.15],[0.43,-0.05],[0.34,-0.06],[0.34,0.39],[0.23,0.4],[0.22,0.24],[0.11,0.34],[0.03,0.27],[0.17,0.12],[0.23,0.15],[0.23,-0.09],[0.16,-0.1],[0.22,-0.01],[0.06,0.13],[-0.01,0.07],[-0.03,0.12],[-0.07,0.12],[-0.0,0.3],[-0.02,0.33],[-0.1,0.34],[-0.15,0.2],[-0.17,0.4],[-0.26,0.4],[-0.27,0.21],[-0.32,0.35]],[]]],"理":[[[[-0.42,0.35],[-0.42,0.25],[-0.33,0.24],[-0.33,0.09],[-0.41,0.08],[-0.41,-0.01],[-0.33,-0.03],[-0.33,-0.22],[-0.43,-0.26],[-0.41,-0.36],[-0.27,-0.33],[-0.12,-0.25],[-0.14,-0.16],[-0.21,-0.17],[-0.21,-0.03],[-0.13,-0.0],[-0.13,0.08],[-0.21,0.09],[-0.21,0.24],[-0.11,0.26],[-0.11,-0.08],[0.08,-0.09],[0.07,-0.15],[-0.1,-0.15],[-0.11,-0.25],[0.07,-0.26],[0.08,-0.31],[-0.14,-0.31],[-0.16,-0.42],[0.43,-0.42],[0.41,-0.31],[0.2,-0.31],[0.2,-0.26],[0.38,-0.25],[0.38,-0.15],[0.2,-0.14],[0.2,-0.09],[0.38,-0.07],[0.37,0.36]],[[[0.2,0.08],[0.26,0.08],[0.27,0.03],[0.2,0.03]],[[0.0,0.08],[0.07,0.08],[0.08,0.03],[0.01,0.03]],[[0.2,0.25],[0.26,0.25],[0.27,0.2],[0.2,0.19]],[[0.0,0.25],[0.07,0.25],[0.08,0.2],[0.01,0.19]]]]]};
const EMB = "hetRvx+Fa7/0dPQ3EgAAANbo8QAAAAAABwHxAK4CC4a+BCBxvgT3mrkKC4bYCgJd2AoVr6EMsXKhDGWZWA+YuBYQiw0qELkKRhIWYEYSAayHElYPhxIAIMEUeErQFFILNxUnikwVUHxjFtMOYxYAIKoXsZdAGjwLBhsEQgYbE8pxGye96xtLTkgcWHyHHP1yHh2bo98dPAvzHQAgqR7EDw4fVBIAIHIaVyFqErshrg8cIqNERiI9Wkki6h9dIjwLrSNuROglPAsPJwmexycvzDcocUXZKTwL2SkAIOMpJjPjKfDYWyvcSDQtmbi1LTwLtS01FLUtSRe1LQId/S5eOXcwwRzIMOIXkTHUH8YzARZQNH2xaDQCHag15SrPNpEzzzaF2N83PAteO57kfzs8C5M7ACBIPMQPmTzXEq08VBIbPa66yD2IGvY+ahJbP64P6D/qH/w/PAsDQXTJiEM8C+tG5Sp4RzwLeEcAIPVHsOEmSuofs0o8C8dKmhZdS6LPU048FWdOACBqTkTIyU6p7PROUgsfUffkjlE8C45RACBtVWHTcFY8C3BWACB2V0rMTFokDkxajRRMWqAXTFoYHbBdohSwXYoXtl48C7ZeDg62Xi4dtl4AIONgV9VWYmMRf2LWzs9iDg73YvgX92LzHWhjw/AyZMLoi2STH5Fl/BGlZTwLCmYoHEZm2RkkZyQOsWdEHcxoLCDgaHMQ9GgFGjdqlAuia8cdG2yIGi9swRJ/bOkOmHA8C5hwACB0dCQOdHSNFHR0oBd0dBgdo3fC6Nh3ohTYd4oXbXjD8Jd4E9beeDwL3ngODt54Lh3eeAAgRYFV56+EPAuvhAAgjIg8C4yIMxeMiBgdoIiiFLqIzdU/idnRC4qNFHeKzNQli18XxotpHCuMPAsrjP4YDI2p7IKNEBXTjSUfFo/FFsuPYxsckDwLf5M8C+CTsOHrlOUq9JYe6R+XPAszlwAg6JfEDzmY1xJNmFQSZ5mIGpaaahL7mq4PiJvqH5ybPAsonzwLs6GE2vCiPAtVowAgBqWRM8alPAsXpioZLablKlmnACDnpyngnKg8C36p4SzKqQMTDatSC1CsACDYrF45aq3+GM+tPAsjsAuuQLAAIEuwmM+RsDwLgrO/sA605z9ftTwLX7UAIDy2yMlatvLU+7gbUzy5JA48uY0UPLmgFzy5GB2+uTc677leW426UU/0uxKWcLzmzp+8ohSfvIoXpb08C6W9Dg6lvS4dpb0AICe+jmpQvld+Kr9jn62/i3u7v+5Nz8AEQjzBwLuqwTwLqsEAILTDG1Pvw/tZV8TqH5XEYpDlxDwL+cSaFjbFLG+qxRN7kMfQwITIPBWYyAAgJslSC4/JAay/yzwLv8sAIH3MflPXzEBp18zXoqLQUnyi0MSP/dACXf3QFa+J1CylF9cgcaPYjpAn2QuGDQAQABMAEAAJAAoADQAUAA4AEAANAAkAEwAUAA0AKgAkACgAJAAhACAAFgAgACEAIAAWAB4AIwAqACcAJAAjACEAHwAWACEAKgAjACQAIQAiAB8AJwAiACMAJwAfACIAOQA+ADsAOgA2ADUANQAuADQANQA8ADoALwAuADUAPgA6ADwANQA2AC8APgA5ADoANgA3AC8ANwA5ADsAOwAvADcAUABMAE4ARgBIAEcAQgBEAEYARwBFAEIASwBMAFAATABIAEYAQgBGAEcATABLAEgASgBFAEcAUABNAEsASgBNAEUATQBKAEsAVwBZAFUAWQBgAFoAWQBdAF8AVwBSAFYAXwBgAFkAVwBTAFIAVwBdAFkAVQBTAFcAaABtAG4AZwBpAGoAZQBrAGwAbgBjAGgAZwBmAGkAZQBiAGsAZwBoAGMAZgBiAGUAZgBnAGMAYwBiAGYAfwB8AIEAfAByAHkAcgB4AHAAegB0AHMAfQB+AHcAgACDAIIAggB9AIAAcgB8AHgAggB+AH0AeQCBAHwAegB9AHcAgQCFAH8AdwB0AHoAhQCEAH8AcwB7AHoAewB/AIQAcwB/AHsAZABvAGEAcQCQAG8AnQCfAJwAkABxAJ0AJQAtADIAMAA4ACkAQAA/AFEAKQAlABcACwAEAA8AAwAAAAEABwAFAAIAGQAYAAgAVABcAEMAXgB1AFwArQCkAKsAuQDBAK0ArQCrALkAGwARABIAKwAdABUASQBPADMAYQBYAGQAnACQAJ0AGgAlADIAMAA/AEAAGgAPABcADAAZAAgAQwAxAEEAlQCrAKQApACPAJUAPQAzAB0AZABxAG8AMgAmABoAQAA4ADAAjACVAI8AWwBkAFgAFwAwACkAjwB1AIwAWABPAFsAdQB2AIwATwBJAFsAdQBeAHYAMwA9AEkAXABUAF4AHQArAD0AQwBBAFQAFQARACsALABBADEAEQAbACsAMQAYACwAHAAbABIAGAAZACwAEgAaABwACAAFAAwAJgAcABoABwAMAAUAFwAlABoAAwAHAAIADwAaAAsAAgAAAAMABgAEAAsABgADAAEAAQAEAAYAiwCTAJQAigCNAI4AiACRAJIAlACHAIsAigCJAI0AiACGAJEAigCLAIcAiQCGAIgAiQCKAIcAhwCGAIkAlgCYAJsAmwCZAJYAoQCoAKYAoACeAKUApQCiAKkAngCZAJsAlwCWAJkApQCeAKIAngCgAJkAmQCaAJcApQCnAKAApwCjAKAApgCXAJoApwCoAKMAmgChAKYAqAChAKMAuAC1ALcAsACyALEAqgCuALAAsQCvAKoAtAC1ALgAtQCyALAAqgCwALEAtQC0ALIAswCvALEAuAC2ALQAswC2AK8AtgCzALQAvgC6AL0AvgDAALsAyADLAMYAyADJAM0AxADCAMUAuwC6AL4AzQDLAMgAxADAAL4AxgDEAMgAvgDCAMQAxQDIAMQA2ADiAOMA1wDeAN8A1QDgAOEA4wDRANgA1wDWAN4A1QDQAOAA1wDYANEA1gDQANUA1gDXANEA0QDQANYA8gD2AO8A9gD7APcA9gD4APoA8gDrAPEA+gD7APYA8gDsAOsA8gD4APYA7wDsAPIA7QDUANsA7gDkANoA8ADcAOUA5gDOAMoA3ADwAOYA5wDkAPMAAgH1AOoA+QADAQIBAAEGAQUB/QABAQQB6ADpAPwAvwDDALwAvACsAL8A7QDuANoAygDcAOYA5ADuAPMA6gD5AAIB/gAFAQMB/AABAe0AxwC8AMMA5QDnAPQA9ADwAOUA2wDoAO0A+QD+AAMBwwDZAMcA8wD0AOcABQH+AAABzwDHANkA2gDUAO0A/wAGAQAB2QDpAM8ABAEGAf8A6QDoAM8A/wD9AAQB/ADtAOgA/QDtAAEB0wDMANIA0gDdANMAPDSoAAAAAABYAEwAuQoLhjMLxI+hDLFy/w5Aaf8O16JGEgGsNxUnikwVUHxwFklXqhexl3EbJ73rG0tOHh2bo2QigY1RI5KUrSNuRN4k+K79JnyTDycJnscnL8w3KHFFWyvcSDQtmbhELW+o/S5eOf0uudK/L+qazzaRMxk67TcbPa66KD+G3RxAw8g8QeWj60blKhlHpC71R7DhXUuiz2pORMh6TuUqH1H35G1VYdOSVp2pdldKzONgV9V/YtbOMmTC6ARuk6ujd8LoRYFV52KFl6m6iM3VP4nZ0auKT9QwjfqnW43lKuCTsOHrlOUqnJsRM22gc6GzoYTaBqWRM/Wn9D0WrOqaI7ALrkuwmM8Rsi5LgrO/sA605z/YtHyTPLbIybO5bVDvuV5b4bo7i6m7d070uxKWkb30gyq/Y5+jv+pNPMHAu8HDi1SVxGKQqsUTe4/JFmCPyQGs18zXojTPsXKi0FJ8otDEjyIAIQAmABUAFAAYABgAFAAPABgAHAAVABsAIQAiABgAGwAcACIAHAAbAEEARgBHAEkAQwBNADkAOAA8ADgAOQA2AEkARgBBAEEAQwBJAD0AOQA8AEEAPQBDADwAQwA9AFMATgBCAEwAUABUAFAAVgBXAFEAUgBVAFIAUQBPAEIATABTAFAAVwBUAFUAVgBRAFQAUwBMAFYAUABRAD4APwA6AEgASwBKAEoAPwA+AEQASABKAD4ARABKABAACgAFAB8AHgAZACgAKwAnACsALQAnADIAMAAvADQAOwA3ACoAKQAuABEADgANABoAFwASACkAJQAdAC4ALAAqAAcACAALAAcAAgADAAQAAQAJAAwABQAEABkAEwAfAC8ALQArAB0AIAApABIADgARACAAHQAXAC4AMwAsAAMACAAHAAYACQABACcAIwAoABcAGgAgABEAGgASAAAAAgAHACkAKgAlAAcABgAAAC4AOwAzAAEAAAAGADsANAAzAAQACQAMADIANAA3AAUADAAQADcAMAAyABYACgAQAC8AKwAyABMACgAWACQAKAAjABYAHwATACMAHgAkAB8AJAAeAEAAMQA1ADUARQBAADgxLAAAAAAAdQB3ACgci3uuHY5qCR/lhtggBHFGIj1a2iIAfp0jcY9LJOV1SyQchhcmhFuRKOeNxCkuSwsrr2S3K2pqwC7/Q4EvFpW/L+qa0TGZRuQzpGPMOTE45TrGWkw+H548QeWjuUI4NjZEc1tkRJaBhEUrhm5GqnwZR6Qu4EfPgAFIz1UWSVeFD0r2fS9KTHpoTFV9ek7lKqFOTHq5T7V+KlCKLjFRZKSSVmRSkladqSBYPVZ/WDR4n1nJfLNa5Sq5Wg9z+1vbeXNcS3YyXfV7TF8cdBNgoHC6YRx0qGTAcY9mplR3aW+nCm2wquttbVAEbpOrIoHlKmyBFaa1gz1WQYV6qUOFZFJihZepL4mupKuLii4wjfqnW43lKtSTz1Wfl3NbHJk4Nkib1TK0nHeebaBzofCgxloJojE48aekYwSqmUYWrBdhVKwWlVGtTkTKsFKXRLMabkSz543YtIVovrWEW/21LVKKtxyGObhxj5647nkgvOthzLwcdcy85YZFv59yor/yex/Ikf0qyuj6/s3//27OrPyx0mDysdLo+j7Tsf521KT2JNUW8HvWdfvI1xT3otxk6e7cduUy4TrnMeNY6nbl7tx25XblOucy4R7o49oe6IDnk+pX4REACQALAAkAAQAEAAUAAgAAAA8AEAAGACcAKQAWAGMAYgBgAGUAaQBmAGcAZABoAG0AbgBrAHEAdABzADQAMwA1ACsALgAwADAALwArADEAQQAsAEEAPgA8ACAAGwAhABsAIAAdABkAGwAdAB0AGgAZACkAJwA3AFAASgBJAFQAWQBSAFgAWgBfAFwAVgBbAE4AUQBXAEcASABMAEIAOwBEAE0ATwBVAEYARQBLAD0ANgA5ACoAGAAeABIADAAUACYAIwAtABcAEwAcAAkABAALADIAMAAuACwAKwAvACIAIAAhAB0AHwAaAFIASgBQAEQASABCABwAIwAmAC4AMwAyAC8AMQAsACEAJAAiADgAGgAfAFAAVABSAEgARwBCACYAFwAcADMANAAyAEMAQQAxACQAJQAiADoAOAAfAFgAWQBUAE4ARwBMABEAEwAXAG8ANAA1AD4AJQAkAF0AWQBYAEwAUQBOAA4AEwARADUAcgBvAEAAZAAlAF8AXQBYAFYATgBXAAsADgARAHEAbwByAFwAXwBaAFcAWwBWAAMAAQAJAHIAdABxAFsAXgBcAAAAAQADAHMAcABxAF4AXwBcAHMAbgBwAFoAUwBcAG4AbQBwAFUAXABTAGsAbABtAFMATQBVAGsAQwBsAEsATwBNADEAbABDAE0ARgBLAEAAQQBDAD0ARQBGAEAAPgBBAD8ARQA9ACUAPgBAADkAPwA9AGgAZABAACgAOQA2AGgAagBnADYAKgAoAGoAaQBnAB4AKAAqAGkAZQBnABQAHgAYAGMAZQBmABgAEgAUAGYAYgBjAA0ADAASAGAAYQBjAAMADAANAGAAOgBhAA0ABwADAB8AYQA6AAAAAwAHACkAOAA6AAcABQAAADcAOAApAAgAAgAFABUAJwAWAAYAAgAIABYAEAAVAAgACgAGABAADwAVAAoADwAGAFRIPQAAAAAAIAAeANggBHEXJoRb/SaFaPkurmHRMZlGETfNULlCODa5QphDzUWOVipQii7zUC87UlFMSpJWZFKzWuUqDVsaRINgTDgIZqVQ+WqWORRrUz/NdaVQNXnfPyKB5SpDhWRSq4uKLhyZODaZmhtY5KSOQMmmxl2PriZN2LSFaL61hFv9ugRxGAAaABkAFAAXABgADwAKAAkACgAGAAkAAwACAAEAAQACAAAAAQAEAAUAEAAOABIADAAIAAsAHQAeAB8AGAAZABYACQANAA8ABQADAAEADAALAA4AGwAeAB0ABwAFAAQADgAQAAwAHAAeABsABAAGAAcAEwAQABIAGwAZABwABgAKAAcAEgAUABMAGgAcABkAEQAPAA0AFAAWABMADQAVABEAGAAWABQAFAARABUAFQAXABQAhHhsAAAAAAAOAAwA+S6uYRE3zVDlOsZafz6DR81FjlY9RzZA81AvO1JRTEoNWxpEQlufOMVlnzgUa1M/E3AvOzV53z8IAAYACQABAAMABAACAAAAAQAFAAYABwALAAwADQAJAAoACAAEAAIAAQADAAUABwAKAAwACwAHAAQAAwALAAgACgAGAAgABwCoopoAAAAAADQAMADaIgB+SyTldUskHIaRKBpukSjnjeUqAH4vLDR3LyzNhIEvFpXPMpNtzzJujuQzpGPWOGKbGzrkZ0w+4V2GPqWWZkMQYzZEjaCuSPuaiEpbWVJORF8xUWSkIFg9Vtdg0luPYT2gj2amVHdpb6frbSZbx3ozoF+Bp1xsgRWmd4Imn7WDPVYvia6kTZFbWaqWoJlvmBBjtJx3nomd4V26oeRnuqEclPGnXZgGqZNtBqlujlSs6mYNrh6Ipq80d/CwAH5EsxpuRLPnjYq35XWeuBOCJAAdACIAGwAZACAADgATABAADQALAA4AAAABAAUABQACAAAACgAIAAQADwARAAwAGAAaABUAFQASABgAKAAlACMAKwAtADEALwAyADMAKgAnACwAHQAgACIAFAAQABMABgAFAAEACgAMAAgAFQARABIAKQAlACgAEQAPABIAKAArACkACgAPAAwAMQApACsABwAKAAQAMwAxAC0ABAACAAcALQAvADMAAgAFAAcALgAyAC8AAQADAAYAMAAyAC4ACQAGAAMALgAqADAAAwALAAkALAAwACoACwANAAkAJgAsACcADgAQAA0AJwAkACYAEwAWABQAIgAmACQAFwAUABYAIAAdABsAFgAZABcAFwAZABsAHwAhAB4AHgAcAB8AaKjWAAAAAABxAGMAOCtrgS8sNHf/L6pw/y9XiwA043oqNBpxKjTeg280gXxvNOOFyDRkcyw1K40vNbR5njVDcJ41B4MNNniMMTakajE2XZFpOXZrCDoNdbw6cJHqOtJxCTs+ewE9I2nrPbd/hj5cZYY+pZajPi1tnkLuavtEAoVsR1yIdEc3lVJI+5GuSAZhG0ymjLNNqGlSTr2cIVMWkzZW6ZVwV8BsdlqnXAVbI2/PW9uEVl1LceldtIYZX+aBXV+NbYdgmnCuYCKJj2E9oIBiuYQUZCGMX2Udh9pnPXRqaa6K+2uEdzRtNmMXb/15z2++edZzxnR8dFFbnnSgda50bX4cdS+benYxeXt3imEIeSN2x3ozoFx98Jr0flJyFYEpYneCJp8Cg5Jw84MJcbOHPW29h+xkPogSjpWJbWqhiVtnvotda8qL6JCDjURfkI47cf6OiW9rkPeMAZEWlZeTJGyXk6yRuZN9b6qWoJn1lu1035msd+2Z8oaEnNF8xZxAgPueOWmzoLWRuqHkZ4aih2ukpV2RyKVScDempXk3pgeDDadkcw2nxnwep6+MZqfjhaun3oPVp4Fx5KdSe9arqnANrh6InbCWep2wa4EtACoAKAAqAC0ALgA6AEQAQQA6ADYANABBADwAOgA8ADYAOgA9ADgAOQA5AD8APQAbABYAGAAFAAIADwADAAAACAAKABAAAwAeACMAGQAjACUAMAAhACQAHwAOAAgAIQANABwAHQANAAcAFwALABIAFQARABoAFAAgACIAGwAnADcAJgBNAE4ATABQAF4AVQBIAEcASQBJAFEASABhAGMAWQBkAFwAWgBlAFsAXQBTAE8ASwBpAGgAVgBfAFgAVABoAG4AYgBsAG8AcABhAGAAbQBFADsAUAAYACAAGwAjAB4AJQAhAB8ADgAXABwADQALAAkAEgAUAAwAEQAmACIAJwBVAE4ATQBJAFIAUQBZAFEAVwBaAGYAZABdAGcAZQBWAE8AUwBiAFgAXwATAB4AGQADAAgADgAGAAcADQABAAkACwAPABEADAA7AEAANwBQAFUATQBSAFcAUQBsAGQAZgBqAGUAZwBTAGkAVgBfAGgAYgAZABAAEwAEAAcAAAAAAAEABAACAAUACQBQAGAAXgBZAFcAYQBvAGwAZgBwAGoAZwBuAGgAaQBqAHAAbgAQAAoAEwBtAGsAYwBuAGkAagAOAAoAAwBwAGcAbAAGAAgAAABtAG8AZgAHAAYAAABmAGsAbQALAAQAAQBjAGEAbQABAAIACQBeAGAAYQAMAAUADwBNAEoAUAAWABEADwBKAEUAUAAPABgAFgBAADsARQAgACcAIgAnADsANwAsACsAKQArACwAMQAyAC8AMwAzADUAMgBCAD4AQwBDAEYAQgCa1PAAAAAAAEIAKADxM1J7ADRFhG80H3O4NK+MyDR8cMg03nnINMZ8yDQohp41B4NpOXZrCDoNdbw6cJHqOtJxCTs+ewE9I2nrPbd/oz4tbdZBupOeQu5qbEdciFJI+5EbTKaMnk1HliFTFpM2VumVcFfAbERaiG7pXbSGXV+Nba5gIon8YcxogGK5hF9lHYf7a4R3F2/9eZ50oHV6djF5CHkjdrOHPW2ViW1qyovokG2Pl28BkRaVl5MkbJeTrJHak5+L9ZbtdJmYpG7fmax37ZnyhoSc0XzFnECA+545abOgtZGGoodrWaN1esilFoM3pkNwDadkcw2n3nkNp8Z8HqevjGanhYNmp+OF1aeBceSnUnsOABIAEAAQAAkADgAcABkAHgAZABwAGgACAAwACgAMAAIABAAGAAAABQANAA8ABgAFAA0ABgAfACAAHQAdABsAHwAIAAcAAQAHABMAFQATAAcACAAWABcAGAAUAAsAAwAUABYAEQAWABQAFwARAAsAFAAnACkAJgA0ADYALwAvACsANAArACkAJwAvACkAKwA6ADkAQAA5ADAALgAwADkAOgAkACMAJQAjACIAIQAiACMAJAA7AEEAPAA8ADcAOwA3ADMAMgA8ADMANwA4AD4APwA/ADEAOAA/AC0AMQA1ACwAPQAsACoAKAAqACwANQDq9vsAAAAAABcAEwALOtt0WDpIeXE7wnB6PlmAuD9mbGBEVGqNRF+A+0QChRVF2ndpRrB8UEeKc8NLgGkrTPFwDFHAcJBRZmosVQh/Mlb0csRYfnbEWMp6x1pIfs9b24RWXUtxGV/mgQoACAACAAgAAAACAAkABgADAAMABgAHAAMAAQAIABAAFQARAAwACwAOAAIABAAKAAgACQADAA4AFQAQAAEAAAAIABAADQAOAAQABQAKAA4ADQAMAAwACgAFAAUACwAMABMADwASABMAFgAUABQADwATACqQ6AAAAAAACgAIABVFbnlpRrB8UEeKcy9KTHogTcBwDk4reqxU9HEsVQh/tVhOdrVY+noAAAIAAwADAAEAAAAFAAkABwAFAAYACAACAAQAAwAIAAkABQAFAAMABAAEAAYABQDi4vcAAAAAACIAIgCudG1+JnazeYJ66nRQfDt9mn1ehK1/5naTgFB8AYEvggiBuHE4g81594b5iU6H631Oh8SAuoiZcLqIFo7PiEp1P4lmfRGKnIYsjPSFdI3ZgqyNAIpGkOR/a5C4cWuQ94zFkEp1H5HthEqRPnlfkYGBgpJLdvGW6nTxlsWJdZpkePebn4O8nOZ9HAAWAB0ADwAFAAgABQADAAIACwAGAAkADAARAAcAEQATABIAAQACAAMAAwAAAAEAIAAeABkAGwAhACAAGgAdAB8AAgAIAAUAEQAMABMAAwAEAAAAHgAXABkACAANAA8ACwAMAAcABAAOAAAADQAWAA8ABwAGAAsACgAOAAQAFgAYAA8AEAALAAkAFAAOAAoAFgAcABgACQAaABAAFwAOABQAGgAcAB0AGgAVABAAFwAUABkAGwAaAB8AGgAbABUAIAAZABsAHwAhABsAalDQAAAAAAAVABMAUHw7fZp9XoStf+Z2k4BQfAGBL4I4g81594b5iU6H631Oh8SAz4hKdT+JZn0RipyGLIz0hXSN2YKsjQCKRpDkf8WQSnUfke2ESpE+eV+RgYGCkkt2BAAGAAEADAARAA4ADQAPABMACAAHAAoACgANAAgAEAAUABIAEgAJABAAAwAAAAIADQAKAA8AEgAFAAkAEwARAA0AAgAJAAUAEQAMAA0AAgAFAAMACwAMAA4ABAAAAAMADgAGAAsAAQAAAAQABgAEAAsAOnpPAAAAAAAEAAIAFGQhjGpproombgiVTXLQkQEAAwACAAIAAAABAEqgegAAAAAABAACACZuCJXWcfyRHHUvm1x98JoBAAMAAgACAAAAAQAwSooAAAAAABcAFwBhXzhuf2BwaodgmnBoZJtxrmTHZrFkeW05ZpdvxmctadpnPXQpa0ZxOXKDZVBz8WHtdYd0BHf2cBN+M2V3gUttt4KOYhuE1GpjhGxoj4Syb7yGOWRSiRNroYlbZw4ACgALAAQABwAFAAUAAQAEAAUAAwACAAkADQAMABEAFQATABIAFAAWAAoABwAEAAAAAQAFAAIAAAAFAAQACwAKAAUABgADAAsAEAAOAAgAAwAGABIADgAQAAYACQAIABAAFAASAAwACAAJABYAFQASABMADAANABUAEQASAA0ADwATABMADwARAGCAwAAAAAAACgAIALFkeW05ZpdvxmctafNpC3E5coNldXU1cRN+M2V3gUttG4TUamOEbGgDAAEAAgACAAEAAAAEAAUAAwAGAAgABwAIAAYACQADAAIABAAGAAcABQAFAAQABgCWkIoAAAAAABQAEAC3RwaCWEitfxZJV4VoTFV9uU+1fvtb23lzXEt2Ml31e0xfHHTcYpR0Ksro+m7OrPyx0mDysdLo+nbUpPbu3HblMuE653bl7tx25XblOucy4RMAEAAPABAAEwASAAcABgAJAAkABgAIAAYABwAFABEAEwAPAA8ABwAJAAkAEQAPAA4ACwAKAAsADgANAAIAAQAEAAQAAQADAAEAAgAAAAwADgAKAAoAAgAEAAQADAAKAGpgVgAAAAAAoQCvAAAAAAAAAOUqFhCLDSoQuQqHElYPhxIAINAUUgtjFtMOYxYAIEAaPAvfHTwL8x0AIKkexA8OH1QSACByGlchahK7Ia4PSSLqH10iPAvoJTwL2Sk8C9kpACC1LTwLtS01FLUtSRe1LQId/i8CHcgw4hctMQsbkTHUH8YzARakNBIc3zc8C387PAuTOwAgSDzED5k81xKtPFQSyD2IGvY+ahJbP64P6D/qH/w/PAuIQzwLeEc8C3hHACAmSuofs0o8C8dKmhZTTjwVZ04AIPROUguOUTwLjlEAIHBWPAtwVgAgTFokDkxajRRMWqAXTFoYHbBdohSwXYoXtl48C7ZeDg62Xi4dtl4AIFZiYxFWYrob92L4F+ljQwyLZJMfkWX8EfZl4BroZvsKJGckDrFnRB3MaCwg4GhzEPRoBRo3apQLomvHHRtsiBovbMESf2zpDphwPAuYcAAgdHQkDnR0jRR0dKAXdHQYHdh3ohTYd4oX3ng8C954Dg7eeC4d3ngAIK+EPAuvhAAgjIg8C4yIMxeMiBgdoIiiFAuKjRQRiwIdJYtfFxeMuhsrjDwLgo0QFdONJR+Pj8Ect4+9GByQPAt/kzwLH5c8CzOXACDol8QPOZjXEk2YVBI/mXIalppqEvuarg+Im+ofnJs8CyifPAvwojwLVaMAIMalPAsXpioZWacAIJyoPAvKqQMTDatSC1CsACBqrf4Yz608C0CwACCRsDwLX7U8C1+1ACA8uSQOPLmNFDy5oBc8uRgdn7yiFJ+8ihelvTwLpb0ODqW9Lh2lvQAgqsE8C6rBACBXxOof5cQ8C/nEmhaEyDwVmMgAICbJUgu/yzwLv8sAINXbAADV2+UqAAADAAIACwAIAAcAEgAQAAwAFgAeABcAIgAfAB4AKgAoACMALwAzADAANAA2ADUAPAA5ADgAPQA7ADoAQwBBAEAATwBUAFMAWgBXAFYAWwBZAFgAYQBfAF4AYgBmAGUAegB4AHMAfgCBAH8AgwCGAIUAjwCMAIsAkACOAI0AlgCUAJMAmACcAJkAmwCXAJoAjwCVAJYAigCIAIkAhACAAIIAfQB7AHwAawBvAHAAcABuAGsAWgBgAGEAUgBTAFQASABOAEsATQBHAEoAPABCAEQANwA1ADYAMgAuADEALQArACwAHgAgACIAFQATABQABwAJAAsABQACAAQAAgABAAAABgAJAAcADAAKABIAFgAgAB4AIwAhACoALwA0ADMAOAA/ADwAPQBAADsASQBUAE8AVgBdAFoAWwBeAFkAYgBqAGYAcwBxAHoAgQCGAIMAiwCSAI8AkACTAI4AnwCdAJwAoACWAJcAigCHAIgAfQB5AHsAcAByAG4AVABVAFIAUgBOAEgARABHAE0AMgAtAC4ALQApACsAIgAdAB8AFQARABMABQABAAIABgADAAAAAAAJAAYARAA9ADwAQwBAAD0ASQBcAFQAYQBbAFoAYQBeAFsAlgCQAI8AlgCTAJAAoAByAHkAcgBtAG4AUgBRAE4AQgBHAEQALQAiACkAAQAVAB0AAQALABEACAABAAUACgAJAAAAPAA/AEIAWgBdAGAAjwCSAJUAcgBsAG0AVQBRAFIAPQBEAEMACwABAAgAEgAKAAAARQBCAD8AXABgAF0AkQCVAJIAcgBhAGwAVQBQAFEARgBBAEMAEQAVAAEAEwASAAAAPwA+AEUAnwBgAFwAVQBMAFAATABBAEYAHQAiAAEAFAATAAAAPgBJAEUAnwBiAGAAXwBMAFUAAQA3AEEALQABACIAFgAUAAAANgBJAD4AnwBqAGIAoABMAF8AAQA1ADcAMgABAC0AIAAWAAAAAABJADYAnwBvAGoAXwBhAKAAAQAyADUATACgAAEAIQAgAAAANgA0AAAAnwBwAG8AYQByAKAAQQBMAAEAKgAhAAAANAAvAAAAnwBxAHAAeQB9AKAAKwAqAAAAAACfAEkAnwB6AHEAfQCAAKAALAArAAAAnwB7AHoAgACEAKAALwAsAAAAnwB8AHsAhACHAKAAXABJAJ8AhwCKAKAAnwB+AHwAigCUAKAAnwCBAH4AlACWAKAAnwCGAIEAlwCbAKAAnwCIAIYAmwCeAKAAnwCJAIgAnQCgAJ4AnwCRAIkAnQCfAKAAnwCVAJEAnACYAJ8AnwCYAJUADwAOAA0AdAB1AHcAdwB2AHQAJAAnACYAJwAkACUAGQAcABoAHAAYABsAGAAcABkAaQBnAGQAYwBoAGkAaQBkAGMA";
const EMB_M = "hetRvx+Fa78eNvM3DQAAANbo8QAAAAAAKwAnALICu4bmCnxdsgxIc7IMLppsD4q5aBXzfJUbH74PHLJOrByUc0QdcaRJIv1EQyfZnhoqaTMaKg3akys8Se41HSsXN6HZWEF8ykdHHSvRTkrJMU/g7WJhb9a1ZPTpC3n/8e6BhOgti+LVrpUdK4eiotvDqE/hXaocLW20prHuuYhTqMAtfLbAVE45wra8tcSIU5fFH5GWyM3Bic3sU+PNymmz0YGQn9UFpkPau4YjACAAHwAgACQAHgApACUAIgAoACoAKQAhABoAHQAjACQAIAAiACgAKQAdACYAIQAfACEAIwAnACoAKAAmACMAIQAmACoAJwAnACMAJgATABkAFQAHAAoADgAMAA8AEgAKAAEADAAQABQADQAYABsAHAALAAkABQAVABEAEwASAAoADAAcABcAGAALABMAEQAWABgAFwARAAkACwAXABQAFgAFAAgACwAUABAAFgAFAAcACAAGABAADQAOAAgABwANAAQABgAHAAEACgADAAYABAACAAEABwAEAAAAAwAAAAEAAgACAAMAAAA8NKgAAAAAACsAHwDHCruGEg/KaRIPrKPJF3iYlRsfvg8csk6RIjuO2yPIRA8l3q+TKzxJfy1LqTsvzdNwQMrJkUG8pFNI1+LRTkrJ4U4dK2Jhb9a1ZPTplW50rO6BhOgRhnWqYYtm1emN1qgUjh0rP6FGooeiotvfpdUz0ahFPjOxqNDUsVetbbSmsca1PZQrt9DKprrXUOO61VvqvNeWir6hhJ7AUU45wra8wcT6VJfFH5Gz0YGQEAAJAAcAHAAbACYAGwAcABgAHAAiACMAJgAiABwAKgApACgAKQAnAB8AJwApACoAIAAeABkAIAAlACQAJAAeACAAEQAWABQAFgAaABQADwAKAA0ADQAKAAYAEwAWAA8AAwABAAUAAwACAAAACAAMAAsAFAASABEADQATAA8AAAABAAMAEwAaABYACAACAAMAEgAOABEABAACAAgADAARAA4ACwAEAAgADgALAAwAHQAVABcAFwAhAB0AODEsAAAAAAA/AEEATRwtfAMhmHFzIrRaCCOmfssjLZDGKKGO8Cv1av0uWEQTMvZGMjs9W50+756RQbykEUN/NpBE61vfRduGykZOfXZH4S52SQaGzEz5fQhP7HoVWm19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";
const EMB_S: number[][] = [[-0.595,-0.56,-0.818,-0.56,-0.857,-0.585,-0.86,-0.918,-0.835,-0.957,0.848,-0.948,0.857,-0.585,0.818,-0.56,0.595,-0.56,0.575,-0.539,0.742,-0.314,0.803,-0.166,0.836,-0.005,0.823,0.246,0.715,0.529,0.916,0.696,0.944,0.753,0.924,0.815,0.867,0.844,0.695,0.758,0.697,0.786,0.8,0.892,0.775,0.984,0.727,1.004,0.672,0.99,0.445,0.793,0.246,0.883,0.085,0.916,-0.08,0.916,-0.241,0.884,-0.465,0.78,-0.648,0.615,-0.74,0.478,-0.803,0.326,-0.84,0.078,-0.824,-0.081,-0.777,-0.239,-0.697,-0.389,-0.577,-0.532]];
const EMB_B = "9ihcvxXjdL+mBfs3AQAAACIdGwAAAAAAJwAlAAAACQVyAIcwnwL/hj4DAACqBD1yewXFM28Hc6fYCqdduA9Iu0cVIkq2Gx7NlCLFM/MkejedM6jivlBU8NZldvRUe2b0ZpAl8GSqceRWu3c28r3FMwDIGP7uyuDfMcuJ44rN/sEaz///HNHpU3LVXv2v2ErxF9kuZwzbxTO92wWdWd1AfPbeHwEV4IcwYeEc683nvdft6Efnjus73wgAAgAHAAcAAgAEAAIACAAGAAgADQAKACAAEAAPAB8AEQAQABsAGQAVABUAHAAbACYAJQAjACMAJAAmAAkAGgAgACAAGgAdACEAIgAeABQAAwAhAAUAAQAAAAAACwAFAAcACQAIAA4ADQAIAA8ADgAIABcAHAAVACMAFgAkACAAHwAQAB4AFAAhAAAAAwALAA8ACAAgAB8AEgARABUAEgAXABYAGAAkAAwAEwAaAAsAAwAUABMADAALACAACAAJABIAFgAXAAkADAAaAAsAFAATABgAFgASAB8AGAASAA==";
const SUN = "IClCvvT4Pb4AXcI2BAAAADDC8gAAAAAAMgAkAM0LzbJuDINFxAxGTgcOWal8E+W5TRawP4UmkmeVKc2QUzeItas67UWGTVd4fFCkjp9U/2KLWNIkeFnYzHpbsfHGXHqhJl7DA3thVfk2ZMlSWGUAANFrvvcSbkgECHAZrVB5Aku/fgHZ3n+bJGyGNa+zjx9Nhptup/aivVhEptjMv6jMKh2rOJc1sld4NbLggVTEQOIQxe1FBcdHtyTHUhfAz0nhJNFgGj3T2yM/0z/ZJ9ZraSfWzZCw3s2P5PtedeT72oT//xx9DQAWABoAFgARABQAGAATAA0ADQAaABgADQARABYAJwApACoAKgAgACcAIAAeABwAKgAlACAAJQAeACAAAgABAAUABQAGAAIABgAMAAoABQAJAAYACQAMAAYALwAwAC4AMAAvADEALQAiACwAIgAtACMALAAvAC4ALgAtACwABAAAAAMAAwAIAAQACAALABAAAwAHAAgABwALAAgAKwAoACQAJAAmACsAJgAdACEAJAAfACYAHwAdACYAFQASAA8ADwAZABUAGQAXABsADwAOABkADgAXABkAHKjoAAAAAAAxACMAAAAge9gD2oQcBpNzByZ4kJUpa2l9LPggfyxc1pgu2N/7L+4YmDjm4rc48EKrOku0aDv4F4ZNV3h8UKSOn1T/Yv1WbM94WV8txlx6oTZkyVIIcBmtUHkCS95/ndW/goAcbIY1r7OPH02qke/1IpYlAWSaN/qGm26nQZ7iAPaivVgEo0z0QaSGCESmXy27pmPQHas4lzWyV3g1suCBEMVLtGjIr0Q00MVsN9mmklLoKlxv6Yi6QOxSQPjy8atO87S0w/PQSxcAIQAiACEAGwAeABkAFQAXABcAIgAZABcAGwAhAAUACAAMAAwACgAFAAoAEwAPAAwAEQAKABEAEwAKAC0AMAArACsAKAAtACkAJQAfACsAKQAoAB8AKAApAAEAAAACAAIAAwABAAMADQAOAAIABAADAAQADQADAC4ALwAsACwAKgAuACoAJAAmACwAJwAqACcAJAAqAAkABwAGAAYAEAAJABAAEgAUAAYACwAQAAsAEgAQACAAHAAaABoAIwAgACMAGAAdABoAFgAjABYAGAAjABg0WgAAAAAAGAAYAIhNEYJ4T21uRFPylMRYBl3tWuGAyF81pKlhG5ffZWRsB2iBUDBxgq0mdg2i6XrGShl8p2XThHGvYIxQm4yOtkyWkJlwUpfThrWXtqn0nwJW96YynXisRWVEsMqLNLIneBAADwATAAwACAALAAEAAwAHAAcABAABAAQABgACAAoACQAFAA4AEgANABEAFgAUABAAFQAXAAsADwAMAAMACAAHAAAAAQAEABQAEgAOAAgADAAHAAIAAAAEABAADAAPAAUAAgAGABMAFQAQAAYACgAFABEAEAAXAA0ACQAKABcAFgARAA0ACgAOABQADgARABAgOgAAAAAACAAGAO1a04apYZlw32VQmyZ2p2UZfA2iYIxkbJaQG5dSl+GAAAABAAMABAACAAAABwAGAAQAAwAFAAcAAAADAAQABwAEAAMA";
const POST = "KVxPv0jhej+Fw3U3CwAAAJyuXwAAAAAADAAOAAAAqnIAAKriqwpVhasKqqqrCv+3qwqq0lVFVYVVRaqqVUX/t1VFqtIAUKpyAFCq4gcABAADAAAAAgADAAMAAQAAAAcACAAEAAQAAQADAAoAAgAAAAUAAQAEAAoABgACAAkAAQAFAAcABgAKAAkACwABAAoACwAHAAgACwAJAAsACAAHAOzy6AAAAAAABAACAKsK/7erCqrSVUX/t1VFqtIBAAIAAwACAAEAAACKby8AAAAAAAQAAgCrClWFqwqqqlVFVYVVRaqqAQACAAMAAgABAAAASnrgAAAAAAAMAA4AAAAAAAAAqmqrCgAQqwpVJasKADirCgBYVUUAEFVFVSVVRQA4VUUAWABQAAAAUKpqBwAEAAMAAAACAAMABAABAAAABwAIAAQAAAADAAQACgACAAAABQABAAQACgAGAAIACQABAAUABwAGAAoACQALAAEACAAHAAoACAALAAkACgALAAgAsNj2AAAAAAAEAAIAqwoAOKsKAFhVRQA4VUUAWAEAAgADAAIAAQAAACpAuAAAAAAABAACAKsKABCrClUlVUUAEFVFVSUBAAIAAwACAAEAAAAeKMgAAAAAADkAOwBVZVTVVWX//4NtQe0fbhXm0m9R4z5w4unpcB7uN3E489Jx6eU4c2rhtHOK8Nt04OStdoHvrXaQ86V3YedBeJ3rrnhR42B6VO/7eijoeH2t4Xh9vfNTgK3hYoCa5mKAR/BygA/qioMP6oqDXvAthVvrLYUS70yFTvOyhhLoJoiq6lWI/O7Siq3h0oq986uNDOWrjV7wy41H6cuNZOyek0fpnpNk7GiUdPBolL3zlpSt4ZaU9uQEl63hBJe982KZvfPema3h7pmm7LGf2ejBn6bzPaCt4ZqireGqoqbzqqpU1aqq//8AAAIAAQAQABMAEgAVAB4AFgAiACAAHwArAC0ALAAwADQAMQAzAC8AMgAnACwALQAnACUAIwAoACQAJgAfACEAIgAUABIAEwAHAAEAAgAAAAMAAgAJABMAEAAeACEAHwA4AC8AMwAjACwAJwAoACkAJAAiAB0AIAAUABEAEgANAAEABwAAAAQAAwAAABUAEwAVACEAHgAtAC4AJwAuACkAKAABABQAHQAUAA0AEQAiADgAAQAAAAkABAAAACEAFQAoACcALgABAA0AFAATAAkAAAA3ACsAIQAuACoAKQAdACIAAQAhAAAANwAqADgAIgA3AC0AKwAuADgAKgA3ADAALQAvADgALgA3ADQAMAAzADYAOAA3ADUANAA3ADgANgA2ADUANwAOAAgACwAPAAYABQAGAAwACgAFAA4ADwAFAAgADgAPAAwABgAZABcAGAAZABwAGgAcABkAGwAaABcAGQD///8AAAAAADQAMACDbSjo2W7N8MpwjefpcB7uN3E481ZxHOKNck7ltHOK8Eh1//OldSLl83Uc8AJ2l+GldwnuMXhH6aZ5zfC2ebPkK3v263h9reF4fb3zU4Ct4WKAmuZigEfwcoAP6oqDXvBEhMbmY4Ro6i2FEu9khp3yi4cy6VWI/O7Siq3h0oq986uNDOWrjV7wy41H6cuNZOyek0fpnpNk7GiUdPBolL3zlpSt4ZaU9uQEl63hBJe982KZvfPema3h7pmm7LGf2ejBn6bzPaCt4ZqireGqoqbzEQAUABYAEQATABQAFgASABEAGgAdABsAGQAYABwAGAAWABQAFgAVABIAGAAZABYAFwASABUAHAAdABkAGwASABcAHQAaABkAGwAXABoAIAAoACkAIQAmACcAIwAkACUAIAAeACgAJwAfACEAIwAiACQAIgAeACAAIwAhAB8AHwAiACMAHwAeACIALgAqAC0ALgAsACsALwAzADAALwAxADIAKwAqAC4AMgAzAC8ALwAsAC4ALgAxAC8AAgAAAAUAAwABAAAAAAACAAMABwAIAAQADAAQAA4ACQALAA8ABQAGAAIABwABAAMABQALAAYABAABAAcACwAJAAYACgAIAAcADQAJAA8ADgAIAAoADwAQAA0ACgAMAA4AEAAMAA0A6vDwAAAAAAAUABoAVW3/h1VtVc1Vdf+VVXX/mVV1VaNVdVWnVXWqsFV1qrRVdf+9VXX/waqa/5Wqmv+ZqppVo6qaVaeqmqqwqpqqtKqa/72qmv/BqqL/h6qiVc0LAAQAAwANAAYABQAPAAgABwAAAAIAAwAFAAEAAAALAAwABAANAA4ABgAPABAACAAAAAMABAASAAIAAAAAAAQABQASAAoAAgAGAAEABQALAAoAEgAHAAEABgAMAAsAEgAIAAEABwANAAwAEgAJAAEACAASABMADQARAAEACQATAA4ADQARABMAAQATAA8ADgAQABMAEQATABAADwB3d3cAAAAAABAACABVdf+VVXX/mVV1VaNVdVWnVXWqsFV1qrRVdf+9VXX/waqa/5Wqmv+ZqppVo6qaVaeqmqqwqpqqtKqa/72qmv/BAQAIAAkACAABAAAAAwAKAAsACgADAAIABQAMAA0ADAAFAAQABwAOAA8ADgAHAAYASoo6AAAAAAAEAAIAqnKqWqpyqnpVnapaVZ2qegEAAgADAAIAAQAAAA==";
const OPEN = "exQuvlx3c70pFa42AQAAAP+0bwAAAAAARQBBAAAAnTLgAKAgygNYQ0gHeQ/RDJFR+w39KJoQsh0vEXw9ORNYA40VvxVsFgNFDRkYWUAcAADUHCURlB4zSRwkuxDbJcdIJybuWaUp1gAbKxMU2iwuRIMx3ByDMRI91zM9U2s0WzF2NjMJHztzSlQ+vxU8Qfo6Z0LlJnhNQAF4TaxYKFtAAXNbGBlzW/FHvVvTKZhqXUgsa6xYFm7uGaxufyt0chZCCnOWVupztDS8eTQg0X2LTLqAwSyagaxBi41AAYuNrFg7m5ERO5tdSNCbECbQmx81xLcQJsS3HzWOu8dIjrusWG68QAFuvCURE8hAARPIrFhw06xYxNVAAQ/WYDa68fgjBPJCWFn0QAG0/0AB//9CWBYAHAAaABMAGQAbABMAEgAZAA0ACAAMAAYAAQADAAcAAgAAAAoABAACAAAABQAHAA4AEAARABQAGgAXABsAHQAVAAkAAwAIAAAAAQAFAAIABwAKAAEABgAFAA4ABAAKAAMACQAGAAsABAAOAAgADQAJABEACwAOAA8ADQAMABcAEQAQAAwAEgAPABAAFAAXABIAEwAPABoAFAAWABsAFQATABgAHAAWABgAFQAdAB0AHAAYACQALAApACcAKwAtACcAJgArAB4AIQAjAB4AIAAhACMAHwAeACkAJQAkAC0ALgAqACYAIwAhACMAIgAfACYAJwAjACUAHwAiAC0AKgAnACIAJAAlACgAKgAuACgALAAkAC4ALAAoADgAMgA3ADQANQA2ADEAOQA6ADAAMgA4ADQAMwA1ADEALwA5ADQAMgAwADAAMwA0ADMALwAxADAALwAzAEAARABBAEAAQgBDAD8AOwA+AD8APQA8AEMARABAADwAOwA/AD8AQgBAAEAAPQA/AA==";
const OPEN2 = "exQuvlx3c70pFa42AQAAADqK/wAAAAAARQBBAAAAnTLgAKAgygNYQ0gHeQ/RDJFR+w39KJoQsh0vEXw9ORNYA40VvxVsFgNFDRkYWUAcAADUHCURlB4zSRwkuxDbJcdIJybuWaUp1gAbKxMU2iwuRIMx3ByDMRI91zM9U2s0WzF2NjMJHztzSlQ+vxU8Qfo6Z0LlJnhNQAF4TaxYKFtAAXNbGBlzW/FHvVvTKZhqXUgsa6xYFm7uGaxufyt0chZCCnOWVupztDS8eTQg0X2LTLqAwSyagaxBi41AAYuNrFg7m5ERO5tdSNCbECbQmx81xLcQJsS3HzWOu8dIjrusWG68QAFuvCURE8hAARPIrFhw06xYxNVAAQ/WYDa68fgjBPJCWFn0QAG0/0AB//9CWBYAHAAaABMAGQAbABMAEgAZAA0ACAAMAAYAAQADAAcAAgAAAAoABAACAAAABQAHAA4AEAARABQAGgAXABsAHQAVAAkAAwAIAAAAAQAFAAIABwAKAAEABgAFAA4ABAAKAAMACQAGAAsABAAOAAgADQAJABEACwAOAA8ADQAMABcAEQAQAAwAEgAPABAAFAAXABIAEwAPABoAFAAWABsAFQATABgAHAAWABgAFQAdAB0AHAAYACQALAApACcAKwAtACcAJgArAB4AIQAjAB4AIAAhACMAHwAeACkAJQAkAC0ALgAqACYAIwAhACMAIgAfACYAJwAjACUAHwAiAC0AKgAnACIAJAAlACgAKgAuACgALAAkAC4ALAAoADgAMgA3ADQANQA2ADEAOQA6ADAAMgA4ADQAMwA1ADEALwA5ADQAMgAwADAAMwA0ADMALwAxADAALwAzAEAARABBAEAAQgBDAD8AOwA+AD8APQA8AEMARABAADwAOwA/AD8AQgBAAEAAPQA/AA==";
const FINE = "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MQAyADgANgA0ADUANwAiACcAJAAcAB4AJQAaAB0AHgAVAA0ACQAJABcAFQAYABEAEAAMAAUACwAFAAEAAgAEAAYAAgAUAAYACAATABIAHQAtACMAKgBCAEAAPgBMAFAATgBWAFgAVQB0AGYAZQBqAHEAbgBvAHIAbQB1AF8AYAB1AFEAWQBRAE0ATwBBADsAPwA8ADMAOgA0ADgAMgA3ADgANAAlACcAIgAiABkAHAAJABkAFwAMAAEABQAGAAQACAASACkAHQAuACwAKgA+ADkAQgBEAFAATABbAFgAVgByAG8AbgBRAEsATQA8ADoAOwAsADQAMgAcACUAIgAbABcAGQARAAEADAACAAAABAApADAALgA5AEQAQgB0AFIAUABWAFcAWwB1AHIAbgABAEMASwA7AEEAPAAyAC0ALAAiAB8AGQBdAF8AdQAAAAMABAAAADAAKQBSAFoAVwA9ADwAQQAqACwALQAZAB8AGwAAAAcAAwAAADkAMAB0AFoAUgBBAEMAPQAtAC8AKwAgABsAHwAAAA8ABwAAAEQAOQB0AFwAWgAvACgAKwAYABsAIAAAABIADwB0AFAARAAvACYAKAAgACEAGAApABIAAAB0AF4AXAABACYALwAhABEAGABEAAAAdAAvAD0AAQAmABEAIQB0AGEAXgA9AEMAAQABABEAJgBlAGEAdABLAHUAAQB0AGgAZgBLAFEAdQB0AHAAaABZAFsAdQBxAHAAdABbAF0AdQBuAHEAdABgAGQAdQB0AHUAbgBkAGcAdQB1AHMAcgBnAGkAdQBpAHMAdQA=";
const FL0 = "zczMvbgehb49H4U2AgAAADoyuAAAAAAAGQAbAAAAAAAAAP//ih0TO4od2ElPLImdbzDPiG8wQ7IrPD93KzzUw7xNgmu8TZDPdmJiJ3ZiYmd2YrDTMHeCazB3kM/AiD93wIjUw32Uz4h9lEOynZiJnWKnEztip9hJ7MQAAOzE//8DAAEAAAADAAUABAAAAAIAAwALAAIAAAADAAcABQAEAAEAAwALABUAAgADAAkABwAGAAEABAAXABUACwAMAAkAAwAIAAEABgAWABUAFwADABYADAAKAAEACAAXABgAFgAWAA4ADAANAAEACgAWABAADgAYAAEADQAWABIAEAANAA8AGAAUABIAFgARABgADwAWABgAFAATABgAEQAYABMAFADQ6vQAAAAAABQAEACKHRM7ih3YSVot+ZJaLRqobzVyf281oLtfRINwX0SQyuVXbWjlV6XSBm1taAZtpdKNgINwjYCQynyPcn98j6C7kpf5kpKXGqhipxM7YqfYSRIAAQAAAAEAEgATAAIABAAIAAgABAAGAAkABwADAAMABwAFABEADwALAAsADwANAAoADAAQABAADAAOAAgACgACAAMAAgAKAAsACQARABAAEQAJAAMACgAJABAACQAKAA==";
const FL1 = "zczMvbgehb49H4U2AgAAAMDc6AAAAAAAFAAYAAAAAAAAAP//ih0TO4od2EliJ2Kn4ivHkDsx7MQ7MbDTrzibfaxcl2x2YmInnXPZbu+Ht3mxk+zEsZOw04mdYqdipxM7YqfYSezEAADsxP//AwABAAAAAwAFAAQADwAGAAQAAQAEAAYAAAACAAMACgACAAAAAwAIAAUADwANAAYABAABAAMACgAQAAIAAwAJAAgAEwAOAA0ABgAHAAEAEgAQAAoAEQAJAAMADgABAAcAEQAQABIAEQALAAkADgATAAEAEgATABEAEQAMAAsADQAPABMAEQAPAAwADwARABMAOjK4AAAAAAAOAAgAih0TO4od2EliJ2KnOzHsxDsxsNPLNOiB7lZwbU5+R3Oxk+zEsZOw0wmZx5CJnWKnYqcTO2Kn2EkMAAEAAAABAAwADQAKAAsAAgAFAAcACgAHAAUABgACAAUACgAEAAgACQAIAAQAAwA=";
const FL2 = "zczMvbgehb49H4U2AgAAAJpfPwAAAAAAGQAbAAAAAAAAAP//ih0TO4od2Ek7MTqxOzHsxBM7AIATO7GTnVidWJ1YAICdWLGTnVg6sXZiYidObJ1YTmwAgE5ssZNObDqx2IkAgNiJsZOxkzqxsZPsxGKnEztip9hJ7MQAAOzE//8DAAEAAAAHAAoACwAGAAgACQANABEADgASABAADwABAAMABAAAAAIAAwAMAAIAAAALAAQABwASABMAEAAEAAUAAQAMABUAAgAGAAcABAARABMAEgAUAAEABQAXABUADAAEAAMABgAUABgAAQAWABUAFwADAAgABgATABgAFAAXABgAFgAWAAgAAwAWABgAEwAWAA0ACAATABEAFgAWABEADQDQ6vQAAAAAABQAEACKHRM7ih3YSTsxOrE7MezEEzsAgBM7sZOdWJ1YnVgAgJ1YsZOdWDqxTmydWE5sAIBObLGTTmw6sdiJAIDYibGTsZM6sbGT7MRipxM7YqfYSQAAEwABABMAAAASAAkAAwACAA0AEAARAAwADgAPAAsABgAKAAcABQAEABEAAwANAAwACwAOAAsABwAGAAcACAAFAAkADQADAAwABwALAAgADQAJAAgABwAMAAwADQAIAA==";
const FL3 = "zczMvbgehb49H4U2AgAAADqK2QAAAAAAGQAbAAAAAAAAAP//ih0TO4od2ElPLImdbzDPiG8wQ7IrPD93KzzUw7xNgmu8TZDPdmJiJ3ZiYmd2YrDTMHeCazB3kM/AiD93wIjUw32Uz4h9lEOynZiJnWKnEztip9hJ7MQAAOzE//8DAAEAAAADAAUABAAAAAIAAwALAAIAAAADAAcABQAEAAEAAwALABUAAgADAAkABwAGAAEABAAXABUACwAMAAkAAwAIAAEABgAWABUAFwADABYADAAKAAEACAAXABgAFgAWAA4ADAANAAEACgAWABAADgAYAAEADQAWABIAEAANAA8AGAAUABIAFgARABgADwAWABgAFAATABgAEQAYABMAFADQ6vQAAAAAABQAEACKHRM7ih3YSVot+ZJaLRqobzVyf281oLtfRINwX0SQyuVXbWjlV6XSBm1taAZtpdKNgINwjYCQynyPcn98j6C7kpf5kpKXGqhipxM7YqfYSRIAAQAAAAEAEgATAAIABAAIAAgABAAGAAkABwADAAMABwAFABEADwALAAsADwANAAoADAAQABAADAAOAAgACgACAAMAAgAKAAsACQARABAAEQAJAAMACgAJABAACQAKAA==";
const FL4 = "zczMvbgehb49H4U2AgAAAIpKagAAAAAAFAAYAAAAAAAAAP//ih0TO4od2EliJ2Kn4ivHkDsx7MQ7MbDTrzibfaxcl2x2YmInnXPZbu+Ht3mxk+zEsZOw04mdYqdipxM7YqfYSezEAADsxP//AwABAAAAAwAFAAQADwAGAAQAAQAEAAYAAAACAAMACgACAAAAAwAIAAUADwANAAYABAABAAMACgAQAAIAAwAJAAgAEwAOAA0ABgAHAAEAEgAQAAoAEQAJAAMADgABAAcAEQAQABIAEQALAAkADgATAAEAEgATABEAEQAMAAsADQAPABMAEQAPAAwADwARABMA0Or0AAAAAAAOAAgAih0TO4od2EliJ2KnOzHsxDsxsNPLNOiB7lZwbU5+R3Oxk+zEsZOw0wmZx5CJnWKnYqcTO2Kn2EkMAAEAAAABAAwADQAKAAsAAgAFAAcACgAHAAUABgACAAUACgAEAAgACQAIAAQAAwA=";
const FL5 = "zczMvbgehb49H4U2AgAAAGqKTwAAAAAAGQAbAAAAAAAAAP//ih0TO4od2Ek7MTqxOzHsxBM7AIATO7GTnVidWJ1YAICdWLGTnVg6sXZiYidObJ1YTmwAgE5ssZNObDqx2IkAgNiJsZOxkzqxsZPsxGKnEztip9hJ7MQAAOzE//8DAAEAAAAHAAoACwAGAAgACQANABEADgASABAADwABAAMABAAAAAIAAwAMAAIAAAALAAQABwASABMAEAAEAAUAAQAMABUAAgAGAAcABAARABMAEgAUAAEABQAXABUADAAEAAMABgAUABgAAQAWABUAFwADAAgABgATABgAFAAXABgAFgAWAAgAAwAWABgAEwAWAA0ACAATABEAFgAWABEADQDQ6vQAAAAAABQAEACKHRM7ih3YSTsxOrE7MezEEzsAgBM7sZOdWJ1YnVgAgJ1YsZOdWDqxTmydWE5sAIBObLGTTmw6sdiJAIDYibGTsZM6sbGT7MRipxM7YqfYSQAAEwABABMAAAASAAkAAwACAA0AEAARAAwADgAPAAsABgAKAAcABQAEABEAAwANAAwACwAOAAsABwAGAAcACAAFAAkADQADAAwABwALAAgADQAJAAgABwAMAAwADQAIAA==";
const FL6 = "zczMvbgehb49H4U2AgAAAIp62AAAAAAAGQAbAAAAAAAAAP//ih0TO4od2ElPLImdbzDPiG8wQ7IrPD93KzzUw7xNgmu8TZDPdmJiJ3ZiYmd2YrDTMHeCazB3kM/AiD93wIjUw32Uz4h9lEOynZiJnWKnEztip9hJ7MQAAOzE//8DAAEAAAADAAUABAAAAAIAAwALAAIAAAADAAcABQAEAAEAAwALABUAAgADAAkABwAGAAEABAAXABUACwAMAAkAAwAIAAEABgAWABUAFwADABYADAAKAAEACAAXABgAFgAWAA4ADAANAAEACgAWABAADgAYAAEADQAWABIAEAANAA8AGAAUABIAFgARABgADwAWABgAFAATABgAEQAYABMAFADQ6vQAAAAAABQAEACKHRM7ih3YSVot+ZJaLRqobzVyf281oLtfRINwX0SQyuVXbWjlV6XSBm1taAZtpdKNgINwjYCQynyPcn98j6C7kpf5kpKXGqhipxM7YqfYSRIAAQAAAAEAEgATAAIABAAIAAgABAAGAAkABwADAAMABwAFABEADwALAAsADwANAAoADAAQABAADAAOAAgACgACAAMAAgAKAAsACQARABAAEQAJAAMACgAJABAACQAKAA==";


const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const OVER = { over: true };
const SOLID = { solid: true };

const ground = (k: SiteKit, w: KitWall, s: number, o = 0.4) => { const p = w.at(s, 0, o); return k.groundAt(p[0], p[2]); };

const glass = (w: KitWall, s0: number, s1: number, y0: number, y1: number, o = 0.02, frame = '#2a2b2d', over = false) =>
  w.pane(s0, s1, y0, y1, o, { frame, shape: 'punched', over });

function glazing(k: SiteKit, w: KitWall, s0: number, s1: number, y0: number, y1: number, o: number, frame: Surf, pitch = 1.3, transom = 0, over = false) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), step = (s1 - s0) / n, f = hex(frame.c), opt = { over };
  const group = k.lod ? 3 : 2;
  for (let i = 0; i < n; i += group) glass(w, s0 + i * step, Math.min(s1, s0 + (i + group) * step), y0, y1, o, f, over);
  if (k.lod) return;
  const t = 0.035, d = o + 0.07;
  w.box(frame, s0, s1, y0, y0 + 0.1, o, d, opt);
  w.box(frame, s0, s1, y1 - 0.08, y1, o, d, opt);
  if (transom) w.box(frame, s0, s1, transom - t, transom + t, o, d - 0.01, opt);
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * step;
    w.box(frame, Math.max(s0, s - t), Math.min(s1, s + t), y0 + 0.1, y1 - 0.08, o, d, opt);
  }
}

function hung(k: SiteKit, w: KitWall, s: number, y0: number, W: number, H: number, trim: Surf, frame: Surf, o = 0, over = false) {
  const a = s - W / 2, b = s + W / 2, y1 = y0 + H, opt = { over };
  glass(w, a, b, y0, y1, o + 0.02, hex(frame.c), over);
  if (k.lod) return;
  const c = 0.1, d = o + 0.12, m = y0 + H / 2;
  w.box(trim, a - c, a, y0, y1, o, d, opt);
  w.box(trim, b, b + c, y0, y1, o, d, opt);
  w.box(trim, a - c - 0.02, b + c + 0.02, y1, y1 + 0.13, o, d + 0.02, opt);
  w.box(trim, a - c - 0.06, b + c + 0.06, y0 - 0.08, y0, o, d + 0.06, opt);
  w.box(frame, a, b, m - 0.03, m + 0.03, o + 0.02, o + 0.07, opt);
  if (k.close) {
    w.box(frame, a, b, y0, y0 + 0.06, o + 0.02, o + 0.06, opt);
    w.box(frame, a, b, y1 - 0.05, y1, o + 0.02, o + 0.07, opt);
    w.box(trim, a - c, b + c, y0 - 0.2, y0 - 0.08, o, o + 0.05, opt);
  }
}

function wallPack(k: SiteKit, w: KitWall, s: number, y: number, o = 0, over = false) {
  if (k.lod) return;
  const opt = { over };
  w.box(paint(0x3a3530, SURF.metal), s - 0.17, s + 0.17, y - 0.12, y + 0.14, o, o + 0.2, opt);
  w.box(paint(0xffe2b8, SURF.lamp), s - 0.13, s + 0.13, y - 0.15, y - 0.12, o + 0.04, o + 0.18, opt);
  w.face(paint(0xffe2b8, SURF.lamp), [s - 0.12, s + 0.12, y - 0.09, y + 0.02], o + 0.21, opt);
}

function downlight(k: SiteKit, w: KitWall, s: number, y: number, o: number) {
  if (k.lod) return;
  w.quad(paint(0xffe6c0, SURF.lamp), [[s - 0.12, y - 0.015, o - 0.12], [s + 0.12, y - 0.015, o - 0.12], [s + 0.12, y - 0.015, o + 0.12], [s - 0.12, y - 0.015, o + 0.12]], [0, -1, 0], OVER);
}

function joints(k: SiteKit, w: KitWall, s0: number, s1: number, y0: number, y1: number, pitch: number, o = 0.012, c: Surf = k.shade(w.finish, 0.72), over = false) {
  if (k.lod) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; w.face(c, [s - 0.018, s + 0.018, y0, y1], o, { over }); }
}

function rtu(k: SiteKit, x: number, z: number, along: KitWall | number = 0, W = 2.2, D = 1.3, H = 1.1) {
  if (k.lod === 1) {
    const y = k.roofAt(x, z);
    if (y) k.box(paint(0xb4b2aa, SURF.metal), x, z, y - 0.05, y + 0.3 + H, W, D, along);
    return;
  }
  P.rooftopUnit(k, x, z, { along, width: W, depth: D, h: H });
}

function letters(k: SiteKit, w: KitWall, text: string, s: number, y: number, W: number, H: number, o: number, fg: number, on: number, lit = true, font?: 'serif' | 'mono' | 'condensed' | 'script') {
  if (k.raw.col || k.lod > 1) return;
  const e = w.raw.e, lines = text.split(' / '), depth = Math.min(0.1, Math.max(0.04, (H / lines.length) * 0.08));
  k.raw.signs.push({
    text: lines[0], lines: lines.length > 1 ? lines : undefined, p: at(e, s, y + k.raw.model.base, o + 0.04 + depth), nx: e.nx, nz: e.nz,
    w: W, h: H, fg, bg: on, serif: font === 'serif', lit, font: font === 'serif' ? undefined : font, bare: { depth, layers: k.lod ? 0 : 3, markColor: 0xe9e6df, shadow: shade(on, 0.5) },
  });
}

function wide(k: SiteKit, w: KitWall, s: number, y0: number, W: number, H: number, n: number, frame: Surf, reveal: Surf, o = 0, over = false) {
  const a = s - W / 2, b = s + W / 2, y1 = y0 + H, opt = { over };
  glass(w, a, b, y0, y1, o + 0.02, hex(frame.c), over);
  if (k.lod) return;
  const c = 0.12, d = o + 0.16, t = 0.06;
  w.box(reveal, a - c, a, y0, y1, o, d, opt);
  w.box(reveal, b, b + c, y0, y1, o, d, opt);
  w.box(reveal, a - c, b + c, y1, y1 + c, o, d, opt);
  w.box(reveal, a - c - 0.05, b + c + 0.05, y0 - 0.1, y0, o, d + 0.06, opt);
  w.box(frame, a, b, y0, y0 + t, o + 0.02, o + 0.08, opt);
  w.box(frame, a, b, y1 - t, y1, o + 0.02, o + 0.08, opt);
  w.box(frame, a, a + t, y0 + t, y1 - t, o + 0.02, o + 0.08, opt);
  w.box(frame, b - t, b, y0 + t, y1 - t, o + 0.02, o + 0.08, opt);
  for (let i = 1; i < n; i++) { const q = a + (W * i) / n; w.box(frame, q - 0.04, q + 0.04, y0 + t, y1 - t, o + 0.02, o + 0.09, opt); }
}

function bench(k: SiteKit, w: KitWall, s: number, y: number, o = 0.3, c: Surf = paint(0x2b2b2c, SURF.metal), over = false) {
  if (k.lod) return;
  R.seat(w, [s, y, o + 0.3], { kind: 'slat', width: 1.6, face: [0, 1], surf: c, over });
}

function plane(w: KitWall, d = 0): KitWall {
  const e = w.raw.e, mv = (p: XZ): XZ => [p[0] + e.nx * d, p[1] + e.nz * d];
  return Object.assign(Object.create(Object.getPrototypeOf(w)) as KitWall, w, { raw: { ...w.raw, e: { ...e, a: mv(e.a), b: mv(e.b) } }, keep: [], storefronts: [] });
}
const deep = (k: SiteKit) => k.lod === 0 && k.fine;
const shell = (k: SiteKit) => k.lod === 0 && !k.close && !k.raw.col;
function open(k: SiteKit, w: KitWall, s0: number, s1: number, y0: number, y1: number, reach = 0.2) {
  if (!deep(k) || k.raw.col) return;
  const B = k.raw.model.base;
  carve(k.raw.m, w.raw.e, { s0, s1, y0: y0 + B, y1: y1 + B }, -0.7, reach);
}
function reveal(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, D: number, sill = true) {
  if (!deep(k)) return;
  const side = k.shade(c, 0.86), head = k.shade(c, 0.7);
  w.quad(side, [[s0, y0, 0], [s0, y0, -D], [s0, y1, -D], [s0, y1, 0]], [1, 0, 0], OVER);
  w.quad(side, [[s1, y0, 0], [s1, y0, -D], [s1, y1, -D], [s1, y1, 0]], [-1, 0, 0], OVER);
  w.quad(head, [[s0, y1, 0], [s1, y1, 0], [s1, y1, -D], [s0, y1, -D]], [0, -1, 0], OVER);
  if (sill) w.quad(c, [[s0, y0, 0], [s1, y0, 0], [s1, y0, -D], [s0, y0, -D]], [0, 1, 0], OVER);
}
function sunkDoor(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, D: number, opts: DoorOpts) {
  const d = deep(k) ? D : 0;
  open(k, w, s0, s1, y0, y1);
  reveal(k, w, c, s0, s1, y0, y1, d + 0.02);
  const fit = craftDoor(w, { s0, s1, y0, y1 }, { kind: 'storefront', inside: true, handle: 'pull', over: true, solid: false, ...opts, o: -d });
  return fit ? fit.glass + (deep(k) ? 0 : 0.06) : 0.02;
}
function sunkWin(k: SiteKit, w: KitWall, c: number, y0: number, W: number, H: number, opts: CW.WindowOpts = {}) {
  const D = opts.depth ?? 0.16;
  CW.window(w, CW.centred(c, y0, W, H), { frame: 0x262524, depth: D, sill: false, over: true, ...opts });
  return deep(k) ? -D : 0.035;
}

type Pt = [number, number];
const oval = (x: number, y: number, rx: number, ry = rx, n = 20): Pt[] => Array.from({ length: n }, (_, i): Pt => [x + rx * Math.cos((i / n) * 2 * Math.PI), y + ry * Math.sin((i / n) * 2 * Math.PI)]);
function blob(p: Pt[], n = 3): Pt[] {
  const out: Pt[] = [], L = p.length;
  for (let i = 0; i < L; i++) {
    const [a, b, c, d] = [p[(i + L - 1) % L], p[i], p[(i + 1) % L], p[(i + 2) % L]];
    for (let j = 0; j < n; j++) {
      const t = j / n, f = (i2: number) => 0.5 * (2 * b[i2] + (c[i2] - a[i2]) * t + (2 * a[i2] - 5 * b[i2] + 4 * c[i2] - d[i2]) * t * t + (3 * b[i2] - a[i2] - 3 * c[i2] + d[i2]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
const put = (p: Pt[], x: number, y: number, s: number, sy = s): Pt[] => p.map(([a, b]): Pt => [x + a * s, y + b * sy]);
const rect = (x0: number, x1: number, y0: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function art(k: SiteKit, w: KitWall, o: number, lit = false) {
  let i = 0;
  const step = deep(k) ? 0.004 : 0.012;
  const next = () => o + step * i++;
  return {
    fill: (p: Pt[], color: number, holes?: Pt[][]) => { Signs.shape(w, p, { color, o: next(), lit, over: true, holes }); },
    text: (t: Signs.Text, x: number, y: number, opts: Signs.LetterOpts) => { Signs.lettering(w, t, x, y, { style: 'flat', o: next(), lit, over: true, ...opts }); },
    get o() { return o + step * i; },
  };
}

function service(k: SiteKit, w: KitWall, s: number, g: number, n: number, top: number) {
  if (k.lod) return;
  const st = paint(0xa4a7a8), dk = paint(0x8c8f90), W = n * 0.3, a = s - W / 2;
  w.box(dk, a - 0.03, a + W + 0.03, g + 1.05, g + 1.2, 0, 0.1);
  for (let i = 0; i < n; i++) {
    const c = a + 0.15 + i * 0.3;
    w.box(st, c - 0.12, c + 0.12, g + 1.2, g + 1.62, 0, 0.09);
    w.face(paint(0x7d878b), oval(c, g + 1.43, 0.085, 0.085, 12), 0.18, { depth: 0.09 });
    if (k.close) w.box(dk, c - 0.015, c + 0.015, g - 0.1, g + 1.05, 0.02, 0.05, { under: false });
  }
  const r = a + W + 0.22;
  w.box(st, r - 0.13, r + 0.13, g + 1.0, g + 1.6, 0, 0.13);
  w.box(dk, a + W, r - 0.13, g + 1.1, g + 1.15, 0.03, 0.08);
  w.box(st, r - 0.025, r + 0.025, g + 1.6, top, 0.03, 0.08);
  w.box(dk, r - 0.06, r + 0.06, top, top + 0.12, 0, 0.14);
  if (k.close) for (let y = g + 2.6; y < top - 0.2; y += 1.2) w.box(dk, r - 0.04, r + 0.04, y, y + 0.03, 0, 0.09);
}

function strip(k: SiteKit, w: KitWall, s0 = 0, s1 = w.length, y0 = -1, y1 = w.crown - 0.05, wide = 0.8) {
  const m = k.raw.m;
  if (k.raw.col || !m?.f || k.lod > 1) return;
  const { f, idx } = m, e = w.raw.e, B = k.raw.model.base;
  const cx = e.a[0] + e.tx * e.len / 2, cz = e.a[1] + e.tz * e.len / 2, R2 = e.len / 2 + 2;
  for (let t = 0; t < m.ni; t += 3) {
    const a = idx[t] * 10;
    if (Math.abs(f[a] - cx) > R2 || Math.abs(f[a + 2] - cz) > R2) continue;
    let lo = 1e9, hi = -1e9, out = -1e9, ok = true;
    for (let j = 0; j < 3 && ok; j++) {
      const i = idx[t + j] * 10, dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[i + 1] - B;
      ok = o > -0.03 && o < 1.2 && s > s0 - 0.01 && s < s1 + 0.01 && y > y0 && y < y1;
      lo = Math.min(lo, s); hi = Math.max(hi, s); out = Math.max(out, o);
    }
    if (ok && out > 0.015 && hi - lo < wide) idx[t + 1] = idx[t + 2] = idx[t];
  }
}

function fade(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, lo: number, hi: number, o = 0.008) {
  if (k.lod || k.raw.col || s1 - s0 < 0.02) return;
  const m = k.raw.m, n0 = m.nv, mid = (y0 + y1) / 2 + k.raw.model.base;
  if (!w.quad(c, [[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], [0, 0, 1], OVER)) return;
  for (let i = n0; i < m.nv; i++) {
    const t = m.f[i * 10 + 1] < mid ? lo : hi;
    m.c[i * 4] = (t >> 16) & 255; m.c[i * 4 + 1] = (t >> 8) & 255; m.c[i * 4 + 2] = t & 255;
  }
}
function grime(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y: number, H = 0.7, gaps: [number, number][] = [], o = 0.008, dark = 0.8) {
  let u = s0;
  for (const [a, b] of [...gaps, [s1, s1]]) {
    fade(k, w, c, u, Math.min(a, s1), y - 0.4, y, shade(c.c, dark), shade(c.c, dark), o);
    fade(k, w, c, u, Math.min(a, s1), y, y + H, shade(c.c, dark), c.c, o);
    u = Math.max(u, b);
  }
}

const hash1 = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function wear(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, seed: number, count = 5) {
  if (k.lod) return;
  for (let i = 0; i < count; i++) {
    const r = (j: number) => hash1(seed * 31 + i * 7 + j);
    const W = 1.6 + r(1) * 3.2, H = 0.8 + r(2) * 1.8;
    if (s1 - s0 < W + 0.4 || y1 - y0 < H + 0.2) continue;
    const a = s0 + 0.2 + r(3) * (s1 - s0 - W - 0.4), y = y0 + r(4) * (y1 - y0 - H);
    const t = r(5) < 0.5 ? shade(c.c, 0.95) : shade(c.c, 1.04);
    w.face(paint(t, c.s), [a, a + W, y, y + H], 0.006, OVER);
    if (r(6) < 0.6) w.face(paint(t, c.s), [a + W * 0.3, a + W * 0.8, y + H, Math.min(y1, y + H + 0.5)], 0.006, OVER);
  }
  for (let i = 0; i < count; i++) {
    const r = (j: number) => hash1(seed * 17 + i * 11 + j + 50);
    const u = s0 + 0.5 + r(1) * (s1 - s0 - 3), W = 1.2 + r(2) * 1.6, H = 0.8 + r(3) * 1.4;
    fade(k, w, c, u, u + W, Math.max(y0, y1 - H), y1, c.c, shade(c.c, 0.92), 0.011);
  }
}
function infilled(k: SiteKit, w: KitWall, c: Surf, s: number, y0: number, W: number, H: number, lintel: Surf) {
  if (k.lod) return;
  w.box(k.shade(c, 0.93), s - W / 2, s + W / 2, y0, y0 + H, 0, 0.02, { over: true, under: false });
  w.box(lintel, s - W / 2 - 0.1, s + W / 2 + 0.1, y0 + H, y0 + H + 0.18, 0, 0.04, OVER);
  w.box(lintel, s - W / 2 - 0.06, s + W / 2 + 0.06, y0 - 0.08, y0, 0, 0.06, OVER);
}

function lathe(k: SiteKit, w: KitWall, s: number, o: number, prof: [number, number][], c: number, sides = 16, glow = false) {
  if (k.raw.col) return;
  const m = k.raw.m, e = w.raw.e, p = w.at(s, 0, o), B = k.raw.model.base, n0 = m.nv;
  m.paint({ c, s: glow ? SURF.lamp : SURF.plain }, glow ? SIGN_GLOW : 0, 0);
  prof.forEach(([r, y], j) => {
    const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * 2 * Math.PI, u = Math.cos(t), v = Math.sin(t), nx = e.tx * u + e.nx * v, nz = e.tz * u + e.nz * v;
      m.v(p[0] + nx * r, y + B, p[2] + nz * r, (nx * dy) / l, -dr / l, (nz * dy) / l, t * r, y);
    }
  });
  const flip = e.tx * e.nz - e.tz * e.nx > 0;
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < sides; i++) {
    const a = n0 + j * (sides + 1) + i, b = a + sides + 1;
    if (flip) m.q(a, b, b + 1, a + 1); else m.q(a, a + 1, b + 1, b);
  }
}

const baked = new Map<string, DataView>();
function bytesOf(src: string): DataView {
  let v = baked.get(src);
  if (!v) {
    const bin = atob(src), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    baked.set(src, (v = new DataView(u.buffer)));
  }
  return v;
}
function pen(k: SiteKit, w: KitWall, glow = false) {
  const m = k.raw.m, e = w.raw.e, B = k.raw.model.base, flip = -e.tz * e.nx + e.tx * e.nz < 0;
  m.paint({ c: 0xffffff, s: glow ? SURF.lamp : SURF.plain }, glow ? SIGN_GLOW : 0, 0);
  return {
    m,
    v: (s: number, y: number, o: number, r: number, g: number, b: number, ns = 0, ny = 0, no = 1) => {
      const i = m.v(e.a[0] + e.tx * s + e.nx * o, y + B, e.a[1] + e.tz * s + e.nz * o, e.tx * ns + e.nx * no, ny, e.tz * ns + e.nz * no, s, y);
      m.c[i * 4] = r; m.c[i * 4 + 1] = g; m.c[i * 4 + 2] = b;
      return i;
    },
    t: (a: number, b: number, c: number) => { if (flip) m.tri(a, c, b); else m.tri(a, b, c); },
  };
}
function picture(k: SiteKit, w: KitWall, src: string, s0: number, s1: number, y0: number, y1: number, o: number, glow = false) {
  if (k.raw.col) return;
  const d = bytesOf(src), nv = d.getUint32(0, true), nt = d.getUint32(4, true), p = pen(k, w, glow), n0 = p.m.nv;
  const C = 8 + nv * 4, I = C + nv * 3 + ((nv * 3) & 1), sx = (s1 - s0) / 65535, sy = (y1 - y0) / 65535;
  for (let i = 0; i < nv; i++) p.v(s0 + d.getUint16(8 + i * 4, true) * sx, y0 + d.getUint16(10 + i * 4, true) * sy, o, d.getUint8(C + i * 3), d.getUint8(C + i * 3 + 1), d.getUint8(C + i * 3 + 2));
  for (let i = 0; i < nt * 6; i += 6) p.t(n0 + d.getUint16(I + i, true), n0 + d.getUint16(I + i + 2, true), n0 + d.getUint16(I + i + 4, true));
}
function emblem(k: SiteKit, w: KitWall, src: string, s: number, y: number, o: number, glow = false, sx = 1, sy = sx, tint?: number) {
  if (k.raw.col) return;
  const d = bytesOf(src), x0 = d.getFloat32(0, true), y0 = d.getFloat32(4, true), q = d.getFloat32(8, true), parts = d.getUint32(12, true), p = pen(k, w, glow);
  let at0 = 16;
  for (let j = 0; j < parts; j++) {
    const c = tint ?? d.getUint32(at0, true), z = d.getFloat32(at0 + 4, true), nv = d.getUint16(at0 + 8, true), nt = d.getUint16(at0 + 10, true), n0 = p.m.nv;
    at0 += 12;
    for (let i = 0; i < nv; i++, at0 += 4) p.v(s + (x0 + d.getUint16(at0, true) * q) * sx, y + (y0 + d.getUint16(at0 + 2, true) * q) * sy, o + z, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    for (let i = 0; i < nt; i++, at0 += 6) p.t(n0 + d.getUint16(at0, true), n0 + d.getUint16(at0 + 2, true), n0 + d.getUint16(at0 + 4, true));
  }
}
function returns(k: SiteKit, w: KitWall, rings: number[][], s: number, y: number, o0: number, o1: number, c: number) {
  if (k.raw.col) return;
  const p = pen(k, w), r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  for (const R0 of rings) for (let i = 0; i < R0.length; i += 2) {
    const j = (i + 2) % R0.length, ax = R0[i] + s, ay = R0[i + 1] + y, bx = R0[j] + s, by = R0[j + 1] + y, l = Math.hypot(bx - ax, by - ay);
    if (l < 1e-5) continue;
    const ns = (by - ay) / l, ny = (ax - bx) / l;
    const A = p.v(ax, ay, o0, r, g, b, ns, ny, 0), Bv = p.v(bx, by, o0, r, g, b, ns, ny, 0), C = p.v(bx, by, o1, r, g, b, ns, ny, 0), D = p.v(ax, ay, o1, r, g, b, ns, ny, 0);
    p.t(A, Bv, C); p.t(A, C, D);
  }
}

function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => hash1(p * 57.3 + q * 113.9 + seed * 7.1);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function sheet(k: SiteKit, w: KitWall, c: Surf, gr = 0) {
  const m = k.raw.m, e = w.raw.e, B = k.raw.model.base, flip = -e.tz * e.nx + e.tx * e.nz < 0;
  m.paint(c, 0, gr);
  return {
    m,
    v: (s: number, y: number, o: number, col: number, ns = 0, ny = 0, no = 1, u = s, t = y) => {
      m.col = col;
      const l = Math.hypot(ns, ny, no) || 1;
      return m.v(e.a[0] + e.tx * s + e.nx * o, y + B, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) / l, ny / l, (e.tz * ns + e.nz * no) / l, u, t);
    },
    q: (a: number, b: number, c2: number, d: number) => { if (flip) m.q(a, d, c2, b); else m.q(a, b, c2, d); },
    t: (a: number, b: number, c2: number) => { if (flip) m.tri(a, c2, b); else m.tri(a, b, c2); },
  };
}

type Hole = [number, number, number, number];
function aged(k: SiteKit, w: KitWall, c: Surf, a: number, b: number, y0: number, y1: number, holes: Hole[], tone: (s: number, y: number) => number, cell = 0.5, o = 0) {
  if (k.raw.col) return;
  if (!deep(k)) { w.face(c, [a, b, y0, y1], o, OVER); return; }
  const cut = (p: number, q: number, more: number[]) => {
    const n = Math.max(1, Math.round((q - p) / cell)), xs = more.filter((x) => x > p + 0.02 && x < q - 0.02);
    const all = [p, q, ...xs];
    for (let i = 1; i < n; i++) { const x = p + ((q - p) * i) / n; if (!xs.some((h) => Math.abs(h - x) < cell * 0.4)) all.push(x); }
    return all.sort((m, n2) => m - n2).filter((x, i, l) => !i || x - l[i - 1] > 0.01);
  };
  const hs = holes.filter((h) => h[1] > a && h[0] < b && h[3] > y0 && h[2] < y1);
  const xs = cut(a, b, hs.flatMap((h) => [h[0], h[1]])), ys = cut(y0, y1, hs.flatMap((h) => [h[2], h[3]]));
  const g = sheet(k, w, c), id: number[] = [];
  for (const y of ys) for (const x of xs) id.push(tone(x, y));
  const W = xs.length;
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < W - 1; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    if (hs.some((h) => x > h[0] && x < h[1] && y > h[2] && y < h[3])) continue;
    const n = j * W + i;
    g.q(g.v(xs[i + 1], ys[j + 1], o, id[n + W + 1]), g.v(xs[i], ys[j + 1], o, id[n + W]), g.v(xs[i], ys[j], o, id[n]), g.v(xs[i + 1], ys[j], o, id[n + 1]));
  }
}

function span(w: KitWall, a: XZ, b: XZ): KitWall {
  const e = w.raw.e, len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
  const sg = e.tx * e.nz - e.tz * e.nx > 0 ? 1 : -1;
  return Object.assign(Object.create(Object.getPrototypeOf(w)) as KitWall, w, { length: len, raw: { ...w.raw, e: { ...e, a, b, len, tx, tz, nx: -tz * sg, nz: tx * sg } }, keep: [], storefronts: [], doors: [], runs: [{ s0: 0, s1: len, y0: 0, ground: 0, clear: 20, street: false }] });
}
