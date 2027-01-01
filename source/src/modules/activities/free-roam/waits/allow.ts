import type { Listed } from '../../peaceful-missions/intro.ts';

export const ROAM_LIST: Listed[] = [
  { id: 'roam-controls', what: 'Learn the controls in free roam', match: /^(Walk|Look around|Run|Open your phone|Open the map)$/, mission: /^intro$/, verdict: 'friendly' },
  { id: 'roam-car', what: 'Find the free car', match: /^Your car is right here\. Get in and explore\.$/, mission: /^intro$/, verdict: 'friendly' },
];
