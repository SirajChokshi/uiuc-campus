import { keepLatest } from '../backlog.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import { FLOORS, groundAt, type Ground } from '../../player/agility/feel-ground.ts';
import type { PlayerService } from '../../player/api.ts';
import { spilling } from '../../player/move-feel/link.ts';
import type {} from '../../player/wipeout/api.ts';
import type { Cue } from '../action/model.ts';

type On = <K extends keyof GameEvents>(k: K, f: (p: GameEvents[K]) => void) => unknown;

const BAIL = 0.6;

export const offFeet = (me: Pick<PlayerService, 'sliding' | 'wipingOut'>) => !!(me.sliding || me.wipingOut);

export class LooseThud {
  private ctx: Ctx;
  private play: (cues: Cue[]) => void;
  private cause = '';
  private began = -9;
  private flying = false;
  private held: Cue[] = [];
  private ground: Ground | null = null;

  constructor(ctx: Ctx, on: On, play: (cues: Cue[]) => void) {
    this.ctx = ctx; this.play = play;
    on('player:wipeout', (e) => {
      if (e.phase === 'start') { this.cause = e.cause; this.began = ctx.time; this.flying = true; this.held = []; this.ground = null; return; }
      if (e.phase !== 'cancel') this.land();
      this.cause = ''; this.flying = false; this.held = [];
    });
    on('player:wipeout-impact', (e) => {
      if (!e.first) return;
      if (e.surface && (e.kind === 'land' || e.kind === 'bump') && ctx.services) this.ground = groundAt(ctx, e.surface, e);
      this.land();
    });
  }

  private land() {
    if (!this.flying) return;
    this.flying = false;
    if (this.held.length) this.play(this.held.map((c) => this.fit(c)));
    this.held = [];
  }

  private fit(c: Cue): Cue {
    const g = this.ground;
    if (!g) return c;
    const f = FLOORS[g];
    if (c.name === 'scuff_hard') return { ...c, name: f.scuff };
    if (c.name === 'body_fall' && f.give > 0) return { ...c, volume: g === 'water' ? 0 : c.volume * (1 - f.give * 0.4) };
    return c;
  }

  spilled(bike: object, cues: Cue[]) {
    const s = spilling(this.ctx);
    if (!s?.flying || s.bike !== bike || s.owed) return false;
    const lead = Math.min(...cues.map((c) => c.delay ?? 0));
    s.owed = (scuff) => {
      if (scuff) this.play(cues.map((c) => ({ ...c, name: c.name.startsWith('scuff_') ? scuff : c.name, delay: (c.delay ?? 0) - lead })));
    };
    return true;
  }

  struck(cues: Cue[]) {
    if (!this.flying || this.cause !== 'struck') return false;
    const lead = Math.min(...cues.map((c) => c.delay ?? 0));
    for (const c of cues) keepLatest(this.held, { ...c, delay: (c.delay ?? 0) - lead });
    return true;
  }

  bailed(name: string, o: { at?: unknown; volume?: number; pitch?: number }) {
    if (this.cause !== 'bailout' || o.at || this.ctx.time - this.began > BAIL || (name !== 'body_fall' && name !== 'scuff_hard')) return false;
    const c: Cue = { name, volume: o.volume ?? 1, pitch: o.pitch, delay: name === 'scuff_hard' && this.flying ? 0.05 : 0 };
    if (this.flying) keepLatest(this.held, c); else this.play([this.fit(c)]);
    return true;
  }
}
