import { clamp, smooth } from '../model.ts';

const BEND = 0.2;
const SWING = 0.22;

export class AirSteer {
  private jump = 0;
  private s = 0;

  yaw(s: number, free: number, off: number, speed: number, aloft: number, hopping: boolean) {
    this.jump = (hopping ? smooth(0.75, 1.05, aloft) : 1) * smooth(2, 5, speed);
    this.s = s;
    const lead = clamp(s * BEND + (off + s * SWING) * 5, -1.6, 1.6);
    return s * free + (lead - s * free) * this.jump;
  }

  bend(yawRate: number, dt: number) { return (yawRate * 0.8 + (this.s * BEND - yawRate * 0.8) * this.jump) * dt; }
}
