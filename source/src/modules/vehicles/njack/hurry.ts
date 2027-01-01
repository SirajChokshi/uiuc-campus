export const hurry = (speed: number) => { const sp = Math.abs(speed); return sp < 0.8 ? 1 : 2 + sp * 1.5; };

export function climbStep(t: number, dur: number, speed: number, dt: number) {
  const sp = Math.abs(speed);
  if (sp > 4 || (t < 0 && sp >= 0.8)) return dur;
  return t + dt * hurry(speed);
}
