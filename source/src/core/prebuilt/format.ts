


export const ROOT = 'prebuilt/';
export const SET = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const indexPath = (set: string) => `${ROOT}${set}.idx`;
export const blockPath = (id: string) => `${ROOT}b/${id}.bin`;
export const setOf = (path: string) => /^prebuilt\/([^/]+)\.idx$/.exec(path)?.[1];

export type Codec = '' | 'd' | 's';

export type CellRow = [number, number, number, number, Codec, string, (string | 0)?, (number | null)?, (number | null)?, string?];

export interface SetIndex {
  v: 1;
  set: string;
  rev: string;
  meta?: unknown;
  blocks: string[];
  cells: Record<string, CellRow>;
}

export interface Stored { codec: Codec; size: number; bytes: ArrayBuffer }
