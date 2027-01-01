import type { Gender } from '../characters/api.ts';
import type { Pcm } from './dsp.ts';
import { SOUNDS, renderSound } from './library.ts';
import { Programme, STATIONS, renderBar } from './music.ts';
import { renderScore, type ScoreReq } from './score/compose.ts';

export type Job = { kind: 'sound'; name: string; variant: number; bare?: boolean; gender?: Gender } | { kind: 'bar'; station: string; seed: number; index: number } | { kind: 'score'; req: ScoreReq };
export interface Done { pcm: Pcm; length?: number; title?: string }

const programmes = new Map<string, Programme>();

export function runJob(j: Job): Done {
  switch (j.kind) {
    case 'sound': return { pcm: renderSound(SOUNDS.get(j.name)!, j.variant, j.bare, j.gender) };
    case 'bar': {
      const k = `${j.station}:${j.seed}`;
      let p = programmes.get(k);
      if (!p) programmes.set(k, (p = new Programme(STATIONS.find((s) => s.id === j.station)!, j.seed)));
      return renderBar(p, j.index);
    }
    case 'score': return renderScore(j.req);
    default: { const never: never = j; throw new Error(`job ${never}`); }
  }
}
