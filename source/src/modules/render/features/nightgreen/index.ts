import { defineFeature } from '../../features.ts';
import { T, If, float, vec3, mix, max, min, smoothstep, saturate, uf, type N } from '../../tsl.ts';
import { GREEN, MOST, muteAt } from './mute.ts';

const isGround = (b: N) => (b.material.name === 'world.ground' || b.material.name === 'world.far') && !!b.geometry?.attributes.wcol;
const isTurf = (b: N) => b.material.userData?.grass === true || b.material.name === 'grass' || String(b.object?.name ?? '').startsWith('nature:grass');

export default defineFeature({
  name: 'nightgreen',
  order: 60,
  on: ['medium', 'high', 'ultra'],
  create() {
    const mute = uf(0);
    return {
      solve(s) { mute.value = muteAt(s.night); },
      lit(b) {
        const m = b.material;
        if (m.transparent) return;
        const leaf = m.leaf?.isNode ? m.leaf : null;
        if (!leaf && !isTurf(b) && !isGround(b)) return;
        const R = b.context.reflectedLight;
        If(mute.greaterThan(0), () => {
          const c = max(vec3(T.diffuseColor.rgb), 0).toVar(), inv = max(c.g, 0.01).reciprocal();
          let k: N = smoothstep(GREEN.red[0], GREEN.red[1], c.g.sub(c.r).mul(inv)).mul(smoothstep(GREEN.blue[0], GREEN.blue[1], c.g.sub(c.b).mul(inv))).mul(mute);
          if (leaf) k = k.mul(saturate(float(leaf)));
          k = k.mul(b.context.envInside.oneMinus());
          const gain = min(mix(c, vec3(T.luminance(c)), k).div(max(c, 1e-3)), MOST).toVar();
          R.directDiffuse.mulAssign(gain);
          R.indirectDiffuse.mulAssign(gain);
        });
      },
    };
  },
});
