import type * as THREE from 'three/webgpu';

const FADE = 0.5;
const HOLD = 0.85;

interface Out { lampAt: THREE.Vector4[]; lampCol: THREE.Vector4[]; lampCount: { value: number } }
interface Pick<L> { l: L; w: { x: number; y: number; z: number }; d: number }
interface Slot<L> { l: L; rgb: [number, number, number]; fade: number; want: boolean }

export class LampFade<L> {
  private slots: (Slot<L> | null)[] = [];
  private waiting: Pick<L>[] = [];
  private group: unknown = null;
  private leaving = false;
  private fill: ((l: L) => [number, number, number, number]) | null = null;

  choose(near: Pick<L>[], most: number, group: unknown, snap: boolean, out: Out, look: (l: L) => [number, number, number, number]) {
    if (snap || group !== this.group) { this.slots = []; this.group = group; snap = true; }
    this.leaving = false;
    this.fill = look;
    const lit = new Map<L, Slot<L>>();
    for (const s of this.slots) if (s) { s.want = false; lit.set(s.l, s); }
    const rank = (p: Pick<L>) => (lit.has(p.l) ? p.d * HOLD : p.d);
    const chosen = near.slice().sort((a, b) => rank(a) - rank(b)).slice(0, most);
    this.waiting = [];
    for (const p of chosen) { const s = lit.get(p.l); if (s) s.want = true; else this.waiting.push(p); }
    this.seat(out, snap ? 1 : 0);
    this.write(out);
  }

  clear(out: Out) { this.slots = []; this.waiting = []; this.group = null; this.leaving = false; out.lampCount.value = 0; }

  leave(out: Out) {
    if (this.leaving) return;
    if (!this.slots.some((s) => s && s.fade > 0)) { this.clear(out); return; }
    this.leaving = true; this.waiting = [];
    for (const s of this.slots) if (s) s.want = false;
  }

  step(dt: number, out: Out) {
    if (!this.slots.length) return;
    let moved = false;
    this.slots.forEach((s, i) => {
      if (!s || (s.want && s.fade === 1)) return;
      moved = true;
      s.fade = Math.min(1, Math.max(0, s.fade + (s.want ? dt : -dt) / FADE));
      if (!s.want && s.fade === 0) this.slots[i] = null;
    });
    if (!moved) return;
    if (this.leaving && !this.slots.some(Boolean)) { this.clear(out); return; }
    this.seat(out, 0);
    this.write(out);
  }

  private seat(out: Out, fade: number) {
    for (let i = 0; i < out.lampAt.length && this.waiting.length; i++) {
      if (this.slots[i]) continue;
      const { l, w } = this.waiting.shift()!, [r, g, b, reach] = this.fill!(l);
      out.lampAt[i].set(w.x, w.y, w.z, reach);
      this.slots[i] = { l, rgb: [r, g, b], fade, want: true };
    }
  }

  private write(out: Out) {
    let n = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s) { out.lampCol[i].set(0, 0, 0, 0); out.lampAt[i].w = 0; continue; }
      const k = s.fade * s.fade * (3 - 2 * s.fade);
      out.lampCol[i].set(s.rgb[0] * k, s.rgb[1] * k, s.rgb[2] * k, 0);
      n = i + 1;
    }
    out.lampCount.value = n;
  }
}
