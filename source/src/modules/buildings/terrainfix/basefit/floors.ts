
import { at, bowArc, edgeAB, outAt, pt2, shade, type MeshBuf } from '../../mesh.ts';
import type { City, Model, Wall } from '../../model.ts';
import type { Balcony, Panel } from '../../place.ts';
import type { Edge } from '../../poly.ts';

type Ground = (x: number, z: number) => number;
const PAVE = 0.04;
const CLEAR = 0.05;
const DECK = 0.08;

const recesses = new WeakMap<Panel, { ground: Ground; least: number }>();
const plinths = new WeakMap<Balcony, number>();

function range(ground: Ground, e: Edge, s0: number, s1: number, o0: number, o1: (s: number) => number) {
  let lo = Infinity, hi = -Infinity;
  const n = Math.min(40, Math.max(2, Math.ceil((s1 - s0) / 1)));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, end = o1(s);
    for (let k = 0; k <= 3; k++) { const y = ground(...pt2(e, s, o0 + ((end - o0) * k) / 3)); if (y < lo) lo = y; if (y > hi) hi = y; }
  }
  return { lo, hi };
}

function fitBalcony(ground: Ground, w: Wall, b: Balcony, base: number) {
  if (b.access || b.kind === 'frame' || b.y > base + 0.3) return;
  const top = b.y + b.h;
  if (b.kind === 'loggia') {
    const { hi } = range(ground, w.e, b.s0, b.s1, -b.depth, () => 0.1);
    if (hi < b.y - 0.01) return;
    const room = Math.min(b.h, 2.1), head = Math.min(top + 0.2, Math.max(top, hi + CLEAR + room)), y = Math.min(hi + CLEAR, head - Math.min(b.h, 1.8));
    if (y <= b.y) return;
    for (const c of w.fit!.cuts) if (!c.coat && Math.abs(c.y0 - b.y) < 0.01 && Math.abs(c.s0 - b.s0) < 0.01 && Math.abs(c.s1 - b.s1) < 0.01) { c.y0 = y; c.y1 = head; }
    b.y = y; b.h = head - y;
    return;
  }
  const arc = b.curved ? bowArc(b.s0, b.s1, b.depth, 14) : undefined;
  const { lo, hi } = range(ground, w.e, b.s0, b.s1, 0, (s) => (arc ? outAt(arc, s) : b.depth));
  if (b.y - hi > 1.2) return;
  const y = Math.min(Math.max(b.y, hi + CLEAR - DECK), top - Math.min(b.h, 2));
  if (y > b.y) { b.y = y; b.h = top - y; }
  if (lo < b.y - 0.1) plinths.set(b, lo - 0.3);
}

export function fitFloors(city: City, m: Model) {
  if (!(m.b.panels || m.b.balconies) || !m.detail) return;
  const ground: Ground = (x, z) => city.groundY(x, z);
  m.detail.forEach((d, i) => {
    const q = m.masses[i];
    if (!q.grounded) return;
    for (const w of d.walls) {
      if (!w.fit) continue;
      for (const p of w.fit.panels) if (p.depth < -0.01 && p.y0 <= q.y0 + 0.01) {
        const held = (m.columns ?? []).filter((k) => k.under && k.wall === w && k.out < 0 && k.at.some((s) => s > p.s0 && s < p.s1));
        recesses.set(p, { ground, least: held.length ? Math.min(...held.map((k) => k.y0)) : -Infinity });
      }
      for (const b of w.fit.balconies) fitBalcony(ground, w, b, q.y0);
    }
  });
}

export function paveRecess(buf: MeshBuf, p: Panel, e: Edge, s0: number, s1: number, depth: number): boolean {
  const R = recesses.get(p);
  if (!R) return false;
  const { ground, least } = R;
  const n = Math.min(60, Math.max(1, Math.ceil((s1 - s0) / 2))), k = Math.min(6, Math.max(1, Math.ceil(-depth / 2)));
  const P = (i: number, j: number) => { const s = s0 + ((s1 - s0) * i) / n, o = (depth * j) / k; return at(e, s, Math.max(least, ground(...pt2(e, s, o))) + PAVE, o); };
  const drop = least > -Infinity ? 2 : 0.4;
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    buf.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
    if (j === 0) { const a = P(i, 0), b = P(i + 1, 0); buf.wall(e, s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n, a[1] - drop, a[1], 0, 0, 0, b[1], b[1] - drop); }
  }
  return true;
}

export function patioPlinth(buf: MeshBuf, b: Balcony, e: Edge, far: boolean) {
  const low = plinths.get(b);
  if (low === undefined) return;
  buf.paint({ c: shade(b.surf.c, 0.8), s: b.surf.s });
  if (b.curved) {
    const o = bowArc(b.s0, b.s1, b.depth, far ? 6 : 14).map(([s, d]) => pt2(e, s, d));
    for (let i = 1; i < o.length; i++) { const f = edgeAB(o[i - 1], o[i]); buf.wall(f, 0, f.len, low, b.y - 0.1, 0, low); }
  }
  else buf.ebox(e, b.s0, b.s1, low, b.y - 0.1, 0, b.depth, 3);
}
