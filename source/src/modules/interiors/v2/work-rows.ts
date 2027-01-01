import { overlaps, rArea, type Rect } from '../geom.ts';
import { axis, inward, type Axis, type Kit, type Yard } from './work-floor.ts';

export interface Gauge {
  aisle: number; edge: number; side: number; longest: number; least: number;
  pair: boolean;
  gap?: number;
  most: number;
}
interface Row { A: Axis; c: number; a: number; n: number; row: number }

function rowsAlong(Y: Yard, k: Kit, G: Gauge, A: Axis, box: Rect, avoid: Rect[], bound = false): Row[] {
  const r = Y.r, d = G.pair ? 2 * k.d : k.d, aisle = Math.max(G.aisle, 0.7 + 2.2 * Y.f.plan.grid.cell), pitch = d + aisle, step = k.w + (G.gap ?? 0);
  const [q0, q1, c0, c1] = A.span(box), [b0, b1, e0, e1] = bound ? [q0, q1, c0, c1] : A.span(r.box), n = inward(Y), door = Y.door && A.of(Y.door.at);
  const ahead = n && Math.abs(A.of(n)[0]) > 0.7 ? door![1] : undefined, flank = n && ahead === undefined ? door![0] : undefined;
  const room = c1 - c0 - 2 * G.side, count = Math.floor((room + aisle) / pitch + 1e-6);
  if (count < 1) return [];
  const first = c0 + G.side + (room - (count * pitch - aisle)) / 2 + d / 2;
  let shift = 0;
  if (ahead !== undefined && count > 1) {
    const i = Math.min(count - 2, Math.max(0, Math.round((ahead - first) / pitch - 0.5))), s = ahead - (first + (i + 0.5) * pitch);
    if (Math.abs(s) < (room - (count * pitch - aisle)) / 2 + G.side - Math.min(G.side, 1.4)) shift = s;
  }
  const cs: number[] = [];
  for (let i = 0; i < count; i++) cs.push(first + shift + i * pitch);
  for (let c = cs[0] - pitch; c > e0; c -= pitch) cs.push(c);
  for (let c = first + shift + count * pitch; c < e1; c += pitch) cs.push(c);

  const cross = Math.max(1.8, aisle - step * 0.6), lo = q0 + G.edge, hi = q1 - G.edge, marks = [lo, ...(flank !== undefined && flank - lo > 6 && hi - flank > 6 ? [flank] : []), hi], cuts = marks.slice(1, -1);
  for (let i = 0; i + 1 < marks.length; i++) {
    const m = Math.ceil((marks[i + 1] - marks[i]) / ((G.longest + cross) * 1.15));
    for (let j = 1; j < m; j++) cuts.push(marks[i] + (j * (marks[i + 1] - marks[i])) / m);
  }
  const walk = Math.min(aisle, 1.6), start = lo - Math.floor((lo - b0) / step) * step, out: Row[] = [];
  cs.forEach((c, row) => {
    const band = A.rect(b0, b1, c - d / 2 - walk, c + d / 2 + walk), near = [...Y.held, ...avoid].filter((z) => overlaps(z, band)), solid = Y.taken.filter((z) => overlaps(z, band));
    let from = 0, len = 0;
    const close = () => { if (len >= G.least) out.push({ A, c, a: from, n: len, row }); len = 0; };
    for (let a = start; a + k.w <= b1; a += step) {
      const q = A.rect(a, a + k.w, c - d / 2, c + d / 2), wide = A.rect(a, a + k.w, c - d / 2 - walk, c + d / 2 + walk);
      const ok = !cuts.some((m) => a < m + cross / 2 && a + k.w > m - cross / 2) && Y.inside(A.rect(a - G.edge, a + k.w + G.edge, c - d / 2, c + d / 2)) && Y.inside(wide)
        && !near.some((z) => overlaps(z, q)) && !solid.some((z) => overlaps(z, wide));
      if (ok) { if (!len) from = a; len++; } else close();
    }
    close();
  });
  return out;
}

export function rows(Y: Yard, k: Kit, G: Gauge, o: { box?: Rect; along?: Axis; pick?: (i: number, row: number) => Kit; paint?: boolean; lines?: number } = {}): number {
  const box = o.box ?? Y.r.inner, n = inward(Y), worth = (l: Row[]) => l.reduce((t, q) => t + Math.max(0, q.n * k.w - 1.5), 0);
  const first = o.along ?? (n && Math.max(Math.abs(n[0]), Math.abs(n[1])) > 0.7 ? axis(Math.abs(n[0]) > 0.7) : Y.long);
  let list = rowsAlong(Y, k, G, first, box, [], !!o.box);
  if (!o.along) { const other = rowsAlong(Y, k, G, axis(!first.X), box, [], !!o.box); if (worth(other) > worth(list) * 1.3) list = other; }
  if (!list.length) return 0;
  const d = G.pair ? 2 * k.d : k.d, per = G.pair ? 2 : 1, step = k.w + (G.gap ?? 0);
  if (!o.box && Y.r.area > rArea(Y.r.inner) * 1.2) {
    const avoid = list.map((q) => q.A.rect(q.a - G.edge, q.a + q.n * step + G.edge, q.c - d / 2 - G.aisle, q.c + d / 2 + G.aisle));
    list = [...list, ...rowsAlong(Y, k, { ...G, least: G.least + 1 }, axis(!list[0].A.X), Y.r.box, avoid)];
  }
  const scale = Math.min(1, G.most / list.reduce((t, q) => t + q.n * per, 0));
  let made = 0;
  for (const q of list) {
    const m = Math.max(1, Math.round(q.n * scale)), a0 = q.a + Math.floor((q.n - m) / 2) * step;
    for (let i = 0; i < m; i++) for (const s of G.pair ? [-1, 1] : [q.row % 2 ? -1 : 1]) {
      const p = o.pick?.(made, q.row) ?? k;
      if (Y.put(p.at(q.A.pt(a0 + i * step + k.w / 2, q.c + (G.pair ? (s * k.d) / 2 : 0)), q.A.pt(0, s), (i * 7 + q.row * 5 + s + 1 + (i >> 2)) % 12))) made++;
    }
    if (o.paint) for (const s of [-1, 1]) {
      const c = q.c + s * (d / 2 + 0.35);
      Y.paint(q.A.rect(a0, a0 + m * step, c - 0.05, c + 0.05), o.lines);
    }
  }
  return made;
}
