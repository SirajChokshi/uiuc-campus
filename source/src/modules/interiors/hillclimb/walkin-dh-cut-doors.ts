


export type XZ = [number, number];

export interface Riser { t: number; y: number }

export interface Doorstep {
  id: string;
  building: string;
  at: XZ;
  from: 'generated' | 'shop';
  exact: boolean;
  kind: string;
  x: number; z: number; nx: number; nz: number;
  width: number; height: number;
  y: number;
  sillY: number;
  walkY: number;
  groundY: number;
  outY: number;
  way: 'level' | 'steps' | 'ledge' | 'slope' | 'aside' | 'bare';
  risers: Riser[];
  landing: number; run: number;
  span: number; shift: number;
  solid: 'full' | 'part' | 'none';
  clear: number;
  ramp: boolean;
  stuff: 'concrete';
  color: number;
  face: number;
  profile: number[];
}

export const VERSION = 1, STEP = 0.4, SAMPLES = 8;
export const WAYS: Doorstep['way'][] = ['level', 'steps', 'ledge', 'slope', 'aside', 'bare'];
export const SOLIDS: Doorstep['solid'][] = ['full', 'part', 'none'];
export const KINDS = ['flush', 'portico', 'porch', 'canopy', 'awning', 'archway', 'vestibule', 'recessed', 'revolving', 'stoop', 'store', 'garage'];

export interface Packed { v: number; b: Record<string, number[][]> }

const cm = (v: number) => Math.round(v * 100) || 0, m = (v: number) => v / 100;

export function packStep(s: Doorstep): number[] {
  const y = cm(s.y), d = (v: number) => cm(v) - y, x = cm(s.x), z = cm(s.z);
  const flags = (s.from === 'shop' ? 1 : 0) | (s.ramp ? 2 : 0) | (SOLIDS.indexOf(s.solid) << 2) | (Math.max(0, KINDS.indexOf(s.kind)) << 4);
  const row = [cm(s.at[0]) - x, cm(s.at[1]) - z, x, z, Math.round(Math.atan2(s.nz, s.nx) * 1e4), cm(s.width), cm(s.height), y, d(s.sillY), d(s.walkY), d(s.groundY), d(s.outY),
    WAYS.indexOf(s.way), flags, cm(s.landing), cm(s.run), cm(s.span - s.width), cm(s.shift), cm(s.clear), cm(s.face), s.risers.length];
  const n = s.risers.length, tread = n > 1 ? (s.run - s.landing) / (n - 1) : 0;
  const even = s.risers.every((r, i) => Math.abs(r.t - (s.landing + (n - 1 - i) * tread)) < 0.011 && Math.abs(r.y - (s.sillY - ((s.sillY - s.outY) * (n - 1 - i)) / n)) < 0.011);
  row.push(even ? 0 : 1);
  if (!even) for (const r of s.risers) row.push(cm(r.t), d(r.y));
  let last = 0;
  for (const p of s.profile) { const v = d(p); row.push(v - last); last = v; }
  return row;
}

export function unpackStep(building: string, i: number, r: number[]): Doorstep {
  const y = m(r[7]), h = (v: number) => m(r[7] + v), a = r[4] / 1e4, width = m(r[5]), sillY = h(r[8]), outY = h(r[11]), landing = m(r[14]), run = m(r[15]), n = r[20];
  const risers: Riser[] = [];
  let k = 22;
  for (let j = 0; j < n; j++) {
    if (r[21]) { risers.push({ t: m(r[k]), y: h(r[k + 1]) }); k += 2; } else { const q = n - 1 - j; risers.push({ t: landing + (n > 1 ? (q * (run - landing)) / (n - 1) : 0), y: sillY - ((sillY - outY) * q) / n }); }
  }
  const profile: number[] = [];
  for (let v = 0; k < r.length; k++) profile.push(h((v += r[k])));
  return {
    id: `${building}#${i}`, building, at: [m(r[2] + r[0]), m(r[3] + r[1])], from: r[13] & 1 ? 'shop' : 'generated', exact: true, kind: KINDS[r[13] >> 4] ?? 'flush',
    x: m(r[2]), z: m(r[3]), nx: Math.cos(a), nz: Math.sin(a), width, height: m(r[6]), y, sillY, walkY: h(r[9]), groundY: h(r[10]), outY,
    way: WAYS[r[12]] ?? 'level', risers, landing, run, span: width + m(r[16]), shift: m(r[17]), solid: SOLIDS[(r[13] >> 2) & 3] ?? 'full', clear: m(r[18]), ramp: !!(r[13] & 2),
    stuff: 'concrete', color: 0xa8a49b, face: m(r[19]), profile,
  };
}

const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pick(list: readonly Doorstep[], at: readonly number[], yaw?: number): Doorstep | null {
  let best: Doorstep | null = null, least = 0.05;
  for (const s of list) { const g = gap(s.at, at); if (g < least) { least = g; best = s; } }
  if (best) return best;
  const turned = yaw !== undefined && Number.isFinite(yaw), fx = turned ? -Math.sin(yaw!) : 0, fz = turned ? -Math.cos(yaw!) : 0;
  least = 3;
  for (const s of list) {
    if (turned && fx * s.nx + fz * s.nz < 0.5) continue;
    const dx = at[0] - s.x, dz = at[1] - s.z, side = Math.max(0, Math.abs(dz * s.nx - dx * s.nz) - s.width / 2), out = dx * s.nx + dz * s.nz;
    const g = Math.min(gap(s.at, at), Math.hypot(side, out - 0.5));
    if (g < least) { least = g; best = s; }
  }
  return best;
}

export function walkAt(s: Doorstep, t: number) {
  const P = s.profile;
  if (!P.length) return s.walkY;
  const u = Math.max(0, Math.min(P.length - 1, (t - s.face - 0.2) / STEP)), i = Math.min(P.length - 2, Math.floor(u));
  return i < 0 ? P[0] : P[i] + (P[i + 1] - P[i]) * (u - i);
}

export function drawnAt(s: Doorstep, t: number) {
  if (s.way === 'slope') return t <= s.landing ? s.sillY : t >= s.run ? s.outY : s.sillY + ((s.outY - s.sillY) * (t - s.landing)) / Math.max(1e-3, s.run - s.landing);
  const R = s.risers;
  if (!R.length) return t > 0.5 ? walkAt(s, t) : s.sillY;
  for (let i = 0; i < R.length; i++) if (t >= R[i].t) return i ? R[i - 1].y : s.outY;
  return R[R.length - 1].y;
}

export class Table {
  private P: Packed;
  private read = new Map<string, Doorstep[]>();
  private grid: Map<number, string[]> | null = null;
  constructor(P: Packed) { if (P?.v !== VERSION || !P.b) throw new Error(`doorstep data version ${P?.v}`); this.P = P; }
  get size() { return Object.keys(this.P.b).length; }
  of(id: string): readonly Doorstep[] {
    let l = this.read.get(id);
    if (!l) { l = Object.hasOwn(this.P.b, id) ? this.P.b[id].map((r, i) => unpackStep(id, i, r)) : []; this.read.set(id, l); }
    return l;
  }
  door(id: string, at: readonly number[], yaw?: number) { return pick(this.of(id), at, yaw); }
  surface(x: number, z: number, near: number): number | undefined {
    const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096, C = 16;
    if (!this.grid) {
      this.grid = new Map();
      for (const id in this.P.b) for (const r of this.P.b[id]) {
        const k = key(Math.floor(m(r[2]) / C), Math.floor(m(r[3]) / C)), l = this.grid.get(k);
        if (!l) this.grid.set(k, [id]); else if (l[l.length - 1] !== id) l.push(id);
      }
    }
    let best: number | undefined, low = 1.5;
    const i0 = Math.floor(x / C), j0 = Math.floor(z / C);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const id of this.grid.get(key(i, j)) ?? []) for (const s of this.of(id)) {
      const dx = x - s.x, dz = z - s.z, t = dx * s.nx + dz * s.nz, side = Math.abs(dz * s.nx - dx * s.nz - s.shift);
      if (t < s.face || t > s.face + 0.2 + STEP * (s.profile.length - 1) || side > Math.max(s.span, s.width) / 2) continue;
      const y = walkAt(s, t), d = Math.abs(y - near) + side * 0.1;
      if (d < low) { low = d; best = y; }
    }
    return best;
  }
}

export const doorsteps: { table: Table | null } = { table: null };
