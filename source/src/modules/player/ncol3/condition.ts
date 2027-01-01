import type { Ctx } from '../../../core/types.ts';
import { carry, type Bearing } from '../../characters/ncol3/extend.ts';
import type { PlayerService } from '../api.ts';
import { playerGender, playerVoice } from '../voice/gender.ts';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const HEALS = 24;
const NOTICE = 6;
const HEARD = 6;

export function shares(source?: string): [number, number] {
  if (source === 'fall') return [1, 0.3];
  if (source === 'fight') return [0.35, 1];
  if (source && /drown|fire|burn/i.test(source)) return [0, 0];
  return [0.9, 0.8];
}

export class Condition {
  leg = 0; chest = 0; wind = 0;
  side: 0 | 1 = 1;
  breath = 0;
  heard = 0;
  private spent = false;
  private health = 100;
  private last: [number, number] = [0.5, 0.8];

  hurt(amount: number, source?: string) {
    const [l, c] = shares(source);
    if (!(amount > 0) || l + c === 0) return;
    this.last = [l, c];
    if (amount < NOTICE) return;
    const k = clamp(0.35 + amount / 30);
    if (this.leg + this.chest < 0.1) this.side = this.side ? 0 : 1;
    this.leg = clamp(Math.max(this.leg, k * l) + (this.leg > 0 ? 0.15 * k * l : 0));
    this.chest = clamp(Math.max(this.chest, k * c) + (this.chest > 0 ? 0.15 * k * c : 0));
  }

  clear() { this.leg = this.chest = this.wind = this.heard = 0; this.spent = false; this.health = 100; this.last = [0.5, 0.8]; }

  step(dt: number, health: number, stamina: number, afoot = true): boolean {
    const gain = health - this.health;
    this.health = health;
    const keep = gain > 4 ? clamp(1 - gain / 40) : 1;
    this.leg = Math.max(0, this.leg * keep - dt / HEALS);
    this.chest = Math.max(0, this.chest * keep - dt / HEALS);

    const want = afoot ? ease(40, 5, stamina) : 0;
    if (afoot && stamina <= 1 && !this.spent) { this.spent = true; this.heard = HEARD; this.wind = 1; }
    if (stamina > 30) this.spent = false;
    this.wind = want > this.wind ? Math.min(want, this.wind + dt * 0.8) : Math.max(want, this.wind - dt / 9);

    this.breath += dt * (0.45 + 0.75 * this.wind);
    if (this.breath < 1) return false;
    this.breath %= 1;
    if (!this.heard || !afoot) return false;
    this.heard--;
    return true;
  }

  fill(b: Bearing) {
    const low = ease(48, 20, this.health) * 0.8;
    b.limp = Math.max(this.leg, low * this.last[0]);
    b.ribs = Math.max(this.chest, low * this.last[1]);
    b.wind = this.wind; b.side = this.side; b.breath = this.breath;
    return b;
  }
}

export class Bearings {
  readonly state = new Condition();
  readonly shown: Bearing = { limp: 0, ribs: 0, wind: 0, side: 1, breath: 0, arms: true, on: false };
  private ctx: Ctx;
  private calm = 0;
  private live = false;
  private left = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    ctx.events.on('player:damaged', (e) => { if (ctx.state.health > 0) this.state.hurt(e.amount, e.source); });
    ctx.events.on('player:died', () => this.reset());
    ctx.events.on('player:respawn', () => this.reset());
    ctx.events.on('home:sleep', () => this.reset());
  }

  private reset() { this.state.clear(); this.shown.limp = this.shown.ribs = this.shown.wind = 0; }

  update(dt: number) {
    const { state, services: S } = this.ctx, P: PlayerService | undefined = S.player;
    if (!P || !(dt > 0)) return;
    const C = this.state, b = this.shown;
    const afoot = P.mode === 'foot' && !P.dead && !P.vehicle;
    const breathe = C.step(dt, state.health, state.stamina, afoot);
    if (!this.live && C.leg + C.chest + C.wind === 0 && state.health >= 48) return;
    C.fill(b);
    const M = P.melee, fighting = !!M && (M.action !== 'none' || !!M.target);
    this.calm = fighting ? 0.8 : Math.max(0, this.calm - dt);
    b.on = afoot && this.calm <= 0 && !P.performing && !P.traversing && !P.boarding;
    b.arms = !S.activities?.active;
    if (breathe && b.on && P.grounded !== false) S.audio?.play('gasp', { volume: 0.25 + 0.5 * C.wind, pitch: 0.9 + 0.05 * C.wind, gender: playerGender(S), voice: playerVoice(S) });
    this.left = b.limp + b.ribs + b.wind > 0 ? 1.5 : this.left - dt;
    if (this.left <= 0) { this.live = false; carry(null, null); return; }
    this.live = true;
    carry(P.character, b);
  }
}
