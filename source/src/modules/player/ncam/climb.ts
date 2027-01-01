export function aimBase(pitch: number, climb: number, mix: number) {
  if (climb <= 0) return pitch;
  const own = pitch - climb;
  return own + Math.max(0, Math.atan(Math.tan(pitch) * 0.55) - own) * (1 - mix);
}
