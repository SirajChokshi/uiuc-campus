import type { Ctx } from '../../../core/types.ts';
import type { Covers } from '../ncarin1/covers.ts';
import { Hideout, type Guide } from '../ncarin1/hideout.ts';
import { FloorGuide } from '../ncarin1/stage.ts';
import { hideoutCovers } from '../people-hideout/floors.ts';
import { FreeGuide } from '../people-hideout/stalls.ts';
import type { Door, Hideouts } from './shelter.ts';

export class Deck extends Hideout {
  readonly places: Covers;
  allow: () => boolean = () => true;
  entered: () => void = () => {};

  constructor(ctx: Ctx, _where: Hideouts, can: () => boolean, run: (d: Door) => void) {
    const places = hideoutCovers(ctx);
    super(ctx, places, () => can() && this.allow(), (d) => { run(d); this.entered(); }, () => new FloorGuide(ctx));
    this.places = places;
    (this as unknown as { guide: () => Guide }).guide = () => new FreeGuide(ctx, new FloorGuide(ctx), () => this.marked);
  }
}
