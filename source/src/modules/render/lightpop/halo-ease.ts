import type * as THREE from 'three/webgpu';
import { smooth } from '../weather.ts';

const QUICK = 1.2, SLOW = 3, CLOSE = 15, FAR = 60;
const CAP = 1.6;
const SAME = 0.75, GRACE = 0.3;

interface Slot { light: THREE.PointLight; lamp: { x: number; y: number; z: number; power: number; range: number; indoors: boolean } | null; fade: number }
interface Held { x: number; y: number; z: number; t: number; frame: number; left: number; gain: number }

export class HaloEase {
  private held: Held[] = [];
  private of = new Map<Slot, Held>();
  private frame = 0;
  private slots: readonly Slot[];

  constructor(slots: readonly Slot[]) { this.slots = slots; }

  step(eye: { x: number; y: number; z: number }, dt: number, snap: boolean) {
    const now = ++this.frame, step = Math.min(Math.max(dt, 0), 0.25);
    for (const [s, e] of this.of) {
      const l = s.lamp;
      if (!l || l.x !== e.x || l.y !== e.y || l.z !== e.z) this.of.delete(s);
    }
    for (const s of this.slots) {
      const l = s.lamp;
      if (!l || l.indoors) continue;
      let e = this.of.get(s);
      if (!e) {
        e = this.held.find((o) => o.frame < now && Math.abs(o.x - l.x) < SAME && Math.abs(o.y - l.y) < SAME && Math.abs(o.z - l.z) < SAME);
        if (!e) this.held.push((e = { x: l.x, y: l.y, z: l.z, t: s.fade >= 1 ? 1 : 0, frame: now, left: 0, gain: 1 }));
        e.x = l.x; e.y = l.y; e.z = l.z;
        this.of.set(s, e);
      }
      e.frame = now; e.left = 0;
      const live = smooth(0, 1, s.fade);
      if (snap) e.t = s.fade;
      else if (e.t < 1) {
        const d = Math.hypot(l.x - eye.x, l.y - eye.y, l.z - eye.z);
        e.t = Math.min(1, e.t + step / (QUICK + (SLOW - QUICK) * smooth(CLOSE, FAR, d)));
      }
      const shown = smooth(0, 1, e.t);
      if (shown >= live || live <= 0) { e.gain = 1; continue; }
      const c = s.light.color, range = l.range > 1.5 && l.range < 500 ? Math.min(l.range, 40) : 22;
      const top = ((Math.max(c.r, c.g, c.b) * s.light.intensity) / live) / Math.max(1, range / 3) ** 2;
      e.gain = (shown / live) * (top > CAP ? CAP / top : 1);
    }
    if (this.held.length > this.of.size) this.held = this.held.filter((e) => e.frame === now || (!snap && (e.left += step) < GRACE));
  }

  gain(s: Slot) { return this.of.get(s)?.gain ?? 1; }
}
