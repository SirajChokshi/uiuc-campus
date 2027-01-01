
import type { XZ } from '../../../core/data.ts';

export type { XZ };

export const CHANNEL_SUPPORT = 3;

export type ChannelKind = 'creek' | 'canal' | 'pond' | 'pool';
export type ChannelMode = 'water' | 'clear' | 'bare';
export type Edge = 'natural' | 'mown' | 'stone' | 'sheet' | 'concrete';

export interface Station {
  at: XZ;
  level: number;
  depth?: number;
  speed?: number;
  rough?: number;
}

export interface Step {
  line: XZ[];
  kind: 'weir' | 'step' | 'riffle';
  drop: number;
  run?: number;
}

export interface Channel {
  id: string;
  mode?: ChannelMode;
  replaces?: XZ[];
  outline: XZ[][];
  course: Station[];
  kind?: ChannelKind;
  edge?: Edge;
  edges?: { line: XZ[]; edge: Edge }[];
  steps?: Step[];
  rocks?: { at: XZ; r: number; top: number }[];
  covers?: { outline: XZ[]; under: number; top: number }[];
  extend?: number;
}
