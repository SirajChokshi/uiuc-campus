import { layFacade } from '../build.ts';
import { MeshBuf as Buf } from '../mesh.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, mixc, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const quad = (m: MeshBuf, p: P3[], n: P3) => m.faceTo(p, n[0], n[1], n[2]);
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => quad(m, [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], [0, up, 0]);
const side = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => quad(m, [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], [e.tx * k, 0, e.tz * k]);
const face = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
function board(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else face(k.m, e, s0, s1, y0, y1, d);
}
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

function casing(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, surf: Surf, w = 0.12, d = 0.06, o = 0) {
  const m = k.m.paint(surf), D = o + d;
  if (k.lod > 0) {
    face(m, e, s0 - w, s0, y0, y1, D); face(m, e, s1, s1 + w, y0, y1, D); face(m, e, s0 - w, s1 + w, y1, y1 + w * 1.2, D);
    return;
  }
  const B = (a: number, b: number, c: number, f: number, g: number, open = 0) => (o ? m.ebox(e, a, b, c, f, o, g, open) : m.relief(e, a, b, c, f, g));
  B(s0 - w, s0, y0, y1, D, 3); B(s1, s1 + w, y0, y1, D, 3);
  B(s0 - w, s1 + w, y1, y1 + w * 1.2, D, 2);
  B(s0 - w - 0.04, s1 + w + 0.04, y1 + w * 1.2, y1 + w * 1.2 + 0.05, D + 0.04);
  B(s0 - w - 0.04, s1 + w + 0.04, y0 - 0.06, y0, D + 0.05);
}

function rail(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, surf: Surf, h = 0.9, gap = 0.16, bar = 0.04) {
  const len = Math.hypot(s1 - s0, o1 - o0);
  if (len < 0.3) return;
  const m = k.m.paint(surf), f = edgeAB(pt2(e, s0, o0), pt2(e, s1, o1));
    if (k.lod > 0) {
    const [cx, cz] = pt2(e, (s0 + s1) / 2, (o0 + o1) / 2), [mx, mz] = pt2(e, s0 === s1 ? (o0 < o1 ? s0 + 1 : s0 - 1) : s0, 0);
    const flip = (cx - mx) * f.nx + (cz - mz) * f.nz < 0;
    const one = (a: number, b: number, c: number, d: number) => { const g = flip ? -1 : 1; m.faceTo([at(f, a, c), at(f, b, c), at(f, b, d), at(f, a, d)], f.nx * g, 0, f.nz * g); };
    one(0, len, y + h - 0.12, y + h);
    if (s0 === s1) return;
    one(0, len, y + 0.1, y + 0.18);
    for (let t = 0.3; t < len - 0.1; t += 0.9) one(t, t + 0.16, y + 0.18, y + h - 0.12);
    return;
  }
  m.ebox(f, 0, len, y + h - 0.06, y + h, -0.05, 0.05);
  m.ebox(f, 0, len, y + 0.1, y + 0.16, -0.03, 0.03);
  const n = Math.max(1, Math.round(len / (k.fine ? gap : gap * 2.5)));
  for (let i = 0; i < n; i++) { const c = ((i + 0.5) * len) / n; m.ebox(f, c - bar / 2, c + bar / 2, y + 0.16, y + h - 0.06, -bar / 2, bar / 2, 3); }
}

function corners(k: MassSite, surf: Surf, w = 0.13) {
  const ws = k.detail.walls;
  k.m.paint(surf);
  ws.forEach((a, i) => {
    const b = ws[(i + 1) % ws.length];
    if (a.ring || b.ring || a.e.tx * b.e.nx + a.e.tz * b.e.nz < 0.5) return;
    const ra = a.runs[a.runs.length - 1], rb = b.runs[0];
    if (!ra || !rb || ra.hide > k.mass.y0 + 0.5 || rb.hide > k.mass.y0 + 0.5 || a.e.len < 1 || b.e.len < 1) return;
    const y0 = k.mass.y0 + a.style.plinthH;
    if (k.lod === 0) k.m.ebox(a.e, a.e.len - w, a.e.len + 0.03, y0, k.top, -w, 0.03, 3);
    else face(k.m, a.e, a.e.len - w, a.e.len, y0, k.top, 0.03);
  });
}

function frieze(k: MassSite, surf: Surf, h = 0.25, d = 0.04) {
  k.m.paint(surf);
  for (const w of k.detail.walls) for (const r of w.runs) if (r.hide < k.top - h && !w.ring) board(k, w.e, r.s0, r.s1, k.top - h, k.top, d);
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


const BAYS: [number, number, number, number, number][] = [[-1554.6, 13.4, -1558.0, -1554.4, 1.3], [-1563.2, 13.45, -1565.1, -1561.3, 1.3], [-1571.4, 13.0, -1571.3, -1567.7, 1.3], [-1548.05, -2.9, -5.1, -0.7, 1.6], [-1574, 2.15, -1576, -1572.4, 1.5], [-1566, 2.35, -1568, -1564.4, 1.5], [-1559, 2.5, -1560.5, -1556.9, 1.5]];
const UNITS: [number, number][] = [[-1573, 7.2], [-1566, 7.4], [-1556, 7.6], [-1550, 7.8]];
const SIDING = paint(0xb3ab9c, SURF.siding), WOOD = paint(0xbdb5a6), DECK = paint(0xa8a49c, SURF.concrete), TRIMC = paint(0xdcd7cc);

function bay(k: MassSite, w: Wall, s0: number, s1: number, d: number, openL: boolean, openR: boolean) {
  const m = k.m, e = w.e, st = w.style, y0 = k.mass.y0, fh = st.floorH, win = { ...st.win, mode: MODE.punched };

  if (k.lod === 0) face(m.paint(SIDING), e, s0, s1, y0, k.top, 0.03);
  const mid = (s0 + s1) / 2, hw = Math.min(0.9, (s1 - s0) / 2 - 0.3);
  if (k.lod === 2) {
    for (let f = 1; f < 3; f++) { const y = y0 + f * fh; face(m.paint(WOOD), e, s0, s1, y - 0.2, y + 1.0, d - 0.05); }
    face(m.paint(TRIMC), e, s0, s1, k.top - 0.3, k.top, d);
    return;
  }
  if (k.lod === 1) {
    for (let f = 0; f < 3; f++) { const y = y0 + f * fh + (f ? 0 : 0.12); glaze(k, e, mid - hw, mid + hw, y + 0.05, y + 2.1, 0.05, win, 2, 1, 0xe8e6e0); }
    const slab = (a: number, b: number, out: number, top: boolean) => {
      face(m, e, s0, s1, a, b, out);
      if (top) flat(m, e, s0, s1, b, 0, out);
      flat(m, e, s0, s1, a, 0, out, -1);
      if (openL) side(m, e, s0, a, b, 0, out, -1);
      if (openR) side(m, e, s1, a, b, 0, out, 1);
    };
    m.paint(WOOD);
    face(m, e, s0, s1, y0 - 0.8, y0 + 1.37, d);
    if (openL) side(m, e, s0, y0 - 0.8, y0 + 1.37, 0, d, -1);
    if (openR) side(m, e, s1, y0 - 0.8, y0 + 1.37, 0, d, 1);
    for (let f = 1; f < 3; f++) {
      const y = y0 + f * fh;
      m.paint(WOOD); slab(y - 0.22, y, d, true);
      rail(k, e, s0, d - 0.06, s1, d - 0.06, y, WOOD, 1.0, 0.22, 0.12);
      if (openL) rail(k, e, s0 + 0.06, 0, s0 + 0.06, d - 0.06, y, WOOD, 1.0, 0.22, 0.12);
      if (openR) rail(k, e, s1 - 0.06, d - 0.06, s1 - 0.06, 0, y, WOOD, 1.0, 0.22, 0.12);
    }
    m.paint(WOOD);
    if (openL) { face(m, e, s0, s0 + 0.16, y0 + 1.37, k.top, d); side(m, e, s0, y0 + 1.37, k.top, d - 0.16, d, -1); }
    if (openR) { face(m, e, s1 - 0.16, s1, y0 + 1.37, k.top, d); side(m, e, s1, y0 + 1.37, k.top, d - 0.16, d, 1); }
    m.paint(TRIMC); slab(k.top - 0.22, k.top + 0.02, d + 0.3, false);
    m.paint(k.detail.style.roof);
    quad(m, [at(e, s0, k.top + 0.03, d + 0.32), at(e, s1, k.top + 0.03, d + 0.32), at(e, s1, k.top + 0.25, -0.6), at(e, s0, k.top + 0.25, -0.6)], [0, 1, 0]);
    return;
  }
  for (let f = 0; f < 3; f++) {
    const y = y0 + f * fh + (f ? 0 : 0.12);
    glaze(k, e, mid - hw, mid + hw, y + 0.05, y + 2.1, 0.05, win, 2, 1, 0xe8e6e0);
    m.paint(DECK).ebox(e, s0, s1, f ? y - 0.2 : y0 - 0.8, y, 0, d, f ? 0 : 1);
    if (f) {
      face(m.paint(WOOD), e, s0, s1, y - 0.22, y + 0.02, d + 0.02);
      rail(k, e, s0, d - 0.06, s1, d - 0.06, y, WOOD, 1.0, 0.22, 0.12);
      if (openL) rail(k, e, s0 + 0.06, 0, s0 + 0.06, d - 0.06, y, WOOD, 1.0, 0.22, 0.12);
      if (openR) rail(k, e, s1 - 0.06, 0, s1 - 0.06, d - 0.06, y, WOOD, 1.0, 0.22, 0.12);
    } else if (k.lod < 2) {
      m.paint(WOOD).ebox(e, s0, s1, y, y + 1.25, d - 0.1, d - 0.02, 1);
      if (openL) m.ebox(e, s0, s0 + 0.08, y, y + 1.25, 0, d - 0.1, 1);
      if (openR) m.ebox(e, s1 - 0.08, s1, y, y + 1.25, 0, d - 0.1, 1);
    }
  }
  for (const [on, s] of [[openL, s0], [openR, s1 - 0.16]] as [boolean, number][]) if (on) m.paint(WOOD).ebox(e, s, s + 0.16, y0, k.top, d - 0.16, d, 3);
  m.paint(TRIMC).ebox(e, s0, s1, k.top - 0.22, k.top + 0.02, 0, d + 0.3);
  m.paint(k.detail.style.roof);
  quad(m, [at(e, s0, k.top + 0.03, d + 0.32), at(e, s1, k.top + 0.03, d + 0.32), at(e, s1, k.top + 0.25, -0.6), at(e, s0, k.top + 0.25, -0.6)], [0, 1, 0]);
}

const AXIS: [number, number] = [1, 0];
function find(ws: Wall[], x: number, z: number) {
  return ws.find((w) => Math.abs(outOf(w.e, x, z)) < 0.4 && along(w.e, x, z) > 0 && along(w.e, x, z) < w.e.len);
}
function span(e: Edge, x: number, z: number, a: number, b: number): [number, number] {
  const ew = Math.abs(e.tx) > 0.7, p = ew ? along(e, a, z) : along(e, x, a), q = ew ? along(e, b, z) : along(e, x, b);
  return [Math.max(0, Math.min(p, q)), Math.min(e.len, Math.max(p, q))];
}

const SIGN_BG = 0x1f2a26, SIGN_FG = 0xf4efe2;

function entry(k: MassSite, o: Door, list: Opening[]) {
  const m = k.m, w = o.wall, e = w.e, head = o.ground + o.rise + o.h;
  const y = head + (o.kind === 'recess' ? 0.35 : 0.25), t = y + 0.2, depth = 1.05;
  const sh = 0.8, sy = t + 0.7 + sh / 2;
  let lo = 0.12, hi = e.len - 0.12;
  const keepOff = (a: number, b: number, gap: number) => {
    if (b <= o.s) lo = Math.max(lo, b + gap); else if (a >= o.s) hi = Math.min(hi, a - gap);
  };
  for (const q of list) if (q.y1 > y - 1.5 && q.y0 < sy + 1.5) keepOff(q.s0, q.s1, 0.25);
  for (const c of w.fit?.cuts ?? []) keepOff(c.s0, c.s1, 0.15);
  const fit = (half: number): [number, number] => {
    const width = Math.min(2 * half, hi - lo), c = Math.min(hi - width / 2, Math.max(lo + width / 2, o.s));
    return [c - width / 2, c + width / 2];
  };
  const [a, b] = fit(o.w / 2 + 0.3);
  m.paint(TRIMC);
  if (k.lod) { face(m, e, a, b, y, t, depth); flat(m, e, a, b, y, 0, depth, -1); flat(m, e, a, b, t, 0, depth); }
  else m.ebox(e, a, b, y, t, 0, depth);
  const [p, q] = fit(1.1), inset = 0.05, c = (p + q) / 2, hw = (q - p) / 2 - inset;
  if (k.lod) { face(m.paint(paint(SIGN_BG)), e, c - hw, c + hw, sy - sh / 2, sy + sh / 2, 0.06); return; }
  m.paint(TRIMC).relief(e, c - hw - 0.05, c + hw + 0.05, sy - sh / 2 - 0.05, sy + sh / 2 + 0.05, 0.05);
  m.paint(paint(SIGN_BG)).relief(e, c - hw, c + hw, sy - sh / 2, sy + sh / 2, 0.07);
  k.signs.push({ text: 'The Courtyard on Randolph', lines: ['The Courtyard', 'on Randolph'], p: at(e, c, sy, 0.085), nx: e.nx, nz: e.nz, w: 2 * hw, h: sh, fg: SIGN_FG, bg: SIGN_BG, serif: false, lit: true });
}

export default {
  id: 'osm:way/618856551',
  keepCorrections: true,
  arrange(_c, model) {
    for (const [x, z, a, b] of BAYS) for (const d of model.detail!) for (const w of d.walls) {
      const e = w.e;
      if (Math.abs(outOf(e, x, z)) > 0.4) continue;
      const s = along(e, x, z);
      if (s < 0 || s > e.len) continue;
      const [p, q] = span(e, x, z, a, b);
      w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
      w.fit.cuts.push({ s0: p, s1: q, y0: model.base - 2, y1: model.base + 20, coat: SIDING, blank: true });
    }
  },
  draw(k) {
    if (k.index) return;
    const m = k.m, ws = k.detail.walls;
    for (const [x, z, a, b, d] of BAYS) {
      const w = find(ws, x, z);
      if (!w) continue;
      const [p, q] = span(w.e, x, z, a, b);
      bay(k, w, p, q, d, p > 0.3, q < w.e.len - 0.3);
    }
    if (k.lod === 2) return;
    for (const w of ws) {
      const e = w.e, list = [...openings(k.model, k.index, w)], st = w.style;
      const taken: [number, number][] = [...list.map((o) => [o.s0, o.s1] as [number, number]), ...(w.fit?.cuts ?? []).map((c) => [c.s0, c.s1] as [number, number]), ...k.doors.filter((o) => o.wall === w).map((o) => [o.s - 1.6, o.s + 1.6] as [number, number])].sort((a, b) => a[0] - b[0]);
      if (e.len > 2.8 && w.runs.every((r) => r.clear > 2.5)) {
        let from = 0;
        for (const [a, b] of [...taken, [e.len, e.len]]) {
          const gap = a - from;
          if (gap > (e.len < 4 ? 2.8 : 3.1) && (e.len < 4 || !list.some((o) => o.o !== 0.03) || gap > 9)) {
            const n = Math.max(1, Math.floor(gap / 4.2));
            for (let i = 0; i < n; i++) for (let f = 0; f < 3; f++) {
              const c = from + ((i + 0.5) * gap) / n, y = k.mass.y0 + f * st.floorH + st.win.sill;
              glaze(k, e, c - 0.6, c + 0.6, y, y + 1.5, 0.03, st.win, 1, 2);
              list.push({ s0: c - 0.6, s1: c + 0.6, y0: y, y1: y + 1.5, o: 0.03, win: st.win });
            }
          }
          from = Math.max(from, b);
        }
      }
      for (const o of k.doors) if (o.main && o.wall === w) entry(k, o, list);
      for (const o of list) {
        const up = list.find((u) => Math.abs(u.s0 - o.s0) < 0.1 && u.y0 > o.y1 && u.y0 - o.y1 < 2.5);
        if (up) face(m.paint(SIDING), e, o.s0 - 0.04, o.s1 + 0.04, o.y1, up.y0, 0.025);
        if (k.lod === 0) {
          m.paint(paint(0x5a3a30, SURF.brick2)).relief(e, o.s0 - 0.08, o.s1 + 0.08, o.y0 - 0.1, o.y0, 0.07, true);
          if (up) { m.paint(TRIMC); face(m, e, o.s0 - 0.1, o.s0 - 0.04, o.y1, up.y0, 0.035); face(m, e, o.s1 + 0.04, o.s1 + 0.1, o.y1, up.y0, 0.035); }
        }
      }
    }
    eaves(k, TRIMC, 0.22);
    if (k.lod) for (const [x, z] of UNITS) m.paint(paint(0x8d9092, SURF.metal)).box(x, k.detail.roof.heightAt(x, z) - 0.1, z, 2.8, 0.85, 0.8, AXIS[0], AXIS[1], 1);
    else for (const [x, z] of UNITS) for (let i = -1; i <= 1; i++) {
      const ux = x + AXIS[0] * i * 1.1, uz = z + AXIS[1] * i * 1.1, y = k.detail.roof.heightAt(ux, uz);
      m.paint(paint(0x8d9092, SURF.metal)).box(ux, y - 0.1, uz, 0.8, 0.85, 0.8, 1, 0, 1);
      if (k.lod === 0) m.paint(paint(0x2c2e30)).cyl(ux, y + 0.75, uz, 0.3, 0.3, 0.02, 8);
    }
  },
  collide(k) {
    if (k.index) return;
    for (const [x, z, a, b, d] of BAYS) {
      const w = find(k.detail.walls, x, z);
      if (!w) continue;
      const [p, q] = span(w.e, x, z, a, b);
      k.m.ebox(w.e, p, q, k.mass.y0 - 0.8, k.mass.y0 + 1.6, 0, d - 0.02, 1);
    }
  },
} satisfies Site;
