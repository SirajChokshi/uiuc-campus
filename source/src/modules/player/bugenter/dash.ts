interface Climbing { readonly entering: boolean; readonly round: boolean; readonly phase: string; readonly pace: number; hurry: boolean }

const DASH = 9.5;

const dashing = new WeakSet<object>();

export function dash(s: Climbing, dt: number): number {
  if (!s.entering || !s.round) return dt;
  if (s.phase === 'walk') {
    if (s.hurry) { dashing.add(s); s.hurry = false; }
    return dashing.has(s) && s.pace > 0 ? dt * Math.max(1, DASH / s.pace) : dt;
  }
  if (dashing.has(s)) s.hurry = true;
  return dt;
}
