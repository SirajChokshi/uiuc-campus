const waiting = new WeakMap<GainNode, number>();

export function holdIn(out: GainNode, seconds: number, now: number) {
  out.gain.setValueAtTime(0, now);
  waiting.set(out, seconds);
}

export function fadeIn(out: GainNode, at: number) {
  const seconds = waiting.get(out);
  if (seconds === undefined) return;
  waiting.delete(out);
  out.gain.setValueAtTime(0, at);
  out.gain.linearRampToValueAtTime(0.62, at + seconds);
}
