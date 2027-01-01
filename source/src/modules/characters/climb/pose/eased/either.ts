import { lifeIn, marked } from '../../hands/mark.ts';
import type { Lane, N } from '../lane.ts';
import { asks } from '../opted.ts';
import { relax as plain } from '../relax/index.ts';
import { relax as eased } from './index.ts';

interface Pick { lane: Lane<N, N>; bound: N }

export const relax: Lane<Pick, { s?: N }> = {
  name: 'relax',
  bind(b) {
    const lane: Lane<N, N> = asks(b) || marked(b) || lifeIn(b) ? eased : plain, bound = lane.bind(b);
    return bound === null ? null : { lane, bound };
  },
  state: () => ({}),
  pose(f, B, S) { B.lane.pose(f, B.bound, (S.s ??= B.lane.state?.())); },
};
