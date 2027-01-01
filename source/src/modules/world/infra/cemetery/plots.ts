import type { XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import { sideW } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { bbox, clamp, hashStr, noise, rng } from '../../util.ts';
import { KNOWN, PLAIN, type Survey } from './known.ts';
import { FORMS, type Form, type Stance } from './stones.ts';

export const isCemetery = (z: Zone) => z.a.tags?.landuse === 'cemetery' || z.a.tags?.amenity === 'grave_yard';

const CELL = 0.5;

class Ground {
  x0: number; z0: number; w: number; h: number; shut: Uint8Array;
  constructor(z: Zone) {
    this.x0 = z.b.minX; this.z0 = z.b.minZ; this.w = Math.ceil((z.b.maxX - z.b.minX) / CELL); this.h = Math.ceil((z.b.maxZ - z.b.minZ) / CELL);
    this.shut = new Uint8Array(this.w * this.h).fill(1);
    this.fill(z.poly, 0);
  }
  fill(poly: XZ[][], v: number) {
    const rows: number[][] = [];
    for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, az] = r[j], [bx, bz] = r[i];
      if (az === bz) continue;
      const q0 = Math.max(0, Math.ceil((Math.min(az, bz) - this.z0) / CELL - 0.5)), q1 = Math.min(this.h - 1, Math.ceil((Math.max(az, bz) - this.z0) / CELL - 0.5) - 1);
      for (let q = q0; q <= q1; q++) (rows[q] ??= []).push(ax + ((bx - ax) * (this.z0 + (q + 0.5) * CELL - az)) / (bz - az));
    }
    rows.forEach((xs, q) => {
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, Math.ceil((xs[i] - this.x0) / CELL - 0.5)), b = Math.min(this.w, Math.ceil((xs[i + 1] - this.x0) / CELL - 0.5));
        if (b > a) this.shut.fill(v, q * this.w + a, q * this.w + b);
      }
    });
  }
  keep(a: XZ, b: XZ, r: number) {
    const q0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r - this.z0) / CELL)), q1 = Math.min(this.h - 1, Math.floor((Math.max(a[1], b[1]) + r - this.z0) / CELL));
    if (q1 < q0) return;
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
    for (let q = q0; q <= q1; q++) {
      const z = this.z0 + (q + 0.5) * CELL;
      let lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
      if (Math.abs(dz) > r) {
        const t0 = clamp((z - r - a[1]) / dz, 0, 1), t1 = clamp((z + r - a[1]) / dz, 0, 1), u = a[0] + dx * t0, v = a[0] + dx * t1;
        lo = Math.min(u, v); hi = Math.max(u, v);
      }
      const p0 = Math.max(0, Math.floor((lo - r - this.x0) / CELL)), p1 = Math.min(this.w - 1, Math.floor((hi + r - this.x0) / CELL));
      for (let p = p0; p <= p1; p++) {
        const x = this.x0 + (p + 0.5) * CELL, t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1), ex = x - a[0] - dx * t, ez = z - a[1] - dz * t;
        if (ex * ex + ez * ez < r * r) this.shut[q * this.w + p] = 1;
      }
    }
  }
  line(p: XZ[], r: number, closed = false) { for (let i = closed ? 0 : 1; i < p.length; i++) this.keep(p[(i + p.length - 1) % p.length], p[i], r); }
  open(x: number, z: number) {
    const p = Math.floor((x - this.x0) / CELL), q = Math.floor((z - this.z0) / CELL);
    return p >= 0 && q >= 0 && p < this.w && q < this.h && !this.shut[q * this.w + p];
  }
}

function groundOf(M: Model, z: Zone, S: Survey) {
  const G = new Ground(z), b = z.b;
  const meets = (o: typeof b, m = 10) => o.maxX > b.minX - m && o.minX < b.maxX + m && o.maxZ > b.minZ - m && o.minZ < b.maxZ + m;
  const near = (p: XZ, m = 10) => p[0] > b.minX - m && p[0] < b.maxX + m && p[1] > b.minZ - m && p[1] < b.maxZ + m;
  for (const r of z.poly) G.line(r, 3.5, true);
  for (const r of S.bare ?? []) G.fill([r], 1);
  for (const o of M.zones.list) {
    if (o.pri <= z.pri || !meets(o.b, 0) || o.a.kind === 'grass' || o.a.kind === 'park') continue;
    G.fill(o.poly, 1); G.line(o.poly[0], 2, true);
  }
  for (const st of M.L.streets) {
    const e = st.e;
    if (e.hidden || !e.line.p.some((q) => near(q, 150)) || !meets(bbox(e.line.p), 20)) continue;
    const verge = Math.max(sideW(st.side[0]), sideW(st.side[1]));
    G.line(e.line.p, e.hw + verge + (e.cls === 'drive' ? (e.rank > 1 ? 4 : 1.6) : 1.4));
  }
  for (const j of M.L.junctions) if (j.ring.length > 2 && near(j.ring[0], 40)) { G.fill([j.ring], 1); G.line(j.ring, 1.6, true); }
  for (const q of M.input.buildings) {
    const r = q.polygon?.[0];
    if (!r?.length || !near(r[0], 80) || !meets(bbox(r), 6)) continue;
    G.fill([r], 1); G.line(r, 6, true);
    for (const d of q.entrances ?? []) if (d.at) G.keep(d.at, d.at, 8);
  }
  for (const p of M.input.props) {
    if (!p?.at || !near(p.at)) continue;
    const tall = p.height ?? 12, crown = p.radius ?? tall * 0.4;
    const r = p.kind === 'tree' ? (tall < 9 ? clamp(crown * 0.9, 3, 6) : clamp(crown * 0.4, 3, 4.5)) : p.landmark ? Math.max(p.radius ?? 3, 3) : 1.5;
    G.keep(p.at, p.at, r);
  }
  for (const it of M.F.items) if (near([it.x, it.z])) G.keep([it.x, it.z], [it.x, it.z], 1.5);
  for (const f of M.F.barriers) if (f.pts.length > 1 && meets(bbox(f.pts))) G.line(f.pts, 1.2);
  for (const R of S.rounds ?? []) for (const a of R.aisles ?? []) {
    const t = (a * Math.PI) / 180;
    G.keep(R.at, [R.at[0] + Math.cos(t) * R.r, R.at[1] + Math.sin(t) * R.r], 2.2);
  }
  return G;
}

const MARBLE = [0xe4e1d8, 0xd4d2ca, 0xc9c6bb, 0xdcd8cc, 0xbfbeb8];
const GRANITE = [0xa9aaab, 0x9a9b9d, 0xb7b5b0, 0x8f9194, 0xa4a2a0, 0xb08a7e, 0x9c7468, 0xb8928a, 0x5d5c5e, 0x6e6d6c, 0xcfc9bf];
const MONUMENT = [0xbdbcb8, 0xa9aaab, 0xb08a7e, 0xa67a6c, 0x9c7468, 0x77787a, 0xcfcbc2];

const pick = <T>(R: () => number, all: T[]) => all[Math.floor(R() * all.length)];

interface Spot { x: number; z: number;   ux: number; uz: number }

export function plotsOf(M: Model, z: Zone, refuse: (x: number, y: number) => boolean = () => false): Stance[] {
  const S = KNOWN[z.a.id] ?? PLAIN, seed = hashStr(`cemetery:${z.a.id}`) ^ M.input.seed, R = rng(seed), G = groundOf(M, z, S);
  const total = S.forms.reduce((s, f) => s + f[1], 0), out: Stance[] = [];
  const choose = (): Form => { let v = R() * total; for (const [f, w] of S.forms) if ((v -= w) < 0) return f; return S.forms[0][0]; };
  const ox = (z.b.minX + z.b.maxX) / 2, oz = (z.b.minZ + z.b.maxZ) / 2, reach = Math.hypot(z.b.maxX - ox, z.b.maxZ - oz);
  const sections = [...(S.rounds ?? []), ...(S.askew ?? [])];
  const sectionAt = (x: number, y: number) => sections.find((c) => Math.hypot(x - c.at[0], y - c.at[1]) < c.r);

  const row = (spots: (Spot | null)[]) => {
    let run = 0, kin: Form = 'tablet', hue = 0, full = 0;
    const shift = (R() - 0.5) * 0.5;
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i];
      if (--run < 0) {
        run = 1 + Math.floor(R() * 4); kin = choose(); hue = R();
        full = R() < 0.2 ? 0.2 : 1.2;
        if (FORMS[kin].tall) kin = 'marker';
      }
      if (!p) continue;
      let fill = S.fill * full * (0.75 + 0.5 * noise(p.x / 45, p.z / 45, seed));
      for (const t of S.thin ?? []) if (p.z > t.z) fill *= t.k;
      if (R() > fill) continue;
      const form = R() < 0.55 ? kin : choose(), F = FORMS[form], tall = !!F.tall;
      const wide = form === 'companion';
      if (wide && !spots[i + 1]) continue;
      const along = (wide ? S.plot / 2 : 0) + (R() - 0.5) * 0.3, across = shift + (R() - 0.5) * 0.24 + (form === 'marker' ? 0.5 : 0);
      if (wide) i++;
      const nx = -p.uz, nz = p.ux, x = p.x + p.ux * along + nx * across, zz = p.z + p.uz * along + nz * across;
      const size = tall ? 0.8 + R() * 0.45 : 0.85 + R() * 0.3, sw = tall ? size : size * (0.9 + R() * 0.2), sh = tall ? size * (0.9 + R() * 0.25) : 0.8 + R() * 0.4, sd = tall ? size : 0.9 + R() * 0.3;
      const half = (F.w * sw) / 2 + (tall ? 0.3 : 0.05);
      if (!G.open(x, zz) || !G.open(x + p.ux * half, zz + p.uz * half) || !G.open(x - p.ux * half, zz - p.uz * half) || refuse(x, zz)) continue;
      const old = form === 'tablet' || form === 'gable', set = tall ? MONUMENT : old ? MARBLE : GRANITE;
      const stone = set[Math.floor((R() < 0.6 && form === kin ? hue : R()) * set.length)];
      const lean = form === 'tablet' ? 0.14 : old ? 0.04 : tall || form === 'marker' ? 0 : 0.015;
      const yaw = Math.atan2(nx, nz) + (R() - 0.5) * (old ? 0.12 : 0.04);
      out.push({ x, y: M.t.at(x, zz) + (z.lift || 0), z: zz, yaw, form, sw, sh, sd, lx: (R() - 0.5) * lean, lz: (R() - 0.5) * lean * 1.4, stone, foot: tall ? pick(R, GRANITE.slice(0, 5)) : pick(R, [stone, 0xa3a3a1]), wear: old ? 0.45 + R() * 0.35 : 0.1 + R() * 0.3 });
    }
  };

  const grid = (cx: number, cz: number, r: number, ux: number, uz: number, owns: (x: number, z: number) => boolean) => {
    const n = Math.ceil(r / S.row), m = Math.ceil(r / S.plot);
    for (let i = -n; i <= n; i++) {
      const spots: (Spot | null)[] = [], a = (i + 0.5) * S.row, x0 = cx - uz * a, z0 = cz + ux * a;
      let first = 0;
      for (let j = -m; j <= m; j++) {
        const c = j * S.plot, x = x0 + ux * c, zz = z0 + uz * c;
        if (!G.open(x, zz) || !owns(x, zz)) continue;
        if (!spots.length) first = j;
        while (spots.length < j - first) spots.push(null);
        spots.push({ x, z: zz, ux, uz });
      }
      if (spots.length) row(spots);
    }
  };
  grid(ox, oz, reach, 0, -1, (x, y) => !sectionAt(x, y));
  for (const c of S.askew ?? []) { const l = Math.hypot(c.dir[0], c.dir[1]); grid(c.at[0], c.at[1], c.r, c.dir[0] / l, c.dir[1] / l, (x, y) => sectionAt(x, y) === c); }
  for (const c of S.rounds ?? []) for (let r = c.inner + 2; r < c.r; r += S.row * 1.15) {
    const n = Math.floor((2 * Math.PI * r) / (S.plot * 1.2)), t0 = R() * 6.28, spots: (Spot | null)[] = [];
    for (let i = 0; i < n; i++) {
      const t = t0 + (i / n) * 2 * Math.PI, x = c.at[0] + Math.cos(t) * r, y = c.at[1] + Math.sin(t) * r;
      spots.push(G.open(x, y) ? { x, z: y, ux: Math.sin(t), uz: -Math.cos(t) } : null);
    }
    row(spots);
  }
  return out;
}
