import type { XZ } from '../../../core/data.ts';
import { cone, NAVY, ORANGE, Paint, Props } from '../packs/pastimes/props.ts';
import type { PackHost, Session } from '../packs.ts';
import { apart } from '../play-real/props/shared.ts';

export function markRing(s: Session, at: XZ, r: number) {
  const P = buildRing(s, at, r);
  return P;
}

export function buildRing(s: Pick<PackHost, 'ctx' | 'ground'>, at: XZ, r: number) {
  const P = new Props(s.ctx.config.quality), base = s.ground(at).y, field = P.group();
  field.position.set(at[0], base, at[1]);
  const h = (x: number, z: number) => s.ground([at[0] + x, at[1] + z]).y - base;
  const paint = new Paint(h);
  paint.arc(0, 0, r, 0, Math.PI * 2, 0.16);
  paint.arc(0, 0, 1.2, 0, Math.PI * 2, 0.1);
  paint.build(P, field);
  for (const [odd, c] of [[0, ORANGE], [1, NAVY]]) {
    const parts = P.parts(10), spots: [number, number, number][] = [];
    for (let i = odd; i < 16; i += 2) {
      const a = (i / 16) * Math.PI * 2, x = Math.cos(a) * (r + 0.5), z = Math.sin(a) * (r + 0.5);
      cone(parts, x, h(x, z), z, c, 0.32);
      spots.push([x, h(x, z), z]);
    }
    apart(s.ctx, P.mesh(parts, P.paint, field), () => P.shape(`ringcone${c}`, () => { const one = P.parts(10); cone(one, 0, 0, 0, c, 0.32); return one.geometry(); }), spots, 'cone', { restore: 6, judge: () => true });
  }
  return P;
}
