import { clamp } from '../../nav.ts';

export const NAME = 'cordon';
export const RANK = 5;

export const ROUND = {
  most: [0, 0, 1, 1, 2, 2],
  every: [0, 0, 14, 9, 6.5, 6],
  until: [0, 0, 40, 65, 95, 105],
  steady: [2, 2, 2, 2, 1.6, 1.6],
  lead: [5, 6.5, 8, 10, 12],
  slack: 1.2,
  pace: 1.02,
  close: 11,
};

export const DROP = {
  every: [0, 0, 0, 20, 13.5, 11.5],
  until: [0, 0, 0, 70, 95, 110],
  first: 6,
  lead: [9, 11, 13],
  kerb: 28,
  cruise: 14, stop: 3,
  patience: 18,
};

export const FOIL = {
  turn: 0.4, off: 20,
  sure: 0.7, carry: 1.6,
  seen: 55, heard: 45,
  credit: [0.1, 0.1, 0.1, 0.18, 0.1, 0.1],
  rest: 10,
};

export const RING = {
  from: 3,
  most: [0, 0, 0, 2, 3, 3],
  near: 32, far: 62,
  apart: 26, angle: 1.1,
  watch: 28,
  pace: 0.9,
  fresh: [0, 0, 0, 1, 1, 2],
  slip: 1.25,
};

export const minority = (units: number, most: number) => Math.max(0, Math.min(most, Math.floor((units - 1) / 2)));

export const ringRadius = (area: number, speed: number, left: number) =>
  Math.min(Math.max(area, RING.near), clamp(Math.max(speed, 5) * Math.min(left, 12) * 0.75 + 12, RING.near, RING.far));
