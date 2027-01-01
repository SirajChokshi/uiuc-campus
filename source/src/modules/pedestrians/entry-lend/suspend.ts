import type { Anim } from '../../characters/api.ts';

interface Errand { kind: string; done?: (ok: boolean) => void }
interface Post<P> { at: P; yaw: number; anim: Anim }

export const seated = (a: string) => a.startsWith('sit_');

export class Suspended<O extends Errand, P> {
  order: O | null;
  idle: Anim;
  face: P | null;
  lure: Post<P> | null;
  fresh = false;

  constructor(order: O, idle: Anim, face: P | null, lure: Post<P> | null) {
    this.order = order.kind === 'idle' ? null : order;
    this.idle = idle; this.face = face; this.lure = lure;
  }
  put(o: O | null) {
    this.drop();
    this.order = o; this.fresh = true; this.lure = null;
    if (o) { this.idle = 'idle'; this.face = null; }
  }
  drop() { this.order?.done?.(false); this.order = null; }
}
