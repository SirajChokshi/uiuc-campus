
interface Tally { num(k: string): number; set(k: string, v: number): void }

export function turnOf(eco: Tally, key: string, retried: boolean, counts = true): number {
  const next = eco.num(key) || 0;
  if (!counts) return next;
  if (retried) return Math.max(0, next - 1);
  eco.set(key, next + 1);
  return next;
}

export const progressOf = (index: number, count: number, leads: number) =>
  count > 1 ? `Case ${index + 1}/${count}${leads ? ` · ${leads} lead${leads > 1 ? 's' : ''}` : ''}` : '';

interface Board { goal(text: string): void; panel: { say(text: string): void } }

export function standBy(sh: Board) {
  sh.goal('Stand by for the next call');
  sh.panel.say('Dispatch is lining up the next call');
}

export const afterTimeout = (time: number | undefined) => (time !== undefined && time >= 0.5 ? time : 30);
