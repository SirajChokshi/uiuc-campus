import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Lendable } from '../../../player/api.ts';
import { dist } from '../../graph.ts';
import type { Stage } from '../../packs/story/stage.ts';
import { may, spares } from '../../peaceful-people/rules.ts';

interface Guard { at: XZ; o: Object3D; down: boolean }
interface Scene { guards: Guard[]; knock(g: Guard, barged?: boolean): void }

const REACH = 2.6;
const RING = 10;
const AFTER = 3;

const shields = new WeakMap<object, () => boolean>();
export const shielded = (st: object | undefined) => !!st && !!shields.get(st)?.();

function sceneOf(st: Stage): Scene | null {
  const c = st.s?.data?.claim as Scene | undefined;
  return c && Array.isArray(c.guards) && typeof c.knock === 'function' ? c : null;
}

export function watchGuards(st: Stage) {
  const ctx = st.ctx, offs: (() => void)[] = [];
  let scene: Scene | null = null, look = 0, over = false, last = -99;
  const live = () => !over && st.s.live !== false;
  const clearing = () => may('cardboard-guard') && live() && /cardboard/i.test(st.s.step?.text ?? '') && !ctx.services.player?.vehicle;
  const fell = (g: Guard) => { if (spares('cardboard-guard') || g.down || !clearing()) return; last = ctx.time; scene!.knock(g, true); };
  const stop = () => { over = true; shields.delete(st); for (const off of offs.splice(0)) off(); };
  st.s?.cleanup?.(stop);

  return (dt: number) => {
    if (!live()) { if (!over) stop(); return false; }
    if (scene || (look -= dt) > 0) return true;
    look = 0.5;
    const c = (scene = sceneOf(st));
    if (!c) return true;
    shields.set(st, () => {
      if (!live() || ctx.services.player?.vehicle) return false;
      if (ctx.time - last < AFTER) return true;
      return clearing() && c.guards.some((g) => !g.down && dist(g.at, st.here) < RING);
    });
    if (!may('cardboard-guard')) return true;
    for (const g of c.guards) {
      const who: Lendable = {
        position: { x: g.at[0], y: g.o.position.y, z: g.at[1] },
        open: () => !g.down && clearing(),
        lend: () => null,
        react: () => { fell(g); return 'stagger'; },
      };
      const off = ctx.services.player?.melee?.offer?.(who, { crime: false, vehicles: false });
      if (off) offs.push(off);
    }
    const off = ctx.events?.on?.('player:attack', (e) => {
      if (!clearing()) return;
      const me: XZ = [e.x, e.z], fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
      const g = c.guards.filter((q) => !q.down && dist(q.at, me) < REACH && (q.at[0] - me[0]) * fx + (q.at[1] - me[1]) * fz > 0)
        .sort((a, b) => dist(a.at, me) - dist(b.at, me))[0];
      if (g) fell(g);
    });
    if (typeof off === 'function') offs.push(off);
    return true;
  };
}
