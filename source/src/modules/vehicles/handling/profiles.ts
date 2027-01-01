import type { Spec } from '../specs.ts';

export interface Tune {
  agile: number;
  response: number;
  torque: number;
  balance: number;
  rough: number;
  angle: number;
  carve: number;
  thrust: number;
  burnout: boolean;
  spring: number;
  lean: number;
  aero: number;
  air: number;
}

const base: Tune = { agile: 1, response: 1, torque: 0, balance: -0.2, rough: 1, angle: 0.5, carve: 1, thrust: 0.75, burnout: false, spring: 34, lean: 1, aero: 1, air: 1 };
const t = (o: Partial<Tune>): Tune => ({ ...base, ...o });

export const TUNES = {
  sedan: t({}),
  hatchback: t({ agile: 1.2, response: 1.1, torque: 0.08, balance: -0.35, angle: 0.42, carve: 1.08, thrust: 0.6, spring: 36, lean: 1.05 }),
  taxi: t({ agile: 0.95, torque: 0.1, balance: 0.35, angle: 0.58, carve: 0.95, thrust: 0.8, burnout: true, spring: 30, lean: 1.3 }),
  sports: t({ agile: 1.3, response: 1.4, torque: -0.06, balance: 0.6, rough: 1.3, angle: 0.62, carve: 1.05, thrust: 0.7, burnout: true, spring: 46, lean: 0.6, aero: 1.5, air: 1.2 }),
  police: t({ agile: 1.08, response: 1.2, torque: 0.05, balance: 0.4, rough: 0.8, angle: 0.56, carve: 1.05, thrust: 0.75, burnout: true, spring: 40, lean: 0.95, aero: 1.2 }),
  suv: t({ agile: 0.9, balance: -0.3, rough: 0.6, angle: 0.46, carve: 0.97, spring: 32, lean: 1.2, air: 0.9 }),
  pickup: t({ agile: 0.85, torque: 0.14, balance: 0.5, rough: 0.5, angle: 0.6, carve: 0.93, thrust: 0.85, burnout: true, spring: 30, lean: 1.2, air: 0.9 }),
  van: t({ agile: 0.82, response: 0.9, torque: 0.06, balance: -0.4, angle: 0.42, carve: 0.95, spring: 32, lean: 1.1, air: 0.8 }),
  ambulance: t({ agile: 0.8, response: 0.9, torque: 0.08, balance: 0.1, angle: 0.4, carve: 0.95, thrust: 0.8, spring: 40, lean: 1.05, air: 0.7 }),
  truck: t({ agile: 0.75, response: 0.7, torque: 0.15, balance: -0.4, angle: 0.3, carve: 0.85, thrust: 0, spring: 40, lean: 1.05, air: 0.55 }),
  firetruck: t({ agile: 0.78, response: 0.8, torque: 0.15, balance: -0.2, angle: 0.3, carve: 0.9, thrust: 0, spring: 42, lean: 0.95, air: 0.5 }),
  bus: t({ agile: 0.75, response: 0.85, torque: 0.04, balance: -0.4, angle: 0.26, carve: 0.85, thrust: 0, spring: 36, lean: 1.2, air: 0.45 }),
  cart: t({ agile: 1.1, angle: 0, burnout: false, spring: 34, lean: 0.9, air: 0.6 }),
} satisfies Record<string, Tune>;

export const tuneOf = (s: Spec): Tune => s.top <= 20 ? TUNES.cart : s.tune ?? (s.mass >= 5000 ? TUNES.truck : TUNES.sedan);
