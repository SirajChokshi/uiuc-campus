import type { MakePart } from './api.ts';
import { pace } from './pace.ts';
import { moves } from './moves.ts';
import { guard } from './guard.ts';
import { styles } from './styles.ts';
import { pack } from './pack.ts';
import { arrest } from './arrest.ts';
import { weight } from './weight.ts';
import { brink } from './brink.ts';
import { clinch } from './clinch.ts';

export const later: MakePart[] = [pace, moves, guard, styles, pack, arrest, weight, brink, clinch];
