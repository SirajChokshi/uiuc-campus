import type { ChunkBuild } from '../build.ts';

export function spendSoups(cb: Pick<ChunkBuild, 'b' | 'win' | 'halo'>) {
  for (const s of [cb.b.solid, cb.win, cb.halo]) {
    s.pos = []; s.nrm = []; s.uv = []; s.idx = [];
    for (const a of s.extra.values()) a.data = [];
  }
}
