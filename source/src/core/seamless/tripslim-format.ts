

export const SLIM_SET = 'tripslim';
export const SLIM_V = 2;

export interface Origin { sum: string; at: string }

export interface SlimFile extends Origin { key: string; parts: number;   codec?: 'm1' }

export interface SlimHome {
  texels?: unknown;
}

export interface SlimMeta { v: number; files: Record<string, SlimFile>; homes: Record<string, SlimHome> }

export const partKey = (f: SlimFile, i: number) => `${f.key}/${i}`;
