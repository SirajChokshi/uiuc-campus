
import { outlook } from '../../../core/outlook.ts';

export const thinTrees = () => outlook.thin && !(outlook.life as { trees?: boolean } | null)?.trees;
