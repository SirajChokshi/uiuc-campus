import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import type { Occlusion } from '../../../core/occlusion.ts';
import { inPoly, inRect, type Rect } from '../geom.ts';
import { sealedNow, windowsOf } from '../hero-open.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';

const ACROSS = 16, UP = 5, BAND = 0.3;
const FAR = 60, STEP = 1;
const BEYOND = 1.5;
const SLACK = 2;

export type Walls = Pick<Occlusion, 'active' | 'hidesBox'>;
interface Gap { x: number; y: number; z: number; nx: number; nz: number; half: number; tall: number }

export const inRooms = (l: HeroLevel, x: number, z: number) => {
  if (!inRect(l.box, x, z, 0.5)) return false;
  for (const r of l.rooms) if (inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) return true;
  return false;
};

export function leaves(l: HeroLevel, x: number, z: number, dx: number, dz: number) {
  let out = 0;
  for (let t = STEP; t <= FAR; t += STEP) {
    if (inRooms(l, x + dx * t, z + dz * t)) { out = 0; continue; }
    if (++out === 2) return t - STEP;
  }
  return FAR;
}

export function gapsOf(spec: Pick<HeroSpec, 'windows' | 'exits'>, l: HeroLevel): Gap[] {
  const out: Gap[] = [];
  for (const w of windowsOf(l, (spec.windows ?? []).filter((w) => w.n && (w.level === l.level || Math.abs(w.y - l.y - 1.5) < w.h / 2 + 1)))) out.push({ x: w.at[0], y: w.y, z: w.at[1], nx: -w.n![0], nz: -w.n![1], half: w.w / 2 + SLACK, tall: w.h / 2 + 0.5 });
  for (const e of spec.exits ?? []) if (e.at.level === l.level) { const [nx, nz] = yawForward(e.at.yaw); out.push({ x: e.at.at[0], y: e.at.y + 1.2, z: e.at.at[1], nx, nz, half: e.width / 2 + 0.5, tall: 1.4 }); }
  return out;
}

function through(g: Gap, e: THREE.Vector3, d: THREE.Vector3) {
  const facing = d.x * g.nx + d.z * g.nz;
  if (facing <= 0.02) return false;
  const t = ((g.x - e.x) * g.nx + (g.z - e.z) * g.nz) / facing;
  if (t < -1 || t > FAR) return false;
  const px = e.x + d.x * t - g.x, pz = e.z + d.z * t - g.z;
  return Math.abs(pz * g.nx - px * g.nz) <= g.half && Math.abs(e.y + d.y * t - g.y) <= g.tall;
}

const dir = new THREE.Vector3(), eye = new THREE.Vector3();
const inside = (b: Rect, x: number, z: number) => inRect(b, x, z, 3);

export class Sight {
  private spec: Pick<HeroSpec, 'windows' | 'exits'>;
  private known = new Map<HeroLevel, Gap[]>();
  constructor(spec: Pick<HeroSpec, 'windows' | 'exits'>) { this.spec = spec; }

  gaps(l: HeroLevel) {
    let g = this.known.get(l);
    if (!g) this.known.set(l, (g = gapsOf(this.spec, l)));
    return g;
  }

  share(cam: THREE.PerspectiveCamera, l: HeroLevel, walls: Walls | null): number {
    if (sealedNow(l)) return 0;
    eye.setFromMatrixPosition(cam.matrixWorld);
    if (!inside(l.box, eye.x, eye.z)) return 1;
    const gaps = this.gaps(l);
    const P = cam.projectionMatrix.elements, top = l.y + l.h + 0.5, low = l.low - 0.5;
    let n = 0;
    const e = cam.matrixWorld.elements, pitch = Math.asin(Math.max(-1, Math.min(1, -e[9]))), half = Math.atan(1 / P[5]);
    if (Math.abs(pitch) > half + BAND) return 0;
    for (let i = 0; i < ACROSS; i++) {
      const u = ((i + 0.5) / ACROSS * 2 - 1) / P[0];
      let t = -1;
      if (walls?.active) {
        dir.set(u, 0, -1).transformDirection(cam.matrixWorld);
        const flat = Math.hypot(dir.x, dir.z) || 1e-3;
        t = leaves(l, eye.x, eye.z, dir.x / flat, dir.z / flat);
      }
      for (let j = 0; j < UP; j++) {
        const a = ((j + 0.5) / UP * 2 - 1) * BAND - pitch;
        if (Math.abs(a) > half) continue;
        dir.set(u, Math.tan(a), -1).transformDirection(cam.matrixWorld);
        if (t < 0) { if (gaps.some((g) => through(g, eye, dir))) n++; continue; }
        const flat = Math.hypot(dir.x, dir.z) || 1e-3, rise = dir.y / flat, y = eye.y + rise * t;
        if (y < low || y > top) continue;
        const k = t + BEYOND, x = eye.x + (dir.x / flat) * k, z = eye.z + (dir.z / flat) * k, h = eye.y + rise * k, r = 0.1 + k * 0.02;
        if (!walls!.hidesBox(x - r, h - r, z - r, x + r, h + r, z + r)) n++;
      }
    }
    return n / (ACROSS * UP);
  }
}

const BINS = 72, TAU = Math.PI * 2, BIN = TAU / BINS;
const bin = (i: number) => ((i % BINS) + BINS) % BINS;
const wrap = (a: number) => a - Math.round(a / TAU) * TAU;

type Hiding = { hides(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean };

export class Bearings {
  x = 0; z = 0;
  any = false;
  sure = false;
  private walls: Hiding | null = null;
  get culls() { return this.walls !== null; }
  private open = new Uint8Array(BINS);

  shows(x: number, y: number, z: number, r: number, h: number) {
    return this.walls ? !this.walls.hides(x - r, y, z - r, x + r, y + h + 0.3, z + r) : this.sees(x, z, r);
  }

  aim(s: Sight, l: HeroLevel, e: THREE.Vector3, walls: Hiding | null) {
    this.x = e.x; this.z = e.z; this.any = false; this.open.fill(0);
    this.sure = !!walls || sealedNow(l); this.walls = null;
    if (sealedNow(l)) return;
    if (!inside(l.box, e.x, e.z)) { this.open.fill(1); this.any = true; return; }
    if (walls) {
      this.walls = walls;
      for (let i = 0; i < BINS; i++) {
        const a = (i + 0.5) * BIN, dx = Math.cos(a), dz = Math.sin(a), k = leaves(l, e.x, e.z, dx, dz) + BEYOND;
        const x = e.x + dx * k, z = e.z + dz * k, r = 0.2 + k * BIN * 0.5;
        if (!walls.hides(x - r, l.y + 0.6, z - r, x + r, l.y + 2.4, z + r)) { this.open[i] = 1; this.any = true; }
      }
      return;
    }
    for (const g of s.gaps(l)) {
      const dx = g.x - e.x, dz = g.z - e.z, back = dx * g.nx + dz * g.nz;
      if (back < -1 || Math.hypot(dx, dz) > FAR) continue;
      const c = Math.atan2(dz, dx), tx = -g.nz * g.half, tz = g.nx * g.half;
      let lo = -1.5, hi = 1.5;
      if (back > 0.5) { const p = wrap(Math.atan2(dz + tz, dx + tx) - c), q = wrap(Math.atan2(dz - tz, dx - tx) - c); lo = Math.min(p, q); hi = Math.max(p, q); }
      for (let i = Math.floor((c + lo) / BIN), n = Math.floor((c + hi) / BIN); i <= n; i++) this.open[bin(i)] = 1;
      this.any = true;
    }
  }

  clear() { this.walls = null; this.sure = false; }

  sees(x: number, z: number, r: number) {
    if (!this.any) return false;
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d <= r + 1) return true;
    const c = Math.atan2(dz, dx), h = Math.asin(r / d);
    for (let i = Math.floor((c - h) / BIN), n = Math.floor((c + h) / BIN); i <= n; i++) if (this.open[bin(i)]) return true;
    return false;
  }
}
