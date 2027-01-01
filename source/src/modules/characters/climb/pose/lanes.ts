import { hands } from '../hands/index.ts';
import { correct } from './correct/index.ts';
import { deform } from './deform/index.ts';
import { face } from './face/index.ts';
import { folds } from './folds/index.ts';
import { hair } from './hair/index.ts';
import { helpers } from './helpers/index.ts';
import type { Lane, N } from './lane.ts';
import { opted } from './opted.ts';
import { relax } from './eased/either.ts';
import { runtime } from './runtime/index.ts';
import { loose } from './runtime/loose.ts';

export const LANES: Lane<N, N>[] = [relax, helpers, correct, face, runtime, hair, folds, deform, hands, loose].map(opted);
