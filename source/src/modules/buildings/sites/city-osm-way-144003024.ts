import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';


const LIME: Surf = { s: SURF.stone, c: 0xd6cdbb };
const DIM: Surf = { s: SURF.stone, c: 0xbdb4a2 };

function shaft(m: MeshBuf, e: Edge, s: number, o: number, y: number, r0: number, r1: number, h: number, n: number, top = false) {
  const [cx, , cz] = at(e, s, y, o), v = m.nv, k = (r0 - r1) / h, l = Math.hypot(1, k), span = Math.PI * 0.8;
  const dir = (i: number) => { const t = -span + (2 * span * i) / n, a = Math.sin(t), b = Math.cos(t); return [e.tx * a + e.nx * b, e.tz * a + e.nz * b]; };
  for (let i = 0; i <= n; i++) {
    const [x, z] = dir(i), u = (i / n) * 2 * span * r0;
    m.v(cx + x * r0, y, cz + z * r0, x / l, k / l, z / l, u, 0);
    m.v(cx + x * r1, y + h, cz + z * r1, x / l, k / l, z / l, u, h);
  }
  const flip = e.tx * e.nz - e.tz * e.nx < 0;
  for (let i = 0; i < n; i++) { const a = v + i * 2; if (flip) m.q(a + 2, a, a + 1, a + 3); else m.q(a, a + 2, a + 3, a + 1); }
  if (top) m.faceTo(Array.from({ length: n + 1 }, (_, i) => { const [x, z] = dir(i); return [cx + x * r1, y + h, cz + z * r1]; }), 0, 1, 0);
}

function bank(k: MassSite) {
  for (const w of k.detail.walls) {
    const p = w.fit?.panels.find((q) => q.src.material === 'limestone' && !q.win);
    if (!p) continue;
    const { m, lod } = k, e = w.e, y = k.model.base, c = (p.s0 + p.s1) / 2, a = p.s0, b = p.s1, near = lod === 0;
    const cols = [-3.65, -1.65, 1.65, 3.65].map((o) => c + o);
    m.paint(LIME);
    if (k.col) {
      for (const s of cols) { m.ebox(e, s - 0.5, s + 0.5, y - 0.5, y + 1.0, 0, 0.75, 1); m.ebox(e, s - 0.35, s + 0.35, y + 1, y + 8, 0, 0.7); }
      return;
    }
    if (lod === 2) {
      for (const s of cols) m.relief(e, s - 0.4, s + 0.4, y - 0.5, y + 8, 0.65, true);
      m.ebox(e, a - 0.3, b + 0.3, y + 8.0, y + 9.65, 0, 1.0, 2);
      m.wall(e, a, b, y + 9.65, y + 11.4, 0, 0, 0.55);
      return;
    }
    for (const s of cols) {
      m.relief(e, s - 0.5, s + 0.5, y - 0.5, y + 1.0, 0.75);
      shaft(m, e, s, 0.35, y + 1.0, 0.38, 0.33, 6.7, near ? 10 : 4);
      shaft(m, e, s, 0.35, y + 1.0, 0.46, 0.42, 0.25, near ? 10 : 4, near);
      m.relief(e, s - 0.52, s + 0.52, y + 7.65, y + 8.0, 0.8);
    }
    m.relief(e, a - 0.1, b + 0.1, y + 8.0, y + 9.3, 0.8);
    m.relief(e, a - 0.4, b + 0.4, y + 9.3, y + 9.65, 1.25);
    m.relief(e, a, b, y + 9.65, y + 11.2, 0.5);
    m.relief(e, c - 2.2, c + 2.2, y + 9.65, y + 11.6, 0.65);
    m.relief(e, a, b, y + 4.9, y + 5.1, 0.15, !near);
    if (near) {
      m.relief(e, a - 0.15, b + 0.15, y + 8.4, y + 8.55, 0.9);
      m.relief(e, a - 0.25, b + 0.25, y + 9.1, y + 9.3, 1.0);
      m.relief(e, a - 0.05, b + 0.05, y + 11.2, y + 11.35, 0.58);
    } else m.wall(e, a - 0.25, b + 0.25, y + 9.1, y + 9.3, 0, 0, 1.0);
    const crest: [number, number][] = [[c - 2.0, 11.6], [c - 1.2, 11.8], [c - 0.5, 12.2], [c + 0.5, 12.2], [c + 1.2, 11.8], [c + 2.0, 11.6]];
    m.faceTo(crest.map(([s, v]) => at(e, s, y + v, 0.6)), e.nx, 0, e.nz);
    if (near) {
      for (let i = 0; i + 1 < crest.length; i++) { const [s0, v0] = crest[i], [s1, v1] = crest[i + 1]; m.faceTo([at(e, s0, y + v0, 0.6), at(e, s1, y + v1, 0.6), at(e, s1, y + v1, 0), at(e, s0, y + v0, 0)], 0, 1, 0); }
      const [ux, , uz] = at(e, c, y, 0.35); m.cyl(ux, y + 12.15, uz, 0.2, 0.3, 0.5, 8);
    } else m.wall(e, c - 0.25, c + 0.25, y + 12.15, y + 12.65, 0, 0, 0.55);
    m.relief(e, c - 1.05, c - 0.8, y, y + 4.0, 0.12, !near); m.relief(e, c + 0.8, c + 1.05, y, y + 4.0, 0.12, !near);
    m.relief(e, c - 1.15, c + 1.15, y + 4.0, y + 4.7, 0.2, !near); m.relief(e, c - 1.25, c + 1.25, y + 4.7, y + 4.9, 0.4, !near);
    for (const s of [a + 0.35, b - 0.35]) m.relief(e, s - 0.35, s + 0.35, y + 9.65, y + 11.5, 0.62, !near);
    m.paint(DIM);
    for (const d of [-1, 1]) m.wall(e, Math.min(c + d * 2.4, c + d * 3.3), Math.max(c + d * 2.4, c + d * 3.3), y + 10.0, y + 10.9, 0, 0, 0.52);
    if (!near) return;
    m.paint(LIME);
    for (let s = a; s < b; s += 0.6) m.ebox(e, s - 0.1, s + 0.1, y + 9.15, y + 9.3, 1.0, 1.2, 2);
    k.signs.push({ text: 'TREVETT-MATTIS', lines: ['TREVETT-MATTIS', 'BANKING COMPANY'], p: at(e, c, y + 10.6, 0.68), nx: e.nx, nz: e.nz, w: 3.0, h: 0.8, fg: 0x6e675c, bg: 0xd6cdbb, serif: true, lit: false });
  }
}

function rail(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, both: boolean, side: boolean) {
  const m = k.m, f = edgeAB(pt2(e, s0, o0), pt2(e, s1, o1)), g = edgeAB(f.b, f.a), L = f.len, h = 1.04, far = k.lod > 0;
  if (L < 0.2) return;
  const strip = (a: number, b: number, lo: number, hi: number) => {
    m.wall(f, a, b, lo, hi, a, 0);
    if (both) m.wall(g, L - b, L - a, lo, hi, 0, 0);
  };
  const t = y + h - (far ? 0.1 : 0.06);
  strip(0, L, t, y + h);
  if (far) {
    strip(0, L, y + h * 0.45, y + h * 0.5);
    strip(0, 0.1, y, t); strip(L - 0.1, L, y, t);
    return;
  }
  strip(0, L, y + 0.1, y + 0.14);
  if (k.close) m.faceTo([at(f, 0, y + h, -0.03), at(f, L, y + h, -0.03), at(f, L, y + h, 0.03), at(f, 0, y + h, 0.03)], 0, 1, 0);
  const posts = Math.max(1, Math.round(L / 1.6)), per = Math.max(1, Math.round(L / posts / (k.fine ? 0.4 : 0.6))), n = posts * per;
  for (let i = 0; i <= (side ? n - 1 : n); i++) {
    const post = i % per === 0, w = post ? 0.03 : 0.014, s = Math.min(L - w, Math.max(w, (L * i) / n));
    strip(s - w, s + w, post ? y : y + 0.14, t);
  }
}

function rails(k: MassSite) {
  if (k.lod > 1) return;
  for (const w of k.detail.walls) for (const b of w.fit?.balconies ?? []) {
    if (b.rail !== 'none' || b.kind === 'frame' || b.access) continue;
    const { s0, s1, y, depth: d } = b, e = w.e;
    k.m.paint(b.railSurf);
    if (b.kind === 'loggia') { rail(k, e, s0, -0.1, s1, -0.1, y, false, false); continue; }
    rail(k, e, s0, d - 0.05, s1, d - 0.05, y + 0.08, false, false);
    if (k.lod) {
      for (const s of [s0 + 0.05, s1 - 0.05]) {
        const f = edgeAB(pt2(e, s, 0), pt2(e, s, d - 0.05)), g = edgeAB(f.b, f.a);
        k.m.wall(f, 0, f.len, y + 1.02, y + 1.12, 0, 0); k.m.wall(g, 0, g.len, y + 1.02, y + 1.12, 0, 0);
        k.m.wall(f, 0, f.len, y + 0.55, y + 0.6, 0, 0); k.m.wall(g, 0, g.len, y + 0.55, y + 0.6, 0, 0);
      }
    } else {
      rail(k, e, s0 + 0.05, 0, s0 + 0.05, d - 0.05, y + 0.08, true, true);
      rail(k, e, s1 - 0.05, 0, s1 - 0.05, d - 0.05, y + 0.08, true, true);
    }
  }
}

export default {
  id: 'osm:way/144003024',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) for (const w of d.walls) for (const b of w.fit?.balconies ?? []) if (b.rail === 'light') b.rail = 'none';
  },
  draw(k) { if (k.mass.part === 0) { bank(k); rails(k); } },
  collide(k) { if (k.mass.part === 0) bank(k); },
} satisfies Site;
