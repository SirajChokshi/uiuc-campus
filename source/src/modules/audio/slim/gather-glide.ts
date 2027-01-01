import type { V3 } from '../../../core/physics.ts';

export class Glide {
  private to = NaN;
  private tau = NaN;
  set(p: AudioParam, to: number, t: number, tau: number) {
    if (to === this.to && tau === this.tau) return;
    p.setTargetAtTime(to, t, tau);
    this.to = to; this.tau = tau;
  }
}

export class VoiceGlides {
  private x = NaN; private y = NaN; private z = NaN;
  readonly gain = new Glide();
  readonly cut = new Glide();
  move(p: PannerNode, v: V3, t: number, tau: number) {
    if (v.x !== this.x) { p.positionX.setTargetAtTime(v.x, t, tau); this.x = v.x; }
    if (v.y !== this.y) { p.positionY.setTargetAtTime(v.y, t, tau); this.y = v.y; }
    if (v.z !== this.z) { p.positionZ.setTargetAtTime(v.z, t, tau); this.z = v.z; }
  }
}

export class ListenerPose {
  private x = NaN; private y = NaN; private z = NaN;
  private fx = NaN; private fy = NaN; private fz = NaN;
  private upright = false;
  set(l: AudioListener, p: V3, f: V3) {
    if (p.x !== this.x) l.positionX.value = this.x = p.x;
    if (p.y !== this.y) l.positionY.value = this.y = p.y;
    if (p.z !== this.z) l.positionZ.value = this.z = p.z;
    if (f.x !== this.fx) l.forwardX.value = this.fx = f.x;
    if (f.y !== this.fy) l.forwardY.value = this.fy = f.y;
    if (f.z !== this.fz) l.forwardZ.value = this.fz = f.z;
    if (!this.upright) { l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; this.upright = true; }
  }
}
