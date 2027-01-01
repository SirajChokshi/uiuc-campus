
export interface Pace { speed: number; wait: boolean; behind: boolean }

export function paceWith(lead: boolean, gap: number, ahead: number): Pace {
  const behind = ahead > 0;
  if (lead) {
    if (behind && gap > 6) return { speed: 6, wait: false, behind };
    return gap > 16 ? { speed: 0.01, wait: true, behind } : { speed: 5, wait: false, behind };
  }
  if (ahead < -12) return { speed: 0.01, wait: true, behind };
  return { speed: Math.min(7, Math.max(2.5, 4.4 + ahead * 0.45)), wait: false, behind };
}

export function paceNote(name: string, p: Pace, gap: number, arrived: boolean) {
  if (arrived) return gap >= 14 ? `Join ${name}` : '';
  if (p.wait) return `Catch up with ${name}`;
  return gap > 10 ? (p.behind ? `Wait for ${name}` : `Stay with ${name}`) : '';
}

export const GRIM = /urgent care|emergency|medical|health|pharmacy|vet\b|animal hospital|jail|court|morgue|cemetery|liquor|smoke shop|vape|dispensary|cannabis|tattoo|pawn/i;

export function openSpots<T extends readonly [number, number]>(spots: T[], taken: (p: T) => boolean): T[] {
  const free = spots.filter((p) => !taken(p));
  return free.length ? free : spots;
}
