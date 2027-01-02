import { Quaternion } from 'three/webgpu';
import type { Baked, Clip } from '../anims.ts';
import { WORLD } from './controls.ts';
import { CHEST, HEAD, NECK, Rig, SPINE, fore, upper } from '../rig.ts';
import { addBend } from './pose.ts';

type Clips = Map<string, Baked>;
const pick = <T>(list: readonly T[], r: number): T => list[Math.floor((r % 1) * list.length) % list.length];
const IDLES = ['idle', 'idle2', 'idle3', 'idle4', 'hands_on_hips', 'idle'];
const CHEERS = ['cheer', 'cheer', 'cheer_pump', 'cheer_jump', 'clap'];
const FIDGETS = ['look_around', 'check_watch', 'stretch', 'look_around', 'idle_loosen', 'hands_on_hips'];

export const idleFor = (seed: number, round = 0) => (round ? pick(IDLES, seed * 977 + round * 0.618) : IDLES[Math.floor(seed * 977) % 4]);
export const cheerFor = (seed: number) => pick(CHEERS, seed * 541);

export class Fidget {
  private still = 0; private wait: number; private r: number; private hero: boolean;
  private round = 0;
  constructor(seed: number, hero: boolean) { this.hero = hero; this.r = Math.floor(seed * 2 ** 30) + 1; this.wait = (hero ? 10 : 5) + this.rand() * 10; }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }

  update(dt: number, idle: boolean, _speed: number, clips: Clips): { clip: Baked; seconds: number } | null {
    if (this.hero && WORLD.scripted) idle = false;
    if (!idle) {
      if (this.still > 0) { this.still = 0; this.delay(this.hero ? 10 : 6); }
      return null;
    }
    this.still += dt;
    if (this.still < this.wait) return null;
    this.delay(this.hero ? 14 : 10);
    if (!this.hero && this.rand() < 0.35) { const c = clips.get(idleFor(this.rand(), ++this.round)); return c ? { clip: c, seconds: 0 } : null; }
    const c = clips.get(pick(FIDGETS, this.rand()));
    return c ? { clip: c, seconds: c.clip.loop ? 5 : c.clip.dur } : null;
  }
  get due() { return this.wait - this.still; }
  private delay(min: number) { this.still = 0; this.wait = min + this.rand() * 10; }
}

const NECKS = [SPINE, CHEST, NECK, HEAD], q = new Quaternion(), ID = new Quaternion();
export function adaptToIdle(c: Clip, idle: Clip, rig: Rig): Clip {
  if (c.name !== 'nod' && c.name !== 'shake_head' && c.name !== 'look_around') return c;
  const o = new Rig(rig.rest.flatMap((p) => p.toArray()));
  c.pose(o, 0);
  const rest = NECKS.map((b) => o.local[b].clone().invert());
  return { ...c, pose(r, t) {
    c.pose(o.reset(), t);
    idle.pose(r, ((t * c.dur) / idle.dur) % 1);
    NECKS.forEach((b, i) => r.local[b].multiply(q.multiplyQuaternions(rest[i], o.local[b])));
  } };
}

export function carriage(r: Rig, seed: number, k: number) {
  const a = ((seed * 3571) % 1) - 0.5, b = ((seed * 6151) % 1) - 0.5, c = (seed * 2909) % 1;
  addBend(r, SPINE, a * 0.1 * k); addBend(r, HEAD, -a * 0.08 * k + b * 0.08 * k);
  for (let s = 0; s < 2; s++) {
    r.local[fore(s)].slerp(ID, c * 0.35 * k);
    addBend(r, upper(s), b * 0.1 * k, 0, (s ? -1 : 1) * c * 0.06 * k);
  }
}