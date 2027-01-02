import type { Baked } from '../../anims.ts';
import { Fidget } from '../../motionfx/variety.ts';
import { isRecorded } from './recorded.ts';

export class QuietFidget extends Fidget {
  body: { readonly cur: Baked };
  constructor(seed: number, body: { readonly cur: Baked }) { super(seed, true); this.body = body; }
  override update(dt: number, idle: boolean, speed: number, clips: Map<string, Baked>) {
    const cur = this.body.cur;
    if (!isRecorded(cur)) return super.update(dt, idle, speed, clips);
    if (!cur.clip.loop) return null;
    const next = super.update(dt, idle, speed, clips);
    if (!next?.seconds) return next;
    const n = next.clip.clip.name, quiet = n === 'look_around' || n === 'check_watch' ? next.clip : clips.get(n === 'stretch' ? 'check_watch' : 'look_around');
    return quiet ? { clip: quiet, seconds: quiet.clip.loop ? 5 : quiet.clip.dur } : null;
  }
}
