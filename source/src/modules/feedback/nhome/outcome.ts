

const lost = new WeakMap<object, boolean>();

export function noteEnding(bus: object, how: string) { lost.set(bus, how === 'failed'); }

export function wasLost(bus: object, e: object) {
  const cause = (e as { cause?: string }).cause;
  return cause ? cause === 'failed' : lost.get(bus);
}
