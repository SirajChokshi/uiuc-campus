import type { V3 } from '../../../../core/physics.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type { CastDouble } from '../../../pedestrians/api.ts';
import type { Person } from '../api.ts';
import type { Ground } from './ground.ts';

interface Inner { m?: { anim?: { anim?: Anim; speed?: number } } }
const playing = (c: Character) => (c as unknown as Inner).m?.anim;
const CALLS = ['play', 'oneShot'] as const;
type Any = Record<string, unknown>;

export class Double implements CastDouble {
  readonly position: V3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  gait: 'fight' | 'walk' | 'thrown' = 'fight';
  walked = false;
  seat: V3 | null = null;
  private held = false;
  private p: Person; private c: Character; private G: Ground;
  private play0!: Character['play'];
  private undo: (() => void)[] = [];
  private was: [Anim, number | undefined] = ['idle', undefined];

  constructor(p: Person, G: Ground) { this.p = p; this.c = p.body!; this.G = G; }

  sync() {
    if (this.held) return this;
    const q = this.p.position;
    this.position.x = q.x; this.position.y = q.y; this.position.z = q.z;
    return this;
  }
  character() { return this.c; }
  anim() { return this.held ? this.was[0] : playing(this.c)?.anim; }

  take() {
    this.sync();
    this.yaw = this.p.yaw;
    const c = this.c, now = playing(c)?.anim ?? 'idle', o = c as unknown as Any;
    this.was = [now, playing(c)?.speed || undefined];
    this.walked = now === 'walk' || now === 'run' || now === 'sprint';
    this.play0 = c.play.bind(c);
    c.oneShot?.(null);
    const mine: Any = { play: (a: Anim, s?: number) => { this.was = [a, s]; }, oneShot: () => 0 };
    for (const k of CALLS) {
      const was = o[k], own = Object.hasOwn(o, k);
      if (typeof was !== 'function') continue;
      o[k] = mine[k];
      this.undo.push(() => { if (o[k] === mine[k]) { if (own) o[k] = was; else delete o[k]; } });
    }
    this.held = true; this.gait = 'fight';
    this.play0('idle', 0);
  }
  move(vx: number, vz: number, dt: number) {
    const s = this.seat, p = this.position;
    if (s && this.gait === 'walk' && (vx || vz)) {
      const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz), sp = Math.hypot(vx, vz);
      if (d < 1.6 && d > 1e-3 && (dx * vx + dz * vz) / (d * sp) > 0.7) { const k = Math.min(1, (sp * dt) / d); p.x += dx * k; p.z += dz * k; p.y += (s.y - p.y) * k; return; }
    }
    if (this.gait === 'fight') this.G.slide(this.position, vx, vz, dt); else this.G.carry(this.position, vx, vz, dt, this.gait === 'thrown');
  }
  play(anim: Anim, speed: number) { if (this.held) this.play0(anim, speed); }
  draw(dt: number) {
    if (!this.held) return;
    this.p.place(this.position, this.yaw);
    this.c.update(dt);
  }
  give() {
    if (!this.held) return;
    this.p.place(this.position, this.yaw);
    this.held = false;
    for (const u of this.undo) u();
    this.undo = [];
    if (this.p.alive) this.play0(this.p.released ? 'idle' : this.was[0], this.p.released ? undefined : this.was[1]);
  }
}
