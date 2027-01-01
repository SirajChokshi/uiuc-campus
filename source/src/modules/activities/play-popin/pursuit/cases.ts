import { guardedCases } from '../../peaceful-missions/jobs/patrol.ts';
import type { CaseKind } from './api.ts';
import { dodger, speeder } from './chain/chases.ts';
import { finale } from './chain/finale.ts';
import type { CaseMaker } from './contract.ts';
import { stakeout } from './stakeout/stakeout.ts';
import { getaway } from './sting/getaway.ts';
import { split } from './sting/split.ts';
import { sting } from './sting/sting.ts';

export const CASES: Record<CaseKind, CaseMaker> = guardedCases({ speeder, dodger, getaway, split, stakeout, sting, finale });
