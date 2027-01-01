
import * as THREE from 'three/webgpu';
import { drawnLater } from '../../../../core/later-passes.ts';
import { vec3, vec4, type N } from '../../tsl.ts';

export interface ContactLayer {
  readonly k: number;
  add(name: string, geometry: THREE.BufferGeometry, vertex: N, kept: N, live: () => boolean): (on: boolean) => void;
}

function keepMaterial(name: string, kept: N, vertex: N): THREE.NodeMaterial {
  const m = new THREE.NodeMaterial();
  m.name = name; m.depthTest = m.depthWrite = false; m.transparent = true; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  m.blending = THREE.CustomBlending; m.blendEquation = m.blendEquationAlpha = THREE.AddEquation;
  m.blendSrc = m.blendSrcAlpha = THREE.ZeroFactor; m.blendDst = THREE.SrcColorFactor; m.blendDstAlpha = THREE.OneFactor;
  m.vertexNode = vertex; m.fragmentNode = kept;
  return m;
}

export function contactLayer(shaded: N, scene: N, k: number): ContactLayer {
  const riders: { mesh: THREE.Mesh; live: () => boolean }[] = [];
  const draw = shaded.updateBefore, quad = shaded._quadMesh, fill = quad.render;
  let on = false;
  quad.render = function (r: THREE.WebGPURenderer) {
    if (!on) return fill.call(this, r);
    for (const x of riders) x.mesh.visible = x.live();
    fill.call(this, r);
  };
  shaded.updateBefore = function (f: N) {
    on = riders.length > 0;
    if (on) f.updateBeforeNode(scene);
    return draw.call(this, f);
  };
  return {
    k,
    add(name, geometry, vertex, kept, live) {
      const mesh = new THREE.Mesh(geometry, keepMaterial(name, vec4(vec3(kept), 1), vertex)), x = { mesh, live };
      mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = 1;
      drawnLater([shaded.renderTarget, mesh]);
      return (show) => {
        const i = riders.indexOf(x);
        if (show && i < 0) { riders.push(x); quad.add(mesh); }
        if (!show && i >= 0) { riders.splice(i, 1); quad.remove(mesh); }
      };
    },
  };
}
