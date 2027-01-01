import { JOG } from '../feel/drive.ts';

interface Riser { wishSpeed: number; pace: number; wishX?: number; wishZ?: number; gait?: { resume?(): void } }

export function runOn(h: Riser, wx: number, wz: number, speed: number) {
  if (!h.gait?.resume) return;
  h.gait.resume();
  h.wishX = wx; h.wishZ = wz; h.wishSpeed = Math.max(JOG, speed + 0.5);
  h.pace = speed;
}
