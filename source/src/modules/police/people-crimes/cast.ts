
import { refused } from '../peaceful-cops/seal.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Appearance, Character } from '../../characters/api.ts';
import { callerName, dressed, suspectGender, voiceFor } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type { CallState, PhoneCall } from '../api.ts';

type Hit = GameEvents['ped:hit'];

export function onStruck(ctx: Ctx, f: (e: Hit) => void) {
  if (refused('onStruck')) return;
  const ev = ctx.events as unknown as { on(name: string, f: (e: Hit) => void): unknown };
  ev.on('police:struck', (e) => { if (e?.ped && e.byPlayer !== false) f(e); });
}

interface Person {
  readonly id: number; readonly name?: string; readonly position: V3; readonly body?: Character | null;
  readonly alive: boolean;
}
interface Cast { readonly people?: readonly Person[]; find?(who: Ped): Person | null; }

const STAND_IN = -1000;
const RECOVER = 1.2;
const DOWN = /down|get_up|tumble|wobble|fall|knock|^hit|cower|stagger|react|punch|guard/;

const animOf = (b: Character): string => (b as unknown as { m?: { anim?: { anim?: string } } }).m?.anim?.anim ?? '';
const gesture = (b: Character): Character['oneShot'] => (Object.getPrototypeOf(b) as Character | null)?.oneShot ?? b.oneShot;

export function drawnVictim(ctx: Ctx, ped: Ped | null, known: boolean): Person | null {
  const cast = (ctx.services as unknown as { real?: Cast }).real;
  if (!ped || !cast?.find) return null;
  let p = cast.find(ped);
  if (!p && ped.id < STAND_IN) p = cast.people?.find((q) => q.id === STAND_IN - ped.id) ?? null;
  if (!p && !known) p = cast.people?.find((q) => q.body && Math.hypot(q.position.x - ped.position.x, q.position.z - ped.position.z) < 0.5) ?? null;
  return p?.body && p.alive ? p : null;
}

export class CastCall implements PhoneCall {
  readonly at: V3 = { x: 0, y: 0, z: 0 };
  private ctx: Ctx;
  private p: Person;
  private ped: Ped;
  private left: number;
  private line: string;
  private steady = -RECOVER;
  private up = false;
  private over = false;

  constructor(ctx: Ctx, p: Person, ped: Ped, seconds: number, line: string) {
    this.ctx = ctx; this.p = p; this.ped = ped; this.left = seconds; this.line = line;
    this.follow();
  }

  private follow() { const q = this.p.position; this.at.x = q.x; this.at.y = q.y; this.at.z = q.z; }

  private show(seconds: number) {
    const b = this.p.body!;
    gesture(b)?.call(b, 'phone_call', { upper: true, seconds });
    this.up = true;
  }
  private hide() { const b = this.p.body!; if (this.up && this.p.alive) gesture(b)?.call(b, null); this.up = false; }

  keep(dt: number): CallState {
    const p = this.p, b = p.body;
    if (this.over || !p.alive || !b) return 'gone';
    this.follow();
    const S = this.ctx.services, foe = S.player.melee?.target;
    const fighting = !!foe && Math.hypot(foe.position.x - this.at.x, foe.position.z - this.at.z) < 0.5;
    if (fighting || this.ped.state === 'down' || DOWN.test(animOf(b))) { this.steady = Math.min(this.steady, -0.6); this.hide(); return 'wait'; }
    if ((this.steady += dt) < 0) return 'wait';
    if (!this.up) this.show(this.left + 2);
    if (this.line) {
      const text = pronouns(this.line, suspectGender(S)), me = S.player.position, { x, y, z } = this.at;
      this.line = '';
      if (Math.hypot(me.x - x, me.z - z) < 30) {
        if (!S.activities?.active) S.hud?.subtitle?.(callerName(S.characters, b, p.name, this.p.id), text, 2.6);
        const look = b.appearance && dressed(S.characters, b.appearance, 'bystander', b);
        const voice = voiceFor(look ?? { gender: b.gender }, p.id);
        const ped: Ped & { appearance?: Appearance } = { id: this.ped.id, position: this.at, state: 'npc', appearance: look, role: look?.role, ...voice };
        this.ctx.events.emit('ped:say', { text, x, y: y + 1.95, z, ped, kind: 'annoyed', ...voice });
      }
    }
    this.left = Math.max(0.5, this.left - dt);
    return 'on';
  }

  end(linger = 0) {
    if (this.over) return;
    this.over = true;
    if (linger > 0 && this.up && this.p.alive) this.show(linger); else this.hide();
  }
}
