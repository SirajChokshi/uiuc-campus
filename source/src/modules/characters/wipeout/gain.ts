export const GAIN = 5.5;
const REPAY = 10;

export const owedGain = (body: number, car: number) => Math.max(0, car + GAIN - body);

export const repay = (lent: number, body: number, car: number, dt: number) => Math.max(0, Math.min(lent, REPAY * dt, body - car - 1.5));
