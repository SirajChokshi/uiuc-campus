import type { V3 } from '../../../core/physics.ts';
import type { Clear } from '../camrig/boom.ts';
import { clamp } from '../camrig/math.ts';

const CATCH = 0.5;
const PACE = 4;
const MOST = 0.8;

const vec = (): V3 => ({ x: 0, y: 0, z: 0 });

export function trailedRoom(free: number, straight: number, trailed: number, want: number) {
  return Math.min(want, free + Math.max(0, trailed - straight));
}

export function heldLag(held: number, eased: number, was: number, dt: number) {
  if (held * was <= 0) return 0;
  const kept = Math.abs(held) < Math.abs(eased) ? held : eased, least = Math.max(0, Math.abs(was) - CATCH * dt);
  return Math.abs(kept) > least ? Math.sign(was) * least : kept;
}

export class Corner {
  slip = 0;
  s = 0; b = 0;
  private d = vec();
  private sn = 0; private cs = 1;

  reset() { this.slip = 0; }

  private fits(root: V3, s: number, u: number, b: number, hard: Clear) {
    const x = this.cs * s + this.sn * b, z = this.cs * b - this.sn * s, l = Math.hypot(x, u, z);
    if (l < 1e-4) return true;
    const d = this.d; d.x = x / l; d.y = u / l; d.z = z / l;
    return hard(root, d, l) >= l * 0.999;
  }

  private deep(root: V3, s: number, u: number, b: number, hard: Clear) {
    if (this.fits(root, s, u, b, hard)) return b;
    if (!this.fits(root, s, u, 0, hard)) return -1;
    let lo = 0, hi = b;
    for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (this.fits(root, s, u, m, hard)) lo = m; else hi = m; }
    return lo;
  }

  round(root: V3, yaw: number, s: number, u: number, b: number, was: number, vx: number, vz: number, dt: number, hard: Clear) {
    this.s = s; this.b = b;
    this.sn = Math.sin(yaw); this.cs = Math.cos(yaw);
    const across = vx * this.cs - vz * this.sn, speed = Math.abs(across);
    if (this.slip === 0 && (speed < 1 || was < 0.5 || this.fits(root, s, u, b, hard))) return;
    const dir = this.slip !== 0 ? Math.sign(this.slip) : -Math.sign(across);
    const held = Math.abs(this.slip);
    let slip = Math.max(0, held - (1 + held * 2.5) * dt);
    const need = Math.min(b, was - PACE * dt);
    let got = this.deep(root, s + dir * slip, u, b, hard);
    if (got < need - 0.02 && speed >= 1 && -Math.sign(across) === dir) {
      const room = clamp(Math.max(need, 0) * 0.55 + 0.35, 0.6, 1.3) - dir * s;
      const far = Math.max(slip, Math.min(MOST, room, held + speed * dt * 2 + 3 * dt));
      if (far > slip + 1e-3) {
        const there = this.deep(root, s + dir * far, u, b, hard);
        if (there >= need) {
          let lo = slip, hi = far;
          for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (this.fits(root, s + dir * m, u, need, hard)) hi = m; else lo = m; }
          slip = hi; got = Math.max(need, this.deep(root, s + dir * slip, u, b, hard));
        } else if (there > got + 0.05) { slip = far; got = there; }
      }
    }
    if (got < 0 || got <= 0.2) { this.slip = 0; return; }
    this.slip = dir * slip;
    if (slip > 0) { this.s = s + this.slip; this.b = got; }
  }
}

export class Tuck {
  clear: Clear | null = null;
  may = true;
  k = 0;
  shift = 0; free = 0;
  moving = false;
  private wait = 0;
  private d = vec(); private p = vec();
  private moved = 0;

  reset() { this.k = this.wait = this.moved = 0; this.moving = false; }

  private at(root: V3, yaw: number, s: number, want: number, clear: Clear) {
    const p = this.p; p.x = root.x + Math.cos(yaw) * s; p.y = root.y; p.z = root.z - Math.sin(yaw) * s;
    return clear(p, this.d, want);
  }

  update(root: V3, shift: number, yaw: number, pitch: number, want: number, free: number, dt: number, snap: boolean, coming = Infinity) {
    this.shift = shift; this.free = free; this.moved = 0; this.moving = false;
    if (snap) this.reset();
    const clear = this.clear, good = Math.min(want - 0.3, 2.6), wide = Math.abs(shift) >= 0.05;
    if (this.k === 0 && (!clear || !this.may || !wide || free >= good || coming < good - 0.4)) return;
    let goal = 0, got = free;
    if (clear && wide && free < good) {
      const c = Math.cos(pitch); this.d.x = Math.sin(yaw) * c; this.d.y = Math.sin(pitch); this.d.z = Math.cos(yaw) * c;
      const axis = this.at(root, yaw, 0, want, clear);
      if (axis >= good - (this.k > 0 ? 0.4 : 0) && axis > free + 0.5) {
        const half = this.at(root, yaw, shift * 0.5, want, clear);
        if (half >= good) { goal = 0.5; got = half; } else { goal = 1; got = axis; }
      }
    }
    const was = this.k;
    if (goal > 0 && goal >= this.k) { this.wait = 0; this.k = snap ? goal : Math.min(goal, this.k + dt * 8); }
    else if ((this.wait += dt) > 0.3 || free < good) this.k = Math.max(goal, this.k - dt * (free < good ? 6 : 1.5));
    this.moving = this.k !== was;
    this.shift = shift * (1 - this.k);
    this.moved = this.shift - shift;
    if (goal > 0) this.free = Math.max(free, got);
    else if (clear && this.k > 0 && free < want) this.free = Math.max(free, this.at(root, yaw, this.shift, want, clear));
  }

  straighten(at: V3, yaw: number, slip: number, share: number) {
    const moved = this.moved * share + slip;
    if (!moved) return 0;
    const back = at.x * Math.sin(yaw) + at.z * Math.cos(yaw);
    return back > 0.5 ? -Math.atan2(moved, back) : 0;
  }
}
