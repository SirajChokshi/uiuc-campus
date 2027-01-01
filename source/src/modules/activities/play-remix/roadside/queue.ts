import { clamp } from './rules.ts';

export const QUEUE = {
  patience: 2.5,
  pace: 7, crawl: 4.5,
  room: 110, share: 0.25,
};

interface Pose { position: { x: number; y: number; z: number }; yaw: number; speed: number; size: { z: number } }

export function tailing(v: Pose, o: Pose, reach = 14) {
  const dx = o.position.x - v.position.x, dz = o.position.z - v.position.z, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
  const back = -(dx * fx + dz * fz), side = Math.abs(dz * fx - dx * fz);
  return back > 0 && back < (v.size.z + o.size.z) / 2 + reach && side < 2.2 && Math.cos(o.yaw - v.yaw) > 0.7 && Math.abs(o.position.y - v.position.y) < 3;
}

export const roomOn = (length: number) => Math.min(QUEUE.room, length * QUEUE.share);

export class Queue {
  moving = false;
  spent = false;
  private held = 0;
  private room: number;
  constructor(room: number) { this.room = room; }

  tick(dt: number, tailed: boolean, gone: number, gap: number) {
    if (!this.moving) {
      this.held = tailed ? this.held + dt : Math.max(0, this.held - dt);
      if (this.held < QUEUE.patience) return 0;
      this.moving = true; this.held = 0;
    }
    const left = this.room - gone;
    if (left > 0) return Math.min(clamp(QUEUE.pace - (gap - 90) * 0.05, QUEUE.crawl, QUEUE.pace), Math.max(2, left * 0.5));
    this.held = tailed ? this.held + dt : Math.max(0, this.held - dt);
    if (this.held >= QUEUE.patience) this.spent = true;
    return 0;
  }
}
