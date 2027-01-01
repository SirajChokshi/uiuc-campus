import type { Host } from '../../features.ts';
import { T, If, float, vec4, max, saturate, type N } from '../../tsl.ts';

export type SunVis = (o: N, d: N) => (t: N, z: N) => N;

const group = (v: N): N => T.uniform(v).setGroup(T.renderGroup);

function cascadeMap(h: Host, cs: N): N {
  const node = cs?.shadowNode;
  if (!node || !Array.isArray(cs.mats) || !Array.isArray(cs.data) || !Array.isArray(cs.splits) || !cs.splits.length) return null;
  if (!node.shadowMap) {
    if (typeof node._setupCascades !== 'function' || typeof node.setupShadow !== 'function' || !('_node' in node)) return null;
    const { renderer, camera } = h.ctx;
    node._node = node.setupShadow({ renderer, camera, observer: {} });
    node._currentShadowType = renderer.shadowMap.type;
    node._currentTransmitted = renderer.shadowMap.transmitted;
    node._currentFilterNode = cs.filterNode ?? null;
  }
  const map = node.shadowMap?.depthTexture;
  return map?.isArrayTexture && map.compareFunction != null ? map : null;
}

export function sunVisibility(h: Host, range: number): SunVis | null {
  const shared = h.shared.sunVis;
  if (typeof shared === 'function') {
    return (o, d) => (t) => shared(o.add(d.mul(t)));
  }

  const cs = h.sun.cascades as N;
  let map: N = null;
  try { map = cascadeMap(h, cs); } catch (e) { console.warn('volumetric: cascade shadows unavailable', e); }
  if (!map) return null;

  const all: N[] = cs.splits.map((_: number, i: number) => ({ i, m: group(cs.mats[i]), c: group(cs.data[i]) }));
  const used = all.filter((s) => s.i === 0 || cs.splits[s.i - 1] < range * 1.2);
  const set = used.includes(all[all.length - 1]) ? used : [...used, all[all.length - 1]];
  const bias = (h.ctx.renderer as N).reversedDepthBuffer ? 0.0002 : -0.0002;

  return (o, d) => {
    const rays = set.map((s) => ({ ...s, o: s.m.mul(vec4(o, 1)).xyz.toVar(), d: s.m.mul(vec4(d, 0)).xyz.toVar() }));
    return (t, z) => {
      const q = vec4(0, 0, 0, -1).toVar(), layer = T.int(rays[rays.length - 1].i).toVar();
      let chain: N = null;
      for (const r of rays) {
        const hit = z.greaterThanEqual(r.c.x).and(z.lessThan(r.c.y));
        const body = () => {
          const p = r.o.add(r.d.mul(t));
          q.assign(vec4(p.x, p.y.oneMinus(), p.z, 1));
          layer.assign(T.int(r.i));
        };
        chain = chain ? chain.ElseIf(hit, body) : If(hit, body);
      }
      const vis = float(1).toVar();
      If(q.w.greaterThan(0), () => { vis.assign(T.texture(map, q.xy).depth(layer).compare(q.z.add(bias))); });
      return vis;
    };
  };
}
