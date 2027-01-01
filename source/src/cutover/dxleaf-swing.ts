

export interface V3 { x: number; y: number; z: number }
export interface Frame { x: number; y: number; z: number; nx: number; nz: number }
export interface Plan { s0: number; s1: number; side: number }
export interface Shape { f: Frame; s0: number; s1: number; a: number; half?: number; y1?: number; kind: 'swing' | 'slide'; swing: string; leaves: readonly Plan[] }

export interface Push {
  drive: number;
  body: V3; eye?: V3 | null;
  led: boolean; held: boolean; passed: boolean;
  pace?: number;
  va?: number; armed?: boolean;
  inside?: boolean;
  room?: number;
  began?: boolean;
  unseen?: boolean;
  spent: boolean;
}

export const OPENS = 0.42, QUICKEST = 0.16, SHUTS = 0.9, HURRIED = 0.45;
const SPIN = 0.07;
const HOLD = 0.25, LINGER = 1.2;
const EARLY = 0.9;
const LATE = 0.25;
export const CLEAR = 0.42;
const BODY = 0.3, LENS = 0.4, LENS_MORE = 0.25, APART = 0.6, WATCH = 6;
const TURN = (88 * Math.PI) / 180;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function glide(m: { k: number; v: number }, to: number, top: number, dt: number, spin = SPIN) {
  if (dt <= 0) return m.k;
  const acc = top / spin, left = to - m.k, dir = Math.sign(left);
  if (!left && Math.abs(m.v) < acc * dt) { m.v = 0; return m.k; }
  const want = dir * Math.min(top, Math.sqrt(2 * acc * 0.8 * Math.abs(left)));
  m.v += clamp(want - m.v, -acc * 1.5 * dt, acc * 1.5 * dt);
  const next = m.k + m.v * dt;
  if ((to - next) * dir <= 0 && dir !== 0) { m.k = to; m.v = 0; return m.k; }
  m.k = clamp(next, 0, 1);
  if (m.k !== next) m.v = 0;
  return m.k;
}

export class Swing {
  k = 0; v = 0;
  side = 0;
  want = false;
  eased = false;
  turning = false;
  turned = 0; pushed = 0; late = 0;
  free: { inn: number[]; out: number[] };
  turnOf: (side: number) => readonly number[];
  reachOf: (side: number) => number;
  gapOf: ((i: number, k: number, side: number, s: number, a: number) => number) | null = null;
  private F: Shape; private wide: number;
  private held = 0; private last = NaN; private speed = 0; private rising = false; private drove = 0; private idle = 0; private watched = false; private fresh = false;
  private turn: readonly number[] = [];
  private crossed = 0;
  private inside: boolean | undefined;

  constructor(F: Shape, free: { inn: number[]; out: number[] }, turnOf: (side: number) => readonly number[]) {
    this.F = F; this.free = free; this.turnOf = turnOf;
    this.wide = Math.max(...F.leaves.map((l) => l.s1 - l.s0));
    this.reachOf = () => (F.kind === 'slide' ? 0.3 : this.wide);
  }

  private local(p: V3): [number, number, number] {
    const f = this.F.f, dx = p.x - f.x, dz = p.z - f.z;
    return [dz * f.nx - dx * f.nz, p.y - f.y, dx * f.nx + dz * f.nz - this.F.a];
  }

  private away(a: number, q: Push) {
    if (q.inside !== undefined && !q.passed) return q.inside ? 1 : -1;
    if (q.began !== undefined && q.passed && (this.fresh || this.crossed === 1) && a * (q.began ? 1 : -1) < this.reachOf(q.began ? 1 : -1) + CLEAR) return q.began ? 1 : -1;
    if (Math.abs(a) > 0.12) return a > 0 ? -1 : 1;
    if (Math.abs(q.va ?? 0) > 0.3) return q.va! > 0 ? 1 : -1;
    if (q.inside !== undefined) return q.inside ? 1 : -1;
    return a > 0 ? -1 : 1;
  }

  step(dt: number, q: Push): number {
    const F = this.F, [s, , a] = this.local(q.body), d = Math.hypot(s - clamp(s, F.s0, F.s1), a);
    const fresh = this.last !== this.last;
    if (fresh || q.unseen) this.fresh = true;
    if (q.inside !== undefined) { this.inside ??= q.began; if (this.inside !== undefined && this.inside !== q.inside) this.crossed++; this.inside = q.inside; }
    if (fresh && q.pace) this.speed = Math.min(8, q.pace);
    if (dt > 0 && !fresh) {
      const now = clamp((this.last - d) / dt, -8, 8);
      this.speed += (now - this.speed) * Math.min(1, dt * (now > this.speed ? 20 : 8));
    }
    this.last = d;
    const sweep = this.reachOf(this.side || this.away(a, q));
    if (q.drive > this.drove || q.drive >= 1) this.rising = true; else if (q.drive < this.drove || q.drive <= 0) this.rising = false;
    this.drove = q.drive;
    const busy = q.led || q.held;
    const inSweep = Math.abs(a) < (a * this.side > 0 ? sweep : 0.3) + BODY + 0.2 && d < sweep + 0.6;
    this.idle = q.passed && !busy && this.speed < 0.5 ? this.idle + dt : 0;
    const gone = q.passed && !busy && !inSweep && (this.idle > LINGER || d > 3.4);
    const back = q.passed && !busy && !inSweep && !!q.armed && this.speed > 0.6 && d < 5;
    let near = busy || (this.rising && !gone) || back || (this.want && inSweep && d < 4);
    if (!this.rising && !busy && !back && !(this.want && Math.abs(a) < BODY + 0.3 && d < 0.9)) near = false;
    const within = Math.abs(a) < CLEAR + 0.15 && s > F.s0 - 0.1 && s < F.s1 + 0.1;
    if (within || (this.side && this.k > 0 && this.need(s, a) > 0)) near = true;
    if (q.armed && !q.passed && d < 6) near = true;
    if (q.armed && q.passed && this.speed > 0.6 && d < 5) near = true;
    if (q.passed && !this.side && this.fresh && this.crossed <= 1 && d < 3) near = true;
    const e = q.eye;
    const ea = e ? this.local(e)[2] : 0, apart = !!e && (ea * a < 0 || Math.abs(ea) < 0.3) && d < WATCH && Math.hypot(e.x - q.body.x, e.z - q.body.z) > APART;
    this.watched = !!e && !q.spent && (this.want || this.k > 0) && d < WATCH && Math.hypot(e.x - q.body.x, e.z - q.body.z) > APART && this.blocks(s, a, e, this.watched ? LENS + LENS_MORE : LENS);
    const room = q.room ?? Infinity, pace = Math.max(1, -this.speed, q.pace ?? 0), ending = !busy && !within && !apart && room < pace * 0.6 + 0.3;
    if ((this.watched && !ending) || (apart && (this.want || this.k > 0 || q.passed))) near = true;
    if (ending) { near = false; this.want = false; this.turning = false; }

    if (near) {
      if (!this.side) { this.side = this.away(a, q); this.turn = this.turnOf(this.side); }
      else if (F.kind === 'swing' && !this.turning && !apart && a * this.side > 0 && (q.armed || busy || back) && this.speed > 0.6 && Math.abs(s - clamp(s, F.s0, F.s1)) < 1.5) {
        if (this.k < 0.15 && this.need(s, a) <= 0 && a * this.side > CLEAR) { this.side = -this.side; this.v = 0; this.turned++; }
        else if (a * this.side > sweep + CLEAR) { this.turning = true; this.turned++; }
      }
      this.eased = this.watched; this.want = true; this.held = HOLD;
    } else if (this.want && (this.held -= dt) <= 0) this.want = false;
    if (this.want && this.k <= 0 && this.v < 1) this.v = 1;

    if (this.turning) {
      const left = (Math.abs(a) - sweep - CLEAR) / Math.max(1.5, this.speed);
      if (this.need(s, a) > 0 || a * this.side <= 0) this.turning = false;
      else {
        glide(this, 0, clamp(this.k / Math.max(0.04, left * 0.45 - SPIN), 1 / HURRIED, 1 / QUICKEST), dt);
        if (this.k <= 0) { this.turning = false; this.side = this.away(a, q); this.turn = this.turnOf(this.side); this.v = 0; }
        return this.k;
      }
    }

    if (this.want) {
      this.turn = this.turnOf(this.side);
      const gap = d - CLEAR - EARLY - (a * this.side > 0 ? sweep : 0);
      const left = gap / Math.max(1.5, this.speed, q.pace ?? 0) - SPIN;
      const owed = this.fresh && q.passed ? 1 : this.fresh && left < LATE ? clamp(1 - (left + 0.15) / (LATE + 0.15), 0, 1) : 0;
      if (owed > this.k) {
        this.k = owed; this.v = owed < 1 ? 1 / QUICKEST : 0;
        if (!this.late) this.late = 1;
      } else glide(this, 1, clamp((1 - this.k) / Math.max(0.04, left), 1 / OPENS, 1 / QUICKEST), dt);
      if (!q.unseen) this.fresh = false;
    } else if (ending) glide(this, 0, clamp(this.k / Math.max(0.05, room / pace - SPIN), 1 / HURRIED, 1 / QUICKEST), dt);
    else glide(this, 0, 1 / (q.spent || (this.eased && q.drive <= 0) ? HURRIED : SHUTS), dt, 0.3);
    if (this.side) {
      const need = this.need(s, a);
      if (need > this.k) {
        if (dt > 0) this.v = Math.max(this.v, Math.min(1 / QUICKEST, (need - this.k) / dt));
        this.k = need; this.pushed++;
      } else if (!this.want && need > 0 && this.k - need < 0.02) this.v = 0;
    }
    if (this.k <= 0 && !this.want) { this.side = 0; this.eased = false; this.v = 0; }
    if (!this.want && this.k <= 0 && q.passed && !q.unseen && d > 3) this.fresh = false;
    return this.k;
  }

  missed() { this.fresh = true; }

  set(k: number, side: number) { this.k = k; this.v = 0; this.side = side; this.want = k > 0; this.held = HOLD; this.turning = false; if (side) this.turn = this.turnOf(side); }

  need(s: number, a: number) {
    const F = this.F, side = this.side || 1, v = a * side, half = F.half ?? 0.03;
    if (v < -CLEAR - half || v > this.wide + CLEAR + half) return 0;
    let need = 0;
    for (let i = 0; i < F.leaves.length; i++) {
      const L = F.leaves[i], w = L.s1 - L.s0, u = L.side < 0 ? s - L.s0 : L.s1 - s;
      if (u < -CLEAR || u > w + CLEAR) continue;
      if (F.kind === 'slide') {
        if (Math.abs(a) >= CLEAR) continue;
        const across = Math.sqrt(CLEAR * CLEAR - a * a);
        if (u + across < 0 || u - across > w) continue;
        need = Math.max(need, (w - (u - across)) / (w * 0.92));
        continue;
      }
      const turn = this.turn[i] ?? TURN, r = Math.hypot(u, v - half);
      if (r > w + CLEAR + half * 2) continue;
      if (this.gapOf) {
        const room = Math.min(CLEAR, this.gapOf(i, 1, side, s, a) - 0.005);
        let j = 19;
        while (j >= 0 && this.gapOf(i, j / 20, side, s, a) >= room) j--;
        need = Math.max(need, (j + 1) / 20);
        continue;
      }
      const th = Math.atan2(v - half, u), reach = CLEAR + half * 2;
      if (Math.hypot(u - clamp(u, 0, w), v - half) >= reach) continue;
      const off = r > reach ? Math.asin(reach / r) : Math.PI / 2;
      need = Math.max(need, (th + off) / turn);
    }
    return clamp(need, 0, 1);
  }

  private blocks(s: number, a: number, e: V3, m: number) {
    const [es, ey, k] = this.local(e);
    if (ey > (this.F.y1 ?? 2.3) + m || ey < -1 || Math.abs(k) > WATCH || (k * a > 0 && Math.min(Math.abs(k), Math.abs(a)) > this.wide + m)) return false;
    if (this.swept(es, k, m)) return true;
    const len = Math.hypot(s - es, a - k), n = Math.ceil(len / 0.1);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if ((1 - t) * len < BODY) break;
      if (this.swept(es + (s - es) * t, k + (a - k) * t, 0.15)) return true;
    }
    return false;
  }

  private swept(s: number, a: number, m: number) {
    const F = this.F;
    if (this.gapOf) {
      for (let i = 0; i < F.leaves.length; i++) for (let j = 0; j <= 4; j++) if (this.gapOf(i, j / 4, this.side || 1, s, a) < m) return true;
      return false;
    }
    if (F.kind === 'slide') return Math.abs(a) < m + 0.1 && s > F.s0 - m && s < F.s1 + m;
    const v = a * (this.side || 1);
    for (let i = 0; i < F.leaves.length; i++) {
      const L = F.leaves[i], w = L.s1 - L.s0, u = L.side < 0 ? s - L.s0 : L.s1 - s, turn = this.turn[i] ?? TURN;
      if (Math.hypot(u, v) > w + m || v < -m) continue;
      const th = Math.atan2(v, u);
      if (th >= 0 && th <= turn) return true;
      const edge = th < 0 ? 0 : turn, c = Math.cos(edge), n = Math.sin(edge), t = clamp(u * c + v * n, 0, w);
      if (Math.hypot(u - c * t, v - n * t) < m) return true;
    }
    return false;
  }

}
