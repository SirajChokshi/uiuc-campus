import { INDOOR_JOG, INDOOR_SPRINT, JOG, SPRINT } from '../feel/drive.ts';

export const FADE = 20;
const LAST = 0.2;
export const AGAIN = 30;
export const RESTED = 75;
const GIFT = 8;

interface Keys { readonly blocked: boolean; held(a: 'sprint'): boolean; pressed(a: 'sprint'): boolean }
interface World {
  input: Keys;
  state: { stamina: number };
  services: { police?: { readonly level: number }; activities?: { readonly active?: unknown } };
}
interface Runner { readonly mode: string; readonly dead?: boolean; readonly vehicle?: unknown }

export function faded(speed: number, stamina: number) {
  if (stamina >= FADE || (speed !== SPRINT && speed !== INDOOR_SPRINT)) return speed;
  const jog = speed === SPRINT ? JOG : INDOOR_JOG, t = Math.max(0, stamina) / FADE;
  return jog + (speed - jog) * (LAST + (1 - LAST) * t * t * (3 - 2 * t));
}

export class Breath {
  private ctx: World;
  private who: Runner;
  private spent = false;
  private freed = false;
  private seen = 100;
  kept = false;

  constructor(ctx: World, who: Runner) { this.ctx = ctx; this.who = who; all.set(who, this); }

  private get off() { return this.who.mode !== 'foot' || !!this.who.dead || !!this.who.vehicle || (this.ctx.services.police?.level ?? 0) > 0; }

  get goal() { return !this.spent || this.off ? 0 : this.freed ? AGAIN : RESTED; }
  get ready() { return this.goal === RESTED && this.ctx.state.stamina >= AGAIN; }

  empty() {
    if (this.off) return;
    this.spent = true; this.freed = false; this.seen = this.ctx.state.stamina;
  }

  holds() {
    if (!this.spent) return false;
    const { input, state } = this.ctx, s = state.stamina;
    if (this.off) { this.spent = false; return false; }
    if ((!input.blocked && ((!input.held('sprint') && !this.kept) || input.pressed('sprint'))) || s - this.seen >= GIFT) this.freed = true;
    this.seen = s;
    if (s >= this.goal) this.spent = false;
    return this.spent;
  }

  note() { this.seen = this.ctx.state.stamina; }

  pace(speed: number) {
    const s = this.ctx.state.stamina;
    return s >= FADE || this.off || this.ctx.services.activities?.active ? speed : faded(speed, s);
  }
}

const all = new WeakMap<object, Breath>();
export const breathOf = (who: object | undefined) => (who ? all.get(who) : undefined);
