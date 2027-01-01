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
  const strip = (a: number, b: number, c: number, d: number) => { const p = [at(f, a, c), at(f, b, c), at(f, b, d), at(f, a, d)]; m.face(p); m.face([...p].reverse()); };
  if (k.lod > 0) { strip(0, len, y + h - 0.1, y + h); strip(0, len, y + 0.1, y + 0.16); for (let t = 0.2; t < len; t += 0.5) strip(t, t + 0.1, y + 0.16, y + h - 0.1); return; }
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

function sash(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, surf: Surf, n = 1, o = 0, cw = 0.11) {
  const like = k.detail.style.win, each = w / n;
  for (let i = 0; i < n; i++) {
    const a = c - w / 2 + i * each;
    glaze(k, e, a, a + each, y, y + h, o + 0.03, like, 1, 2, surf.c);
    if (i && k.lod === 0) k.m.paint(surf).ebox(e, a - 0.05, a + 0.05, y, y + h, o, o + 0.07, 3);
  }
  casing(k, e, c - w / 2, c + w / 2, y, y + h, surf, cw, 0.06, o);
}
const wallTo = (k: MassSite, nx: number, nz: number) => k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];


const WH = paint(0xf0eee8);
export default {
  id: 'osm:way/618856558', keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    const m = k.m, y0 = k.mass.y0, N = wallTo(k, 0, -1), Wl = wallTo(k, -1, 0), E = wallTo(k, 1, 0);
    corners(k, WH, 0.12);
    eaves(k, WH, 0.18);
    if (k.mass.part === 0) {
      sash(k, N.e, 2.3, y0 + 1.15, 1.7, 1.5, WH, 2);
      sash(k, Wl.e, 2.6, y0 + 1.15, 0.9, 1.5, WH);
      for (const g of k.detail.gables ?? []) {
        const L = g.lights; if (!L) continue;
        const c = L.a + L.bw / 2, h = L.win.w / 2, y = L.y + L.win.sill;
        casing(k, g.end.e, c - h, c + h, y, y + L.win.h, WH, 0.12, 0.06, 0.03);
        m.paint(paint(0x8d979c, SURF.louver)); board(k, g.end.e, g.end.apex - 0.18, g.end.apex + 0.18, g.end.top - 0.95, g.end.top - 0.6, 0.04);
      }
    } else if (k.mass.part === 1) {
      const o = k.doors[0]; if (!o) return;
      const y = o.ground + o.rise, head = y + o.h, sill = head - 1.25;
      for (const d of [-1, 1]) sash(k, N.e, o.s + d * 1.3, sill, 1.05, 1.25, WH, 1, 0, 0.1);
      sash(k, Wl.e, Wl.e.len / 2, sill, 2.3, 1.25, WH, 3, 0, 0.1);
      sash(k, E.e, 0.7, sill, 0.6, 1.25, WH, 1, 0, 0.08);
      m.paint(WH);
      for (const w of [N, Wl, E]) {
        board(k, w.e, 0, w.e.len, k.top - 0.2, k.top, 0.04);
        if (w !== N) board(k, w.e, 0, w.e.len, sill - 0.14, sill - 0.06, 0.04);
      }
      board(k, N.e, 0, o.s - 0.62, sill - 0.14, sill - 0.06, 0.04); board(k, N.e, o.s + 0.62, N.e.len, sill - 0.14, sill - 0.06, 0.04);
      if (k.lod === 0) {
        m.paint(paint(0x1e2022, SURF.metal)).relief(N.e, o.s + 0.85, o.s + 1.25, sill - 0.42, sill - 0.22, 0.12);
        m.paint(paint(0x2a2c2e)).relief(N.e, o.s - 0.3, o.s + 0.3, y + 0.25, y + 0.95, 0.115, true);
      }
    } else {
      const e = Wl.e, c = e.len / 2;
      face(m.paint(WH), e, c - 0.42, c + 0.42, y0 + 0.45, y0 + 2.45, 0.03);
      glaze(k, e, c - 0.25, c + 0.25, y0 + 1.85, y0 + 2.25, 0.04, k.detail.style.win, 2, 1, WH.c);
      m.paint(WH); board(k, e, c - 0.52, c - 0.42, y0 + 0.45, y0 + 2.55, 0.07); board(k, e, c + 0.42, c + 0.52, y0 + 0.45, y0 + 2.55, 0.07); board(k, e, c - 0.42, c + 0.42, y0 + 2.45, y0 + 2.55, 0.07);
    }
  },
} satisfies Site;
