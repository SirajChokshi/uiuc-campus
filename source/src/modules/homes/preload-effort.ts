
const RATE = 8e6;

export function encodersFor(texels: number, seconds: number, least: number, most: number) {
  if (!(seconds > 0)) return most;
  return Math.max(least, Math.min(most, Math.ceil(texels / (RATE * seconds))));
}

const unfit = new Set<string>();
export const effortKey = (home: string, name: string, bytes: number, w: number, h: number, codec: string) => `${home}|${name}|${bytes}|${w}x${h}|${codec}`;
export const isUnfit = (key: string) => unfit.has(key);
export const markUnfit = (key: string) => { unfit.add(key); };
