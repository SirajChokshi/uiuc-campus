

export interface LaidDoor {
  site: boolean;
  y: number | null;
}
export type AskDoor = (id: string, e: { at: readonly number[] }) => LaidDoor | undefined;

const asks = new WeakMap<object, AskDoor>();
export function tellDoors(owner: object, ask: AskDoor) { asks.set(owner, ask); }
export function laidDoor(owner: object, id: string, e: { at: readonly number[] }): LaidDoor | undefined {
  try { return asks.get(owner)?.(id, e); } catch { return undefined; }
}
