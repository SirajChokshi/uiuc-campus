import type * as THREE from 'three';
import { fitPanes, GONE, type PaneName, type PaneShape } from './panes.ts';

interface Level { geo: THREE.BufferGeometry; glass?: boolean }
interface Glazed {
  health: number; spec: { two?: boolean; w: number; h: number; l: number };
  model?: { lods: Level[][]; trailer?: unknown; stream?: { state: string } };
}
interface Broken { mask: number; health: number }

const broken = new WeakMap<object, Broken>();
let any = false;

export function shapeOfPane(v: Glazed, pane: PaneName): PaneShape | null {
  const m = v.model;
  if (!m || m.trailer || v.spec.two || !Object.hasOwn(GONE, pane)) return null;
  const parts = m.lods[0] ?? [];
  for (const q of parts) {
    const s = q.glass ? fitPanes(q.geo)[pane] : undefined;
    if (s) return s;
  }
  return m.stream && (m.stream.state === 'idle' || m.stream.state === 'loading') ? estimate(v.spec, pane) : null;
}

function estimate({ w, h, l }: Glazed['spec'], pane: PaneName): PaneShape {
  const x = w * 0.36, y0 = h * 0.66, y1 = h * 0.93;
  const quad = (cx: number, cz: number, ax: number, az: number, ix: number, iz: number): PaneShape => {
    const up = y1 - y0, run = Math.hypot(ix, iz), n = Math.hypot(up, run), out = [(-ix / run) * (up / n), run / n, (-iz / run) * (up / n)] as const;
    return {
      corners: [[cx - ax, y0, cz - az], [cx + ax, y0, cz + az], [cx + ax + ix, y1, cz + az + iz], [cx - ax + ix, y1, cz - az + iz]],
      normal: [out[0], out[1], out[2]],
    };
  };
  switch (pane) {
    case 'front': return quad(0, -l * 0.22, x, 0, 0, l * 0.14);
    case 'rear': return quad(0, l * 0.36, -x, 0, 0, -l * 0.1);
    case 'left': return quad(-w * 0.4, -l * 0.02, 0, -l * 0.09, 0.05, 0);
    case 'right': return quad(w * 0.4, -l * 0.02, 0, l * 0.09, -0.05, 0);
    default: { const never: never = pane; return never; }
  }
}

export function breakPane(v: Glazed, pane: PaneName): boolean {
  if (!shapeOfPane(v, pane)) return false;
  broken.set(v, { mask: brokenPanes(v) | GONE[pane], health: v.health });
  any = true;
  return true;
}

export const mendPanes = (v: object) => { broken.delete(v); };

export function brokenPanes(v: Glazed): number {
  if (!any) return 0;
  const b = broken.get(v);
  if (!b) return 0;
  if (v.health > b.health && v.health >= 99.5) { broken.delete(v); return 0; }
  b.health = Math.min(b.health, v.health);
  return b.mask;
}
