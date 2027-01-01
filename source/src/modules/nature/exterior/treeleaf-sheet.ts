import type { Leaf } from '../realism/trees-species.ts';

export const SHEET: { leaf: Leaf; blade: number; cover: number[] }[] = [
  { leaf: 'maple', blade: 0.13, cover: [0.321, 0.357, 0.363, 0.430] },
  { leaf: 'heart', blade: 0.11, cover: [0.342, 0.353, 0.366, 0.413] },
  { leaf: 'oval', blade: 0.115, cover: [0.299, 0.277, 0.345, 0.415] },
  { leaf: 'oak', blade: 0.135, cover: [0.325, 0.313, 0.349, 0.421] },
  { leaf: 'ginkgo', blade: 0.12, cover: [0.296, 0.292, 0.350, 0.420] },
];
