import { allows } from '../../../core/peaceful.ts';
import { classify, stepAllowed } from '../peaceful-missions/index.ts';
import { friendlyStep, STORY_PARTS } from '../peaceful-missions/story.ts';
import type { Stage } from '../packs/story/stage.ts';

export const peacefulStory = () => !allows('mission');
export const storyId = (st: Stage | null | undefined) => st?.s?.activity?.id ?? 'story-0';
export const storyStepAllowed = (text: string, id = 'story-0') => stepAllowed(id, text);
export const storyText = (text: string) => (peacefulStory() ? friendlyStep(text) : text);

export function partAllowed(part: string) {
  if (!peacefulStory()) return true;
  return (Object.hasOwn(STORY_PARTS, part) ? STORY_PARTS[part] : classify(part)) === 'friendly';
}
export const partOr = <T extends string>(group: string, part: T, other: T): T => (partAllowed(`${group}:${part}`) ? part : other);
