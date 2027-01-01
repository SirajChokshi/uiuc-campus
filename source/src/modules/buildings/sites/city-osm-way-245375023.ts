import { SURF, at, mixc, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2f2ee };
const GLOW: Surf = { s: SURF.lamp, c: 0xffd9a0 };
const OUT = 1.3;

const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0 - k.mass.y0, o);
const slab = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) => k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) => k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
function wrap(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, back: number, o: number, d: number) {
  flat(k, e, a - d, b + d, y0, y1, o + d);
  if (k.lod === 2) return;
  slab(k, e, a - d, b + d, y1, back, o + d, 1);
  slab(k, e, a - d, b + d, y0, back, o + d, -1);
  cheek(k, e, a - d, y0, y1, back, o + d, -1); cheek(k, e, b + d, y0, y1, back, o + d, 1);
}
const lamp = (k: MassSite, e: Edge, s: number, y: number, o: number) => { k.m.paint(GLOW); slab(k, e, s - 0.12, s + 0.12, y - 0.02, o - 0.12, o + 0.12, -1); };

function balconyBay(k: MassSite, w: Wall) {
  const { e } = w, fit = w.fit!, m = k.m, st = w.style, top = k.mass.y1, front = e.nx < 0;
  const near = k.lod === 0, fine = near && k.fine;
  for (const b of fit.balconies) {
    const c = b.railSurf.c, low = b.arch, y0 = low ? b.y - 0.72 : b.y + 0.02, y1 = b.y + (low ? 0.95 : 0.9), a = b.s0 - 0.04, z = b.s1 + 0.04;
    m.paint({ s: SURF.plain, c });
    if (k.lod === 2) { m.paint({ s: SURF.plain, c: mixc(c, st.wall.c, 0.3) }); flat(k, e, a, z, y0, y1, 0.06); continue; }
    m.ebox(e, a, z, y1 - 0.07, y1, 0, 0.1);
    m.ebox(e, a, z, y0 + 0.06, y0 + 0.12, 0.02, 0.09, 1);
    if (low) flat(k, e, a, z, b.y - 0.05, b.y + 0.02, 0.07);
    const step = near ? (fine && front ? 0.14 : 0.2) : 0.4, n = Math.round((z - a) / step), p = (z - a) / n, hw = near ? p * 0.36 : 0.13;
    for (let i = 0; i <= n; i++) {
      const s = Math.min(z - hw, Math.max(a + hw, a + i * p));
      flat(k, e, s - hw, s + hw, y0, y1 - 0.07, 0.08);
      if (fine && front) cheek(k, e, s + hw, y0, y1 - 0.07, 0.04, 0.08, 1);
    }
    if (fine) {
      if (!low) for (const f of [0.3, 0.7]) lamp(k, e, b.s0 + (b.s1 - b.s0) * f, b.y + b.h, -b.depth / 2);
    }
  }
  const mid = e.len / 2;
  if (fit.balconies.length && (k.lod < 2 || front)) { m.paint({ s: SURF.plain, c: fit.balconies[0].railSurf.c }); flat(k, e, mid - 0.28, mid + 0.28, top - 0.98, top - 0.54, 0.03); }
  if (k.lod < 2 || front) { m.paint(st.trim, 0, k.gr); wrap(k, e, 0, e.len, top - 0.25, top + 0.04, -OUT, 0, 0.28); }
  if (k.lod < 2) {
    m.paint(st.wall, 0, k.gr);
    wrap(k, e, 0, e.len, top - 0.5, top - 0.25, -OUT, 0, 0.16);
    const head = Math.max(...fit.balconies.map((b) => b.y + b.h));
    wrap(k, e, 0, e.len, head, head + 0.16, -OUT, 0, 0.08);
  }
  if (k.lod === 2) return;
  for (const p of fit.panels) {
    if (p.depth > -0.5) continue;
    const door = k.doors.find((o) => o.wall === w && o.s > p.s0 && o.s < p.s1);
    if (fine) lamp(k, e, (p.s0 + p.s1) / 2, p.y1, p.depth / 2);
    if (!door) {
      const c = (p.s0 + p.s1) / 2, y = p.y0;
      m.paint({ s: SURF.plain, c: 0x3b342e }); flat(k, e, c - 0.5, c + 0.5, y, y + 2.1, p.depth + 0.02);
      m.paint({ s: SURF.glass, c: 0x2e3a40 }); flat(k, e, c - 0.3, c + 0.3, y + 0.9, y + 1.9, p.depth + 0.03);
      m.paint(WHITE); flat(k, e, c - 0.58, c + 0.58, y + 2.1, y + 2.18, p.depth + 0.03);
    }
  }
}

function arch(k: MassSite, w: Wall, s0: number, s1: number, top: number, vault: number) {
  const { e } = w, m = k.m, hw = (s1 - s0) / 2, c = s0 + hw, rise = 1.15, R = (hw * hw + rise * rise) / (2 * rise), n = k.lod === 2 ? 6 : k.lod ? 8 : 16;
  const Y = (s: number) => Math.min(top, top - R + Math.sqrt(Math.max(0, R * R - (s - c) ** 2)));
  const under = { s: w.style.wall.s, c: shade(w.style.wall.c, 0.75) };
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, ya = Y(a), yb = Y(b);
    m.paint(w.style.wall, 0, k.gr).faceTo([at(e, a, ya), at(e, b, yb), at(e, b, top), at(e, a, top)], e.nx, 0, e.nz);
    if (vault > 0) m.paint(under).faceTo([at(e, a, ya), at(e, b, yb), at(e, b, yb, -vault), at(e, a, ya, -vault)], e.tx * (ya - yb), a - b, e.tz * (ya - yb));
  }
}

function oriel(k: MassSite, w: Wall) {
  const { e } = w, fit = w.fit!, m = k.m, st = w.style;
  for (const p of fit.panels) {
    const win = p.win;
    if (!win || p.depth < 0.3) continue;
    if (k.lod < 2 || e.nx < 0) { m.paint(st.trim, 0, k.gr); wrap(k, e, p.s0, p.s1, p.y1 - 0.12, p.y1 + 0.06, 0, p.depth, 0.22); }
    const y = p.y1 + 0.06, hi = y + 1.25, o1 = p.depth + 0.24, A = at(e, p.s0 - 0.24, y, o1), B = at(e, p.s1 + 0.24, y, o1), C = at(e, p.s1 - 0.6, hi, -1.4), Dd = at(e, p.s0 + 0.6, hi, -1.4);
    m.paint(st.roof).faceTo([A, B, C, Dd], e.nx, 2, e.nz);
    m.faceTo([A, at(e, p.s0 - 0.24, y, -1.4), Dd], -e.tx, 1, -e.tz);
    m.faceTo([B, at(e, p.s1 + 0.24, y, -1.4), C], e.tx, 1, e.tz);
    if (k.lod === 2) continue;
    m.paint(st.wall, 0, k.gr);
    wrap(k, e, p.s0, p.s1, p.y0, p.y0 + 0.5, 0, p.depth, 0.06);
    m.paint(WHITE);
    const o = p.depth + 0.02, t = 0.06;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
      const a = p.a + (i + 0.5) * p.bw - win.w / 2, b = a + win.w, y = p.base + r * win.floorH + win.sill, y1 = y + win.h;
      for (let j = 1; j < 4; j++) { const s = a + (win.w * j) / 4; if (k.lod === 0) m.ebox(e, s - 0.08, s + 0.08, y, y1, p.depth, p.depth + 0.06, 3); else flat(k, e, s - 0.08, s + 0.08, y, y1, o); }
      if (k.lod > 0) continue;
      flat(k, e, a - t, b + t, y1, y1 + t, o); flat(k, e, a - t, a, y, y1, o); flat(k, e, b, b + t, y, y1, o);
      m.ebox(e, a - t - 0.03, b + t + 0.03, y - t, y, p.depth, p.depth + 0.06);
    }
    if (k.lod === 0 && k.fine) for (const f of [0.3, 0.5, 0.7]) lamp(k, e, p.s0 + (p.s1 - p.s0) * f, p.y0, p.depth / 2);
  }
  for (const q of fit.portals) arch(k, w, q.s0, q.s1, q.top, q.vault);
  if (k.lod > 0) return;
  for (const q of fit.portals) {
    const c = (q.s0 + q.s1) / 2, y = k.model.base;
    if (e.nx < 0) {
      m.paint({ s: SURF.plain, c: 0x2a2a2c }); m.relief(e, c - 0.9, c + 0.9, y + 3.1, y + 3.88, 0.06);
      m.paint({ s: SURF.plain, c: 0xd0307a }); flat(k, e, c - 0.84, c + 0.84, y + 3.15, y + 3.3, 0.07);
      m.paint({ s: SURF.plain, c: 0xf6f2f4 }); flat(k, e, c - 0.84, c + 0.84, y + 3.3, y + 3.83, 0.07);
      k.signs.push({ text: 'smile', p: at(e, c, y + 3.56, 0.09), nx: e.nx, nz: e.nz, w: 1.6, h: 0.52, fg: 0xd0307a, bg: 0xf6f2f4, serif: false, lit: false });
    }
    m.paint({ s: SURF.concrete, c: 0xa8a49c });
    if (q.vault > 0) for (const s of [q.s0, q.s1 - 0.3]) m.ebox(e, s, s + 0.3, y - 0.3, y + 0.35, -q.vault, 0.6, 1);
  }
  for (const h of k.detail.hollows ?? []) if (e.nx < 0 && k.fine) for (const q of fit.portals) for (const d of [4, 10]) {
    m.paint(GLOW); slab(k, e, (q.s0 + q.s1) / 2 - 0.5, (q.s0 + q.s1) / 2 + 0.5, Math.min(h.top, q.top) - 0.05, -d - 0.1, -d + 0.1, -1);
  }
}

export default {
  id: 'osm:way/245375023',
  keepCorrections: true,
  style(st, { mass }) { if (mass.kind === 'addition') st.win = { ...st.win, frame: 0xe8e6e0 }; },
  arrange(city, model) {
    for (const d of model.detail!) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
      if (!p.win || p.depth < 0.3) continue;
      p.bw = p.win.w + 0.8; p.a = (p.s0 + p.s1) / 2 - p.bw;
      p.win = { ...p.win, floorH: 2.3, sill: 0.75 };
      p.base = p.y1 - 0.2 - p.win.h - p.win.sill - p.win.floorH;
      p.id = city.addStyle(p.win);
    }
    for (const d of model.detail!) for (const w of d.walls) for (const q of w.fit?.portals ?? []) q.trim = false;
    const bays = model.masses.filter((q) => q.kind === 'addition').map((q) => q.box);
    model.detail!.forEach((d, i) => {
      if (model.masses[i].kind === 'addition') for (const w of d.walls) (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0: 0, s1: w.e.len, y0: -900, y1: -899 });
      const mix = (u: P3, v: P3, f: number): P3 => [u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, u[2] + (v[2] - u[2]) * f];
      if (model.masses[i].kind === 'main') d.roof = { ...d.roof, eaves: [] };
      if (model.masses[i].kind !== 'wing') return;
      d.roof = { ...d.roof, eaves: d.roof.eaves.flatMap((v) => {
        const [A, B, C, D] = v.q, dz = B[2] - A[2];
        const box = Math.abs(dz) > 0.5 ? bays.find((q) => A[0] > q.minX - 0.1 && A[0] < q.maxX + 0.1 && Math.max(A[2], B[2]) > q.minZ && Math.min(A[2], B[2]) < q.maxZ) : undefined;
        if (!box) return [v];
        const [f0, f1] = [(box.minZ + 0.1 - A[2]) / dz, (box.maxZ - 0.1 - A[2]) / dz].sort((x, y) => x - y);
        const piece = (g0: number, g1: number) => ({ ...v, q: [mix(A, B, g0), mix(A, B, g1), mix(D, C, g1), mix(D, C, g0)] });
        return [...(f0 > 0.01 ? [piece(0, f0)] : []), ...(f1 < 0.99 ? [piece(f1, 1)] : [])];
      }) };
    });
    for (const d of model.detail!) for (const w of d.walls) if (w.fit?.balconies.length) {
      for (const b of w.fit.balconies) {
        b.surf = { s: SURF.stucco, c: shade(w.style.wall.c, 1.1) };
        if (b.arch) continue;
        const cut = w.fit.cuts.find((c) => c.s0 === b.s0 && c.s1 === b.s1 && Math.abs(c.y1 - (b.y + b.h)) < 0.01);
        if (cut) { b.h += 0.4; cut.y1 += 0.4; }
      }
    }
  },
  draw(k) {
    for (const w of k.detail.walls) {
      if (!w.fit) continue;
      if (w.fit.balconies.length) balconyBay(k, w);
      else if (k.mass.part === 0) oriel(k, w);
    }
  },
} satisfies Site;
