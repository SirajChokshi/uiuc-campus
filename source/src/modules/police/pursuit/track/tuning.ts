
export const ODDS = {
  straight: 6,
  turn: 1,
  back: 0.12,
  sameStreet: 1.4,
  road: { primary: 1.4, secondary: 1.3, tertiary: 1.15, residential: 1, busway: 0.4, service: 0.22 } as Record<string, number>,
  deadEnd: 0.15,
  wrongWay: 0.55,
  toward: 0.5,
  signal: 14,
  signalReach: 2.6,
  habit: 2.6,
  focus: 3.2,
  path: 1.3,
};

export const PACE = {
  regain: 0.7,
  floor: 13,
  top: 50,
  accel: 4.5,
  corner: 11,
  fade: 0.012,
  keep: 0.75,
  footFade: 0.03,
  footKeep: 0.6,
  horizon: 16,
};

export const KEEP = {
  most: 5,
  least: 0.04,
  settle: 1.2,
  look: 0.5,
  reach: { car: 110, foot: 32 },
  spread: 0.3,
  glimpse: { car: 0.6, foot: 0.4 },
  swap: 1.4,
};

export const HEAR = {
  engine: 55,
  steps: 16,
  engineMin: 7,
  stepsMin: 4,
  rate: 0.5,
  most: 2.2,
  lasts: 8,
};

export const PRESS = {
  car: [0, 1, 2, 3.5, 4, 4.5],
  foot: [0, 0.5, 1, 3, 4, 4.5],
  warm: { car: 45, foot: 12 },
  cold: { car: 80, foot: 22 },
  near: { car: 180, foot: 45 },
  trust: 0.3,
};
