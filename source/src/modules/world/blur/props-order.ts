
interface Image { w: number; h: number; minor: boolean;   relief?: boolean }

export function reliefFirst<T extends Image>(images: readonly T[], share: (images: T[]) => number[]): number[] {
  const order = images.map((_, i) => i).sort((a, b) => Number(!images[a].relief) - Number(!images[b].relief) || a - b);
  const got = share(order.map((i) => images[i])), out = new Array<number>(images.length);
  order.forEach((i, k) => { out[i] = got[k]; });
  return out;
}
