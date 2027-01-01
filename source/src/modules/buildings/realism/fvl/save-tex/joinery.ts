

export interface Part {
  n: number[]; t: number[]; x0: number; x1: number; y0: number; y1: number; o: number; area: number; lo: number[]; hi: number[];
}
export interface Entrance { wall: { e: { a: readonly number[]; tx: number; tz: number; nx: number; nz: number } }; s: number; w: number; h: number; ground: number; rise: number; seat?: number; leaf?: string }

export interface Assembly {   x: number; z: number; tx: number; tz: number; x0: number; x1: number; y0: number; y1: number; o0: number; o1: number }

const NEAR = 0.1, DEEP = 0.15;

const W = (q: Part) => q.x1 - q.x0, H = (q: Part) => q.y1 - q.y0;
const stile = (q: Part) => W(q) >= 0.05 && W(q) <= 0.32 && H(q) >= 1.2;
const rail = (q: Part) => W(q) >= 0.3 && W(q) <= 1.6 && H(q) >= 0.06 && H(q) <= 0.7 && W(q) > H(q);

function framed(g: Part[]) {
  const stiles = g.filter(stile), rails = g.filter(rail);
  if (stiles.length < 2 || rails.length < 2 || stiles.length > 16) return false;
  for (const r of rails) {
    const beside = (left: boolean) => stiles.some((s) => Math.abs(s.o - r.o) < 0.015 && Math.abs(left ? s.x1 - r.x0 : s.x0 - r.x1) < 0.02
      && s.y0 < r.y0 + 0.02 && s.y1 > r.y1 - 0.02 && H(s) > 1.7);
    if (!beside(true) || !beside(false)) continue;
    if (rails.some((s) => s !== r && Math.abs(s.x0 - r.x0) < 0.02 && Math.abs(s.x1 - r.x1) < 0.02 && Math.abs(s.o - r.o) < 0.015 && Math.abs(s.y0 - r.y0) > 0.5)) return true;
  }
  return false;
}

export function findJoinery(F: readonly Part[], doors: readonly Entrance[] = []): Assembly[] {
  const dirs = new Map<number, Part[]>(), tall = new Set<number>();
  for (const q of F) {
    if (Math.abs(q.n[1]) > 0.03 || q.area < 0.004 || W(q) > 6 || H(q) > 5) continue;
    const k = (Math.round((Math.atan2(q.n[2], q.n[0]) / Math.PI) * 40) + 80) % 80, l = dirs.get(k);
    if (l) l.push(q); else dirs.set(k, [q]);
    if (H(q) >= 1.2) tall.add(k);
  }
  const ways = doors.filter((d) => d.leaf !== 'overhead' && d.leaf !== 'open').map((d) => {
    const e = d.wall.e, s = d.seat ?? 0;
    return { x: e.a[0] + e.tx * d.s + e.nx * s, z: e.a[1] + e.tz * d.s + e.nz * s, nx: e.nx, nz: e.nz, y: d.ground + d.rise, w: d.w, h: d.h, wood: d.leaf === 'wood' || d.leaf === 'glazed_wood' };
  });
  const out: Assembly[] = [];
  for (const [k, l] of dirs) {
    if (l.length > 4000 || !tall.has(k)) continue;
    l.sort((a, b) => a.x0 - b.x0);
    const up = new Int32Array(l.length);
    for (let i = 0; i < l.length; i++) up[i] = i;
    const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < l.length; i++) {
      const A = l[i];
      for (let j = i + 1, seen = 0; j < l.length && seen < 160; j++) {
        const B = l[j];
        if (B.x0 > A.x1 + NEAR) break;
        seen++;
        if (Math.abs(A.o - B.o) > DEEP || B.y0 > A.y1 + NEAR || A.y0 > B.y1 + NEAR) continue;
        const a = root(i), b = root(j);
        if (a !== b) up[b] = a;
      }
    }
    const groups: (Part[] | undefined)[] = new Array(l.length);
    for (let i = 0; i < l.length; i++) { const r = root(i), g = groups[r]; if (g) g.push(l[i]); else groups[r] = [l[i]]; }
    for (const g of groups) {
      if (!g) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, o0 = Infinity, o1 = -Infinity, area = 0;
      for (const q of g) {
        x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); y0 = Math.min(y0, q.y0); y1 = Math.max(y1, q.y1);
        o0 = Math.min(o0, q.o); o1 = Math.max(o1, q.o); area += q.area;
      }
      const w = x1 - x0, h = y1 - y0, fill = area / Math.max(w * h, 1e-6);
      if (w < 0.6 || w > 6 || h < 1.6 || h > 5 || o1 - o0 > 0.3 || fill < 0.3) continue;
      const { n, t } = g[0], hl = Math.hypot(n[0], n[2]) || 1, nx = n[0] / hl, nz = n[2] / hl;
      const atDoor = ways.some((d) => {
        if (d.nx * nx + d.nz * nz < 0.95 || Math.abs(y0 - d.y) > 0.6) return false;
        const x = d.x * t[0] + d.z * t[2], o = d.x * nx + d.z * nz;
        if (x < x0 || x > x1 || o1 < o - 1.5 || o0 > o + 0.8 || w > Math.max(3, d.w + 3)) return false;
        let inner = 0;
        for (const q of g) if (q.y0 < d.y + d.h * 0.7) inner += Math.max(0, Math.min(q.x1, x + d.w * 0.4) - Math.max(q.x0, x - d.w * 0.4)) * H(q);
        if (inner < d.w * d.h * 0.2) return false;
        return d.wood ? w < d.w + 1.2 || framed(g) : framed(g);
      });
      if (!atDoor && !(w >= 0.7 && w <= 3 && h >= 1.9 && h <= 4 && fill > 0.5 && o1 - o0 < 0.2 && framed(g))) continue;
      out.push({ x: nx, z: nz, tx: t[0], tz: t[2], x0, x1, y0, y1, o0, o1 });
    }
  }
  return out;
}

export function joineryOf(A: readonly Assembly[], q: Part): number {
  const E = 0.03;
  for (let i = 0; i < A.length; i++) {
    const a = A[i];
    if (q.lo[1] < a.y0 - E || q.hi[1] > a.y1 + E) continue;
    const px = (q.lo[0] + q.hi[0]) / 2, pz = (q.lo[2] + q.hi[2]) / 2;
    const x = px * a.tx + pz * a.tz, o = px * a.x + pz * a.z;
    if (x < a.x0 - E || x > a.x1 + E || o < a.o0 - 0.15 || o > a.o1 + 0.1) continue;
    const facing = Math.abs(q.n[0] * a.x + q.n[2] * a.z) > 0.95;
    const reach = facing ? W(q) / 2 : 0;
    if (x - reach > a.x0 - E && x + reach < a.x1 + E) return i;
  }
  return -1;
}
