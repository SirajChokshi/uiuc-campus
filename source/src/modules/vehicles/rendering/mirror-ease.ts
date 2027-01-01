
export const DISSOLVE = 0.5;
const CUT = 20;
const STREAM = 0.4;

export interface Drawn { x: number; y: number; z: number; ring: Uint8Array; depth: Uint8Array; gain: number; weight: number; ease: boolean }

export class Dissolve {
  share = 1;
  private focus: object | null = null;
  private handed = false;
  private shown = false;
  private since = Infinity;
  private eye = [NaN, 0, 0];
  private next: Drawn | null = null;
  private live: boolean;
  private put: (v: Drawn, keep: boolean) => void;

  constructor(live: boolean, put: (v: Drawn, keep: boolean) => void) { this.live = live; this.put = put; }

  step(focus: object, eye: { x: number; y: number; z: number }, dt: number) {
    const e = this.eye;
    if (Math.hypot(eye.x - e[0], eye.y - e[1], eye.z - e[2]) > CUT) this.hide();
    else if (this.focus && focus !== this.focus) this.handed = true;
    e[0] = eye.x; e[1] = eye.y; e[2] = eye.z;
    this.focus = focus;
    const d = Math.max(0, dt);
    this.since += d;
    if (this.share >= 1 || (this.share += d / DISSOLVE) < 1) return;
    this.share = 1;
    const v = this.next;
    this.next = null;
    if (v) this.take(v);
  }

  ask() {
    const ease = this.live && (this.handed || this.since >= STREAM);
    this.handed = false; this.since = 0;
    return ease;
  }

  hide() {
    const v = this.next;
    this.next = null; this.share = 1; this.shown = this.handed = false;
    if (v) this.put(v, false);
  }

  take(v: Drawn) {
    if (this.share < 1 && v.weight > 0) {
      if (v.ease || this.next) this.next = { ...v, ease: true };
      else this.put(v, false);
      return;
    }
    this.next = null;
    const ease = v.ease && this.shown && v.weight > 0;
    this.shown = v.weight > 0;
    this.share = ease ? 0 : 1;
    this.put(v, ease);
  }
}
