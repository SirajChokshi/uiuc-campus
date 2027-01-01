import * as THREE from 'three/webgpu';
import { shadowDepthType } from '../../budget/shmem/depth16.ts';
import { defineFeature } from '../../features.ts';
import type { N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { crispAt } from './crisp.ts';
import { DistantCasters } from './distant.ts';
import { SoftFilter, type FilterSpec } from './filter.ts';
import { LongReach, tallest } from './long-reach.ts';

const DISC = 0.00465;
const AUREOLE = 1.4;

interface Layout { splits: number[]; every: number[]; slack: number[]; cull: number[]; reach: number[]; filter: FilterSpec;
  trees: number }


const LAYOUTS: Record<string, Layout> = {
  high: { splits: [12, 50, 220, 1100], every: [1, 2, 6, 16], slack: [0, 0.05, 0.06, 0.1], cull: [0, 0.45, 2.5, 8], reach: [220, 260, 320, 600], filter: { soft: 2, search: 7, taps: 12, gate: 5 }, trees: 290 },
  ultra: { splits: [10, 36, 120, 380, 1600], every: [1, 2, 4, 8, 16], slack: [0, 0.05, 0.06, 0.06, 0.1], cull: [0, 0.35, 1.5, 3.5, 10], reach: [220, 240, 300, 400, 700], filter: { soft: 3, search: 9, taps: 16, gate: 6 }, trees: 560 },
};

export default defineFeature({
  name: 'shadows',
  order: 35,
  create(h) {
    const cs = h.sun.cascades, L = LAYOUTS[h.quality];
    if (!cs || !L) return null;
    const r = h.ctx.renderer as N, size = cs.mapSize.x, n = L.splits.length;
    const depthTexture = new (THREE.DepthTexture as N)(size, size, shadowDepthType(r), undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter, undefined, undefined, n);
    depthTexture.name = 'Sun Shadow / Depth';
    depthTexture.compareFunction = r.reversedDepthBuffer ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    depthTexture.isArrayTexture = true;
    const shadowMap = new (THREE.RenderTarget as N)(size, size, { count: 0, depth: n, useArrayDepthTexture: true });
    shadowMap.depthTexture = depthTexture;
    cs.camera.coordinateSystem = r.coordinateSystem;
    (cs.camera as N)._reversedDepth = r.reversedDepthBuffer;
    r.initRenderTarget?.(shadowMap);

    const F = new SoftFilter(r, depthTexture, size, n, L.filter, cs.strength);
    const far = new DistantCasters(h.ctx, L.trees, L.splits[n - 1] + 100);
    const long = new LongReach(L.reach, tallest(h.ctx.data?.buildings));
    cs.refine({ ...L, reach: long.reach, fade: 0.2, pad: (2 * F.reach + 4) / size, rows: F, build: (b, needed) => F.build(b, needed), map: { shadowMap, depthTexture },
      around: (i, draw) => {
        if (i < n - 1) return draw();
        far.follow(h.ctx.camera.position.x, h.ctx.camera.position.z);
        far.around(draw);
      } });
    h.shared.sunVis = (p: N) => F.vis(p);

    return {
      start() { far.start(); },
      solve(s) {
        if (long.follow(h.env.sunDirection.y, s.keyDir.y, !s.indoors || s.shell)) cs.dirty = true;
        const w = s.weather;
        const veil = Math.max(smooth(1, 0.1, w.sun), s.deck * 0.8, smooth(0.002, 0.02, w.fog) * 0.8);
        const low = 1 + 0.25 * smooth(0.3, 0.12, s.keyDir.y);
        F.params.x = DISC * AUREOLE * low * (1 + 12 * veil);
        F.params.z = crispAt(h.env.sunDirection.y, s.indoors);
      },
      preRender(f) {
        const cam = h.ctx.camera;
        F.params.y = 2 / (cam.projectionMatrix.elements[5] * f.height);
      },
    };
  },
});
