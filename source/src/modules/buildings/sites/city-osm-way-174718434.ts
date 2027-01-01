import { SURF, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const FRAME: Surf = { s: SURF.metal, c: 0x3a3833 };
const isStrip = (p: { src: { material?: string } }) => p.src.material === 'paint';

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  if (k.lod) k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
  else k.m.ebox(e, s0, s1, y0, y1, 0, o + 0.04, 0);
}

const H = 1.5;
const PALE: Surf = { s: SURF.plain, c: 0xdfe0dc };
function rowsOf(q: { y0: number; y1: number }) {
  const low = q.y0 + 0.3, pitch = Math.round(((q.y1 - 0.15 - H - low) / 2) * 100) / 100;
  return { low, pitch, sill: pitch - H - 0.05 };
}

function strips(k: MassSite) {
  const cap = k.model.masses.find((q) => q.part === 1), roof = cap && k.model.detail?.[k.model.masses.indexOf(cap)]?.roof;
  if (!cap || !roof) return;
  const { low, pitch, sill } = rowsOf(k.mass), o = k.lod > 1 ? 0.06 : 0.02, t = k.lod ? 0.06 : 0.05;
  for (const w of k.detail.walls) {
    const ps = (w.fit?.panels ?? []).filter((p) => p.win && p.n && isStrip(p));
    const gable = ps.length === 2 && ps.every((p) => p.n === 1 && p.rows === 3);
    for (const p of ps) {
      const s0 = p.a, s1 = p.a + p.n * p.bw, first = 3 - p.rows, foot = low + first * pitch, base = foot - sill;
      const top = gable ? roof.eave + (roof.top - roof.eave) * 0.55 : k.mass.y1, last = Math.min(top, base + p.rows * pitch);
      const id = k.kit.id(`orchard-south|${pitch}|${p.win!.seed}`, { ...p.win!, floorH: pitch, w: p.bw - 0.06, h: H, sill, cols: 1, rows: 2, trimBits: 0, frame: FRAME.c, frameW: 0.07, group: 1, recess: 0.05 });
      k.m.paint(PALE, id, p.bw).wall(w.e, s0, s1, foot, last, 0, sill, o);
      if (top > last + 0.01) k.m.paint(PALE).wall(w.e, s0, s1, last, top, s0, 0, o);
      if (k.lod > 1) continue;
      k.m.paint(FRAME);
      for (let i = 0; i <= p.n; i++) bar(k, w.e, s0 + i * p.bw - t, s0 + i * p.bw + t, foot - 0.04, top, o + 0.02);
      bar(k, w.e, s0, s1, top - 0.08, top, o + 0.02);
      if (!k.lod) for (let r = 0; r < p.rows; r++) for (const y of [foot + r * pitch, foot + r * pitch + H]) bar(k, w.e, s0, s1, y - 0.04, y + 0.04, o + 0.02);
    }
  }
}

function fascia(k: MassSite) {
  const roof = k.detail.roof, wall = k.detail.style.wall, under: Surf = { s: SURF.plain, c: shade(wall.c, 0.7) };
  const rise = Math.max(0.5, roof.top - roof.eave);
  const drop = (p: P3, rake: boolean) => (rake ? 0.4 + 0.6 * Math.max(0, (p[1] - roof.eave) / rise) : 0.4);
  for (const { q, rake, inner } of roof.eaves) {
    const dn = (p: P3): P3 => [p[0], p[1] - drop(p, rake), p[2]];
    if (k.lod === 1) k.m.paint(under).faceTo(q.map((p): P3 => [p[0], p[1] - 0.18, p[2]]), 0, -1, 0);
    if (inner) continue;
    const a = q[3], b = q[2];
    let ox = a[0] - q[0][0], oz = a[2] - q[0][2];
    const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
    const out = (p: P3, d: number): P3 => [p[0] + ox * d, p[1], p[2] + oz * d];
    let A = out(a, 0.03), B = out(b, 0.03);
    let e = edgeAB([A[0], A[2]], [B[0], B[2]]);
    if (e.nx * ox + e.nz * oz < 0) { [A, B] = [B, A]; e = edgeAB([A[0], A[2]], [B[0], B[2]]); }
    const da = drop(A, rake), db = drop(B, rake);
    k.m.paint(wall).wall(e, 0, e.len, A[1] - da, A[1] - 0.12, 0, A[1] - da - roof.eave, 0, B[1] - 0.12, B[1] - db);
    k.m.paint(FRAME).wall(e, 0, e.len, A[1] - 0.12, A[1] + 0.02, 0, 0, 0, B[1] + 0.02, B[1] - 0.12);
    if (k.lod) continue;
    const C = out(a, -0.15), D = out(b, -0.15);
    k.m.paint(under);
    k.m.faceTo([dn(A), dn(B), dn(out(B, -0.18)), dn(out(A, -0.18))], 0, -1, 0);
    k.m.faceTo([dn(C), dn(D), [D[0], D[1] - 0.15, D[2]], [C[0], C[1] - 0.15, C[2]]], -ox, 0, -oz);
  }
}

export default {
  id: 'osm:way/174718434',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) if (p.win && isStrip(p)) { p.id = 0; p.wall = w.style.wall; }
  },
  draw(k) {
    if (k.mass.part === 0) strips(k);
    else if (k.mass.part === 1 && k.lod < 2) fascia(k);
  },
} satisfies Site;
