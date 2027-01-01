import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Rng, Roads, Stop } from '../packs/jobs/roads.ts';

export const LEAD = 420;
export const REACH = 800;
const ALONG = 480;

type Drive = (a: XZ, b: XZ) => number;

export function nearbyCare(roads: Roads, from: Stop, care: Stop | null, cap: number, kinds: RegExp, rng: Rng, drive: Drive): { care: Stop | null; first: Stop | null } {
  if (!care) return { care, first: null };
  const a = from.center, b = care.center, far = drive(a, b);
  if (far <= ALONG) return { care, first: null };
  if (far > REACH) return { care: null, first: null };
  let pts: XZ[] = [];
  try { pts = roads.router?.(a, b) ?? []; } catch { pts = []; }
  if (pts.length < 2) pts = roads.sites.graph('legal').route(a, b)?.points.map((q) => q.at) ?? [a, b];
  const want = Math.max(200, Math.min(300, far - cap + 120));
  let mid: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], run = 0;
  for (let i = 1; i < pts.length; i++) if ((run += dist(pts[i - 1], pts[i])) >= want) { mid = pts[i]; break; }
  let probes = 24;
  const first = roads.find(mid, 0, 160, rng, { avoid: [from.lane, care.lane], kinds, rough: true, accept: (s) => {
    if (probes <= 0 || dist(a, s.center) < 110 || dist(b, s.center) < 100) return false;
    probes--;
    const lead = drive(a, s.center);
    if (lead < 130 || lead > LEAD) return false;
    const back = drive(s.center, b);
    return back <= cap + 60 && lead + back <= far + 180;
  } });
  return first ? { care, first } : { care: null, first: null };
}
