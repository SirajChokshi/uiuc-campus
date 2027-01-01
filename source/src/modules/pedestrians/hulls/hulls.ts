import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';

const REACH = 100, R = 0.3, N = 8, CELL = 8;
interface Seen { v: Vehicle; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; small: boolean }

export class Hulls {
  private box = new Float64Array(64 * N);
  private n = 0;
  private side = 0;
  private head = new Int32Array(0);
  private link = new Int32Array(256);
  private at = new Int32Array(128);
  private links = 0;

  static bent(v: Vehicle) { const t = v.trailer; return !!t && v.driver === 'ai' && Math.abs(t.bend) > 0.03; }

  private add(x: number, y: number, z: number, fx: number, fz: number, hl: number, hw: number, joint: number) {
    if ((this.n + 1) * N > this.box.length) { const b = new Float64Array(this.box.length * 2); b.set(this.box); this.box = b; }
    const B = this.box, i = this.n++ * N;
    B[i] = x; B[i + 1] = y; B[i + 2] = z; B[i + 3] = fx; B[i + 4] = fz; B[i + 5] = hl; B[i + 6] = hw; B[i + 7] = joint;
  }

  private take(v: Vehicle) {
    const p = v.position, hw = (v.size?.x || 1.9) / 2, hl = (v.size?.z || 4.5) / 2, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    if (!Hulls.bent(v)) { this.add(p.x, p.y, p.z, fx, fz, hl, hw, 0); return; }
    const t = v.trailer!, j = t.joint.z, fl = (hl + j) / 2, rl = (hl - j) / 2, yaw = v.yaw + t.bend, rx = -Math.sin(yaw), rz = -Math.cos(yaw);
    this.add(p.x + fx * (hl - fl), p.y, p.z + fz * (hl - fl), fx, fz, fl, hw, -1);
    this.add(p.x - fx * j - rx * rl, p.y, p.z - fz * j - rz * rl, rx, rz, rl, hw, 1);
  }

  private clear(k: number, p: { x: number; y: number; z: number }) {
    const B = this.box, i = k * N, hl = B[i + 5], ox = p.x - B[i], oz = p.z - B[i + 2];
    if (ox > hl + 2 || ox < -hl - 2 || oz > hl + 2 || oz < -hl - 2 || Math.abs(p.y - B[i + 1]) > 2.5) return false;
    const fx = B[i + 3], fz = B[i + 4], lf = ox * fx + oz * fz, lr = oz * fx - ox * fz;
    const pf = hl + R - Math.abs(lf), pr = B[i + 6] + R - Math.abs(lr);
    if (pf <= 0 || pr <= 0) return false;
    if (pr < pf || Math.sign(lf) === B[i + 7]) { const s = lr < 0 ? -1 : 1; p.x -= fz * pr * s; p.z += fx * pr * s; }
    else { const s = lf < 0 ? -1 : 1; p.x += fx * pf * s; p.z += fz * pf * s; }
    return true;
  }

  out(v: Vehicle, p: { x: number; y: number; z: number }) {
    const n = this.n;
    this.take(v);
    for (let pass = 0; pass < 2; pass++) { this.clear(n, p); this.clear(n + 1, p); }
    this.n = n;
  }

  private gather(list: readonly Seen[], f: { x: number; z: number }) {
    const lim = REACH + 10;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], v = c.v;
      if (c.small || Math.abs(c.x - f.x) > lim || Math.abs(c.z - f.z) > lim || v.driver !== 'ai') continue;
      if (v.trailer && Hulls.bent(v)) this.take(v); else this.add(c.x, c.y, c.z, c.fx, c.fz, c.hl, c.hw, 0);
    }
  }

  keep(people: readonly Agent[], moving: readonly Seen[], standing: readonly Seen[], f: { x: number; z: number }) {
    this.n = 0;
    this.gather(moving, f); this.gather(standing, f);
    if (!this.n) return;
    const x0 = f.x - REACH - CELL, z0 = f.z - REACH - CELL, side = Math.ceil((2 * REACH + 2 * CELL) / CELL);
    if (side !== this.side) { this.side = side; this.head = new Int32Array(side * side).fill(-1); this.links = 0; }
    for (let e = 0; e < this.links; e++) this.head[this.at[e]] = -1;
    this.links = 0;
    const B = this.box;
    for (let k = 0; k < this.n; k++) {
      const i = k * N, r = Math.sqrt(B[i + 5] ** 2 + B[i + 6] ** 2) + R, cx = B[i] - x0, cz = B[i + 2] - z0;
      const i1 = Math.min(side - 1, Math.floor((cx + r) / CELL)), j1 = Math.min(side - 1, Math.floor((cz + r) / CELL));
      for (let u = Math.max(0, Math.floor((cx - r) / CELL)); u <= i1; u++) for (let w = Math.max(0, Math.floor((cz - r) / CELL)); w <= j1; w++) {
        if (this.links * 2 + 1 >= this.link.length) { const l = new Int32Array(this.link.length * 2); l.set(this.link); this.link = l; const t = new Int32Array(l.length / 2); t.set(this.at); this.at = t; }
        const c = u * side + w, e = this.links++;
        this.at[e] = c; this.link[e * 2] = k; this.link[e * 2 + 1] = this.head[c]; this.head[c] = e;
      }
    }
    for (let q = 0; q < people.length; q++) {
      const a = people[q];
      if (a.dist > REACH) continue;
      const u = Math.floor((a.position.x - x0) / CELL), w = Math.floor((a.position.z - z0) / CELL);
      if (u < 0 || w < 0 || u >= side || w >= side) continue;
      const first = this.head[u * side + w];
      if (first < 0 || !a.alive || a.airborne || a.state === 'down' || a.state === 'hit' || a.state === 'sit' || a.goal?.then === 'door') continue;
      for (let pass = 0, moved = true; moved && pass < 2; pass++) {
        moved = false;
        for (let e = first; e >= 0; e = this.link[e * 2 + 1]) if (this.clear(this.link[e * 2], a.position)) moved = true;
      }
    }
  }
}
