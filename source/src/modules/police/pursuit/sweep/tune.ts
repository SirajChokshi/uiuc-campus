
export const SWEEP = {
  start: 0.8,
  grown: 1.15,
  growOver: 1,
  beyond: 1.3,
  ahead: 0.35,
  behind: 0.25,
  leadReach: 0.25,
  leadPull: 2.2,
  trust: { lost: 1.5, minor: 1.1, shaken: 0.8 },

  outside: 0.2,
  outsideCar: 0.85,
  gap: [0, 0.6, 0.5, 0.42, 0.34, 0.26],
  gapFor: 0.7,
  overlook: [0, 0.45, 0.35, 0.25, 0.18, 0.1],

  clearCar: 30,
  clearFoot: 13,
  clearHideCar: 16,
  clearHideFoot: 7,

  pace: [0, 11, 12, 17, 18, 19],
  rush: [0, 14, 16, 23, 25, 27],
  lane: 9,
  run: { lead: 0.8, flank: 0.66, onward: 0.6 },
  look: 1.3,
  lookHide: 2.2,

  crewsFoot: [0, 1, 1, 1, 2, 2],
  crewsCar: [0, 0, 0, 1, 1, 1],
  think: 0.3,
};
