import type { Bounds, XZ } from '../../../core/data.ts';
import { clamp, dist, lerp, noise, segDist, segX, smooth } from '../util.ts';
import type { Along, Course, Sample } from './water-channel.ts';
import type { Channel, Step } from './water-channel-api.ts';
import { boxOf } from './water-channel-geom.ts';

export interface Crease { nx: number; nz: number; c: number; b: Bounds }

const LEAD = 4.5;

const RUN: Record<Step['kind'], (drop: number) => number> = {
  weir: (d) => clamp(0.2 + d * 0.4, 0.25, 1),
  step: (d) => clamp(0.3 + d * 0.8, 0.35, 1.5),
  riffle: (d) => clamp(d * 15, 3, 12),
};

export class Fall {
  kind: Step['kind']; line: XZ[]; run: number; drop: number;
  d: number; sA: number; sB: number; s: number;
  n: XZ[] = [];
  trail: number; power: number; b: Bounds;
  joinedIn = false; joinedOut = false;

  constructor(st: Step, C: Course) {
    this.kind = st.kind; this.drop = st.drop; this.line = st.line;
    this.run = Math.max(0.1, st.run ?? RUN[st.kind](st.drop));
    let s = NaN;
    for (let i = 0; i < C.d.length && Number.isNaN(s); i++) for (let k = 1; k < st.line.length; k++) {
      const x = segX(C.p[i], C.p[i + 1], st.line[k - 1], st.line[k]);
      if (x) { s = lerp(C.s[i], C.s[i + 1], x[0]); break; }
    }
    const mid = st.line[st.line.length >> 1], o = C.at(mid[0], mid[1]);
    if (Number.isNaN(s)) s = o.s;
    this.s = s;
    let k = 0;
    while (k < C.d.length - 1 && C.s[k + 1] < s) k++;
    const [fx, fz] = C.d[k];
    for (let i = 1; i < st.line.length; i++) {
      const a = st.line[i - 1], c = st.line[i], l = dist(a, c) || 1;
      let nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l;
      if (nx * fx + nz * fz < 0) { nx = -nx; nz = -nz; }
      this.n.push([nx, nz]);
    }
    const fell = (q: number) => C.v[q].level - C.v[q + 1].level, steep = (q: number) => fell(q) / (C.s[q + 1] - C.s[q]);
    let i = k;
    if (i < C.d.length - 1 && C.s[i + 1] - s < 0.2) i++;
    if (fell(i) < st.drop * 0.5) {
      let best = i;
      for (let q = Math.max(0, i - 3); q <= Math.min(C.d.length - 1, i + 3); q++) {
        const off = Math.max(C.s[q] - s, s - C.s[q + 1], 0);
        if (off < 3 && steep(q) > steep(best) + 1e-4) best = q;
      }
      i = best;
    }
    let j = i + 1;
    while (j < C.s.length - 1 && C.v[i].level - C.v[j].level < st.drop * 0.9 && C.s[j] < s + this.run - 0.2 && fell(j) > 0) j++;
    this.sA = C.s[i]; this.sB = C.s[j];
    this.d = this.sB > this.sA ? clamp(C.v[i].level - C.v[j].level, 0, st.drop) : 0;
    const e = Math.max(this.d, st.drop * 0.5);
    this.power = clamp(0.45 + e * 1.5, 0, 1);
    this.trail = st.kind === 'riffle' ? 3 + e * 6 : clamp(3 + e * 12, 3, 16);
    const b = boxOf(st.line), pad = this.run + this.trail;
    this.b = { minX: b.minX - pad, minZ: b.minZ - pad, maxX: b.maxX + pad, maxZ: b.maxZ + pad };
  }

  past(x: number, z: number) {
    let best = Infinity, u = 0;
    for (let i = 0; i < this.n.length; i++) {
      const a = this.line[i], c = this.line[i + 1], g = segDist(x, z, a, c);
      if (g < best) { best = g; const side = (x - a[0]) * this.n[i][0] + (z - a[1]) * this.n[i][1]; u = side < 0 ? -g : g; }
    }
    return u;
  }
  fallen(u: number) {
    const t = clamp(u / this.run, 0, 1);
    return this.kind === 'weir' ? t * t : this.kind === 'step' ? t * t * (3 - 2 * t) : t;
  }
  lift(s: number, x: number, z: number) {
    if (!this.d || (this.kind === 'riffle' && Math.abs(this.s - this.sA) < 0.3 && Math.abs(this.s + this.run - this.sB) < 0.5)) return 0;
    return this.d * (clamp((s - this.sA) / (this.sB - this.sA), 0, 1) - this.fallen(this.past(x, z)));
  }

  private onset(u: number, x: number, z: number, d: number) {
    const ramp = Math.min(2, this.run * 0.35), [nx, nz] = this.n[0], across = z * nx - x * nz;
    const wander = (noise(across / 1.7, this.s * 0.37 + u * 0.1, 76) - 0.5) * 4.5 + (1 - smooth(0.2, 1.6, d)) * 1.2 - 0.4;
    const head = this.joinedIn ? smooth(-1, 1, u) : smooth(-2, ramp, u - wander);
    const tail = this.joinedOut ? 1 - smooth(0, this.trail * 0.6, u - this.run) : 1 - smooth(-ramp * 0.5, this.trail * 0.6, u - this.run + wander);
    return head * tail * lerp(0.5, 1, smooth(0.1, 0.8, d));
  }

  stir(o: Sample, x: number, z: number, d = 9) {
    if (x < this.b.minX || x > this.b.maxX || z < this.b.minZ || z > this.b.maxZ) return;
    const u = this.past(x, z);
    if (u < (this.kind === 'riffle' ? -LEAD : -1.5) || u > this.run + this.trail) return;
    const t = clamp(u / this.run, 0, 1), after = Math.max(0, u - this.run), P = this.power;
    let foam: number, chop: number, rush: number;
    if (this.kind === 'riffle') {
      const on = smooth(-1, 1, u) * (1 - smooth(0, this.trail * 0.6, after));
      const g = smooth(0.01, 0.08, Math.max(this.d, this.drop * 0.5) / this.run);
      foam = this.onset(u, x, z, d) * lerp(0.2, 0.6, g); chop = on * lerp(0.5, 1, g); rush = on * lerp(0.3, 0.8, g);
    } else {
      const plunge = 0.6 + this.d * 2;
      foam = u < 0 ? 0 : u < this.run ? lerp(0.55, 0.85, t) * P : after < plunge ? lerp(0.9, 0.6, after / plunge) * P : P * 0.6 * Math.exp(-(after - plunge) / (this.trail * 0.25));
      chop = u < 0 ? 0 : Math.exp(-after / (plunge * 2.2)) * P;
      rush = smooth(-1.5, 0, u) * Math.exp(-after / (plunge * 1.5));
      foam *= 1 - smooth(this.trail * 0.7, this.trail, after);
    }
    o.foam = Math.max(o.foam, foam);
    o.rough = Math.max(o.rough, lerp(o.rough, 1, chop));
    const m = Math.hypot(o.fx, o.fz);
    if (m > 1e-3 && rush > 0) { const k = lerp(1, Math.max(1, 1.4 / m), rush * 0.8); o.fx *= k; o.fz *= k; }
  }

  creases(out: Crease[]) {
    const at = this.kind === 'riffle' ? [-1, 0, this.run, this.run + 1.5] : [-0.05, 0, this.run * 0.5, this.run, this.run + 0.6 + this.d * 2];
    for (let i = 0; i < this.n.length; i++) {
      const a = this.line[i], c = this.line[i + 1], [nx, nz] = this.n[i], b = boxOf([a, c]), pad = this.run + 4;
      for (const u of at) out.push({ nx, nz, c: nx * a[0] + nz * a[1] + u, b: { minX: b.minX - pad, minZ: b.minZ - pad, maxX: b.maxX + pad, maxZ: b.maxZ + pad } });
    }
  }
}

export class Rock {
  x: number; z: number; r: number;
  up: number; sunk: boolean; wake: number; dx: number; dz: number; b: Bounds;
  constructor(q: { at: XZ; r: number; top: number }, o: Along, level: number) {
    [this.x, this.z] = q.at; this.r = Math.max(q.r, 0.1);
    this.sunk = q.top < level - 0.02;
    this.up = this.sunk ? 1 - smooth(0, Math.max(0.4, o.depth), level - q.top) : 1;
    this.wake = clamp(this.r * (5 + o.speed * 6), 1.5, 12);
    this.dx = o.dx; this.dz = o.dz;
    const pad = this.r + this.wake;
    this.b = { minX: this.x - pad, minZ: this.z - pad, maxX: this.x + pad, maxZ: this.z + pad };
  }
  stir(o: Sample, x: number, z: number) {
    if (!this.up || x < this.b.minX || x > this.b.maxX || z < this.b.minZ || z > this.b.maxZ) return;
    const sp = Math.hypot(o.fx, o.fz);
    if (sp < 0.02) return;
    const fx = o.fx / sp, fz = o.fz / sp, qx = x - this.x, qz = z - this.z, R = this.r;
    const a = qx * fx + qz * fz, c = -qx * fz + qz * fx, r2 = Math.max(a * a + c * c, R * R), r = Math.sqrt(a * a + c * c);
    const fade = 1 - smooth(R * 2.5, R * 4 + 1, r), k = ((R * R) / r2) * fade * this.up * (this.sunk ? 0.4 : 1);
    let va = 1 - (k * (a * a - c * c)) / r2, vc = (-k * 2 * a * c) / r2;
    if (r < R) { va = this.sunk ? 1.2 : 0.3; vc = this.sunk ? 0 : Math.sign(c) * 0.6; }
    const energy = smooth(0.1, 0.8, sp) * this.up;
    let foam = 0, chop = 0;
    if (a > 0 && a < this.wake + R) {
      const t = Math.max(0, a - R * 0.5) / this.wake, w = R * (1 + t * 1.2), inside = (1 - smooth(w * 0.5, w * 1.2, Math.abs(c))) * (1 - smooth(0, 1, t));
      va *= 1 - 0.6 * inside * this.up * (this.sunk ? 0.3 : 1);
      const arm = Math.exp(-(((Math.abs(c) - w * 0.85) / (0.25 + R * 0.4)) ** 2)) * (1 - smooth(0, 1, t));
      chop = Math.max(inside, arm * 0.8) * (0.4 + 0.6 * energy);
      foam = Math.max(inside * 0.4, arm * 0.5) * energy;
    }
    const rim = this.sunk ? 1 - smooth(R * 0.5, R * 1.6 + 0.3, Math.hypot(a - R * 0.5, c)) : (1 - smooth(R, R + 0.35 + sp * 0.5, r)) * (a < R * 0.3 ? 1 : 0.5);
    foam = Math.max(foam, rim * energy * 0.6); chop = Math.max(chop, rim * energy);
    o.fx = (fx * va - fz * vc) * sp; o.fz = (fz * va + fx * vc) * sp;
    o.foam = Math.max(o.foam, foam);
    o.rough = Math.max(o.rough, lerp(o.rough, 1, clamp(chop, 0, 1)));
  }
}

export class Works {
  falls: Fall[]; rocks: Rock[]; creases: Crease[] = [];
  constructor(c: Channel, C: Course) {
    this.falls = (c.steps ?? []).map((s) => new Fall(s, C)).sort((p, q) => p.s - q.s);
    for (const f of this.falls) {
      const same = this.falls.filter((g) => g.sA === f.sA && g.sB === f.sB);
      if (same.length > 1 && same[0] === f) {
        const i = C.s.indexOf(f.sA), j = C.s.indexOf(f.sB), all = C.v[i].level - C.v[j].level, want = same.reduce((s, g) => s + g.drop, 0);
        for (const g of same) g.d = want > all ? (Math.max(all, 0) * g.drop) / want : g.drop;
      }
    }
    this.falls.forEach((f, i) => {
      const g = this.falls[i + 1];
      if (g && f.kind === 'riffle' && g.kind === 'riffle' && g.s - (f.s + f.run) < 1.5) { f.joinedOut = true; g.joinedIn = true; }
    });
    for (const f of this.falls) f.creases(this.creases);
    this.rocks = (c.rocks ?? []).map((q) => { const o = C.at(q.at[0], q.at[1]); return new Rock(q, o, o.level + this.lift(o.s, q.at[0], q.at[1])); });
  }
  lift(s: number, x: number, z: number) { let y = 0; for (const f of this.falls) y += f.lift(s, x, z); return y; }
  stir(o: Sample, x: number, z: number, d: number) {
    for (const f of this.falls) f.stir(o, x, z, d);
    for (const r of this.rocks) r.stir(o, x, z);
  }
  busy(x0: number, z0: number, x1: number, z1: number) {
    for (const r of this.rocks) if (r.up && x1 > r.b.minX && x0 < r.b.maxX && z1 > r.b.minZ && z0 < r.b.maxZ) return true;
    for (const f of this.falls) {
      if (x1 < f.b.minX || x0 > f.b.maxX || z1 < f.b.minZ || z0 > f.b.maxZ) continue;
      const u = f.past((x0 + x1) / 2, (z0 + z1) / 2);
      if (f.kind !== 'riffle' && u > -2.5 && u < f.run + 3 + f.d * 4) return true;
      if (f.kind === 'riffle' && !f.joinedIn && u > -LEAD - 1 && u < Math.min(2, f.run * 0.35) + 3.5) return true;
    }
    return false;
  }
}
