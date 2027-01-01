import { gestureFor, type Gesture } from '../../../reaching/gestures.ts';
import type { ReachKind } from '../api.ts';

export const LENGTH: Record<ReachKind, number> = { push: 1.1, pull: 1.15, press: 1.1, knock: 1.3, take: 1.1, give: 1.1 };

const PRESS = /^(press|ring|hit|toggle|turn|switch|flip|play|change|insert|scan|check in|make|use|sign|call)\b|\b(button|elevator|lift|lights?|switch|keypad|doorbell|bell)\b/i;
const PULL = /^(pull|unlock|lock)\b|^(open|unlatch)\b.*\b(fridge|freezer|drawer|cabinet|cupboard|locker|trunk|boot|mailbox|chest|lid|cooler|wardrobe|closet|car)\b/i;
const KNOCK = /^(knock|locked)\b/i;
const PUSH = /^(push|enter|leave|exit|go|open|close|shut|rub|touch|pat|pet|shove|lean)\b/i;

export interface Chosen { kind: ReachKind; low: boolean }

export function kindFor(label: string, rise = 0): Chosen | null {
  const t = label.trim();
  if (!t) return null;
  if (/^locked\b/i.test(t)) return { kind: 'knock', low: false };
  if (/^high five\b/i.test(t)) return { kind: 'push', low: false };
  if (/^catch the order\b/i.test(t)) return null;
  if (/^toss\b/i.test(t)) return { kind: 'give', low: false };
  if (/^(search|dig|rummage)\b/i.test(t)) return { kind: 'take', low: true };
  if (/^(deliver for|give .* a lift|get .* back|accept .*challenge|set (route|waypoint)|close$|call out)\b/i.test(t)) return null;
  if (/^(watch tv|turn on tv)\b/i.test(t)) return { kind: 'press', low: false };
  const g = gestureFor(t, rise);
  return g ? fromGesture(g, t) : null;
}

export function fromGesture(g: Gesture, t = ''): Chosen {
  switch (g) {
    case 'stoop': return { kind: 'take', low: true };
    case 'take': case 'accept': return { kind: 'take', low: false };
    case 'give': return { kind: 'give', low: false };
    case 'touch':
      if (KNOCK.test(t)) return { kind: 'knock', low: false };
      if (PULL.test(t)) return { kind: 'pull', low: false };
      if (/^grab a snack/i.test(t)) return { kind: 'pull', low: false };
      if (PUSH.test(t) && !/\b(button|elevator)\b/i.test(t)) return { kind: 'push', low: false };
      if (PRESS.test(t)) return { kind: 'press', low: false };
      if (/^(cook|water|fill|fix|repair|load|unload)\b/i.test(t)) return { kind: 'take', low: false };
      return { kind: 'push', low: false };
    default: { const never: never = g; return never; }
  }
}

export const CLIPS: Record<string, Chosen> = {
  handoff: { kind: 'give', low: false }, receive: { kind: 'take', low: false }, catch: { kind: 'take', low: false },
  pick_up: { kind: 'take', low: true }, pick_up_table: { kind: 'take', low: false }, reach: { kind: 'push', low: false },
  interact: { kind: 'push', low: false }, high_five: { kind: 'push', low: false }, throw: { kind: 'give', low: false }, shove: { kind: 'push', low: false },
};

export const HEIGHT: Record<ReachKind, number> = { push: 1.2, pull: 1.1, press: 1.25, knock: 1.4, take: 1.1, give: 1.15 };
