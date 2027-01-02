
import * as THREE from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import { approach, type Doorway } from '../../../../core/reach.ts';
import type { Ctx } from '../../../../core/types.ts';

export interface Leaf { o: THREE.Object3D; at: V3; closed: number; swing: number; t: number; way?: Doorway; outer?: boolean }

const TOUCH = 0.36;
const AHEAD = 0.45, LEAST = 1, MOST = 1.6;
const SLANT = 0.45;
const SQUARE = 0.75;
const SMOOTH = 0.08;
const HOLD = 0.06;
const THROUGH = 1.2, CLOSE = 0.5;

interface Door { leaf: Leaf; way: Doorway; opening: Doorway; open: boolean; held: number; wait: number; mate?: Door }

export function heading(w: Doorway, x: number, z: number, vx: number, vz: number, most = MOST) {
  const len = Math.hypot(w.bx - w.ax, w.bz - w.az) || 1, ex = (w.bx - w.ax) / len, ez = (w.bz - w.az) / len;
  const along = (x - w.ax) * ex + (z - w.az) * ez, off = (z - w.az) * ex - (x - w.ax) * ez, d = Math.abs(off);
  const speed = Math.hypot(vx, vz), toward = -Math.sign(off) * (vz * ex - vx * ez), within = along > 0.1 && along < len - 0.1;
  if (within && d < TOUCH && (d < 0.2 || speed < 0.4 || toward > 0.25 * speed)) return 2;
  if (speed < 0.4) return 0;
  if (toward < SLANT * speed) return 0;
  const t = d / toward, k = Math.min(1, (toward / speed - SLANT) / (SQUARE - SLANT));
  if (t * speed > TOUCH + k * (Math.min(most, Math.max(LEAST, speed * AHEAD)) - TOUCH)) return 0;
  const cross = along + (vx * ex + vz * ez) * t;
  return cross > 0 && cross < len ? 1 : 0;
}

function outerLeaves(extra: unknown) {
  const x = (extra ?? {}) as { doors?: unknown; door?: { leaves?: unknown }; entrances?: unknown }, out = new Set<string>();
  const add = (v: unknown) => { for (const n of [v].flat()) if (typeof n === 'string') out.add(n); };
  add(x.door?.leaves);
  if (Array.isArray(x.entrances)) for (const e of x.entrances) add(e?.leaves);
  if (Array.isArray(x.doors)) for (const d of x.doors) if (d?.exterior === true) add(d.node);
  return out;
}

export class InnerDoors {
  private ctx: Ctx;
  private outer: Set<string>;
  private doors = new Map<Leaf, Door>();
  private of: Leaf[] | null = null;
  private count = 0;
  private x = NaN; private z = NaN;
  private vx = 0; private vz = 0;
  private since = Infinity;
  private opened = new Set<string>();

  constructor(ctx: Ctx, extra: unknown) { this.ctx = ctx; this.outer = outerLeaves(extra); }

  private learn(leaves: Leaf[]) {
    this.doors.clear();
    this.of = leaves; this.count = leaves.length;
    const all = new THREE.Box3(), box = new THREE.Box3(), M = new THREE.Matrix4(), inv = new THREE.Matrix4();
    for (const leaf of leaves) {
      const o = leaf.o;
      if (leaf.outer || this.outer.has(o.name) || Math.abs(leaf.swing) < 0.3) continue;
      o.updateWorldMatrix(true, true);
      inv.copy(o.matrixWorld).invert(); all.makeEmpty();
      o.traverse((n) => { const g = (n as THREE.Mesh).geometry; if (!g) return; if (!g.boundingBox) g.computeBoundingBox(); all.union(box.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(inv, n.matrixWorld))); });
      let x = all.isEmpty() ? 0 : -all.min.x > all.max.x ? all.min.x : all.max.x;
      if (!(Math.abs(x) > 0.3 && Math.abs(x) < 3)) x = 0.9;
      const e = o.parent?.matrixWorld.elements, turn = (e ? Math.atan2(e[8], e[10]) : 0) + (x < 0 ? Math.PI : 0), len = Math.abs(x), a = leaf.closed + turn;
      const way = (leaf.way ??= { ax: leaf.at.x, az: leaf.at.z, bx: leaf.at.x + Math.cos(a) * len, bz: leaf.at.z - Math.sin(a) * len, y: leaf.at.y });
      this.doors.set(leaf, { leaf, way, opening: way, open: this.opened.has(o.name), held: 0, wait: 0 });
    }
    for (const a of this.doors.values()) for (const b of this.doors.values()) if (a !== b && Math.abs(a.way.y - b.way.y) < 0.5 && Math.hypot(a.way.bx - b.way.bx, a.way.bz - b.way.bz) < 0.2) a.mate = b;
    for (const a of this.doors.values()) {
      const b = a.mate;
      if (!b || a.opening !== a.way) continue;
      a.opening = { ax: a.way.ax, az: a.way.az, bx: b.way.ax, bz: b.way.az, y: a.way.y };
      if (b.mate === a) b.opening = a.opening;
    }
  }

  free() { this.doors.clear(); this.of = null; this.count = 0; }

  private latch(d: Door | undefined) { if (d) { d.open = true; this.opened.add(d.leaf.o.name); } }

  track(leaves: Leaf[], p: V3, dt: number) {
    if (leaves !== this.of || leaves.length !== this.count) this.learn(leaves);
    const dx = p.x - this.x, dz = p.z - this.z;
    this.x = p.x; this.z = p.z;
    const step = Math.hypot(dx, dz);
    if (!(step < 0.5 + dt * 8)) { this.vx = this.vz = 0; this.since = Infinity; return; }
    if (dt <= 0) return;
    this.since += step;
    const k = 1 - Math.exp(-dt / SMOOTH);
    this.vx += (dx / dt - this.vx) * k; this.vz += (dz / dt - this.vz) * k;
    for (const d of this.doors.values()) {
      const a = d.leaf.at, near = Math.abs(p.y - a.y) < 1.5 && Math.abs(p.x - a.x) < 5 && Math.abs(p.z - a.z) < 5;
      if (!near && !d.held) continue;
      const h = near ? heading(d.opening, p.x, p.z, this.vx, this.vz, this.since < THROUGH ? CLOSE : MOST) : 0;
      if (h === 2) this.since = 0;
      if (d.open) continue;
      d.held = h ? d.held + dt : 0;
      d.wait -= dt;
      if (!h || (h === 1 && (d.held < HOLD || d.wait > 0))) continue;
      const r = this.ctx.interactions?.reach;
      if (h === 2 || !r || approach(r, p, d.way) || (d.mate && approach(r, p, d.mate.way))) { this.latch(d); this.latch(d.mate); } else d.wait = 0.1;
    }
  }

  has(l: Leaf) { return this.doors.has(l); }
  want(l: Leaf) { return this.doors.get(l)!.open ? 1 : 0; }
}
