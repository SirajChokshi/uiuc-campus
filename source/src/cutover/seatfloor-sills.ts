

export const SILLS_VERSION = 1;
export const SILLS_FILE = 'seatfloor/sills.json.gz';

export interface Sill { at: [number, number]; y: number; vehicle: boolean }
export interface SillSet { v: number; b: Record<string, number[]> }

let set: SillSet | null = null;
const read = new Map<string, Sill[]>();

export const round = (v: number) => Math.round(v * 1000) / 1000 + 0;
export const packSills = (list: readonly Sill[]) => list.flatMap((s) => [round(s.at[0]), round(s.at[1]), round(s.y), s.vehicle ? 1 : 0]);

export function useSills(s: SillSet | null) {
  if (s && s.v !== SILLS_VERSION) throw new Error(`seatfloor data version ${s.v}`);
  set = s; read.clear();
}

export function drawnSills(_ctx: object, id: string): Sill[] | null {
  if (!set || !Object.hasOwn(set.b, id)) return null;
  let list = read.get(id);
  if (!list) {
    const r = set.b[id];
    list = [];
    for (let i = 0; i + 3 < r.length; i += 4) list.push({ at: [r[i], r[i + 1]], y: r[i + 2], vehicle: r[i + 3] === 1 });
    read.set(id, list);
  }
  return list;
}

export const seen: { seated?: (floor: unknown) => { drop: number; top: number } | undefined } = {};
