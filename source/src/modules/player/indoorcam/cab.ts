
import type { Object3D } from 'three/webgpu';
import type { P3 } from './rig.ts';

const PAD = 0.18;
const IN = 0.35, OUT = 0.15;
const HEAD = 0.19;
const DRAW = 4;
const REST = 1.95;
const WIDEST = 1.2;

interface Cab { x: number; y: number; z: number; ox: number; oz: number; wide: number; deep: number; top: number }
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const depth = (c: Cab, p: P3) => -((p.x - c.x) * c.ox + (p.z - c.z) * c.oz);
const across = (c: Cab, p: P3) => (p.z - c.z) * c.ox - (p.x - c.x) * c.oz;

export class CabGate {
  private cabs: Cab[] = [];
  private near: Cab | null = null;
  private corner = -1;
  private front = PAD; private back = -PAD;
  private spot = { a: 0, len: 0, k: 0 };
  private lens = { x: 0, y: 0, z: 0 };
  private last = 0;
  private leaving = false;
  inside = false;
  moved = 0;

  read(group: Object3D | null, elevators: unknown, floors?: readonly { level?: number; y?: number }[]) {
    this.cabs = []; this.near = null; this.inside = false; this.corner = -1; this.front = PAD; this.back = -PAD; this.leaving = false;
    if (!group || !Array.isArray(elevators)) return;
    const c = Math.cos(group.rotation.y), s = Math.sin(group.rotation.y);
    for (const q of elevators) {
      if (!q || !Array.isArray(q.at) || !fin(q.at[0]) || !fin(q.at[1]) || !fin(q.yaw) || !fin(q.width) || !fin(q.height) || !fin(q.cabWidth) || !fin(q.cabDepth) || !Array.isArray(q.panels) || !q.panels.length) continue;
      const yaw = q.yaw + group.rotation.y, [x, z] = q.at as number[], y = fin(q.y) ? q.y : floors?.find((f) => f.level === q.level)?.y ?? 0;
      this.cabs.push({ x: group.position.x + x * c + z * s, y: group.position.y + y, z: group.position.z - x * s + z * c, ox: -Math.sin(yaw), oz: -Math.cos(yaw), wide: q.cabWidth / 2, deep: q.cabDepth, top: q.height + HEAD });
    }
  }

  saw(lens: P3) { this.lens.x = lens.x; this.lens.y = lens.y; this.lens.z = lens.z; }

  update(at: P3, dt = 0, ease = false) {
    if (!this.cabs.length) return;
    let near: Cab | null = null;
    for (const c of this.cabs) if (Math.abs(at.y - c.y) < 1.5 && Math.abs(at.x - c.x) < 6 && Math.abs(at.z - c.z) < 6) { near = c; break; }
    const d = near ? depth(near, at) : 0, a = near ? Math.abs(across(near, at)) : 0;
    const inside = !!near && a < near.wide && d < near.deep + 0.2 && d > (this.inside ? OUT : IN);
    const was = near ? depth(near, this.lens) : 0;
    if (!ease || near !== this.near) { this.front = PAD; this.back = -PAD; this.leaving = false; }
    else if (inside !== this.inside) {
      this.front = inside ? Math.min(PAD, was) : PAD;
      this.back = !inside && near && Math.abs(across(near, this.lens)) < near.wide ? Math.max(-PAD, Math.min(was, near.deep)) : -PAD;
    } else if (inside) this.front = Math.min(PAD, Math.max(this.front, was - 0.2) + DRAW * dt);
    else if (this.back > -PAD) this.back = was <= -PAD * 0.5 ? -PAD : Math.max(-PAD, Math.min(this.back, was + 0.05) - DRAW * dt);
    if (this.back > -PAD) this.back = Math.max(this.back, d);
    if (inside !== this.inside) { this.moved++; this.corner = -1; this.leaving = false; }
    else if (inside && ease) this.leaving = d < 0.55 && (this.leaving ? d <= this.last + 0.01 : d < this.last - 0.005);
    this.near = near; this.inside = inside; this.last = d;
  }

  rest(o: P3, yaw: number, hold: boolean) {
    const c = this.near;
    if (!c || !this.inside) return null;
    const a0 = across(c, o), d0 = depth(c, o), w = c.wide - PAD - 0.03, f = PAD + 0.03, b = c.deep - PAD - 0.03, hand = across(c, this.lens);
    let best = -Infinity, pick = this.corner;
    for (let i = 0; i < 4; i++) {
      const da = (i & 1 ? w : -w) - a0, dd = (i & 2 ? b : f) - d0, len = Math.hypot(da, dd);
      const off = Math.abs(wrap(Math.atan2(-c.oz * da - c.ox * dd, c.ox * da - c.oz * dd) - yaw));
      const sc = Math.min(len, 1.2) * 2 - off * 0.5 - Math.max(0, off - WIDEST) * 4 + (i === this.corner ? 0.35 : 0) + (this.corner < 0 && (i & 1 ? hand : -hand) > 0 ? 0.05 : 0);
      if (hold && i === this.corner) { pick = i; break; }
      if (sc > best) { best = sc; pick = i; }
    }
    this.corner = pick;
    const da = (pick & 1 ? w : -w) - a0, dd = (pick & 2 ? b : f) - d0, len = Math.hypot(da, dd);
    const k = this.leaving && !hold ? Math.min(1, Math.max(0, (0.55 - d0) / (0.55 - OUT))) : 0;
    const side = da * (1 - k) * Math.min(1, Math.max(0.3, 1 + this.front - PAD)), deep = dd * (1 - k) + k * 0.4 + Math.min(0, this.front - PAD);
    this.spot.a = wrap(Math.atan2(-c.oz * side - c.ox * deep, c.ox * side - c.oz * deep) - yaw);
    this.spot.len = Math.hypot(side, deep);
    this.spot.k = (c.y + REST - o.y) / Math.max(0.8, this.spot.len);
    return this.spot;
  }

  cast(o: P3, d: P3, max: number) {
    const c = this.near;
    if (!c) return max;
    const a0 = across(c, o), d0 = depth(c, o), y0 = o.y - c.y;
    const da = d.z * c.ox - d.x * c.oz, dd = -(d.x * c.ox + d.z * c.oz);
    if (this.inside) {
      let r = max;
      const w = c.wide - PAD + Math.max(0, PAD - this.front);
      if (da > 1e-5) r = Math.min(r, (w - a0) / da); else if (da < -1e-5) r = Math.min(r, (-w - a0) / da);
      if (dd > 1e-5) r = Math.min(r, (c.deep - PAD - d0) / dd); else if (dd < -1e-5) r = Math.min(r, (this.front - d0) / dd);
      if (d.y > 1e-5) r = Math.min(r, (c.top - PAD - y0) / d.y);
      return Math.max(0, r);
    }
    if (dd <= 1e-5) return max;
    const back = Math.max(this.back, Math.min(d0, IN));
    const t = Math.max(0, (back - d0) / dd);
    return t < max && Math.abs(a0 + da * t) < c.wide + PAD ? t : max;
  }
}
