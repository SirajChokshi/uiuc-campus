import { besideWall, signWallsIn, type SignWall } from '../../sign-walls.ts';
import type { Kit } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import { raisedLetters } from './serif.ts';
import type { Part } from '../types.ts';

const STONE = 0xcfc6b2, CREAM = 0xf3ead6;

function wall(k: Kit, { length: l, height: h, depth: d }: SignWall, lod: number) {
  k.chamfer = lod ? 0 : 0.015;
  k.paint('brick', 0xffffff, 1.05, 0.15).box(0, -0.4, 0, l, h + 0.26, d);
  if (!lod) k.paint('brick', 0xffffff, 0.92, 0.2).box(0, h - 0.22, 0, l + 0.04, 0.08, d + 0.05, true);
  k.paint('tinted', STONE, 1.1, 0.15).box(0, h - 0.14, 0, l + 0.16, 0.11, d + 0.18, true);
  k.box(0, h - 0.03, 0, l + 0.08, 0.03, d + 0.1);
  k.chamfer = 0;
}

function signWalls(p: InfraPlan) {
  const F = p.M.F;
  for (const w of signWallsIn(p.M.input.props)) {
    const old = F.barriers.filter((b) => b.id === w.id);
    if (!old.length) continue;
    for (const b of old) p.take(b, 'drop');
    const ends = [-0.5, 0, 0.5].map((t) => p.ground(...besideWall(w, t * w.length, w.depth / 2)));
    const y = Math.max(...ends);
    p.box(w.x, y - 0.4, w.z, w.length, w.height + 0.4, w.depth, w.yaw, 'wall');
    p.add(w.x, w.z, (o) => {
      const k = o.mid.frame(w.x, y, w.z, w.yaw);
      wall(k, w, o.lod);
      raisedLetters(k.paint('matte', CREAM, 1.2, 0), w.text, 0, w.height * 0.44, w.depth / 2, 0.4, w.length * 0.84, o.lod ? 0.05 : 0.03, !o.lod);
    });
  }
}

export const part: Part = { name: 'signwalls', plan: signWalls };
