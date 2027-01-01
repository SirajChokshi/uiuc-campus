import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { V3 } from '../../../core/physics.ts';
import { beHeard } from '../../hud/njack/heard.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Fighter, MeleeEnd } from '../../player/api.ts';
import { Floor, listen } from './floor.ts';
import type { Moment } from './voices.ts';

const NEAR = 11, FAR = 15;
const LINGER = 1.2;
const BEATEN = 35;
const GRACE = 3;

export interface Cue { what: Moment; at: number; taken: boolean; weight: number }

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class Brawl {
  now = 0;
  on = false;
  round = 0;
  opened = 0;
  foes: V3[] = [];
  readonly mid: V3 = { x: 0, y: 0, z: 0 };
  cue: Cue | null = null;
  readonly floor = new Floor();
  since = 0;
  police = false;
  end: Moment = 'over';
  eye: { x: number; z: number; fx: number; fz: number; wide: number } | null = null;
  staged = false;
  private me: V3;
  private calm = 0;
  private safe = -99;
  private outcome: Moment | null = null;

  constructor(me: V3) { this.me = me; }

  spares(round: number) { return this.on || (round === this.round && this.now < this.safe); }

  update(dt: number, hostile: readonly Fighter[] | undefined, staged = false) {
    this.now += dt; this.staged = staged; this.floor.now = this.now;
    const me = this.me, reach = this.on ? FAR : NEAR;
    let police = false;
    this.foes.length = 0;
    if (!peacefulStarts()) { this.on = false; this.cue = null; this.safe = -99; return; }
    if (hostile?.length) for (const f of hostile) {
      const p = f.position;
      if (f.health > 0 && Math.abs(p.y - me.y) < 3 && gap(p, me) < reach) { this.foes.push(p); police ||= !!f.body?.officer; }
    }
    if (this.foes.length) {
      if (!this.on) { this.on = true; this.round++; this.since = this.now; this.police = false; this.outcome = null; this.cue = null; this.floor.begin(); }
      this.police ||= police;
      this.calm = 0;
      let x = 0, z = 0;
      for (const p of this.foes) { x += p.x; z += p.z; }
      x = x / this.foes.length - me.x; z = z / this.foes.length - me.z;
      const k = Math.min(0.5, 1.5 / (Math.hypot(x, z) || 1));
      this.mid.x = me.x + x * k; this.mid.y = me.y; this.mid.z = me.z + z * k;
    } else if (this.on && (this.calm += dt) > (this.outcome === 'won' ? 0.5 : LINGER)) {
      this.on = false; this.safe = this.now + GRACE; this.end = this.outcome ?? 'over';
      this.cue = null; this.floor.end();
    }
  }

  note(what: Moment, weight: number) {
    if (!this.on) return;
    const c = this.cue;
    if (c && !c.taken && this.now - c.at < 1 && c.weight > weight) return;
    this.cue = { what, at: this.now, taken: false, weight };
  }
  hear(at: V3) { beHeard(at); }
  over(why: MeleeEnd, health = 100) {
    if (why === 'player_down' || (why === 'gave_up' && health < BEATEN)) this.outcome = 'lost';
    else if (why === 'ko' && this.outcome !== 'lost') this.outcome = 'won';
  }
  room(x: number, z: number) {
    let d = Math.hypot(x - this.me.x, z - this.me.z);
    for (const p of this.foes) d = Math.min(d, Math.hypot(x - p.x, z - p.z));
    return d;
  }
}

export function watchBrawl(ctx: Ctx, me: V3) {
  const b = new Brawl(me), ev = ctx.events;
  const cam = ctx.camera, eye = { x: 0, z: 0, fx: 0, fz: -1, wide: 1 };
  ev.on('melee:hit', (e) => {
    if (e.outcome === 'blocked' || e.outcome === 'ko' || !e.fighter) return;
    if (e.by === 'opponent') b.note('hurt', 3);
    else if (e.outcome === 'knockdown') b.note('hit', 3);
    else if (e.heavy || e.counter || e.combo >= 3) b.note('hit', 2);
  });
  ev.on('melee:evade', () => b.note('dodge', 1));
  ev.on('melee:end', (e) => b.over(e.reason, ctx.state?.health ?? 100));
  const hear = listen(() => ctx.services.hud, b.floor);
  return { brawl: b, hear, update(dt: number) {
    const P = ctx.services.player;
    b.update(dt, P?.melee?.hostile, !!P?.cameraShotActive);
    b.floor.held = b.staged || !!ctx.input?.blocked || (!!P && P.mode !== 'foot');
    if (!b.on || !cam?.matrixWorld) return;
    const e = cam.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1;
    eye.x = e[12]; eye.z = e[14]; eye.fx = -e[8] / l; eye.fz = -e[10] / l; eye.wide = 1 / (cam.projectionMatrix.elements[0] || 1);
    b.eye = eye;
  } };
}
