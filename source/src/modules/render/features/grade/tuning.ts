
export type Metering = [number, number];

export const SKY_PATH: [number, number, number][] = [
  [-0.5, -4.7, 0.5],
  [-0.25, -4.75, 0.65],
  [-0.1, -4.4, 0.5],
  [-0.03, -4.45, 0.65],
  [0.04, -4.3, 0.55],
  [0.14, -3.85, 0.4],
  [0.32, -3.05, 0.2],
  [0.5, -2.65, 0.12],
  [0.7, -2.45, 0.08],
];
export const OVERCAST: Metering = [-4.1, 0.75];
export const INDOORS: Metering = [-3.1, 1.1];
export const ROOMS: Metering = [-1.8, -0.05];
export const INDOORS_AFTER_DARK = -0.05;
export const MOONLESS: Metering = [-0.6, 0.5];

export interface Look {
   
  adapt: [number, number];
  far: [number, number];
  range: [number, number];
  contrast: number;
  lift: number;
  liftFrom: number;
  sat: number;
  warm: number;
  shadow: [number, number];
  high: [number, number];
  vignette: number;
}

export const CURVE = {
  grey: 0.18,
  greyOut: 0.18,
  shoulder: 0.99,
  white: 120,
  peak: 0.12,
  fade: [1.8, 7] as [number, number],
  fadeCurve: 1.3,
  vibrance: 0.5,
  knee: 0.75,
};

export const METER = {
  limits: [-11, 5] as [number, number],
  edge: 0.25,
  spread: 0.11,
  centreY: 0.54,
  trim: [1.0, 1.6] as [number, number],
  deviation: [0.75, 2.5] as [number, number],
  lean: 0.4,
};

export const ADAPT = {
  calm: 1,
  bias: 1.5,
  limits: [-3, 4] as [number, number],
  toLight: 2.2,
  toDark: 1.0,
  hurry: 6,
  steady: 0.15,
  settle: 0.3,
  door: 1.5,
  cut: 3,
};

export const PHASE = {
  golden: [0.5, 0.2],
  dusk: [0.12, -0.06],
  night: [-0.02, -0.2],
} satisfies Record<string, [number, number]>;

export const LIFT = { knee: 1.2, most: 2 };
export const NIGHT_FADE = { chroma: 0.85, from: 0.12, to: 0.5 };
export const DITHER = 1;


const day: Look = {
  adapt: [0.15, 0.6], far: [0.5, 0.8], range: [1.5, 1.25], contrast: 1.85, lift: 0, liftFrom: -3.8, sat: 1.2, warm: 0,
  shadow: [0, 0], high: [0, 0], vignette: 0.2,
};

export const LOOKS = {
  day,
  golden: { ...day, sat: 1.3, warm: 0.01, shadow: [0.001, -0.003], high: [0.003, 0.006] },
  dusk: { ...day, adapt: [0.7, 0.25], far: [0.85, 0.6], range: [2, 1], contrast: 1.85, lift: 0.35, sat: 1.4, shadow: [0.001, -0.008], high: [0.002, 0.003] },
  night: { ...day, adapt: [0.8, 0.2], far: [0.97, 0.6], range: [2.5, 1], contrast: 1.9, lift: 0.55, sat: 1.5, shadow: [-0.002, -0.008], high: [0.001, 0.003] },
  overcast: { ...day, adapt: [0.4, 0.4], far: [0.8, 0.8], range: [2, 2], contrast: 2.0, sat: 1.45 },
  indoor: { ...day, adapt: [0.6, 0.7], far: [0.9, 0.85], range: [2.5, 2], contrast: 1.7, lift: 0.35, liftFrom: -1.6, sat: 1.1, warm: -0.015, vignette: 0.05 },
  rooms: { ...day, adapt: [0.7, 0.65], far: [0.9, 0.85], range: [2, 3], contrast: 1.8, lift: 0.3, liftFrom: -2.2, sat: 1.2, warm: -0.02, vignette: 0.05 },
} satisfies Record<string, Look>;

export const WEATHER: Record<'gloom' | 'rain' | 'fog' | 'snow', Partial<Record<'prior' | 'exposure' | 'sat' | 'warm' | 'contrast', number>>> = {
  gloom: { prior: -0.4, exposure: 0.1, sat: -0.03, warm: -0.015 },
  rain: { sat: 0.08, warm: -0.01, contrast: 0.05 },
  fog: { prior: 1.4, exposure: -0.15, contrast: 0.15, sat: -0.12, warm: -0.01 },
  snow: { prior: 2.1, exposure: -0.9 },
};
