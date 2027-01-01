
import { smashed } from '../../people-night/headlamps.ts';
import { tipKey } from '../../keys-drive/tips.ts';
import type { Chase, Layer, MakeLayer } from '../../pursuit/api.ts';
import { dusk, Lamps, ramp } from './light.ts';

export const FOOT = 0.45, CAR = 0.35;
export const RUNNING = 0.4, CAR_LIT = 0.2;
export const FOOT_PACE = [2.5, 6], CAR_PACE = [4, 12];
export const TORCH = 15;
export const NEAR_CAR = 18;
export const TRAIL_CAR = 60;
export const LOST = 1;
export const AROUND = 0.5;
export const HINT = 0.75;

export const FOOT_TEXT = 'Hidden in the dark', CAR_TEXT = 'Lights off, hard to spot';

export function footShare(lit: number, dark: number, speed: number) {
  const low = FOOT + RUNNING * ramp(speed, FOOT_PACE[0], FOOT_PACE[1]);
  return 1 - (1 - low) * (1 - lit) * dark;
}

export function carShare(lit: number, dark: number, speed: number) {
  const low = CAR + CAR_LIT * lit;
  return 1 - (1 - low) * (1 - ramp(speed, CAR_PACE[0], CAR_PACE[1])) * dark;
}

export class Night implements Layer {
  readonly name = 'night';
  reach = Infinity;
  lit = 1;
  private c: Chase;
  private lamps: Lamps;
  private share = 1;
  private range = 0;
  private beat = 0;
  private pace = 0;
  private settled = 0;
  private told = false;

  constructor(c: Chase) { this.c = c; this.lamps = new Lamps(c.ctx, (ax, az, bx, bz) => c.h.obs.sees(ax, az, bx, bz)); }

  reset() { this.reach = Infinity; this.share = this.lit = 1; this.range = this.beat = this.pace = this.settled = 0; this.told = false; }
  lost() { this.settled = 0; this.told = false; }

  private get ride() { const P = this.c.ctx.services.player; return P.mode === 'drive' ? P.vehicle ?? null : null; }

  private get hour() {
    const c = this.c, dark = dusk(c.ctx.services.env?.night ?? 0);
    if (!dark || !c.level || c.h.seen || c.idle || c.scripted || c.tac.deck?.tucked || c.tac.respray?.busy) return 0;
    return dark;
  }

  private get dark() {
    const dark = this.hour;
    if (!dark) return 0;
    const c = this.c, w = c.h.wanted;
    if (c.ctx.services.player.mode === 'foot') return w.searching ? dark : 0;
    if (!w.searching && c.h.everSeen && c.belief.dark < LOST) return 0;
    const v = this.ride;
    return v && (v.lights === false || (v.lights && smashed(v))) && !v.siren ? dark : 0;
  }

  update(dt: number) {
    const c = this.c, P = c.ctx.services.player, w = c.h.wanted, dark = this.dark, v = this.ride;
    this.pace = Math.max(c.speed, this.pace - dt * 6);
    if (!dark) {
      this.share = 1; this.reach = Infinity; this.beat = this.settled = 0;
      if (v?.lights && w.searching && this.pace < CAR_PACE[0] && this.hour > 0.5 && !smashed(v))
        c.teach('night-lights', `Tip: switch your headlights off (${tipKey(c.ctx.input, 'lights', 'L', 'D-pad right', 'drive')}) and lie low to be harder to spot`, 4);
      return;
    }
    if ((this.beat -= dt) <= 0) { this.beat = 0.25; this.lit = this.lamps.light(P.position.x, P.position.z); }
    this.share = v ? carShare(this.lit, dark, this.pace) : footShare(this.lit, dark, this.pace);
    this.reckon();
    const hidden = 1 - this.share, text = v ? CAR_TEXT : FOOT_TEXT;
    if (hidden <= 0) return;
    const k = c.cover;
    if (hidden > k.hidden || !k.why) k.why = text;
    k.hidden = 1 - (1 - k.hidden) * this.share;
    if (!w.searching || this.share >= HINT) { this.settled = 0; return; }
    const own = c.status.help;
    if (!own || own === 'Clear of the search') c.help(text);
    if (!this.told && (this.settled += dt) > 1) {
      this.told = true;
      c.ctx.events.emit('police:moment', { kind: 'hidden', at: [P.position.x, P.position.z], text });
    }
  }

  sight(range: number) {
    this.range = range;
    this.reckon();
    if (this.reach === Infinity || !this.c.h.wanted.searching) return range;
    const front = this.front();
    return range * Math.min(1, Math.max(1 - (1 - this.share) * AROUND, this.floor() / front));
  }

  limit(cap: number, had: boolean) { return had ? cap : Math.min(cap, this.reach); }

  clear(x: number, _y: number, z: number, _range: number) {
    if (this.reach === Infinity) return true;
    const p = this.c.ctx.services.player.position;
    return Math.hypot(x - p.x, z - p.z) <= this.reach;
  }

  private floor() { return !this.c.h.wanted.searching ? TRAIL_CAR : this.c.car ? NEAR_CAR : TORCH; }

  private front() {
    const w = this.c.h.wanted;
    return this.range * 0.8 * (w.level <= 2 ? 0.8 : 1) * (this.ride || w.chased < 10 ? 1 : 0.8);
  }

  private reckon() {
    if (this.share >= 1 || this.range <= 0 || !this.dark) { this.reach = Infinity; return; }
    const full = this.c.h.wanted.searching ? this.front() : this.range;
    this.reach = Math.max(this.floor(), full * this.share);
  }
}

export const make: MakeLayer = (c) => new Night(c);
