import type { Anim } from '../../characters/api.ts';
import type { Stage } from '../packs/story/stage.ts';
import { keepStoryRides } from './car.ts';
import { peacefulStory, storyId, storyStepAllowed, storyText } from './gate.ts';
import { friendly } from './words.ts';

const ROUGH = /punch|shove|kick|attack|tackle|jab|uppercut|brawl|fight|guard_up/;
export const gentle = (a: Anim): Anim => (peacefulStory() && ROUGH.test(a) ? 'interact' : a);

const label = (t: string) => friendly(storyText(t));

export function guardStage(st: Stage) {
  if (!peacefulStory()) return;
  const s = st.s, id = storyId(st);
  keepStoryRides(st);
  const ok = (t: string) => storyStepAllowed(t, id);
  if (s.prompt) {
    const prompt = s.prompt.bind(s);
    s.prompt = (i) => {
      const text = () => label(typeof i.label === 'function' ? i.label() : i.label);
      const { enabled, run } = i;
      return prompt({
        ...i,
        label: typeof i.label === 'function' ? text : text(),
        enabled: (...a: never[]) => ok(text()) && (enabled ? (enabled as (...b: never[]) => boolean)(...a) : true),
        run: (...a: never[]) => { if (ok(text())) return (run as (...b: never[]) => unknown)(...a); },
      } as typeof i);
    };
  }
  if (s.marker) {
    const marker = s.marker.bind(s);
    s.marker = (m) => {
      const text = m.label && label(m.label);
      if (text && !ok(text)) return () => {};
      return marker(text ? { ...m, label: text } : m);
    };
  }
}

export function calmProgress(st: Stage) {
  if (!peacefulStory()) return;
  const s = st.s.plan && st.s.step;
  if (s?.progress) s.progress = friendly(s.progress);
}
