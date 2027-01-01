import { peaceful } from '../../../core/peaceful.ts';
import type { StoryChapter } from '../../activities/phone-story/link.ts';
import type { Answer, Lines, Pitch } from '../phone-texts/types.ts';
import { jobAllowed, textAllowed } from './judge.ts';
import { answerAllowed, calmLines, calmPitch } from './offers.ts';

const PLAIN: Pitch = {
  from: '', open: ['Come find me when you can!'],
  accept: [{ say: 'I’m in, on my way', back: ['See you there!'] }],
  later: { say: 'Maybe later', back: ['No rush. I’ll be here.'] },
  won: [['We did it! Thank you!']], lost: [['We’ll get it next time.']],
};

export const chapterAllowed = (c: StoryChapter) => jobAllowed({ id: c.id, kind: 'story', name: c.name, description: c.about });

const pitches = new WeakMap<Pitch, Pitch>();
export function calmChapter(p: Pitch): Pitch {
  if (!peaceful()) return p;
  let k = pitches.get(p);
  if (!k) {
    const open = calmLines(p.open);
    k = calmPitch({ ...p, open: open.length ? open : PLAIN.open }, PLAIN) ?? { ...PLAIN, from: p.from };
    pitches.set(p, k);
  }
  return k;
}

export const calmAnswer = (a: Answer, plain = 'I’m on my way'): Answer => (answerAllowed(a) ? a : { say: textAllowed(a.say) ? a.say : plain, back: calmLines(a.back) });

export function calmExtra<E extends { back: Answer; skip: Answer; again: Answer; resume: Answer; left: Lines; group: readonly { by: string; text: string | Lines }[] }>(x: E): E {
  if (!peaceful()) return x;
  const left = calmLines(x.left);
  return {
    ...x, back: calmAnswer(x.back), skip: calmAnswer(x.skip), again: calmAnswer(x.again, 'Let’s try again'), resume: calmAnswer(x.resume),
    left: left.length ? left : ['Everything ok? I saved your spot.'],
    group: x.group.map((t) => ({ by: t.by, text: calmLines(typeof t.text === 'string' ? [t.text] : t.text) })).filter((t) => t.text.length),
  };
}

export const chatAllowed = (c: Answer & { more?: readonly { text: string | Lines }[] }) =>
  answerAllowed(c) && (!peaceful() || (c.more ?? []).every((t) => (typeof t.text === 'string' ? [t.text] : t.text).every(textAllowed)));
