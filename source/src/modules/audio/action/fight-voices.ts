import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { clamp, type Rng } from '../dsp.ts';
import { cryFor, type Struck } from '../entry-fraysound/strikes.ts';
import type { Ped } from '../../pedestrians/api.ts';
import { breaksGuard, floorsPlayer, type Blow } from '../move-action/landing.ts';

export const HERO = -1;

export interface Bark { name: 'grunt' | 'grunt_effort' | 'grunt_heavy'; volume: number; pitch: number; delay: number }

interface Fighter { swung: number; hurt: number; run: number; melee: number; before?: [number, number] }

export class FightVoices {
  private who = new Map<number, Fighter>();
  private rng: Rng;
  constructor(rng: Rng) { this.rng = rng; }

  private of(id: number) {
    let f = this.who.get(id);
    if (!f) {
      if (this.who.size > 64) for (const [k, o] of this.who) if (k !== HERO && this.now - Math.max(o.swung, o.hurt, o.melee) > 10) this.who.delete(k);
      this.who.set(id, (f = { swung: -9, hurt: -9, run: 0, melee: -9 }));
    }
    return f;
  }
  private now = 0;

  swing(id: number, combo: number, now: number, lead = 0): Bark | null {
    this.now = now;
    const f = this.of(id), since = now - f.swung, finisher = combo >= 2;
    if (since < (finisher ? 0.5 : 0.9) || now - f.hurt < 0.3) return null;
    const chance = finisher ? 0.85 : combo === 1 ? 0.25 : since > 4 ? 0.7 : 0.4;
    if (this.rng() >= chance) return null;
    f.swung = now;
    return { name: 'grunt_effort', volume: finisher ? 1.15 : 0.8 + Math.min(combo, 2) * 0.1, pitch: finisher ? 0.98 : 1.02, delay: clamp(lead, 0, 0.4) };
  }

  covered(id: number, now: number) { return now - (this.who.get(id)?.melee ?? -9) < 0.25; }
  cover(id: number, now: number) { this.now = now; this.of(id).melee = now; }
  undo(id: number) { const f = this.of(id); if (f.before) [f.hurt, f.run] = f.before; }

  hurt(id: number, force: number, heavy: boolean, now: number): Bark | null {
    this.now = now;
    const f = this.of(id), since = now - f.hurt, k = clamp(force);
    if (since < (heavy ? 0.2 : 0.28)) return null;
    f.before = [f.hurt, f.run];
    f.run = since < 1.5 ? f.run + 1 : 0;
    f.hurt = now;
    const tire = heavy ? 1 : Math.max(0.7, 1 - f.run * 0.12);
    return { name: heavy ? 'grunt_heavy' : 'grunt', volume: (0.75 + k * 0.4) * tire, pitch: 1 - k * 0.03, delay: 0.035 };
  }
}

export function pedBlow(ped: Ped | undefined, finisher: boolean, byCar: boolean, speed = 10) {
  if (byCar) return { force: clamp(0.5 + speed / 30), heavy: true };
  const down = ped?.state === 'down' || (ped?.velocity?.y ?? 0) > 0.1;
  const heavy = finisher || down;
  return { force: finisher && down ? 1 : heavy ? 0.8 : 0.4, heavy };
}

export const heroBlow = (amount: number) => ({ force: clamp(0.25 + amount / 20), heavy: amount >= 12 });

export interface MeleeEvent extends Blow { by?: 'player' | 'opponent'; ped?: Ped; x?: number; y?: number; z?: number; strength?: number; combo?: number; impact?: number; seconds?: number; heavy?: boolean; outcome?: string; counter?: boolean }

interface LooseBus { on(n: string, f: (e: MeleeEvent) => void): unknown }

export function meleeVoices(bus: Ctx['events'], v: FightVoices, now: () => number, say: (b: Bark | null, id: number, at?: V3, e?: MeleeEvent) => void, drop: (id: number) => boolean) {
  const out = (e: MeleeEvent) => e.by === 'opponent';
  const on = (name: string, f: (e: MeleeEvent, t: number, foe: number, at: V3) => void) => {
    (bus as unknown as LooseBus).on(name, (e) => {
      if (!e) return;
      const p = e.ped?.position ?? (Number.isFinite(e.x) ? { x: e.x!, y: (e.y ?? 0) - 1.3, z: e.z ?? 0 } : undefined);
      if (!p) return;
      f(e, now(), e.ped?.id ?? 0, p);
    });
  };
  on('melee:swing', (e, t, foe, at) => {
    const id = out(e) ? foe : HERO;
    say(v.swing(id, e.heavy ? 2 : clamp((e.combo ?? 1) - 1, 0, 1), t, (Number(e.impact) || 0.1) - 0.1), id, id === HERO ? undefined : at, e);
  });
  on('melee:windup', (e, t, foe, at) => { if ((e.strength ?? 0) >= 0.6) say(v.swing(foe, 2, t, 0.05), foe, at, e); });
  on('melee:hit', (e, t, foe, at) => {
    const id = out(e) ? HERO : foe;
    v.cover(id, t); if (drop(id)) v.undo(id);
    if (e.outcome === 'blocked') return;
    const down = e.outcome === 'knockdown' || e.outcome === 'ko' || floorsPlayer(e), heavy = down || !!e.heavy || breaksGuard(e);
    say(cryFor(v.hurt(id, down ? 1 : clamp(0.2 + (Number.isFinite(e.strength) ? e.strength! : 0.4) * 0.7 + (e.counter ? 0.15 : 0)), heavy, t), e as Struck), id, id === HERO ? undefined : at, e);
  });
}
