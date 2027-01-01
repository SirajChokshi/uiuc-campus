import { peaceful } from '../../../core/peaceful.ts';
import type { MissionLike } from '../peaceful-hud/allowed.ts';
import { LINES } from '../phone-texts/social/lines.ts';
import { bubbles, type Exchange, type Say, type Turn } from '../phone-texts/social/script.ts';
import { artAllowed, emojiAllowed, jobAllowed, learnLines, textAllowed } from './judge.ts';
import { roughText } from './words.ts';

const ROUGH_ON = new Set<string>(['busted', 'escaped', 'wiped']);
const bare = (s: string) => s.replace(/^\w+: /, '');
const lines = (s: Say) => bubbles(s).filter((b) => !b.startsWith('~')).map(bare);
const calmSay = (s: Say) => bubbles(s).every((b) => (b.startsWith('~') ? emojiAllowed(b) : textAllowed(bare(b))));
const turnLines = (t: readonly Turn[] | undefined): string[] => (t ?? []).flatMap(([say, back, next]) => [say, ...lines(back), ...turnLines(next)]);
const head = (x: Exchange) => [x.say ?? '', ...lines(x.open)].filter(Boolean);

export function exchangeAllowed(x: Exchange): boolean {
  if (!peaceful()) return true;
  return !ROUGH_ON.has(x.on) && artAllowed(x.art) && textAllowed(x.say) && calmSay(x.open);
}
export const turnAllowed = (t: Turn) => !peaceful() || (textAllowed(t[0]) && calmSay(t[1]));

let learned = false;
export function learnSocial() {
  if (learned || !peaceful()) return;
  learned = true;
  const rough: string[] = [], calm: string[] = [];
  const walk = (t: readonly Turn[] | undefined) => {
    for (const [say, back, next] of t ?? []) {
      const l = [say, ...lines(back)];
      if (l.some(roughText)) rough.push(...l, ...turnLines(next));
      else { calm.push(...l); walk(next); }
    }
  };
  for (const x of LINES) {
    if (ROUGH_ON.has(x.on) || head(x).some(roughText)) rough.push(...head(x), ...turnLines(x.turns));
    else { calm.push(...head(x)); walk(x.turns); }
  }
  learnLines(rough, calm);
}

export function calmExchanges(all: readonly Exchange[]) {
  if (!peaceful()) return all;
  learnSocial();
  return all.filter(exchangeAllowed);
}

export const eventAllowed = (on: string, vars?: Record<string, string>) => !peaceful() || (!ROUGH_ON.has(on) && Object.values(vars ?? {}).every(textAllowed));
export const resultAllowed = (a: MissionLike | undefined) => jobAllowed(a);
