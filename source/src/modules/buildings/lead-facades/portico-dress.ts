import { SURF, at, isBrick, isStone, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Colonnade, Door, Model } from '../model.ts';
import type { Edge } from '../poly.ts';



interface Gen { m: MeshBuf; col: MeshBuf | null; lod: number; fine: boolean; model: Model }

const tint = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
const hand = (m: Model) => !!m.b.provenance?.overridden?.includes('columns');

const light = (m: Model, k: Colonnade) => k.kind === 'porch_posts' && k.h <= 3.6 && !hand(m);

export function painted(m: Model, k: Colonnade | undefined, s: Surf): Surf {
  if (!k || hand(m)) return s;
  return s.s === SURF.wood || (light(m, k) && k.door?.kind === 'portico' && (isStone(s.s) || isBrick(s.s))) ? { c: s.c, s: SURF.plain } : s;
}

function frustum(m: MeshBuf, e: Edge, s: number, o: number, y0: number, y1: number, r0: number, r1: number) {
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const [a, b] = C[i], [c, d] = C[(i + 1) & 3], u = (a + c) / 2, v = (b + d) / 2;
    m.faceTo([at(e, s + a * r0, y0, o + b * r0), at(e, s + c * r0, y0, o + d * r0), at(e, s + c * r1, y1, o + d * r1), at(e, s + a * r1, y1, o + b * r1)], e.tx * u + e.nx * v, 0, e.tz * u + e.nz * v);
  }
}

export function squareColumn(c: Gen, k: Colonnade, e: Edge, s: number, o: number, y0: number, y1: number) {
  const r = k.r, H = y1 - y0, m = c.m;
  if (k.order !== 'square' || k.kind === 'piers' || c.lod > 0 || c.col || !c.fine || H < 1.8 || r < 0.06 || k.surf.s === SURF.metal || isBrick(k.surf.s) || !k.door || c.model.site) return false;
  const [x, , z] = at(e, s, 0, o), surf = painted(c.model, k, k.surf), box = (w: number, a: number, b: number, open: number) => m.box(x, a, z, w * 2, b - a, w * 2, e.tx, e.tz, open);
  const u = Math.min(r, 0.45), base = Math.max(0.14, u * 0.7), cap = Math.max(0.1, u * 0.6), top = r * 0.88;
  m.paint(tint(surf, 0.94));
  box(r * 1.15, y0, y0 + base, 1);
  m.paint(surf);
  frustum(m, e, s, o, y0 + base, y0 + base + u * 0.35, r * 1.1, r);
  const a = y0 + base + u * 0.35, b = y1 - cap - u * 0.3;
  frustum(m, e, s, o, a, b, r, top);
  frustum(m, e, s, o, b, y1 - cap, top, r * 1.08);
  box(r * 1.15, y1 - cap, y1, 2);
  if (r >= 0.2) {
    const n = b - u * 0.7, w = r + ((top - r) * (n - a)) / (b - a);
    m.paint(tint(surf, 0.9));
    box(w + 0.025, n, n + 0.06, 0);
    m.paint(tint(surf, 0.86));
    const lo = a + u * 0.8, hi = n - u * 0.6, W = (y: number) => r + ((top - r) * (y - a)) / (b - a) + 0.006;
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const P = (t: number, y: number): P3 => { const w2 = W(y); return at(e, s + (p ? p * w2 : t * w2 * 0.55), y, o + (q ? q * w2 : t * w2 * 0.55)); };
      m.faceTo([P(-1, lo), P(1, lo), P(1, hi), P(-1, hi)], e.tx * p + e.nx * q, 0, e.tz * p + e.nz * q);
    }
  }
  return true;
}

const framed = new WeakMap<Colonnade, Colonnade>();

export function porticoPosts(m: Model, k: Colonnade): Colonnade {
  const o = k.door;
  if (!o || o.kind !== 'portico' || k.arc || k.at.length < 3) return k;
  const known = framed.get(k);
  if (known) return known;
  const half = o.w / 2 + k.r + 0.15, a = k.at[0], b = k.at[k.at.length - 1], L = o.s - half, R = o.s + half;
  const blocks = (s: number) => Math.abs(s - o.s) < o.w / 2 + k.r * 0.8;
  const pitch = Math.max(1.2, k.r * 4);
  let out = k;
  if (!k.path && !m.site && k.at.slice(1, -1).some(blocks) && L - a >= pitch && b - R >= pitch) {
    const side = (from: number, to: number, n: number) => { const parts = Math.max(1, Math.min(n, Math.floor(Math.abs(to - from) / pitch))); return Array.from({ length: parts }, (_, i) => from + ((to - from) * (i + 1)) / parts); };
    const inner = k.at.length - 2, left = Math.ceil(inner / 2);
    const next = [a, ...side(a, L, left), ...side(b, R, inner - left).reverse(), b];
    if (next.length === k.at.length || (!hand(m) && !k.src.spacing)) out = { ...k, at: next };
  }
  framed.set(k, out);
  return out;
}

export const porticoBeam = (m: Model, k: Colonnade, th: number) => (light(m, k) ? Math.min(th, m.b.name && k.door?.main ? 0.45 : 0.3) : th);

export function porticoRoof(c: Gen, o: Door, e: Edge, s0: number, s1: number, t: number, th: number, d: number) {
  const k = o.cols!, m = c.m, surf = painted(c.model, k, k.surf);
  if (c.lod > 0 || c.col || !c.fine || c.model.site) { m.paint(surf).ebox(e, s0, s1, t, t + th, 0, d); return; }
  const lip = Math.min(0.12, th * 0.25);
  m.paint(surf).ebox(e, s0, s1, t, t + th - lip, 0, d, 2);
  m.ebox(e, s0 - 0.06, s1 + 0.06, t + th - lip, t + th, 0, d + 0.06);
  const inset = Math.min(0.3, k.r * 2 + 0.1), y = t - 0.008;
  m.paint({ c: shade(surf.c, 0.9), s: SURF.siding }).faceTo([at(e, s0 + inset, y, 0), at(e, s1 - inset, y, 0), at(e, s1 - inset, y, d - inset), at(e, s0 + inset, y, d - inset)], 0, -1, 0);
}
