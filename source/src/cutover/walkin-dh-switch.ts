const q = new URLSearchParams(globalThis.location?.search ?? '');
export const seatOff = q.get('walkin') === 'off' || q.get('dhcut') === 'off';

export const records: { settled?: (id: string) => boolean; fetch?: (x: number, z: number) => void } = {};

export function recordsDone(id: string, at: readonly [number, number]) {
  if (!records.settled || records.settled(id)) return true;
  records.fetch?.(at[0], at[1]);
  return false;
}
