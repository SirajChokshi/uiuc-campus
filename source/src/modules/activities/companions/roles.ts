
const STORY: Record<string, string> = {
  Casey: 'orientation leader',
  Junie: 'club president',
  Arlo: 'club treasurer',
  Bea: 'club publicist',
  Sal: 'founding club member',
  Chip: 'club ally',
  Kofi: 'friend of the club',
  Ines: 'friend of the club',
  Mo: 'friend with a pickup',
  Bree: 'club helper',
  'Coach Ray': 'coach',
};

export const lower = (s: string) => s.trim().replace(/\b[A-Z][a-z]+\b/g, (w, i: number) => (i === 0 || !/^(Illini|Illinois|Lost|Found|Club)$/.test(w) ? w.toLowerCase() : w));

export function storyRole(who: { name: string; role: string }) {
  if (Object.hasOwn(STORY, who.name)) return STORY[who.name];
  return lower(who.role) || 'friend';
}

export function named(name: string | undefined, role: string, plain: string) {
  const n = (name ?? '').trim();
  return n ? { name: n, role } : { name: plain, role };
}
