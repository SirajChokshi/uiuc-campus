import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { dims, type Trim } from '../arch.ts';
import { partOf } from '../gen/apartments.ts';
import { clamp, inPoly } from '../geom.ts';
import type { Library } from '../library.ts';
import { Mesher, shade } from '../mesher.ts';
import { HALF, type Cut, type Door, type Plan } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { ShutLeaves } from './doorlook-swing.ts';
import { HIDDEN, seenFromHall } from './flats-privacy.ts';

interface Leaf { borrowed: boolean; d: Door; pivot: THREE.Group; shut: number; turn: number; open: number }

const FAR = 28;

export function wantsOpen(plan: Plan, d: Door, p: XZ): boolean {
  const gap = Math.hypot(p[0] - d.at[0], p[1] - d.at[1]);
  if (gap < 1.3) return true;
  if (gap > 3.2) return false;
  const here = plan.rooms[plan.roomAt(p[0], p[1])], home = plan.rooms[d.a];
  return !!here && (here.i === d.a || here.i === d.b || (!!home.src.unit && here.src.unit === home.src.unit));
}

export class Swings {
  private leaves: Leaf[] = [];
  private last = -1;
  private eye: XZ = [Infinity, Infinity];
  private o: { ctx: Ctx; plan: Plan; lib: Library; surf: Surfaces; trim?: Trim };
  private group: THREE.Group;
  private shut: ShutLeaves;
  constructor(o: { ctx: Ctx; plan: Plan; lib: Library; surf: Surfaces; trim?: Trim }, group: THREE.Group) { this.o = o; this.group = group; this.shut = new ShutLeaves(o, group); }

  hang(d: Door, c: Cut, col: number): boolean {
    if (this.shut.hang(d, col)) return true;
    const { plan, trim, lib, surf } = this.o, r = plan.rooms[d.a], part = partOf(r);
    if (part?.use !== 'bathroom' || part.entry !== d || seenFromHall(plan, r, d) <= HIDDEN) return false;
    const w = d.wall, sg = r.i === w.left ? 1 : -1, len = c.t1 - c.t0 - 0.12, h = c.y1 - 0.08;
    const at = (t: number, z: number): XZ => [w.a[0] + w.dx * t - w.dz * z, w.a[1] + w.dz * t + w.dx * z];
    if (!inPoly(r.poly, ...at(c.t0 + 0.1, sg * (HALF + Math.min(len, 1.1))))) return false;
    const pivot = new THREE.Group(), body = new THREE.Group();
    pivot.name = 'bath-door';
    const [x, z] = at(c.t0 + 0.06, sg * 0.03);
    pivot.position.set(x, 0.01, z);
    body.position.x = -len / 2;
    pivot.add(body);
    const fit = trim?.leaf(r, false, len, h), m = fit && dims(fit)[2] < 0.3 ? lib.models.get(lib.kitKey(fit.a)) : undefined;
    const lod = m?.lods.find((l) => l.parts.length);
    if (fit && m && lod) {
      const [mw, mh, md] = m.c.def.size;
      body.scale.set(len / mw, h / mh, dims(fit)[2] / md);
      for (const p of lod.parts) {
        const mesh = new THREE.Mesh(p.geo, p.mat);
        mesh.matrixAutoUpdate = false; mesh.matrix.copy(p.m);
        body.add(mesh);
      }
    } else {
      const M = new Mesher();
      M.box('wood', col, 0, 0, 0, len, h, 0.045, 'b');
      for (const [y, ph] of [[0.25, 0.7], [1.15, h - 1.4]]) M.box('wood', shade(col, 0.85), 0, y, 0, len - 0.3, ph, 0.055);
      M.box('metal', 0xb8b8b8, -len / 2 + 0.12, 1, 0, 0.12, 0.03, 0.14);
      surf.meshes(M, body);
    }
    const yaw = Math.atan2(-w.dz, w.dx), shut = yaw + Math.PI;
    pivot.rotation.y = shut;
    this.group.add(pivot);
    this.leaves.push({ borrowed: !!(fit && m && lod), d, pivot, shut, turn: -sg * Math.PI / 2, open: 0 });
    return true;
  }

  dispose() { for (const l of this.leaves) if (l.borrowed) l.pivot.removeFromParent(); this.leaves = []; }

  update() {
    this.shut.update();
    if (!this.leaves.length) return;
    const { ctx, plan } = this.o, cam = ctx.camera.position, me = ctx.services.player?.position ?? cam;
    const eye = plan.frame.toLocal(cam.x, cam.z), who = plan.frame.toLocal(me.x, me.z);
    const jump = this.last < 0 || Math.hypot(eye[0] - this.eye[0], eye[1] - this.eye[1]) > 4;
    const step = jump ? 1 : clamp(ctx.time - this.last, 0, 0.1) * 2.2;
    this.last = ctx.time; this.eye = eye;
    for (const l of this.leaves) {
      const far = Math.hypot(l.d.at[0] - eye[0], l.d.at[1] - eye[1]) > FAR;
      l.pivot.visible = !far;
      if (far) continue;
      const want = wantsOpen(plan, l.d, who) || wantsOpen(plan, l.d, eye) ? 1 : 0;
      if (l.open === want) continue;
      l.open = want > l.open ? Math.min(1, l.open + step) : Math.max(0, l.open - step);
      const k = l.open * l.open * (3 - 2 * l.open);
      l.pivot.rotation.y = l.shut + l.turn * k;
      l.pivot.updateMatrixWorld(true);
    }
  }
}
