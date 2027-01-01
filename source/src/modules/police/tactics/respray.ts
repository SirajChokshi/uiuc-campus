import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { SprayBay } from '../ncarin1/spraybay.ts';
import { Booth } from '../ncarin1/stage.ts';
import { hideoutCovers } from '../people-hideout/floors.ts';
import type { RoadGraph } from '../nav.ts';
import { freshPaint, PAINTS } from './disguise.ts';

interface Bay { job: { v: Vehicle; t: number; name: string; from: string | null; to: string; paid: boolean } | null; pose: { color: string }; tint: number }

export interface ResprayWatch {
  sought(): string;
  painted(v: Vehicle, from: string, to: string): void;
}

export class Respray extends SprayBay {
  watch: ResprayWatch | null = null;
  private picked: object | null = null;

  constructor(ctx: Ctx, _roads: RoadGraph, level: () => number, done: (paint: string) => void) {
    super(ctx, hideoutCovers(ctx), level, (paint) => {
      done(paint);
      const j = (this as unknown as Bay).job;
      if (j) this.watch?.painted(j.v, j.from ?? '', j.to);
    }, () => new Booth(ctx));
  }

  override update(dt: number) {
    const b = this as unknown as Bay, j = b.job;
    if (j && j !== this.picked && this.watch) {
      this.picked = j;
      const sought = this.watch.sought();
      if (sought && !j.paid) {
        b.tint = freshPaint(b.tint, [j.from, sought]);
        [j.name, j.to] = PAINTS[b.tint];
        b.pose.color = j.to;
      }
    }
    if (!j) this.picked = null;
    super.update(dt);
  }
}
