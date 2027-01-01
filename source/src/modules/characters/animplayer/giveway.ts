import { ease } from '../jumpb/curves.ts';
import type { Animator } from '../motion.ts';
import { Rig } from '../rig.ts';

const SPAN = 0.16;
const PROMPT = /^(vault|mantle|roll|tumble)/;

export class GiveWay {
  private from: Rig | null = null;
  private u = 1;

  begin(a: Animator, drawn: Rig) {
    if (a.clock || PROMPT.test(a.cur.clip.name)) return false;
    (this.from ??= new Rig(drawn.rest.flatMap((p) => p.toArray()))).copy(drawn);
    this.u = 0;
    return true;
  }
  get busy() { return this.u < 1; }
  clear() { this.u = 1; }
  apply(R: Rig, dt: number) {
    if (this.u >= 1) return;
    this.u = Math.min(1, this.u + Math.max(dt, 0) / SPAN);
    R.blend(this.from!, 1 - ease(0, 1, this.u)).fk();
  }
}
