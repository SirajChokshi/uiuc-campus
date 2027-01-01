import type { Puppet } from '../brawl/api.ts';

const LULL = 0.7;

export const sentIn = new WeakSet<object>();

export class Pack {
  private lull = 0;
  private held = 0;
  private busy = false;

  tick(f: Puppet, dt: number, earned: boolean) {
    this.lull -= dt;
    if (f.state !== 'circle' || f.closing || !f.arena || f.crowd < 2) { this.busy = false; return; }
    const D = f.arena;
    let busy = false, open = earned || !!D.owed;
    for (const o of f.arena.others()) {
      if (o === f) continue;
      if (o.state === 'windup' || o.state === 'strike' || o.closing) busy = true;
      if (o.exposed > 0 && o.went !== 'miss') open = true;
    }
    if (this.busy && !busy) this.lull = LULL;
    this.busy = busy;
    if (busy) return;
    let shy = false;
    if (f.wait < 0.1 && this.held < 1.5 && behind(f) > 1.9) shy = true;
    if (open || this.lull > 0 || f.sight.action === 'hurt' || shy) {
      if (shy) this.held += dt;
      f.wait = Math.max(f.wait, 0.1);
      if (f.answering && (open || this.lull > LULL * 0.5) && !sentIn.has(f)) f.unsettle();
    }
  }
  went() { this.held = 0; }
}

export function behind(f: Puppet) {
  const D = f.arena, yaw = D?.facing;
  if (yaw === undefined || !D) return 0;
  const p = f.body.position, a = Math.atan2(D.me.x - p.x, D.me.z - p.z) - yaw;
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
}
