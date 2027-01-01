import type { Input } from '../../../core/input.ts';
import { clamp, mix } from '../ride.ts';

interface Pedals { push: number; brake: number;   steer: number }

const STRAY = 0.2, FULL = 0.45;

function axis(share: number, tilt: number, top: number) {
  const a = Math.abs(share);
  return Math.sign(share) * tilt * (a / mix(1, top, 0.85)) * clamp((a - STRAY) / (FULL - STRAY));
}

export function shapeStick(x: number, y: number, out: Pedals) {
  const len = Math.hypot(x, y);
  if (!(len > 0)) { out.push = out.brake = out.steer = 0; return; }
  const tilt = Math.min(1, len), u = x / len, v = y / len, top = Math.max(Math.abs(u), Math.abs(v));
  const side = axis(u, tilt, top), along = axis(v, tilt, top);
  out.push = Math.max(0, along);
  out.brake = along < -0.2 ? -along : 0;
  out.steer = side ? -side * (0.75 + 0.25 * Math.abs(side)) : 0;
}

export function readBoard(I: Input, out: Pedals) {
  if (I.usingPad) shapeStick(I.axis('left', 'right'), I.axis('back', 'forward'), out);
  else { out.push = I.value('forward'); out.brake = I.value('back'); out.steer = I.axis('right', 'left'); }
}
