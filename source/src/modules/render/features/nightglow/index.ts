import type * as THREE from 'three/webgpu';
import { defineFeature } from '../../features.ts';
import type { N } from '../../tsl.ts';
import { clearShare, haloRadius, haloStrength, octaveGain } from './model.ts';

export default defineFeature({
  name: 'nightglow',
  order: 85,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    if (!h.preset.bloom) return null;
    let shown = 0, held = 0;
    const kept: number[] = [];

    return {
      preRender() {
        const s = h.state, share = clearShare(h.env.sunDirection.y, s.weather);

        const glow = share * (1 - (s.adapted ?? (s.indoors ? 1 : 0)));
        const tints: THREE.Vector3[] | undefined = h.post.bloom?.bloomTintColors;
        if (tints && glow !== shown) {
          shown = glow;
          for (let i = 0; i < tints.length; i++) tints[i].setScalar(octaveGain(i, glow));
        }

        const halos: N = h.shared.halos;
        if (share <= 0 || !halos) return;
        const pos: THREE.Vector4[] = halos.P.array, col: THREE.Vector4[] = halos.C.array;
        const n = Math.min(halos.count.value, col.length), k = haloStrength(share);
        for (let i = 0; i < n; i++) {
          const p = pos[i], c = col[i], o = i * 4;
          kept[o] = p.w; kept[o + 1] = c.x; kept[o + 2] = c.y; kept[o + 3] = c.z;
          p.w = haloRadius(p.w, share, Math.hypot(p.x, p.y, p.z));
          c.x *= k; c.y *= k; c.z *= k;
        }
        held = n;
      },
      postRender() {
        if (!held) return;
        const halos: N = h.shared.halos, pos: THREE.Vector4[] = halos.P.array, col: THREE.Vector4[] = halos.C.array;
        for (let i = 0; i < held; i++) {
          const c = col[i], o = i * 4;
          pos[i].w = kept[o]; c.x = kept[o + 1]; c.y = kept[o + 2]; c.z = kept[o + 3];
        }
        held = 0;
      },
    };
  },
});
