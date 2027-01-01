import { fits, rect } from '../climb/shrub-b/atlas.ts';
import { Grower, type Cells } from '../realism/planting-grow.ts';

const HEADS = [rect('fl0'), rect('fl1')];
const LONGER = 1.2, DIM = 0.85;

class Overlaid extends Grower {
  private heads = 0;
  override rect(c: string) { return c === 'hyd_head' ? HEADS[this.heads++ % HEADS.length] : super.rect(c); }
  override aspect(c: string) { return c === 'hyd_head' ? 1 : super.aspect(c); }
  override card(...[c, o, dir, len, face, opt, wide]: Parameters<Grower['card']>) {
    if (c === 'hyd_head') return super.card(c, o, dir, len, face, opt, wide);
    const k = c === 'hyd_a' ? LONGER : 1, back = len * (k - 1) * 0.75;
    this.gain = [DIM, DIM, DIM];
    super.card(c, [o[0] - dir[0] * back, o[1] - dir[1] * back, o[2] - dir[2] * back], dir, len * k, face, opt, wide);
    this.gain = [1, 1, 1];
  }
}

export function hydrangeaGrower(cells: Cells, seed: number): Grower {
  if (!fits(cells)) return new Grower(cells, seed);
  return new Overlaid(Object.assign(Object.create(cells), { hyd_a: rect('hyd_a'), hyd_m: rect('hyd_m') }), seed);
}
