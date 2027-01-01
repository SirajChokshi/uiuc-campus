import type { AssetEntry } from '../../core/assets.ts';
import type { NatureService, PlantSpot } from '../nature/api.ts';
import type { EstateSpec } from './estate.ts';
import { toWorld2, type Frame2 } from './fit.ts';
import { obj } from './meta.ts';

type Rect = [number, number, number, number];
interface Model { entry: AssetEntry; spec: Pick<EstateSpec, 'origin' | 'yaw' | 'spawn'>; b: { id: string } }

const KNOWN: Record<string, { home: Rect; paved: Rect[] }> = {
  'osm:relation/12324536': { home: [-14.5, -17.6, -2, -7.1], paved: [[-2.5, 13.8, 2.5, 17], [-6.5, 15.7, 6.5, 17], [-3, 17, 3, 20], [-6.9, 17, 6.9, 19.6]] },
};

const isRect = (r: unknown): r is Rect => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[2] > r[0] && r[3] > r[1];

function pavingOf({ entry, spec, b }: Model): PlantSpot[] {
  const asked = obj(entry.extra).pavedGround, known = KNOWN[b.id], [u, , v] = spec.spawn.p;
  const list = Array.isArray(asked) ? asked.filter(isRect)
    : known && u >= known.home[0] && u <= known.home[2] && v >= known.home[1] && v <= known.home[3] ? known.paved : [];
  const o: Frame2 = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 };
  return list.map(([x0, z0, x1, z1]) => {
    const [cx, cz] = toWorld2(o, (x0 + x1) / 2, (z0 + z1) / 2);
    return { x: cx, z: cz, yaw: spec.yaw, sx: x1 - x0, sy: 0, sz: z1 - z0 };
  });
}

const NONE: readonly PlantSpot[] = [];
export function keepLawnOffPaving(nature: Pick<NatureService, 'keepLawnOff'> | undefined, models: readonly Model[]) {
  const spots = models.flatMap(pavingOf).map((s) => ({ s, r: Math.hypot(s.sx, s.sz) / 2 }));
  if (!spots.length) return;
  nature?.keepLawnOff?.((x, z, r) => {
    let near: PlantSpot[] | undefined;
    for (const q of spots) if (Math.abs(q.s.x - x) <= r + q.r && Math.abs(q.s.z - z) <= r + q.r) (near ??= []).push(q.s);
    return near ?? NONE;
  }, 'homes');
}
