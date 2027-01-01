import type { KindDef } from '../api.ts';
import { clash } from './clash.ts';
import { deadline } from './deadline.ts';
import { pick } from './pick.ts';

export const KINDS: KindDef[] = [pick, clash, deadline];
