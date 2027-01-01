
import { inPolygon } from '../../../core/geo.ts';
import { cutSoup, InsetCut, joinSoups, lining, openSoup, type InsetVolume, type Soup } from '../../../core/insets.ts';
import { inPiece } from '../carve.ts';
import { inMass, isOpen, type Model } from '../model.ts';
import { WallCut } from './wall-cut.ts';
import { wayOf } from './wall-cut-walk.ts';

const CHEST = 1.5;
const CRACK = 0.25;

type Host = { id: string; inside: (x: number, z: number) => boolean; top: number; bottom?: number };

export function walledAround(m: Model, v: InsetVolume, foot: (x: number, z: number) => boolean): (x: number, z: number) => boolean {
  if (!m.masses?.length) return foot;
  const y = Math.min((v.bottom + v.top) / 2, v.bottom + CHEST);
  const held = m.masses.flatMap((q, i) => {
    const d = m.detail?.[i];
    return isOpen(q) || d?.style.arch === 'canopy' || (!q.grounded && q.y0 > y) || q.y1 < y ? [] : [{ q, d }];
  });
  const one = (x: number, z: number) => held.some(({ q, d }) => inMass(q, x, z) && !d?.hollows?.some((h) => y < h.top && h.pieces.some((k) => inPiece(k, x, z))));
  const r = v.polygon, cx = r.reduce((s, p) => s + p[0], 0) / r.length, cz = r.reduce((s, p) => s + p[1], 0) / r.length;
  if (!one(cx, cz) && !r.some(([x, z]) => one(x, z))) return foot;
  return (x, z) => inPolygon(m.b.polygon, x, z) && (one(x, z) || (one(x - CRACK, z) && one(x + CRACK, z)) || (one(x, z - CRACK) && one(x, z + CRACK)));
}

export const hasWallCut = (cuts: readonly InsetCut[]) => cuts.some((c) => c instanceof WallCut);

export function openBuilding(s: Soup, cuts: readonly InsetCut[], m: Model, host: Host): Soup {
  const ways = cuts.flatMap((c) => (c instanceof WallCut && c.building === m.id ? (wayOf(c) ?? []) : []));
  const rest = openSoup(s, cuts.filter((c) => !(c instanceof WallCut)), host);
  if (!ways.length) return rest;
  const walls: Soup[] = [cutSoup(rest, ways)];
  for (const c of ways) {
    const around = c.volumes.map((v) => walledAround(m, v, host.inside));
    if (c.volumes.length === 1 || around.every((w) => w === host.inside)) { walls.push(lining(c, around[0], host.top, host.bottom)); continue; }
    c.volumes.forEach((v, i) => {
      const part = new InsetCut(c.id, { building: c.building, host: null, volumes: [v] }, [0, 0, 0], [], true), y = Math.min((v.bottom + v.top) / 2, v.bottom + CHEST);
      walls.push(lining(part, (x, z) => around[i](x, z) && !c.has(x, y, z), host.top, host.bottom));
    });
  }
  return joinSoups(walls);
}
