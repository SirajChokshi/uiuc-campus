
export const ARRIVE = 2.5, DOOR = 1.2;
export const BLEND = 2, BLEND_STEPS = 8;
export const GONE = 85;

export const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export const toward = (v: number, goal: number, dt: number, seconds: number) => {
  const s = Math.min(Math.max(dt, 0), 0.1) / seconds;
  return v + Math.max(-s, Math.min(s, goal - v));
};

export const span = (reach: number): [number, number] => [Math.min(reach, GONE - 25), GONE];
