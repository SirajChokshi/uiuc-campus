import type { RAPIER, V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { isOpenAir, type Engines } from '../engines.ts';
import { surfaceOf, type SoundDef, type Surface } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import { throughCabin } from './model.ts';
import { PROP_SOUNDS, blowCues, downCues, toppling, type PropLook, type Toppling } from './prop-cues.ts';
import type { On, Out, Part, Stage } from './stage.ts';
import { warm } from './voicing.ts';

interface Broken { prop?: PropLook & V3 & { body?: RAPIER.RigidBody | null }; vehicle?: Vehicle; vx?: number; vz?: number; speed?: number }
const effects = (ctx: Ctx) => { const s = ctx.services as { propfx?: unknown; world?: { breakables?: { auto?: boolean } } }; return !!s.propfx || s.world?.breakables?.auto === false; };
interface Loose { t: Toppling; body: RAPIER.RigidBody | null; at: V3; age: number; vy: number; spin: number; gain: number }

export class Props {
  private ctx: Ctx; private m: Mixer; private e: Engines; private out: Out; private below: (p: V3) => Surface;
  private loose: Loose[] = []; private last = -9; private pile = 0; private warmed = false;
  private struck: V3 | null = null;
  private v = { x: 0, y: 0, z: 0 }; private q = { x: 0, y: 0, z: 0, w: 1 };

  constructor(ctx: Ctx, m: Mixer, e: Engines, out: Out, below: (p: V3) => Surface, on: On) {
    this.ctx = ctx; this.m = m; this.e = e; this.out = out; this.below = below;
    (on as unknown as (k: string, f: (p: Broken) => void) => void)('world:prop-broken', (b) => { if (!effects(ctx)) { this.struck = b.prop ?? null; this.hit(b); } });
  }

  private cutoff() { const c = this.e.ear.cabin; return c > 0.05 ? throughCabin(c, 14000, 3000) : undefined; }

  private hit(b: Broken) {
    const p = b.prop, car = b.vehicle;
    if (!p || !Number.isFinite(p.x + p.y + p.z)) return;
    const mine = !!car && car === this.ctx.services.player.vehicle, detail = this.m.maxVoices > 20;
    if (!mine && this.m.dist(p) > (detail ? 80 : 50)) return;
    this.warm();
    const now = this.ctx.time;
    this.pile = now - this.last < 0.2 ? this.pile + 1 : 0; this.last = now;
    if (this.pile > (detail ? 2 : 1)) return;
    const t = toppling(p, b.speed ?? Math.hypot(b.vx || 0, b.vz || 0)), late = this.pile * 0.07, gain = (mine ? 1 : 0.85) / (1 + this.pile * 0.7);
    const cabin = mine && !isOpenAir(car) ? 0.4 + this.e.ear.cabin * 0.6 : 0;
    let cues = blowCues(t, !!car, cabin, detail && !this.pile);
    if (late) cues = cues.slice(0, 1).map((c) => ({ ...c, delay: late }));
    this.out.play(cues, mine ? { cutoff: this.cutoff() } : { at: { x: p.x, y: p.y + 0.8, z: p.z }, outside: true }, gain);
    const go = (t.post ? 0.3 : 0.6) * t.fall;
    const body = p.body?.isValid?.() ? p.body : null;
    if (this.pile > (detail ? 1 : 0)) return;
    if (this.loose.length >= 6) this.loose.shift();
    this.loose.push({ t, body, at: body ? { x: p.x, y: p.y, z: p.z } : { x: p.x + (b.vx || 0) * go, y: p.y, z: p.z + (b.vz || 0) * go }, age: 0, vy: body ? body.linvel(this.v).y : 0, spin: 0, gain });
  }

  request(def: SoundDef, o: PlayOpts) {
    const p = this.struck;
    if (!p || !o.at || o.at.x !== p.x || o.at.z !== p.z || !/^hit_(pole|hollow|mass|plastic)$/.test(def.name)) return false;
    this.struck = null;
    return true;
  }

  private warm() { if (!this.warmed) { this.warmed = true; warm(this.m, PROP_SOUNDS); } }

  update(dt: number) {
    this.struck = null;
    if (!this.warmed && !effects(this.ctx) && this.ctx.services.player.vehicle && (this.ctx.services.world as { breakables?: unknown } | undefined)?.breakables) this.warm();
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      l.age += dt;
      if (!this.landed(l, dt)) continue;
      this.loose.splice(i, 1);
      this.out.play(downCues(l.t, this.below(l.at), this.m.maxVoices > 20), { at: { x: l.at.x, y: l.at.y + 0.3, z: l.at.z }, outside: true, range: 16, cutoff: this.cutoff() }, l.gain);
    }
  }

  private landed(l: Loose, dt: number) {
    const { t, body: b, age } = l;
    if (!b?.isValid()) { l.body = null; return age >= t.fall; }
    b.worldCom(l.at);
    const q = b.rotation(this.q), up = 1 - 2 * (q.x * q.x + q.z * q.z);
    const vy = b.linvel(this.v).y, a = b.angvel(this.v), spin = Math.hypot(a.x, a.z);
    const falling = l.vy < -0.4, jolt = vy - l.vy + 9.81 * dt, kick = spin - l.spin;
    l.vy = vy; l.spin = spin;
    if (t.post) return up < 0.25 || age > 1.1 || (age > 0.12 && spin < 1);
    return age > 1 || (age > 0.25 && (up < 0.2 || spin < 0.5 || (falling && (jolt > 0.8 || kick > 0.8))));
  }
}

export function props({ ctx, m, e, out, on }: Stage): Part {
  return new Props(ctx, m, e, out, (p) => surfaceOf(ctx.services.world?.surfaceAt(p.x, p.z, p.y + 0.5)) ?? 'asphalt', on);
}
