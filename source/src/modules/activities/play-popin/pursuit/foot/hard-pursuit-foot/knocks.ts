import type { Ctx } from '../../../../../../core/types.ts';
import type { Character } from '../../../../../characters/api.ts';
import type { PlayerService } from '../../../../../player/api.ts';
import { may } from '../../../../peaceful-people/rules.ts';

const LONGEST = 6;

interface Body { alive?: boolean; seized?: boolean }
interface Registry { find?(who: Character): Body | null }
interface Blow { cause?: string; person?: Body; byPlayer?: boolean }
type Bus = { on(n: string, fn: (o: Blow) => void): () => void };
type Lying = { floored?: boolean; knocked?: number; rising?: number; wipingOut?: boolean };

export function onSwing(ctx: Ctx, fn: () => void): () => void {
  if (!may('tackle')) return () => {};
  const a = ctx.events.on('melee:swing', (e) => { if (e.by === 'player') fn(); });
  const b = ctx.events.on('player:attack', () => fn());
  return () => { a(); b(); };
}

export class Footing {
  private t = 0;
  down(p: PlayerService, dt: number) {
    const q = p as PlayerService & Lying;
    const lying = !!q.wipingOut || (q.floored ?? ((q.knocked ?? 0) > 0 || (q.rising ?? 0) > 0));
    this.t = lying ? this.t + dt : 0;
    return lying && this.t < LONGEST;
  }
}

export class Felled {
  private ctx: Ctx; private ch: Character; private off: () => void;
  constructor(ctx: Ctx, ch: Character, struck: () => void) {
    this.ctx = ctx; this.ch = ch;
    this.off = (ctx.events as unknown as Bus).on('real:offence', (o) => {
      if (o.cause === 'vehicle' && o.byPlayer && o.person && o.person === this.body) struck();
    });
  }
  private get body() { return (this.ctx.services as { real?: Registry }).real?.find?.(this.ch) ?? null; }
  get down() { const b = this.body; return !!b && b.alive !== false && !!b.seized; }
  end() { this.off(); }
}

export const felledHint = (driving: boolean) => (driving ? 'They’re down. Get out [F] before they get up' : 'They’re down. Close in before they get up');
