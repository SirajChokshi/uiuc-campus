import type { GigDef } from '../contract.ts';
import { boxed } from './boxed.ts';
import { lost } from './lost.ts';

export const HUNT: GigDef[] = [lost, boxed];
