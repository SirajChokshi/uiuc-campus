
import type { Tackle } from '../tactics/footwork.ts';

interface Diver { position: { x: number; y: number; z: number }; state: string }
interface Events { on(name: 'player:jump' | 'player:traverse', fn: () => void): unknown }

export function rememberJumps<C extends Diver>(K: Tackle<C>, events: Events) {
  let answered: Tackle<C>['now'] = null;
  const answer = () => { if (K.coming) answered = K.now; };
  events.on('player:jump', answer);
  events.on('player:traverse', answer);
  const update = K.update.bind(K);
  K.update = (dt, level, ready, near, gap, x, z, vx, vz, aloft, later, ok) => {
    if (answered && answered !== K.now) answered = null;
    update(dt, level, ready, near, gap, x, z, vx, vz, aloft || (!!answered && K.coming), later, ok);
  };
}
