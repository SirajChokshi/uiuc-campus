import { CHAPTERS as TOLD } from '../packs/story/chapters.ts';
import type { Chapter } from '../packs/story/chapter.ts';
import { finale } from './finale/index.ts';

export const CHAPTERS: Chapter[] = TOLD.map((c) => (c.id === 'story-5' ? finale(c) : c));
