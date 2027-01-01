import * as THREE from 'three/webgpu';
import type { CharacterShade } from '../../api.ts';
import { defineFeature } from '../../features.ts';
import { T, vec4, type N } from '../../tsl.ts';
import { dress, prepareBody, type Dressed, type Waiting } from './away.ts';
import { bodyGraph } from './body.ts';
import { hairGraph } from './hair.ts';
import { Made, fill, wore, type Graph, type Setup } from './shared.ts';
import { Survey } from './survey.ts';

export default defineFeature({
  name: 'charshade',
  order: 36,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const set: Setup = { rich: h.quality !== 'medium', sunVis: null };
    const dressed = new WeakMap<THREE.BufferGeometry, Dressed>(), graphs = new Map<string, Graph>(), done = new WeakMap<object, Record<string, N>>();
    let batch: Waiting[] = [], head = new THREE.Vector3(), playing = false;

    const flush = async () => {
      const list = batch;
      batch = [];
      if (!list.length) return;
      try { await prepareBody(list, head, !playing || h.capture); } catch (err) {
        console.warn('charshade: cannot prepare a body', err);
        for (const { geo } of list) { dressed.delete(geo); geo.deleteAttribute('csA'); geo.deleteAttribute('csB'); }
      }
    };

    const made = (geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial, d: Dressed): CharacterShade => {
      const own = !!(src.vertexColors && geo.attributes.color), hero = set.rich && !d.hair && !!geo.userData.hero, key = `cs-${d.hair ? 'hair' : d.eyes ? 'face' : 'body'}${+own}${hero ? 'h' : ''}`;
      let g = graphs.get(key);
      if (!g) {
        const tex = wore('csMap', 'texture'), tint = (t: N): N => { const x = t.mul(wore('csTint')); return own ? vec4(x.rgb.mul(T.attribute('color', 'vec3')), x.a) : x; };
        graphs.set(key, (g = d.hair ? hairGraph(tex, set, tint) : bodyGraph(tex, set, d.eyes, tint, hero)));
      }
      const G = g, m = new Made();
      m.graph = G;
      fill(m, src, geo);
      return { mat: m, key, base: G.base, carry: G.carry, finish(c: N) {
        let nodes = done.get(c);
        if (!nodes) done.set(c, (nodes = G.finish(c)));
        Object.assign(m, nodes);
        m.vertexColors = false; m.opacity = 1;
        m.map = m.normalMap = m.roughnessMap = m.metalnessMap = m.aoMap = null;
        m.userData.receiver = d.hair ? 'locks' : 'face';
        if (d.eyes) {
          m.csEyeL = new THREE.Vector4(); m.csEyeR = new THREE.Vector4();
          m.csEyeL.fromArray(d.fit); m.csEyeR.fromArray(d.fit, 4);
        }
        if (d.hair) {
          m.csHair = new THREE.Vector4((src.map!.image as { width?: number } | null)?.width ?? 1024, Math.min(src.alphaTest || 0.4, 0.4), 0, 0);
          m.alphaTest = 0.5; m.shadowSide = THREE.DoubleSide;
        }
      } };
    };

    h.env.characterShading = {
      dress(geo, src, mat, at, micro) {
        set.micro = micro;
        const r = dress(geo, src, mat);
        if (!r) return;
        dressed.set(geo, r.d);
        head = at; batch.push(r);
      },
      close: flush,
      shade(geo, src) {
        const d = dressed.get(geo);
        if (!d) return null;
        if (set.rich && typeof h.shared.sunVis === 'function') set.sunVis = h.shared.sunVis;
        return made(geo, src, d);
      },
    };

    const survey = new Survey(h);
    return {
      preRender(f) { playing = true; survey.update(f.dt, f.snap); },
    };
  },
});
