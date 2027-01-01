import type { Anim } from '../../characters/api.ts';

type Clips = { clipInfo?(anim: Anim): { duration: number; loop: boolean } | null } | undefined;

const HABITS = new Set<Anim>(['stretch', 'look_around', 'check_watch']);
const PASSING = new Set<Anim>([...HABITS, 'hit', 'punch', 'jump', 'jump_land', 'land_hard', 'stumble', 'get_up', 'dodge', 'dodge_left', 'dodge_right', 'dodge_back', 'roll',
  'handoff', 'receive', 'throw', 'catch', 'pick_up', 'high_five', 'nod', 'shake_head', 'shrug', 'point', 'stagger', 'flinch', 'startle', 'gasp', 'shove', 'apologize']);
const GRACE = 1.5, REST = 4;

export const isGait = (a: Anim) => a === 'walk' || a === 'run' || a === 'sprint';

export class Settle {
  private pose: Anim | '' = '';
  private len = 0;
  private t = 0;

  show(pose: Anim, dt: number, clips: Clips): Anim {
    if (isGait(pose)) return 'idle';
    if (!PASSING.has(pose)) { this.pose = ''; return pose; }
    if (pose !== this.pose) {
      const info = clips?.clipInfo?.(pose);
      this.pose = pose; this.t = 0; this.len = info && !info.loop ? info.duration : 0;
    }
    if (!this.len) return pose;
    this.t += dt;
    if (HABITS.has(pose)) return this.t % (this.len + REST) < this.len ? pose : 'idle';
    return this.t < this.len + GRACE ? pose : 'idle';
  }
}
