import { layFacade } from '../build.ts';
import { MeshBuf as Buf } from '../mesh.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const quad = (m: MeshBuf, p: P3[], n: P3) => m.faceTo(p, n[0], n[1], n[2]);
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => quad(m, [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], [0, up, 0]);
const side = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => quad(m, [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], [e.tx * k, 0, e.tz * k]);
const face = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;

interface Opening { s0: number; s1: number; y0: number; y1: number; o: number; win: Win }
const seen = new WeakMap<Wall, Opening[]>();
function openings(model: Model, mi: number, w: Wall): Opening[] {
  const hit = seen.get(w);
  if (hit) return hit;
  const d = model.detail![mi], e = w.e, wins: (Win | undefined)[] = [undefined], out: Opening[] = [];
  const id = (x: Win | undefined) => (x && x.mode !== MODE.none ? wins.push(x) - 1 : 0);
  const was = [...d.ids], panels = (w.fit?.panels ?? []).map((p) => [p, p.id] as const);
  for (const [st] of was) d.ids.set(st, [id(st.win), id(st.ground?.win), id(st.top?.win)]);
  for (const [p] of panels) p.id = id(p.win);
  const skin = new Buf(512), hang = new Buf(256);
  try { layFacade(model, mi, w, skin, hang, new Buf(64), { id: () => 0 }); }
  finally { for (const [st, ids] of was) d.ids.set(st, ids); for (const [p, i] of panels) p.id = i; }
  for (const b of [skin, hang]) for (let i = 0; i + 3 < b.nv; i++) {
    const f = b.f, A = i * 10, C = A + 20, win = wins[f[A + 9]], bw = f[A + 8];
    if (!win || bw < 0.2 || f[C + 9] !== f[A + 9] || f[A + 3] * e.nx + f[A + 5] * e.nz < 0.95) continue;
    i += 3;
    if (win.mode !== MODE.punched || win.floorH < 0.3) continue;
    const sa = along(e, f[A], f[A + 2]), sc = along(e, f[C], f[C + 2]), o = outOf(e, f[A], f[A + 2]);
    const lo = Math.min(f[A + 1], f[C + 1]), hi = Math.max(f[A + 1], f[C + 1]), u0 = Math.min(f[A + 6], f[C + 6]), u1 = Math.max(f[A + 6], f[C + 6]);
    const s0 = Math.min(sa, sc), base = f[A + 1] - f[A + 7], half = Math.min(win.w, bw) / 2, fh = win.floorH;
    for (let c = Math.floor(u0 / bw + 1e-3); c * bw < u1 - 1e-3; c++) {
      const mid = s0 + (c + 0.5) * bw - u0;
      if (mid < s0 || mid > Math.max(sa, sc)) continue;
      for (let r = Math.floor(Math.min(f[A + 7], f[C + 7]) / fh + 1e-3); base + r * fh < hi - 1e-3; r++) {
        const y0 = base + r * fh + win.sill, y1 = y0 + win.h;
        if (y0 < lo - 0.05 || y1 > hi + 0.05) continue;
        if (!out.some((q) => Math.abs(q.s0 - (mid - half)) < 0.05 && Math.abs(q.y0 - y0) < 0.05)) out.push({ s0: mid - half, s1: mid + half, y0, y1, o, win });
      }
    }
  }
  seen.set(w, out);
  return out;
}

function glaze(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, like: Win, cols = 1, rows = 2, frame = like.frame) {
  const w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const id = k.kit.id(`city|${w}|${h}|${frame}|${cols}|${rows}|${like.room}|${like.lit}`, { ...like, mode: MODE.punched, floorH: h, w, h, sill: 0, cols, rows, group: 1, trimBits: 0, trim: frame, frame, frameW: 0.06, band: 0, lift: 0, uneven: 0, barred: true, slab: undefined, splay: 0, recess: 0.05 });
  k.m.paint(paint(frame), id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function eaves(k: MassSite, surf: Surf, h = 0.2, gutter = true) {
  const m = k.m;
  for (const v of k.detail.roof.eaves) {
    if (v.inner) continue;
    const [, , b, a] = v.q, len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.5) continue;
    let f = edgeAB([a[0], a[2]], [b[0], b[2]]), ya = a[1], yb = b[1];
    if (outOf(f, v.q[0][0], v.q[0][2]) > 0) { f = edgeAB([b[0], b[2]], [a[0], a[2]]); [ya, yb] = [yb, ya]; }
    m.paint(surf);
    const drop = v.rake ? h : h + (gutter ? 0.02 : 0), o = v.rake || !gutter ? 0.02 : 0.1;
    m.wall(f, 0, len, ya - drop, ya + 0.01, 0, 0, o, yb + 0.01, yb - drop);
    if (k.lod === 0 && !v.rake && gutter) { flat(m, f, 0, len, ya - drop, -0.02, o, -1); m.paint(paint(shade(surf.c, 0.6))); flat(m, f, 0, len, ya - 0.01, -0.02, o); }
  }
}


type Plan = Detail['roof'];
type UV = [number, number];
type Slope = (u: number, v: number) => P3;
const F = (f: Slope, pts: UV[]) => pts.map(([u, v]) => f(u, v));
const slope = (y: number, h: (u: number, v: number) => number): Slope => (u, v) => { const [x, z] = G(u, v); return [x, y + h(u, v), z]; };
const eave = (f: Slope, rake: boolean, ...pts: UV[]) => ({ q: F(f, pts), rake });

function infill(y: number, a: UV, b: UV, top: P3[]): Plan['walls'][number] {
  const A = G(...a), B = G(...b);
  const pts: P3[] = [[A[0], y, A[1]], [B[0], y, B[1]], ...[...top].reverse()];
  return { e: edgeAB(A, B), pts: pts.filter((p, i) => i < 2 || p[1] > y + 0.01) };
}

function setRoof(d: Detail, plan: Pick<Plan, 'faces' | 'walls' | 'eaves' | 'ridges'>, rise: number, h: (u: number, v: number) => number) {
  const y = d.roof.eave, [ox, oz] = G(0, 0);
  const heightAt = (x: number, z: number) => { const dx = x - ox, dz = z - oz; return y + Math.max(0, h(dx * CA + dz * SA, dx * SA - dz * CA)); };
  d.roof = { ...d.roof, ...plan, shape: 'gabled', variant: undefined, lopsided: undefined, withGable: undefined, flat: [], top: y + rise, heightAt };
  d.gables = undefined;
}

interface Bay { a: UV; b: UV; d: number; lift: number; fall: number }

const SIDING = paint(0x9a9284, SURF.siding), WOOD = paint(0xa39b8c), WOOD2 = paint(0x9b9385), GAP = paint(0x6e685e), DECK = paint(0x8f8b84, SURF.concrete), TRIMC = paint(0xc4beb2);
const SIGN_BG = 0x1f2a26, SIGN_FG = 0xf4efe2;

function run(e: Edge, s0: number, o0: number, s1: number, o1: number, inside: UV) {
  const a = pt2(e, s0, o0), b = pt2(e, s1, o1), f = edgeAB(a, b), [x, z] = pt2(e, inside[0], inside[1]);
  return outOf(f, x, z) > 0 ? edgeAB(b, a) : f;
}

function railing(k: MassSite, f: Edge, y: number, h = 1.0) {
  const m = k.m.paint(WOOD), L = f.len;
  if (k.lod) {
    face(m, f, 0, L, y + h - 0.1, y + h, 0);
    if (L < 2) return;
    face(m, f, 0, L, y + 0.08, y + 0.16, 0);
    for (let t = 0.25; t < L - 0.1; t += 0.6) face(m, f, t, t + 0.16, y + 0.16, y + h - 0.1, 0);
    return;
  }
  m.ebox(f, 0, L, y + h - 0.06, y + h, -0.07, 0.05);
  m.ebox(f, 0, L, y + 0.1, y + 0.17, -0.04, 0.03);
  const n = Math.max(1, Math.round(L / 0.24));
  for (let i = 0; i < n; i++) {
    const c = ((i + 0.5) * L) / n;
    if (k.fine) m.ebox(f, c - 0.05, c + 0.05, y + 0.17, y + h - 0.06, -0.02, 0.02, 3);
    else face(m, f, c - 0.05, c + 0.05, y + 0.17, y + h - 0.06, 0);
  }
}

function fence(k: MassSite, f: Edge, y0: number, y1: number) {
  const m = k.m, L = f.len;
  if (k.lod) { face(m.paint(WOOD), f, 0, L, y0, y1, 0); return; }
  m.paint(GAP).ebox(f, 0, L, y0, y1 - 0.04, -0.05, -0.02, 1);
  const n = Math.max(1, Math.round(L / 0.16)), p = L / n;
  for (let i = 0; i < n; i++) {
    m.paint(i % 3 === 1 ? WOOD2 : WOOD);
    const a = i * p + 0.006, b = (i + 1) * p - 0.006;
    face(m, f, a, b, y0 + 0.3, y1 - 0.04, 0);
    quad(m, [at(f, a, y0 + 0.5, -0.07), at(f, b, y0 + 0.5, -0.07), at(f, b, y1 - 0.04, -0.07), at(f, a, y1 - 0.04, -0.07)], [-f.nx, 0, -f.nz]);
  }
  m.paint(WOOD).ebox(f, -0.02, L + 0.02, y1 - 0.05, y1, -0.1, 0.03);
}

function bay(k: MassSite, w: Wall, s0: number, s1: number, { d, lift, fall }: Bay) {
  const m = k.m, e = w.e, st = w.style, y0 = k.mass.y0, fh = st.floorH, win = { ...st.win, mode: MODE.punched };
  const openL = s0 > 0.3, openR = s1 < e.len - 0.3, mid = (s0 + s1) / 2, hw = Math.min(0.9, (s1 - s0) / 2 - 0.3);
  const inside: UV = [mid, d / 2], lip = d + 0.3, edge = k.detail.roof.eave + lift + 0.03 - fall * lip, ceil = edge - 0.22;
  const runs = (i: number) => [run(e, s0 + i, d - i, s1 - i, d - i, inside), ...(openL ? [run(e, s0 + i, 0, s0 + i, d - i, inside)] : []), ...(openR ? [run(e, s1 - i, 0, s1 - i, d - i, inside)] : [])];
  if (k.lod === 2) {
    m.paint(WOOD);
    for (let f = 1; f < 3; f++) { const y = y0 + f * fh; face(m, e, s0, s1, y - 0.2, y + 0.9, d - 0.05); }
    face(m.paint(TRIMC), e, s0, s1, ceil, ceil + 0.3, d);
    return;
  }
  if (k.lod === 0) face(m.paint(SIDING), e, s0, s1, y0, k.top, 0.03);
  for (let f = 0; f < 3; f++) {
    const y = y0 + f * fh + (f ? 0 : 0.12);
    glaze(k, e, mid - hw, mid + hw, y + 0.05, y + 2.1, 0.05, win, 2, 1, 0xd6d3cb);
    if (!f) continue;
    if (k.lod) { m.paint(WOOD); face(m, e, s0, s1, y - 0.22, y, d); flat(m, e, s0, s1, y, 0, d); flat(m, e, s0, s1, y - 0.22, 0, d, -1); }
    else { m.paint(DECK).ebox(e, s0, s1, y - 0.2, y, 0, d - 0.04); m.paint(WOOD).ebox(e, s0, s1, y - 0.24, y + 0.02, d - 0.06, d + 0.01); }
    m.paint(WOOD);
    if (openL) side(m, e, s0 - 0.01, y - 0.24, y + 0.02, 0, d, -1);
    if (openR) side(m, e, s1 + 0.01, y - 0.24, y + 0.02, 0, d, 1);
    for (const r of runs(0.07)) railing(k, r, y);
  }
  if (!k.lod) m.paint(DECK).ebox(e, s0, s1, y0 - 0.8, y0 + 0.12, 0, d - 0.05, 1);
  for (const r of runs(0.02)) fence(k, r, y0 - 0.6, y0 + 1.75);
  for (const [on, s] of [[openL, s0], [openR, s1 - 0.15]] as [boolean, number][]) {
    if (!on) continue;
    m.paint(TRIMC);
    if (k.lod) face(m, e, s, s + 0.15, y0 + 1.75, ceil, d);
    else m.ebox(e, s, s + 0.15, y0 - 0.3, ceil, d - 0.15, d + 0.02, 3);
  }
  const l = s0 - (openL ? 0.2 : 0), r = s1 + (openR ? 0.2 : 0), back = edge + fall * (lip + 0.5);
  m.paint(k.detail.style.roof);
  quad(m, [at(e, l, edge, lip), at(e, r, edge, lip), at(e, r, back, -0.5), at(e, l, back, -0.5)], [0, 1, 0]);
  m.paint(TRIMC);
  face(m, e, l, r, ceil, edge, lip);
  flat(m, e, l, r, ceil, 0, lip, -1);
  for (const [on, t, dir] of [[openL, l, -1], [openR, r, 1]] as [boolean, number, number][]) if (on) quad(m, [at(e, t, ceil, 0), at(e, t, ceil, lip), at(e, t, edge, lip), at(e, t, edge + fall * lip, 0)], [e.tx * dir, 0, e.tz * dir]);
  if (!k.lod) m.ebox(e, s0, s1, ceil - 0.14, ceil, d - 0.14, d, 2);
}

function locate(ws: Wall[], { a, b }: Bay) {
  const A = G(...a), B = G(...b), x = (A[0] + B[0]) / 2, z = (A[1] + B[1]) / 2;
  const w = ws.find((w) => Math.abs(outOf(w.e, x, z)) < 0.3 && along(w.e, x, z) > 0 && along(w.e, x, z) < w.e.len);
  if (!w) return null;
  const p = along(w.e, ...A), q = along(w.e, ...B);
  return { w, p: Math.max(0, Math.min(p, q)), q: Math.min(w.e.len, Math.max(p, q)) };
}

function entry(k: MassSite, o: Door) {
  const m = k.m, e = o.wall.e, head = o.ground + o.rise + o.h;
  const pier = e.len < 3.2, half = pier ? e.len / 2 - 0.15 : 1.5, c = pier ? e.len / 2 : o.s, a = c - half, b = c + half;
  const y = head + 0.35, t = y + 0.2, depth = 1.25;
  const sh = 0.8, sy = t + 0.75 + sh / 2, hw = Math.min(1.05, half - 0.1);
  m.paint(TRIMC);
  if (k.lod) { face(m, e, a, b, y, t, depth); flat(m, e, a, b, y, 0, depth, -1); flat(m, e, a, b, t, 0, depth); }
  else {
    m.ebox(e, a, b, y, t, 0, depth);
    m.paint(paint(0x6d6a64, SURF.membrane)); flat(m, e, a + 0.06, b - 0.06, t + 0.01, 0, depth - 0.06);
    m.paint(paint(0x2e3032, SURF.metal));
    for (const s of [a + 0.15, b - 0.15]) m.beam(at(e, s, t, depth - 0.15), at(e, s, t + 0.65, 0.02), 0.04);
  }
  yard(k, e, c);
  if (k.lod) { face(m.paint(paint(SIGN_BG)), e, c - hw, c + hw, sy - sh / 2, sy + sh / 2, 0.06); return; }
  m.paint(TRIMC).relief(e, c - hw - 0.05, c + hw + 0.05, sy - sh / 2 - 0.05, sy + sh / 2 + 0.05, 0.05);
  m.paint(paint(SIGN_BG)).relief(e, c - hw, c + hw, sy - sh / 2, sy + sh / 2, 0.07);
  k.signs.push({ text: 'The Courtyard on Randolph', lines: ['The Courtyard', 'on Randolph'], p: at(e, c, sy, 0.085), nx: e.nx, nz: e.nz, w: 2 * hw, h: sh, fg: SIGN_FG, bg: SIGN_BG, serif: false, lit: true });
}

const CA = Math.cos(0.008), SA = Math.sin(0.008);
const G = (u: number, v: number): XZ => [-1581.2 + u * CA + v * SA, -0.5 + u * SA - v * CA];
const WID = 12.2, EDGE = 14.2, UR = 7.1, RISE = 1.2, K = RISE / UR, S0 = 2.2, N0 = 27.8, XW = 4.65, VN = 30.05;

const BAYS: Bay[] = [[5.4, 8.8], [10.6, 14.2], [16.7, 21.3]].map(([a, b]): Bay => ({ a: [WID, a], b: [WID, b], d: 1.8, lift: K * (EDGE - WID), fall: K }));
const UNITS: XZ[] = [8.5, 16, 25].map((v) => G(UR + 1.2, v)), AXIS: XZ = [SA, -CA];
const PIERS: [number, number, number][] = [[14.2, 16.7, 14.2], [21.3, 24.4, 13.8]];

function reroof(d: Detail) {
  const y = d.roof.eave, ov = 0.45, n = 0.3;
  const W = slope(y, (u) => K * u), E = slope(y, (u) => K * (EDGE - u));
  const faces = [
    F(W, [[0, 0], [XW, 0], [XW, VN], [0, VN]]),
    F(W, [[XW, S0], [UR, S0], [UR, N0], [XW, N0]]),
    F(E, [[UR, S0], [WID, S0], [WID, N0], [UR, N0]]),
  ];
  const under = (f: Slope, a: UV, b: UV) => infill(y, a, b, F(f, [a, b]));
  const walls = [
    infill(y, [0, 0], [XW, 0], [W(XW, 0)]),
    under(W, [XW, 0], [XW, S0]),
    infill(y, [XW, S0], [WID, S0], [W(XW, S0), W(UR, S0), E(WID, S0)]),
    under(E, [WID, S0], [WID, N0]),
    infill(y, [WID, N0], [XW, N0], [E(WID, N0), W(UR, N0), W(XW, N0)]),
    under(W, [XW, N0], [XW, VN]),
    infill(y, [XW, VN], [0, VN], [W(XW, VN)]),
  ];
  const eaves: Plan['eaves'] = [
    eave(W, true, [0, 0], [XW, 0], [XW + n, -ov], [-ov, -ov]),
    eave(W, false, [XW, 0], [XW, S0 - ov], [XW + n, S0 - ov], [XW + n, -ov]),
    eave(W, true, [XW, S0], [UR, S0], [UR, S0 - ov], [XW, S0 - ov]),
    eave(E, true, [UR, S0], [WID, S0], [WID + ov, S0 - ov], [UR, S0 - ov]),
    eave(E, false, [WID, S0], [WID, N0], [WID + ov, N0 + ov], [WID + ov, S0 - ov]),
    eave(E, true, [WID, N0], [UR, N0], [UR, N0 + ov], [WID + ov, N0 + ov]),
    eave(W, true, [UR, N0], [XW, N0], [XW, N0 + ov], [UR, N0 + ov]),
    eave(W, false, [XW, N0 + ov], [XW, VN], [XW + n, VN + ov], [XW + n, N0 + ov]),
    eave(W, true, [XW, VN], [0, VN], [-ov, VN + ov], [XW + n, VN + ov]),
    eave(W, false, [0, VN], [0, 0], [-ov, -ov], [-ov, VN + ov]),
  ];
  for (const [a, b, u] of PIERS) {
    faces.push(F(E, [[WID, a], [u, a], [u, b], [WID, b]]));
    walls.push(under(E, [WID, a], [u, a]), under(E, [u, b], [WID, b]));
    if (u < EDGE) walls.push(under(E, [u, a], [u, b]));
    eaves.push(eave(E, true, [WID + ov, a], [u, a], [u + n, a - n], [WID + ov, a - n]), eave(E, false, [u, a], [u, b], [u + n, b + n], [u + n, a - n]), eave(E, true, [u, b], [WID + ov, b], [WID + ov, b + n], [u + n, b + n]));
  }
  setRoof(d, { faces, walls, eaves, ridges: [[W(UR, S0), W(UR, N0)]] }, RISE, (u) => K * Math.min(u, EDGE - u));
}

function yard(k: MassSite, e: Edge, c: number) {
  const st = k.detail.style, y = k.mass.y0 + 2 * st.floorH + 0.75;
  glaze(k, e, c - 0.45, c + 0.45, y, y + 1.6, 0.03, st.win, 1, 2, 0xd6d3cb);
  if (!k.lod) k.m.paint(st.wall).relief(e, c - 0.5, c + 0.5, y - 0.1, y, 0.06, true);
}

export default {
  id: 'osm:way/618856550',
  keepCorrections: true,
  arrange(_c, model) {
    const d = model.detail![0];
    reroof(d);
    for (const b of BAYS) {
      const l = locate(d.walls, b);
      if (!l) continue;
      l.w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
      l.w.fit.cuts.push({ s0: l.p, s1: l.q, y0: model.base - 2, y1: model.base + 20, coat: SIDING, blank: true });
    }
  },
  draw(k) {
    if (k.index) return;
    const m = k.m, ws = k.detail.walls, R = k.detail.roof;
    for (const b of BAYS) { const l = locate(ws, b); if (l) bay(k, l.w, l.p, l.q, b); }
    if (k.lod === 2) return;
    for (const w of ws) {
      const e = w.e, list = openings(k.model, k.index, w);
      for (const o of k.doors) if (o.main && o.wall === w) entry(k, o);
      for (const o of list) {
        const up = list.find((u) => Math.abs(u.s0 - o.s0) < 0.1 && u.y0 > o.y1 && u.y0 - o.y1 < 2.5);
        const down = list.some((u) => Math.abs(u.s0 - o.s0) < 0.1 && u.y1 < o.y0 && o.y0 - u.y1 < 2.5);
        if (up) face(m.paint(SIDING), e, o.s0, o.s1, o.y1, up.y0, 0.02);
        if (k.lod === 0 && !down) m.paint(w.style.wall).relief(e, o.s0 - 0.05, o.s1 + 0.05, o.y0 - 0.1, o.y0, 0.06, true);
      }
    }
    eaves(k, TRIMC, 0.18);
    const UNIT = paint(0x6f7274, SURF.metal), [ax, az] = AXIS;
    for (const [x, z] of UNITS) {
      if (k.lod) { m.paint(UNIT).box(x, R.heightAt(x, z) - 0.1, z, 2.8, 0.85, 0.8, ax, az, 1); continue; }
      for (let i = -1; i <= 1; i++) {
        const ux = x + ax * i * 1.1, uz = z + az * i * 1.1, y = R.heightAt(ux, uz);
        m.paint(UNIT).box(ux, y - 0.1, uz, 0.8, 0.85, 0.8, 1, 0, 1);
        m.paint(paint(0x2c2e30)).cyl(ux, y + 0.75, uz, 0.3, 0.3, 0.02, 8);
      }
    }
  },
  collide(k) {
    if (k.index) return;
    for (const b of BAYS) { const l = locate(k.detail.walls, b); if (l) k.m.ebox(l.w.e, l.p, l.q, k.mass.y0 - 0.8, k.mass.y0 + 1.75, 0, b.d - 0.02, 1); }
  },
} satisfies Site;
