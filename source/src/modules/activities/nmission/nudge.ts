import type { Ctx } from '../../../core/types.ts';
import { setSuggestions, suggestionsOn } from '../../hud/nmission/suggest.ts';
import type { MenuItem } from '../../hud/api.ts';
import { StoryMark } from '../nstory/storymark.ts';
import type { Hint, OfferView } from '../missions/cards.ts';
import { ACT } from '../../../core/keys/scheme.ts';
import { ask } from '../keys-offers/hints.ts';

const QUIET = [240, 420, 600];
const HIDE: Hint = { key: 'N', text: 'Not now', dim: true };
const DISMISS: Hint = ask('dismiss', HIDE.text, { dim: true });

interface Lead { age: number; stays: boolean; a?: { at: [number, number] } }

export class Nudge {
  private ctx: Ctx;
  private passed = 0;
  private hushed = false;
  private mark = new StoryMark();
  constructor(ctx: Ctx) { this.ctx = ctx; if (ctx.state?.flags) suggestionsOn(ctx.state); ctx.events.on('activity:start', () => this.taken()); }

  get on() { return suggestionsOn(this.ctx.state); }

  tend(lead: Lead | undefined, life: number, shown: boolean): number | undefined {
    if (!this.on) { this.hushed = true; return Infinity; }
    if (this.hushed) { this.hushed = false; this.passed = 0; return 0; }
    if (!lead) { this.mark.open(this.ctx); return undefined; }
    lead.stays = false;
    const i = this.ctx.input;
    if (i.controls) { if (shown && i.pressed(ACT.dismiss)) lead.age = life; }
    else if (shown && !i.blocked && !i.usingPad && i.keyPressed('KeyN')) lead.age = life;
    return undefined;
  }
  after(lead: Lead | undefined, now: Lead | undefined, life: number) {
    const lapsed = lead && !now && lead.age >= life ? lead : undefined;
    this.mark.close(this.ctx, lapsed);
    return lapsed ? this.ignored() : undefined;
  }

  dress(view: OfferView): OfferView { if (this.ctx.input.controls) return { ...view, hints: [...view.hints, DISMISS] }; return this.ctx.input.usingPad ? view : { ...view, hints: [...view.hints, HIDE] }; }

  ignored() { return QUIET[Math.min(QUIET.length - 1, this.passed++)]; }
  taken() { this.passed = 0; }

  menu(hide?: () => void): MenuItem[] {
    const s = this.ctx.state, on = this.on;
    return [
      ...(hide && on ? [{ label: 'Not now', detail: 'Hide this suggestion for a while', run: hide }] : []),
      { label: `Suggestions: ${on ? 'On' : 'Off'}`, detail: on ? 'Stop getting texts that suggest activities' : 'Get texts that suggest activities again', run: () => setSuggestions(s, !on) },
    ];
  }
}
