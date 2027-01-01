import type { Host } from '../../features.ts';
import { T, Fn, vec3, vec4, mix, max, normalize, u3, type N } from '../../tsl.ts';

export interface Field {
  read(p: N, n: N, irr: N, leaf: N): { light: N; hide: N };
  dim: N;
  taken(b: N): boolean;
}

function crownNormal(b: N): N | null {
  const P = b.object?.userData?.placements, g = b.geometry?.attributes;
  if (!P?.bounded || !g?.normal || g[P.at]?.itemSize !== 4 || g[P.scale]?.itemSize !== 4) return null;
  const yaw = T.attribute(P.at, 'vec4').w, c = T.cos(yaw), s = T.sin(yaw);
  const n = T.normalGeometry.div(max(T.attribute(P.scale, 'vec4').xyz, vec3(0.001)));
  return normalize(vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s))));
}

export function crownLight(h: Host) {
  let F: Field | undefined;
  const sky = u3(), land = u3(), mine = new WeakSet<object>();

  return {
    lend() {
      F = h.shared.lcache ? undefined : h.shared.giField ?? undefined;
      if (F) F.taken = (b) => mine.has(b.context.lightingModel);
    },
    follow() {
      const k = Math.PI * h.ctx.scene.environmentIntensity, s = h.state.skyLight;
      sky.value.set(s[0] * k, s[1] * k, s[2] * k);
      land.value.copy(h.sky.u.ground.value).multiplyScalar(k);
    },
    take(b: N) {
      const n0 = F && crownNormal(b);
      if (F && n0) {
        mine.add(b.context.lightingModel);
        b.context.envCrown = solve(F, vec3(n0), b.material.leaf, sky, land);
      }
    },
    apply(b: N) {
      const c = b.context, q = c.envCrown;
      if (!q) return;
      c.irradiance.assign(max(c.irradiance.mul(q.w).add(q.xyz), 0));
      c.radiance.mulAssign(hiddenIn(F!, q.w).mul(0.6).oneMinus());
    },
  };
}

function solve(F: Field, n0: N, leaf: N, sky: N, land: N): N {
  return T.varying(Fn(() => {
    const p = vec3(T.positionWorld).toVar(), n = vec3(n0).toVar();

    const irr = mix(land, sky, n.y.mul(0.5).add(0.5)).toVar();
    const { light, hide } = F.read(p, n, irr, leaf), gain = F.dim.g.mul(hide).add(1).toVar();
    return vec4(light.sub(irr.mul(gain)), gain);
  })());
}

const hiddenIn = (F: Field, gain: N): N => gain.sub(1).div(F.dim.g);
