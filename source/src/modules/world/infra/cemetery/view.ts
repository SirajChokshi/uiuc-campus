import * as THREE from 'three/webgpu';
import { Arena } from '../../arena.ts';
import type { PartView } from '../view.ts';
import { CELL, cellMesh, graves, type Cell } from './index.ts';

const NEAR = 55, FAR = 420, SLACK = 8;

interface Live { c: Cell; tier: number; off: (() => void) | null }

export const view: PartView = (h) => {
  const cells = graves.get(h.plan)?.cells ?? [];
  if (!cells.length) return;
  const arena = new Arena('world.infra.cemetery', h.solid, Math.min(h.shadows, 110));
  h.scene.add(arena.mesh);
  const live: Live[] = cells.map((c) => ({ c, tier: 2, off: null }));
  const near = h.plan.quality === 'low' ? 20 : NEAR * h.scale, far = FAR * h.scale;
  const last = new THREE.Vector3(1e9, 0, 0), cam = new THREE.Matrix4();
  let pending = true;
  h.onView((eye, frustum) => {
    for (let i = 0; i < 16; i++) { const q = frustum.planes[i >> 2]; cam.elements[i] = (i & 3) === 3 ? q.constant : q.normal.getComponent(i & 3); }
    const moved = eye.distanceTo(last);
    if (pending || moved > 4) {
      let budget = moved > 60 ? Infinity : 4;
      if (moved > 4) last.copy(eye);
      pending = false;
      for (const l of live) {
        const d = (Math.hypot(Math.max(0, Math.abs(l.c.x - eye.x) - CELL / 2), Math.max(0, Math.abs(l.c.z - eye.z) - CELL / 2), Math.max(0, eye.y - l.c.y - CELL / 2)));
        const tier = d < near + (l.tier === 0 ? SLACK : 0) ? 0 : d < far + (l.tier < 2 ? SLACK * 2 : 0) ? 1 : 2;
        if (tier === l.tier) continue;
        if (tier < 2 && budget-- <= 0) { pending = true; continue; }
        l.off?.(); l.off = null; l.tier = tier;
        const m = tier < 2 ? cellMesh(h.M.t, l.c.list, tier === 1) : null;
        if (m) l.off = arena.add(m.data, tier === 0 ? m.cast : [m.cast[0], m.cast[0]]);
      }
    }
    arena.update(frustum, cam, eye);
  });
};
