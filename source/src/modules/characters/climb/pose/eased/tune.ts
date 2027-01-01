


export const CAPTURED_CURL = [0.85, 1.13, 1.4, 1.46];
export const CAPTURED_SPLIT = [0.34, 0.44, 0.22];
export const CAPTURED_SPREAD = [-0.03, -0.028, 0.006, 0.051];
export const CAPTURED_LAP = [0.62, 0.63, 0.58, 0.58];
export const CAPTURED_LAP_SPLIT = [0.25, 0.5, 0.25];
export const CAPTURED_THUMB = [[0.8, 0.53, 0.2], [0.91, 0.31, 0.21], [0.91, 0.31, 0.22]];

export const CAPTURED_RUN = [3.12, 3.62, 3.62, 3.87];
export const CAPTURED_RUN_THUMB = [[0.69, 0.22, 0.68], [0.82, -0.09, 0.54], [0.83, -0.33, 0.36]];

export const CAPTURED_ARM = { out: 0.12, fwd: -0.09, elbow: 0.36, foreOut: 0.1, palmBack: 0.05 };
export const CAPTURED_WALK = {
  swing: [0.28, 0.25, 0.18, 0.1, -0.01, -0.09, -0.17, -0.24, -0.25, -0.26, -0.23, -0.11, 0.0, 0.13, 0.23, 0.27],
  elbow: [0.58, 0.55, 0.46, 0.39, 0.32, 0.24, 0.21, 0.22, 0.22, 0.21, 0.18, 0.21, 0.27, 0.32, 0.44, 0.53],
  out: [0.19, 0.17, 0.15, 0.14, 0.15, 0.15, 0.16, 0.14, 0.12, 0.1, 0.1, 0.12, 0.14, 0.16, 0.17, 0.17],
  foreOut: [-0.1, -0.08, -0.01, 0.04, 0.07, 0.08, 0.1, 0.09, 0.07, 0.06, 0.06, 0.08, 0.07, 0.04, -0.02, -0.05],
  palmBack: [0.28, 0.27, 0.28, 0.31, 0.25, 0.2, 0.15, 0.08, 0.1, 0.14, 0.13, 0.19, 0.28, 0.33, 0.32, 0.28],
  wristOut: [0.08, 0.11, 0.12, 0.09, 0.06, 0.05, 0.04, 0.02, 0.02, 0.03, 0.04, 0.04, 0.07, 0.07, 0.08, 0.08],
  wristFwd: [0.09, 0.1, 0.09, 0.09, 0.08, 0.05, 0.04, 0.01, -0.02, -0.04, -0.04, -0.02, 0.02, 0.03, 0.05, 0.07],
};
export const CAPTURED_WALK_CURL = [0.86, 1.06, 1.28, 1.38];
export const CAPTURED_WALK_SPLIT = [0.29, 0.33, 0.38];

export const CAPTURED_SEAT = { along: 0.45, out: 0.03, turn: 0.4 };

export const TUNE = {
  curl: 0.95,
  cascade: 1.05,
  gap: 0.0025,
  fan: 0.14,
  thumbOut: 0.0116,
  thumbPalm: 0.05,
  thumbCurl: 0.12,
  thumbRoom: 0.34,
  lapCurl: 0.95,
  lapCascade: 0.15,
  lapGap: 0.005,
  clear: 0.02,
  armClear: -0.025,
  hang: -0.0156,
  elbow: 0,
  palmBack: 0.1945,
  wristFlex: 0.02,
  walkSwing: 1.35,
  walkElbow: 0.55,
  walkOut: 0.079,
  walkFore: 0.065,
  walkPalm: -0.01,
  walkHang: 0.25,
  walkCurl: 0.04,
  follow: 0.1,
  lapArch: 0.03,
  lapThumb: 0.1,
  runCurl: 0.35,
  life: 0.04,
  seatAlong: 0.616,
  seatOut: -0.02,
  seatTurn: 0.3,
  seatTilt: 0,
  seatPitch: -0.01,
};
export type Tune = typeof TUNE;
