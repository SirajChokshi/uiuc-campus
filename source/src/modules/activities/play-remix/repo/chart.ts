import { Roads } from '../../packs/jobs/roads.ts';
import type { Routes } from '../../play-popin/pursuit/contract.ts';
import { routesOf } from '../../play-popin/pursuit/drive/routes.ts';
import type { Sites } from '../../sites.ts';

const charts = new WeakMap<Sites, Routes>();
export const chartOf = (s: Sites): Routes => { let c = charts.get(s); if (!c) charts.set(s, (c = routesOf(new Roads(s)))); return c; };
