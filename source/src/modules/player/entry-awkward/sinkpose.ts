import { fittedToCar } from '../../characters/climb/carin/hands.ts';
import { NB } from '../../characters/rig.ts';

const FIT = 0.3;

let body: object | null = null, drop = 0, left = 0, over = 0;

export function sinkPose(who: object | null, metres = 0, share = 1, ground = 0) {
  body = metres > 0.001 ? who : null;
  drop = metres; left = share; over = ground - Math.min(FIT, Math.max(-FIT, ground));
}

export function drawSunk(fitted: boolean, who: object, a: { size: number; cut: number }, out: Float32Array, row: number) {
  if (who !== body) return;
  const d = (drop - (fitted && fittedToCar(a) ? over * left : 0)) / (a.size > 0 ? a.size : 1);
  for (let i = 0, o = row * NB * 8 + 5; i < NB; i++, o += 8) out[o] -= d;
}
