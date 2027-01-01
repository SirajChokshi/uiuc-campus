import type { V3 } from '../../../core/physics.ts';
import { OLD_AIR, OLD_REACH } from './arc.ts';
import type { Feel } from './feel.ts';

export interface Probe {
  feet: V3;
  floorAt(x: number, top: number, z: number, depth: number): { y: number; ny: number } | null;
  free(x: number, y: number, z: number): boolean;
}

export interface Aim {
  over: number;
  at: number;
  across: number;
}

const SKY = OLD_REACH + 0.1;

export function topAt(b: Probe, f: V3, x: number, z: number) {
  const g = b.floorAt(x, f.y + SKY, z, SKY);
  return g && g.ny > 0.6 ? g.y - f.y : -1;
}

export function survey(b: Probe, dx: number, dz: number, speed: number, clear: number, carry: number, out: Aim): Aim {
  out.over = out.at = out.across = 0;
  const f = b.feet, far = Math.min(6, Math.max(1.3, speed * OLD_AIR + 0.7));
  let edge = -1;
  for (let d = 0.35; d <= far; d += d < 2 ? 0.15 : 0.25) {
    const x = f.x + dx * d, z = f.z + dz * d;
    const h = topAt(b, f, x, z);
    if (h > 0.4) {
      if (h < clear - 0.08) return out;
      const hx = x + dx * 0.25, hz = z + dz * 0.25, h2 = topAt(b, f, hx, hz);
      const top = Math.max(h, h2 <= OLD_REACH ? h2 : h);
      if (b.free(hx, f.y + top + 0.02, hz) || b.free(x, f.y + h + 0.02, z)) { out.over = top; out.at = d; }
      return out;
    }
    if (speed < 1.5) continue;
    const g = b.floorAt(x, f.y + 0.5, z, 1.4);
    const low = !g || g.y < f.y - 0.7;
    if (edge < 0) { if (low) { if (d > 1.6) return out; edge = d; } }
    else if (g && g.y > f.y - 0.6) {
      if (d + 0.35 > carry) out.across = d + 0.45;
      return out;
    }
  }
  return out;
}

const MOST_FALL = 2.5;

export function rescan(feel: Feel, f: V3, dx: number, dz: number, far: number, clear: number, out: Aim): boolean {
  const X = (d: number) => f.x + dx * d, Z = (d: number) => f.z + dz * d;
  const lip = (d: number) => feel.lip(X(d), f.y + SKY, Z(d), SKY + MOST_FALL + 0.1) - f.y;
  const at = feel.face(f.x, f.y + 0.44, f.y + 1.2, f.z, dx, dz, far);
  if (!(at <= far) || at < 0.15 || feel.vehicle(X(at), f.y + 0.8, Z(at))) return false;
  let d = at, top = Math.max(lip(d + 0.02), lip(d + 0.12));
  if (top > OLD_REACH || top < 0.42) return false;
  const pre = lip(Math.max(0, at - 0.2));
  if (pre > 0.15 && top - pre < 0.3) return false;
  let end = -1;
  for (let e = at + 0.25; e <= d + 1.0; e += 0.15) {
    const h = lip(e), k = e - d;
    if (h > OLD_REACH) { if (k < 0.5) return false; break; }
    if (h > top + 0.3 && k <= 0.6 && d === at) { top = h; d = e - 0.1; }
    else if (h < top - 0.3) { end = e; break; }
  }
  if (top < clear - 0.08) return false;
  if (end > 0 && lip(end + 0.5) < -MOST_FALL) return false;
  const from = Math.max(0, at - 0.3);
  if (feel.face(X(from), f.y + top + 0.08, f.y + top + 1.0, Z(from), dx, dz, d - from + 0.55) < Infinity) return false;
  out.over = top; out.at = at; out.across = 0;
  return true;
}
