import { smooth } from '../../weather.ts';

export const CRISP = 1;

export const CRISPNESS = {
  bias: 0.6,
  kernel: 0.75,
};

export const crispAt = (sunY: number, indoors: boolean) => (indoors ? 0 : Math.min(1, CRISP) * smooth(0.0, 0.15, sunY));
