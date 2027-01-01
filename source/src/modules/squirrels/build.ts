import { cardAtlas, coatDetail, type Pixels } from './fur.ts';
import { interleave } from './mesh.ts';
import { sculpt } from './sculpt.ts';

export interface Part { data: Float32Array; index: Uint16Array }
export interface Built { parts: Part[]; cards: Pixels; coat: Pixels; skipped: number }

export function buildModel(skipped: number): Built {
  const ms = [0, 1, 2].slice(skipped).map(sculpt);
  return { skipped, parts: ms.map((m) => ({ data: interleave(m), index: m.index })), cards: cardAtlas(), coat: coatDetail() };
}
