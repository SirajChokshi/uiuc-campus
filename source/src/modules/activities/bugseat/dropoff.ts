import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { keepWalker } from '../play-uniforms/gender.ts';
import { FARE } from './rider.ts';

const MOST = 2.5;

export function letOut(a: Actor, hold: (v: Vehicle) => void): (dt: number) => void {
  const car = a.vehicle;
  keepWalker(a, FARE);
  let left = 0, asked = false;
  const done = () => { left = 0; }, ask = () => { asked = true; a.exit?.().then(done, done); };
  if (car && car.driver === 'player' && Math.abs(car.speed) < 8) { hold(car); left = MOST; } else ask();
  if (!asked && Math.abs(car!.speed) <= 0.6) ask();
  return (dt) => {
    if (left <= 0 || !car) return;
    left -= dt;
    if (a.vehicle !== car) { left = 0; return; }
    if (left > 0 && car.driver === 'player' && Math.abs(car.speed) < 8) hold(car); else left = 0;
    if (!asked && (left <= 0 || Math.abs(car.speed) <= 0.6 || left < MOST - 0.3)) ask();
  };
}
