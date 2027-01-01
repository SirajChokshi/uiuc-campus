import type { Vehicle } from '../../../vehicles/api.ts';
import type { DamageReport } from '../../../vehicles/wreck/api.ts';
import type { FirePatch } from '../api.ts';
import type { Crush } from './crumple.ts';
import type { Hull, Pane, Wheel } from './hull.ts';

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const fin = (v: number, d: number) => (Number.isFinite(v) ? v : d);
const SINK = 0.03;

export type Part = 'bay' | 'seam' | 'grille' | 'arch' | 'window' | 'cabin' | 'roof' | 'rear' | 'sill' | 'tank' | 'pool' | 'pipe';
export interface BodyPatch extends FirePatch {
  part: Part;
  side: number;
  vent: number;
  plume: number;
  rest: { x: number; y: number; z: number };
  below: number;
  tall: number; lights: number;
  lick: number;
  licksOnly: boolean;
  most: number;
  above: number; low: boolean; back: number;
  rise: number; turn: number; aim: { x: number; y: number; z: number } | null;
}

export interface Fit { v: Vehicle; H: Hull; crush: Crush; rep: DamageReport | null; bias: number; out: BodyPatch[] }

export class Kit {
  readonly f: Fit;
  constructor(f: Fit) { this.f = f; }

  private add(part: Part, x: number, y: number, z: number, p: Omit<FirePatch, 'at'>, side: number, vent: number, plume: number) {
    const o = this.f.crush(x, y, z), H = this.f.H;
    const b: BodyPatch = {
      ...p, at: { x: x + o[0], y: y + o[1], z: z + o[2] }, part, side, vent, plume, smoke: plume,
      rest: { x: x + o[0], y: y + o[1], z: z + o[2] }, below: fin(H.below(x, z), 0.2) + 0.02 + o[1] * 0.5,
      tall: p.height ?? 1, lights: 0, lick: -1, licksOnly: false, most: 1, above: 0, low: false, back: 0, rise: p.slope ?? 0, turn: p.yaw ?? 0, aim: p.out ? { ...p.out } : null,
    };
    b.width = Math.max(0.05, b.width); b.length = Math.max(0.05, b.length);
    b.lights = b.catches = clamp(b.catches ?? 0, 0, 0.92);
    this.f.out.push(b);
    return b;
  }

  top(x: number, z: number, d: number) { return fin(this.f.H.over(x, z), d); }
  flank(s: number, y: number, z: number) { return fin(this.f.H.side(s, y, z), s * this.f.v.size.x * 0.47); }
  end(s: number, x: number, y: number) { return fin(this.f.H.end(s, x, y), s < 0 ? this.f.H.nose : this.f.H.stern); }

  area(part: Part, x: number, z: number, w: number, l: number, catches: number, height: number, vent: number, plume: number, drop = 0) {
    const { H, crush } = this.f, d = H.belt || H.roof * 0.6;
    const y = (a: number, b: number) => this.top(a, b, d) + crush(a, this.top(a, b, d), b)[1];
    const c = y(x, z), f = y(x, z - l * 0.4), b = y(x, z + l * 0.4);
    const z0 = z - l * 0.4 + crush(x, this.top(x, z - l * 0.4, d), z - l * 0.4)[2], z1 = z + l * 0.4 + crush(x, this.top(x, z + l * 0.4, d), z + l * 0.4)[2];
    const run = Math.max(0.1, z1 - z0), slope = clamp((b - f) / run, -0.8, 0.8);
    let low = c;
    for (const i of [-1, 1]) for (const j of [-1, 1]) low = Math.min(low, y(x + i * w * 0.4, z + j * l * 0.4) - slope * j * run * 0.5);
    const at = Math.max(c - 0.15, low) - SINK - drop;
    const p = this.add(part, x, at - crush(x, this.top(x, z, d), z)[1], z, { width: w, length: Math.max(l * 0.5, run / 0.8), shape: 'area', slope, catches, height }, Math.sign(x) * (Math.abs(x) > 0.1 ? 1 : 0), vent, plume);
    p.at.z = p.rest.z = (z0 + z1) / 2;
    return p;
  }

  seam(part: Part, x0: number, z0: number, x1: number, z1: number, catches: number, height: number, vent: number, plume: number, side = 0) {
    const { crush } = this.f, d = this.f.H.belt || 0.9;
    const a = this.top(x0, z0, d), b = this.top(x1, z1, d), x = (x0 + x1) / 2, z = (z0 + z1) / 2, c = this.top(x, z, d);
    const oa = crush(x0, a, z0), ob = crush(x1, b, z1), oc = crush(x, c, z);
    const dx = x1 + ob[0] - x0 - oa[0], dz = z1 + ob[2] - z0 - oa[2], l = Math.hypot(dx, dz) || 0.1;
    const ya = a + oa[1], yb = b + ob[1], y = Math.min(c + oc[1], (ya + yb) / 2) - 0.02;
    const p = this.add(part, x, y - oc[1], z, { width: 0.1, length: l, shape: 'seam', yaw: Math.atan2(dx, dz), slope: clamp((yb - ya) / l, -0.8, 0.8), catches, height }, side, vent, plume);
    p.at.x = (x0 + x1 + oa[0] + ob[0]) / 2; p.at.z = (z0 + z1 + oa[2] + ob[2]) / 2;
    p.rest.x = p.at.x; p.rest.z = p.at.z;
    return p;
  }

  run(x0: number, z0: number, x1: number, z1: number, from: number, to: number, height: number, side = 0) {
    const n = 2;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, k = from + ((to - from) * (i + 0.5)) / n;
      const p = this.seam('seam', x0 + (x1 - x0) * a, z0 + (z1 - z0) * a, x0 + (x1 - x0) * b, z0 + (z1 - z0) * b, k * 0.08, height, 0.6, 0.5, side);
      p.width = 0.2; p.length *= 1.3;
      p.lick = k; p.licksOnly = true;
    }
  }

  licks(p: BodyPatch, k: number) { p.lick = k; return p; }

  face(part: Part, s: number, x: number, y: number, w: number, h: number, catches: number, height: number, vent: number, plume: number) {
    return this.add(part, x, y, this.end(s, x, y) - s * 0.02, { width: w, length: h, shape: 'opening', yaw: s < 0 ? 0 : Math.PI, out: { x: 0, y: 0.45, z: s * 0.89 }, catches, height }, 0, vent, plume);
  }

  side(part: Part, s: number, y: number, z: number, w: number, h: number, catches: number, height: number, vent: number, plume: number) {
    return this.add(part, this.flank(s, y, z) + s * 0.01, y, z, { width: w, length: h, shape: 'opening', yaw: Math.PI / 2, out: { x: s * 0.92, y: 0.39, z: 0 }, catches, height }, s, vent, plume);
  }

  window(p: Pane, catches: number, height: number, plume: number) {
    const out = (this.f.rep?.glass?.[p.win] ?? 0) >= 1;
    const c = out && catches < 0.75 ? catches - 0.02 : catches, k = out ? height * 1.1 : height;
    const h = p.height * 0.8, y = p.y;
    if (p.nx) {
      const x = fin(this.f.H.side(p.nx, y, p.z), p.x);
      return this.add('window', (Math.abs(x - p.x) < 0.15 ? x : p.x) - p.nx * 0.04, y, p.z, { width: p.width * 0.9, length: h, shape: 'opening', yaw: Math.PI / 2, out: { x: p.nx * 0.92, y: 0.39, z: 0 }, catches: c, height: k }, p.nx, 0, plume);
    }
    if (p.slope > p.height) return this.add('window', p.x, p.y - 0.04, p.z, { width: p.width * 0.9, length: p.slope * 1.1, shape: 'area', slope: (-p.nz * p.height) / p.slope, catches: c, height: k }, 0, 0, plume);
    const l = Math.hypot(p.height, p.slope);
    return this.add('window', p.x, y, p.z - p.nz * 0.03, { width: p.width * 0.9, length: h, shape: 'opening', yaw: p.nz < 0 ? 0 : Math.PI, out: { x: 0, y: Math.max(0.4, p.slope / l), z: (p.nz * p.height) / l }, catches: c, height: k }, 0, 0, plume);
  }

  arch(w: Wheel, catches: number, height: number, plume: number) {
    const s = w.x < 0 ? -1 : 1, top = Math.min(w.y + w.r * 1.05, this.top(w.x * 0.8, w.z, 1) - 0.08);
    const y = Math.min(w.y + w.r * 0.45, top - 0.1);
    const x = s * Math.max(s * this.flank(s, top + 0.05, w.z), s * this.flank(s, top + 0.25, w.z), s * this.flank(s, top, w.z + w.r * 1.2), Math.abs(w.x)) - s * 0.03;
    return this.add('arch', x, y, w.z, { width: w.r * 1.5, length: (top - y) * 2, shape: 'opening', yaw: Math.PI / 2, out: { x: s * 0.85, y: 0.52, z: 0 }, catches, height }, s, 0, plume);
  }

  seats(y: number, z: number, w: number, l: number, catches: number) {
    return this.add('cabin', 0, y, z, { width: w, length: l, shape: 'area', catches, height: 0.5 }, 0, 0, 0.6);
  }

  jet(s: number, z: number, catches: number, height: number, vent: number, plume: number) {
    const y = this.f.H.sill + 0.02, x = this.flank(s, y + 0.1, z) - s * 0.06;
    return this.add('sill', x, y, z, { width: 0.45, length: 0.3, shape: 'jet', yaw: Math.PI / 2, out: { x: s * 0.97, y: 0.2, z: 0.1 }, catches, height }, s, vent, plume);
  }

  raw(part: Part, x: number, y: number, z: number, p: Omit<FirePatch, 'at'>, side: number, vent: number, plume: number) {
    return this.add(part, x, y, z, p, side, vent, plume);
  }

  lead(s: number) { return -s * this.f.bias * 0.05; }
}
