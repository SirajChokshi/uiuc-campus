import type { KindDef } from '../api.ts';
import { bounce } from './bounce.ts';
import { bumps } from './bumps.ts';
import { oversize } from './oversize.ts';

export const KINDS: KindDef[] = [oversize, bumps, bounce];
