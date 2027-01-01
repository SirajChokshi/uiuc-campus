import type * as THREE from 'three/webgpu';
import type { XZ } from '../core/data.ts';
import type { Prop, Way } from '../modules/render/features/interior/scene.ts';
import type { Any } from './api.ts';



const CUBOID = 1;

export interface Foresight {
  foresee(b: Any, whole: Any, floor: Any, g: THREE.Object3D, ahead: () => { props: Prop[]; ways: Way[] }): void;
  forget(): void;
}

export function heldProps(build: Any): Prop[] | null {
  const held = build?.solids?.held;
  if (!(held instanceof Set)) return null;
  const out: Prop[] = [];
  for (const { desc, tag } of held) {
    if (tag?.kind !== 'interior_prop' || desc?.shape?.type !== CUBOID) continue;
    const { translation: at, rotation: q, shape } = desc;
    out.push({ at: { x: at.x, y: at.y, z: at.z }, half: { x: shape.halfExtents.x, y: shape.halfExtents.y, z: shape.halfExtents.z }, turn: 2 * Math.atan2(q.y, q.w) });
  }
  return out;
}

export function waysOf(live: Any, walled?: Any): Way[] {
  const P = live.plan, W = (p: XZ): XZ => P.frame.toWorld(p[0], p[1]), out: Way[] = [];
  const shut: Set<Any> | undefined = walled?.exits?.(live.R.b, P, (x: Any) => live.ways.some((w: Any) => w.exit === x));
  for (const e of P.exits) {
    if (shut?.has(e)) continue;
    const d = Math.min(1, Math.hypot(e.spot[0] - e.door.at[0], e.spot[1] - e.door.at[1]));
    out.push({ kind: 'exit', at: W([e.door.at[0] + e.door.n[0] * d, e.door.at[1] + e.door.n[1] * d]) });
  }
  for (const k of P.links) if (k.up || k.down) out.push({ kind: k.kind, at: W(k.spot) });
  for (const w of live.ways) if (!w.exit) out.push({ kind: 'door', at: W(w.spot) });
  return out;
}

export class WalkAhead {
  private parts: Foresight;
  private now: THREE.Object3D | null = null;

  constructor(parts: Foresight) { this.parts = parts; }

  tick(W: Any) {
    const h = W?.held, live = h?.live, g: THREE.Object3D | null = live?.built?.group ?? null;
    if (g === this.now) return;
    if (this.now) { this.now = null; this.parts.forget(); }
    if (!g || !live.plan || (h.state !== 'ready' && !(h.state === 'preparing' && live.info.rooms.length === live.plan.rooms.length))) return;
    this.now = g;
    const props = heldProps(h.build);
    if (props) this.parts.foresee(live.R.b, live.R.L, live.info, g, () => ({ props, ways: waysOf(live, W.O?.walled) }));
  }
}
