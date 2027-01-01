


import type { Any } from './api.ts';

export const SHADE_SWITCH = 'steady-nnight-shade';

const BACK = 4, FAR = 45, SIDE = 0.6, CAR = 0.85, PERSON = 0.55;
const EDGE = 1.0;
const EASE = 0.3, HOLD = 1.6;
const GAP = 0.5, JUMP = 20;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Spot { x: number; y: number; z: number }
interface Found { id: object; at: number; lo: number; hi: number; depth: number; score: number }
interface Held { id: object | null; at: number; lo: number; hi: number; depth: number; fade: number; seen: Found | null; want: boolean }

export function weight(at: number, lo: number, hi: number, depth: number) {
  const soft = 0.03 + at * 0.004, a = Math.max(lo - soft, -0.8), b = Math.min(hi + soft, 0.8);
  if (b <= a) return 0;
  const core = 1 - 0.75 * smooth(0.1, 0.8, Math.abs((a + b) / 2));
  return (depth * (b - a) * core) / (1 + at / 15);
}

const FIELDS = [[24, 25, 26, 27], [28, 29, 30, 31], [11, 15, 22, 23]];

export const THIRD_SHADE = 'mapcarPast(vec4f(L.c.w, L.d.w, L.g.z, L.g.w), past, k, soft)';

const slot = (): Held => ({ id: null, at: 1e4, lo: 0, hi: 0, depth: 0, fade: 0, seen: null, want: false });

export class BeamShade {
  private found: Found[] = [];
  private n = 0;
  private held = [slot(), slot(), slot()];
  private ca = new Float64Array(4); private cc = new Float64Array(4);
  private sw: { on: boolean };
  private last = -1; private car: unknown = null; private x = 0; private z = 0;

  constructor(app: Any) { this.sw = app?.switch?.(SHADE_SWITCH) ?? { on: true }; }
  get on() { return this.sw.on; }

  private add(id: object, at: number, lo: number, hi: number, depth: number) {
    if (depth <= 0.002) return;
    const score = weight(at, lo, hi, depth);
    if (score <= 0) return;
    const s = (this.found[this.n++] ??= { id, at: 0, lo: 0, hi: 0, depth: 0, score: 0 });
    s.id = id; s.at = at; s.lo = lo; s.hi = hi; s.depth = depth; s.score = score;
  }

  private body(id: object, al: number, ac: number, ua: number, uc: number, hl: number, hw: number, dy: number) {
    const lim = hl + (Math.max(al, 0) + BACK) * SIDE;
    if (Math.abs(ac) > lim || Math.abs(dy) > 3) return;
    const A = this.ca, C = this.cc;
    let near = Infinity, far = -Infinity;
    for (let i = 0; i < 4; i++) {
      const p = i === 1 || i === 2 ? hl : -hl, q = i >= 2 ? hw : -hw;
      A[i] = al + ua * p - uc * q; C[i] = ac + uc * p + ua * q;
      if (A[i] < near) near = A[i];
      if (A[i] > far) far = A[i];
    }
    if (far <= 0) return;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      let k: number;
      if (A[i] >= 0) { k = C[i] / (A[i] + BACK); if (k < lo) lo = k; if (k > hi) hi = k; }
      if ((A[i] >= 0) !== (A[j] >= 0)) { k = (C[i] + ((C[j] - C[i]) * A[i]) / (A[i] - A[j])) / BACK; if (k < lo) lo = k; if (k > hi) hi = k; }
    }
    const off = lo > 0 ? lo : hi < 0 ? -hi : 0;
    const w = smooth(0, Math.min(far - near, 4), far) * (1 - smooth(FAR - 10, FAR, al)) * (1 - smooth(lim - 2.5, lim, Math.abs(ac)))
      * (1 - smooth(2.2, 3, Math.abs(dy))) * (1 - smooth(0.55, EDGE, off));
    this.add(id, Math.max(0, near) + 0.8, lo, hi, CAR * w);
  }

  private person(id: object, al: number, ac: number, dy: number) {
    if (al < 1 || al > 30 || Math.abs(dy) > 2.5) return;
    const k = ac / (al + BACK), w = 0.3 / (al + BACK) + 0.02;
    if (Math.abs(k) >= SIDE) return;
    const f = smooth(1, 3.5, al) * (1 - smooth(23, 30, al)) * (1 - smooth(SIDE - 0.2, SIDE, Math.abs(k))) * (1 - smooth(2, 2.5, Math.abs(dy)));
    this.add(id, al + 0.2, k - w, k + w, PERSON * f);
  }

  cast(S: Float32Array, o: number, all: readonly Any[], car: Any, people: ((x: number, z: number, r: number) => readonly { position: Spot }[]) | undefined,
    x: number, y: number, z: number, fx: number, fz: number, now: number, cut: boolean) {
    const rx = -fz, rz = fx, dt = now - this.last;
    const fresh = cut || this.last < 0 || car !== this.car || dt < 0 || dt > GAP || Math.hypot(x - this.x, z - this.z) > JUMP;
    this.last = now; this.car = car; this.x = x; this.z = z;
    this.n = 0;
    for (const b of all) {
      if (b === car || b.sheltered || b.size.z < 2.5) continue;
      const dx = b.position.x - x, dz = b.position.z - z, al = dx * fx + dz * fz, hl = b.size.z / 2, hw = b.size.x / 2;
      if (al > FAR || al < -hl - hw) continue;
      const ac = dx * rx + dz * rz;
      if (Math.abs(ac) > hl + (Math.max(al, 0) + BACK) * SIDE) continue;
      const ox = -Math.sin(b.yaw), oz = -Math.cos(b.yaw);
      this.body(b, al, ac, ox * fx + oz * fz, ox * rx + oz * rz, hl, hw, b.position.y - y);
    }
    if (people) for (const p of people(x + fx * 15, z + fz * 15, 22)) {
      const dx = p.position.x - x, dz = p.position.z - z;
      this.person(p, dx * fx + dz * fz, dx * rx + dz * rz, p.position.y - y);
    }
    this.choose(fresh, Math.min(dt, 0.1) / EASE);
    for (let i = 0; i < 3; i++) {
      const h = this.held[i], f = FIELDS[i], d = h.id ? h.depth * smooth(0, 1, h.fade) : 0, on = d > 0.002;
      S[o + f[0]] = on ? h.at : 1e4; S[o + f[1]] = on ? h.lo : 0; S[o + f[2]] = on ? h.hi : 0; S[o + f[3]] = on ? d : 0;
    }
  }

  private choose(fresh: boolean, step: number) {
    const F = this.found, H = this.held;
    for (const h of H) { if (fresh) { h.id = null; h.fade = 0; } h.seen = null; h.want = false; }
    let a: Found | null = null, b: Found | null = null;
    for (let i = 0; i < this.n; i++) {
      const f = F[i];
      for (const h of H) if (h.id === f.id) { h.seen = f; f.score *= HOLD; }
      if (!a || f.score > a.score) { b = a; a = f; } else if (!b || f.score > b.score) b = f;
    }
    for (const h of H) {
      if (!h.id) continue;
      const f = h.seen;
      if (f) { h.at = f.at; h.lo = f.lo; h.hi = f.hi; h.depth = f.depth; h.want = f === a || f === b; }
      h.fade = h.want ? Math.min(1, h.fade + step) : h.fade - step * (f ? 1 : 1.5);
      if (h.fade <= 0) { h.id = null; h.fade = 0; h.seen = null; }
    }
    for (let i = 0; i < 2; i++) {
      const f = i ? b : a;
      if (!f || H.some((h) => h.id === f.id)) continue;
      const h = H.find((h) => !h.id);
      if (!h) break;
      h.id = f.id; h.at = f.at; h.lo = f.lo; h.hi = f.hi; h.depth = f.depth; h.want = true; h.seen = f;
      h.fade = fresh ? 1 : Math.min(1, Math.max(step, 1e-3));
    }
  }
}
