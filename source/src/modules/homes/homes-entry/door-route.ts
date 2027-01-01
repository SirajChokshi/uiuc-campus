
import type { XZ } from '../../../core/data.ts';
import { doorApproach } from '../../../core/moved-home.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Estate } from '../estate.ts';

const CELL = 0.25, PAD = 0.4, MARGIN = 6;
const AT = 4;
const LOW = 0.4, HIGH = 1.7;
const MOST = 400;

export type Routed = Pick<Estate, 'spec' | 'entrances' | 'b' | 'W' | 'walkIn' | 'entry'>;

class Heap {
  k: number[] = []; v: number[] = [];
  push(k: number, v: number) {
    const K = this.k, V = this.v;
    let i = K.length;
    K.push(k); V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      K[i] = K[p]; V[i] = V[p]; i = p;
    }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v, top = V[0], k = K.pop()!, v = V.pop()!, n = K.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && K[c + 1] < K[c]) c++;
      if (K[c] >= k) break;
      K[i] = K[c]; V[i] = V[c]; i = c;
    }
    K[i] = k; V[i] = v;
    return top;
  }
}

export class Ground {
  x0: number; z0: number; cell: number; nx: number; nz: number;
  solid: Uint8Array;

  constructor(e: Routed, y: number, other: (x: number, z: number) => boolean) {
    const { boxes, meshes, yaw } = e.spec;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const grow = (x: number, z: number) => { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); };
    const list: number[][] = [];
    for (const { c, s, yaw: a } of boxes) {
      if (c[1] + s[1] / 2 - y < LOW || c[1] - s[1] / 2 - y > HIGH) continue;
      const w = e.W(c), t = a + yaw, r = Math.hypot(s[0], s[2]) / 2 + PAD;
      list.push([w.x, w.z, s[0] / 2, s[2] / 2, Math.cos(t), Math.sin(t), r]);
      grow(w.x - r, w.z - r); grow(w.x + r, w.z + r);
    }
    for (const q of e.entrances) grow(q.at[0], q.at[1]);
    this.x0 = x0 - MARGIN; this.z0 = z0 - MARGIN;
    const W = x1 - x0 + 2 * MARGIN, D = z1 - z0 + 2 * MARGIN, cell = (this.cell = Math.max(CELL, Math.max(W, D) / MOST));
    const nx = (this.nx = Math.ceil(W / cell)), nz = (this.nz = Math.ceil(D / cell)), S = (this.solid = new Uint8Array(nx * nz));
    const pad = PAD + cell * 0.5;
    const each = (ax: number, az: number, bx: number, bz: number, f: (x: number, z: number) => boolean) => {
      const i0 = Math.max(0, Math.floor((ax - this.x0) / cell)), i1 = Math.min(nx - 1, Math.floor((bx - this.x0) / cell));
      const j0 = Math.max(0, Math.floor((az - this.z0) / cell)), j1 = Math.min(nz - 1, Math.floor((bz - this.z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (!S[k] && f(this.x0 + (i + 0.5) * cell, this.z0 + (j + 0.5) * cell)) S[k] = 1;
      }
    };
    for (const [x, z, hw, hd, cs, sn, r] of list) each(x - r - cell, z - r - cell, x + r + cell, z + r + cell, (u, v) => {
      const dx = u - x, dz = v - z;
      return Math.abs(dx * cs - dz * sn) <= hw + pad && Math.abs(dx * sn + dz * cs) <= hd + pad;
    });
    for (const { v, i } of meshes) for (let t = 0; t + 2 < i.length; t += 3) {
      const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
      const lo = Math.min(v[a + 1], v[b + 1], v[c + 1]) - y, hi = Math.max(v[a + 1], v[b + 1], v[c + 1]) - y;
      if (hi < LOW || lo > HIGH) continue;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const qx = uy * wz - uz * wy, qy = uz * wx - ux * wz, qz = ux * wy - uy * wx;
      if (qy * qy > 0.5 * (qx * qx + qy * qy + qz * qz)) continue;
      const P = [a, b, c].map((k) => e.W([v[k], v[k + 1], v[k + 2]]));
      for (let k = 0; k < 3; k++) {
        const p = P[k], q = P[(k + 1) % 3], dx = q.x - p.x, dz = q.z - p.z, l = dx * dx + dz * dz || 1;
        each(Math.min(p.x, q.x) - pad, Math.min(p.z, q.z) - pad, Math.max(p.x, q.x) + pad, Math.max(p.z, q.z) + pad, (u, w) => {
          const s = Math.min(1, Math.max(0, ((u - p.x) * dx + (w - p.z) * dz) / l));
          return Math.hypot(u - p.x - dx * s, w - p.z - dz * s) <= pad;
        });
      }
    }
    each(this.x0, this.z0, this.x0 + W, this.z0 + D, other);
  }

  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  centre(k: number): XZ { return [this.x0 + ((k % this.nx) + 0.5) * this.cell, this.z0 + (Math.floor(k / this.nx) + 0.5) * this.cell]; }
  free(x: number, z: number) { const k = this.at(x, z); return k < 0 || !this.solid[k]; }

  clear(a: XZ, b: XZ) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (this.cell * 0.5));
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      if (!this.free(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false;
    }
    return true;
  }

  near(p: XZ, r: number) {
    const k = this.at(p[0], p[1]);
    if (k < 0 || !this.solid[k]) return k;
    const n = Math.ceil(r / this.cell), i0 = k % this.nx, j0 = Math.floor(k / this.nx);
    let best = -1, bd = Infinity;
    for (let j = Math.max(0, j0 - n); j <= Math.min(this.nz - 1, j0 + n); j++) for (let i = Math.max(0, i0 - n); i <= Math.min(this.nx - 1, i0 + n); i++) {
      const q = j * this.nx + i, d = Math.hypot(i - i0, j - j0);
      if (!this.solid[q] && d < bd) { bd = d; best = q; }
    }
    return best;
  }

  way(a: XZ, b: XZ): XZ[] | null {
    const from = this.near(a, 1.5), to = this.near(b, 1.5), { nx, nz, solid } = this;
    if (from < 0 || to < 0) return null;
    const ti = to % nx, tj = Math.floor(to / nx), cost = new Float32Array(nx * nz).fill(Infinity), was = new Int32Array(nx * nz).fill(-1), H = new Heap();
    const h = (i: number, j: number) => Math.hypot(i - ti, j - tj);
    cost[from] = 0; H.push(h(from % nx, Math.floor(from / nx)), from);
    while (H.k.length) {
      const k = H.pop();
      if (k === to) break;
      const i = k % nx, j = (k - i) / nx, c = cost[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const u = i + di, v = j + dj, q = v * nx + u;
        if (u < 0 || v < 0 || u >= nx || v >= nz || solid[q]) continue;
        if (di && dj && (solid[j * nx + u] || solid[v * nx + i])) continue;
        const n = c + (di && dj ? Math.SQRT2 : 1);
        if (n < cost[q] - 1e-4) { cost[q] = n; was[q] = k; H.push(n + h(u, v), q); }
      }
    }
    if (cost[to] === Infinity) return null;
    const cells: XZ[] = [];
    for (let k = to; k >= 0; k = was[k]) cells.push(this.centre(k));
    cells.reverse();
    const out: XZ[] = [a, cells[0]];
    for (let i = 0; i < cells.length - 1;) {
      let j = cells.length - 1;
      while (j > i + 1 && !this.clear(cells[i], cells[j])) j--;
      out.push(cells[j]);
      i = j;
    }
    out.push(b);
    if (out.length > 2 && this.clear(out[0], out[2])) out.splice(1, 1);
    const n = out.length;
    if (n > 2 && this.clear(out[n - 3], out[n - 1])) out.splice(n - 2, 1);
    return out;
  }
}

export function around(G: Ground, route: XZ[], door: XZ): XZ[] {
  const n = route.length;
  let k = n - 1;
  while (k > 0 && G.at(route[k - 1][0], route[k - 1][1]) >= 0) k--;
  let start = route[k];
  if (k > 0) {
    const a = route[k - 1], b = route[k], m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / G.cell);
    for (let i = 0; i <= m; i++) {
      const p: XZ = [a[0] + ((b[0] - a[0]) * i) / m, a[1] + ((b[1] - a[1]) * i) / m];
      if (G.at(p[0], p[1]) >= 0 && G.free(p[0], p[1])) { start = p; break; }
    }
  }
  let open = G.clear(start, route[k]) && G.clear(route[n - 1], door);
  for (let i = k; open && i < n - 1; i++) open = G.clear(route[i], route[i + 1]);
  if (open) return route;
  const end = route[n - 1], tail = Math.hypot(end[0] - door[0], end[1] - door[1]) > 0.05 ? [end] : [];
  const kept: XZ[] = [start];
  for (let i = k; i < n - 1 && G.clear(kept[kept.length - 1], route[i]); i++) kept.push(route[i]);
  const last = kept[kept.length - 1], next = route[k + kept.length - 1];
  if (next) {
    const m = Math.ceil(Math.hypot(next[0] - last[0], next[1] - last[1]) / G.cell);
    let stop = last;
    for (let i = 1; i <= m; i++) {
      const p: XZ = [last[0] + ((next[0] - last[0]) * i) / m, last[1] + ((next[1] - last[1]) * i) / m];
      if (!G.free(p[0], p[1])) break;
      stop = p;
    }
    const way = G.way(stop, door);
    if (way) {
      const out = [...route.slice(0, k), ...kept];
      let j = 1;
      while (j + 1 < way.length && G.clear(last, way[j + 1])) j++;
      if (!G.clear(last, way[j])) out.push(stop);
      return [...out, ...way.slice(j), ...tail];
    }
  }
  const way = G.way(start, door);
  return way ? [...route.slice(0, k), ...way, ...tail] : route;
}

export function along(laid: XZ[], from: XZ, to: XZ, route: (a: XZ, b: XZ) => XZ[]): XZ[] | null {
  const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const tail = gap(laid[laid.length - 1], to) > 0.05 ? [to] : [];
  let k = 0;
  for (let i = 1; i < laid.length; i++) if (gap(laid[i], from) < gap(laid[k], from)) k = i;
  if (k > 0 && gap(laid[k], from) < AT) return [from, ...laid.slice(k), ...tail];
  const r = route(from, laid[0]);
  return r.length < 2 ? null : [...r, ...laid.slice(gap(r[r.length - 1], laid[0]) > 0.05 ? 0 : 1), ...tail];
}

export function routeToDoors(ctx: Pick<Ctx, 'services' | 'geo'>, homes: readonly Routed[]) {
  const world = ctx.services.world;
  if (!world || typeof world.route !== 'function' || !homes.length) return;
  const route = world.route.bind(world), grids = new Map<string, { g: Ground; meshes: number }>();
  const doors = homes.flatMap((e, h) => e.entrances.map((q, i) => {
    const out = i === 0 ? e.walkIn().outside.at : q.at;
    const laid = i ? [] : doorApproach(e.entry?.extra).map((p): XZ => { const w = e.W(p); return [w.x, w.z]; });
    if (laid.length) laid.push([out[0], out[1]]);
    return { e, key: `${h}:${i}`, out, at: q.at, y: e.spec.entrances[i].p[1], laid };
  }));
  const find = (p: XZ) => {
    let best: (typeof doors)[number] | null = null, bd = AT;
    for (const d of doors) {
      const g = Math.min(Math.hypot(d.out[0] - p[0], d.out[1] - p[1]), Math.hypot(d.at[0] - p[0], d.at[1] - p[1]));
      if (g < bd) { bd = g; best = d; }
    }
    return best;
  };
  const grid = (d: (typeof doors)[number]) => {
    const had = grids.get(d.key), meshes = d.e.spec.meshes.length;
    if (had && had.meshes === meshes) return had.g;
    const g = new Ground(d.e, d.y, (x, z) => {
      const b = ctx.geo?.buildingAt?.(x, z);
      return !!b && b.id !== d.e.b.id;
    });
    grids.set(d.key, { g, meshes });
    return g;
  };
  world.route = (from, to, mode) => {
    if (mode !== 'walk') return route(from, to, mode);
    const b = find(to), a = find(from);
    if ((!a && !b) || (a && b && a.e === b.e)) return route(from, to, mode);
    const walk = (u: XZ, v: XZ): XZ[] => route(u, v, mode);
    const leave = (u: XZ, v: XZ): XZ[] => {
      const laid = a?.laid.length ? along(a.laid, v, u, (x, y) => walk(y, x).slice().reverse()) : null;
      if (laid) return laid.reverse();
      const r = walk(u, v);
      return a && r.length > 1 ? around(grid(a), r.slice().reverse(), a.out).reverse() : r;
    };
    try {
      const laid = b?.laid.length ? along(b.laid, from, to, leave) : null;
      if (laid) return laid;
      const r = leave(from, to);
      return b && r.length > 1 ? around(grid(b), r, b.out) : r;
    } catch (e) { console.warn('[homes] route to the door', e); return walk(from, to); }
  };
}
