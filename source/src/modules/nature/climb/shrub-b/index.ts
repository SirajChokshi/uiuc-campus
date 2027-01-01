import type { Cells, Growth, Kind } from '../../realism/planting-grow.ts';
import { fits, overlay } from './atlas.ts';
import { hydrangea } from './hydrangea.ts';

export { overlay } from './atlas.ts';
export const reworked = (kind: Kind, cells: Cells): Growth | undefined => (kind === 'hydrangea' && fits(cells) ? hydrangea(cells) : undefined);
export const petalRef = (kind: Kind) => (kind === 'hydrangea' ? 1 / 0.8 : 1);

type Image = { w: number; data: Uint8Array };
type Slot = { img?: Image; done?: () => void };
let batch: Slot[] = [];
export function decoding<T extends Image>(load: () => Promise<T>): Promise<T> {
  const mine = batch, slot: Slot = {};
  mine.push(slot);
  if (mine.length === 3) batch = [];
  return load().then((img) => new Promise<T>((res) => {
    slot.img = img; slot.done = () => res(img);
    if (mine.length < 3 || mine.some((x) => !x.img)) return;
    const [c, a, d] = mine.map((x) => x.img!);
    for (let i = 0; i < c.data.length; i += 4) c.data[i + 3] = a.data[i];
    overlay(c.data, c.w, d.data, d.w).catch(() => {}).then(() => {
      for (let i = 0; i < c.data.length; i += 4) a.data[i] = c.data[i + 3];
      for (const x of mine) x.done!();
    });
  }));
}
