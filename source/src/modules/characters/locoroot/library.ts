import { bakeClips } from '../anims.ts';
import { clamp } from '../motionfx/pose.ts';
import type { Rig } from '../rig.ts';
import { takeOf, type Take } from './take.ts';
import { offers, type Kind, type Move, type Offer, type Pace, type Recorded } from './transitions.ts';

export interface Choice {
  take: Take; flip: boolean;
  foot: number; turn: number;
  kind: Kind; pace: Pace;
}

export interface Ask {
  kind: Kind; pace: Pace;
  turn?: number;
  foot?: number;
  phase?: number;
}

const NEAR: Record<Pace, Pace[]> = { walk: ['walk'], run: ['run', 'sprint'], sprint: ['sprint', 'run'] };
const RANK: Record<Pace, number> = { walk: 1.4, run: 4.2, sprint: 7.2 };
const apart = (a: number, b: number) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };

export class Library {
  static now = new Library();
  private all: { o: Offer; take: Take }[] = [];
  bytes = 0;
  readonly names: string[] = [];

  static of(rig: Rig, moves: Move[]) {
    const L = new Library();
    if (!moves.length) return L;
    const { table, data } = bakeClips(rig, moves);
    L.bytes = data.byteLength;
    L.names.push(...moves.map((m) => m.name));
    L.all = offers(new Map<string, Recorded>(table.map((b) => [b.clip.name, b]))).map((o) => ({ o, take: takeOf(o.baked, rig, data) }));
    for (const b of table) b.clip = { ...b.clip, pose: () => {} };
    return L;
  }

  pick(ask: Ask, strict = false): Choice | null {
    const turn = ask.turn ?? 0, side = Math.abs(turn) < 0.3 ? 0 : Math.sign(turn), wide = Math.abs(turn);
    for (const pace of strict ? [ask.pace] : NEAR[ask.pace]) {
      let best: Choice | null = null, least = Infinity;
      for (const { o, take } of this.all) {
        const A = o.about;
        if (A.kind !== ask.kind || A.pace !== pace || A.side !== side) continue;
        const have = Math.abs(o.turn || A.angle);
        const off = A.kind === 'start' && side ? Math.abs(have - clamp(wide, 1.3, Math.PI)) : 0;
        if (off > 1.2) continue;
        const foot = o.mirrored ? 1 - take.foot : take.foot;
        let cost = off * 6 + (o.mirrored ? 0.3 : 0) + (A.extra ? 0.05 : 0);
        if (ask.foot !== undefined && ask.foot >= 0 && foot !== ask.foot) cost += 4;
        if (ask.phase !== undefined && o.enter !== undefined) cost += apart(ask.phase, o.enter) * 1.6;
        const sp = A.kind === 'start' ? o.speedOut : o.speedIn;
        if (sp > 0) cost += Math.abs(sp - RANK[ask.pace]) * 0.02;
        if (cost < least) { least = cost; best = { take, flip: o.mirrored, foot, turn: side * have, kind: A.kind, pace: A.pace }; }
      }
      if (best) return best;
    }
    return null;
  }
}
