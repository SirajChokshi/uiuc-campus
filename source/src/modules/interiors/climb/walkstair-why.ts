const whys = new Map<string, Map<string, string>>(), told = new Set<string>();

export function refuse(hero: string, id: string, why: string, quiet = false) {
  let m = whys.get(hero);
  if (!m) whys.set(hero, (m = new Map()));
  m.set(id, why);
  const key = `${hero}|${id}|${why}`;
  if (quiet || told.has(key)) return;
  told.add(key);
  console.warn(`[interiors] ${hero}: stair ${id} keeps its prompt: ${why}`);
}
export const refusal = (hero: string, id: string) => whys.get(hero)?.get(id);
export function accept(hero: string, id: string) { whys.get(hero)?.delete(id); }
export const refusals = (hero: string): Record<string, string> => Object.fromEntries(whys.get(hero) ?? []);

const FIT: Record<string, string> = {
  walk: 'the stair does not meet the floor',
  unreached: 'rooms of the floor would be cut off',
  links: 'the floor would lose its way up or down',
  hop: 'another way in would have nowhere to land',
  door: 'a street door would lose its way in',
  exit: 'the floor would lose its exits',
  empty: 'too little generated floor is left',
  clear: 'no room was claimed',
  error: 'fitting the floor failed',
};
export const fitRefusal = (why: string) => `fit: ${why}: ${FIT[why] ?? 'the floor could not be fitted'}`;

export function buildRefusal(why: string, level: number) {
  if (why === 'home') return `build: generated floor ${level} holds homes`;
  if (why === 'stair') return `build: generated floor ${level} has no place for the stair`;
  if (why === 'failed') return `build: generated floor ${level} failed to build`;
  return `build: generated floor ${level} could not be built (${why || 'given up'})`;
}

export function seatRefusal(level: number, floors: readonly { level: number; y: number }[], y: number, other: boolean) {
  const f = floors.find((q) => q.level === level);
  if (!f) return `missing: the building has no generated floor ${level} (floors ${floors.map((q) => q.level).join(', ')})`;
  if (other) return `height: another stair meets generated floor ${level} at a different height`;
  return `height: generated floor ${level} is ${Math.abs(y - f.y).toFixed(1)} m away and cannot be moved to meet the stair`;
}

export const pitchRefusal = (level: number) => `height: an earlier walkable stair leaves too little room for generated floor ${level}`;
export const lidRefusal = (left: string) => `lid: ${left}`;
export const keptRefusal = (level: number, kept: number, gap: number) => `height: generated floor ${kept} is kept level with its doors and leaves too little room for generated floor ${level} ${gap.toFixed(2)} m away`;
export const coreRefusal = (level: number, pinned: number, gap: number) => level === pinned
  ? `height: an authored stair core holds generated floor ${level} ${gap.toFixed(2)} m away`
  : `height: generated floor ${pinned} is held by an authored stair core and leaves too little room for generated floor ${level} ${gap.toFixed(2)} m away`;
