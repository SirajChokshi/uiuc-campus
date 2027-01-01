
export function roamWhy(why: string, dest: string) {
  return /library/.test(why) && !/library/i.test(dest) ? 'heading to a study group' : why;
}

const SHORT: Record<string, string> = {
  'Party streamers': 'Streamers up! Send in the guest of honour!',
  'Robot chassis': 'Chassis secured. Now give it a brain.',
  'Final script': 'The script! Release the tickets.',
};
export const shortLink = (what: string, thanks: string) => SHORT[what] ?? thanks;

export function tagged(tag: string, what: string) {
  const w = what.toLowerCase();
  if (!tag) return w;
  if (tag === 'feud') return `${w} (feuding)`;
  if (tag === 'signature') return `${w}, to sign`;
  if (/slot/.test(tag)) return w;
  return `${tag} ${w}`;
}

export const strayed = (gap: number, fromHome: number) => gap > 28 || fromHome > 14;
