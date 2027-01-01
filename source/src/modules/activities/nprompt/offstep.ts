import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Sites } from '../sites.ts';

export const onDoorstep = (s: Sites, p: XZ, r = 5) => s.geo.buildingsNear(p[0], p[1], r + 10).some((b) => s.entrances(b).some((e) => dist(e.at, p) < r));
