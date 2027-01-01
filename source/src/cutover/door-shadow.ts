import * as THREE from 'three/webgpu';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Any } from './api.ts';


export interface ShadowView extends IndoorView {
  camera: THREE.Camera;
  override: THREE.Material;
}

export class Shadows {
  view: ShadowView | null = null;
  private r: Any;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private cs: Any;
  private lighting: Any;
  private tried = false;

  constructor(r: Any, scene: THREE.Scene, camera: THREE.Camera, rig: Any) {
    this.r = r; this.scene = scene; this.camera = camera; this.cs = rig.sun?.cascades; this.lighting = rig.lighting;
    if (!this.cs?.shadowNode || typeof r._getPrecompilationState !== 'function') { this.tried = true; return; }
    const list = r._renderObjects, self = this;
    r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (s === scene && pass === null && items.length && cam === self.cs.cams[0] && s.overrideMaterial?.isShadowPassMaterial && r._precompilationState == null && r.lighting === self.lighting) self.note(cam, lights, items[0].clippingContext);
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  private note(camera: Any, lights: Any, clip: Any) {
    const r = this.r, was = this.view;
    if (was && was.state.renderContext === r._currentRenderContext && was.lights === lights && was.override === this.scene.overrideMaterial) return;
    this.view = { state: r._getPrecompilationState(), lights, lamps: lights.getLights().slice(), clip: clip ?? r._currentRenderContext.clippingContext ?? null, camera, override: this.scene.overrideMaterial! };
  }

  learn() {
    if (this.view || this.tried) return;
    this.tried = true;
    const r = this.r, cs = this.cs, node = cs.shadowNode, scene = this.scene, pipe = r.drawingPipeline, be = r.backend;
    const map = node.shadowMap ?? cs.soft?.map?.shadowMap;
    if (!map || typeof node.updateShadow !== 'function' || typeof pipe?.project !== 'function') return;
    const g = new THREE.BoxGeometry(4, 4, 4), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
    m.castShadow = true; m.frustumCulled = false; m.position.copy(this.camera.position); m.updateMatrixWorld();
    const had = { map: node.shadowMap, render: node.renderShadow, own: Object.hasOwn(node, 'renderShadow') };
    const keep = { project: pipe.project, begin: be.beginRender, finish: be.finishRender, draw: be.draw, before: scene.onBeforeRender, after: scene.onAfterRender, list: r._renderObjects };
    const ownB = Object.hasOwn(be, 'beginRender'), ownF = Object.hasOwn(be, 'finishRender'), ownD = Object.hasOwn(be, 'draw');
    const self = this;
    try {
      node.shadowMap = map;
      node.renderShadow = function () {
        const cam = cs.cams[0];
        cam.position.copy(self.camera.position); cam.updateMatrixWorld();
        this.pass = 0;
        r.setRenderTarget(map, 0);
        r.render(scene, cam);
      };
      pipe.project = function (o: Any, cam: Any, order: Any, L: Any, clip: Any) {
        if (o !== scene) return keep.project.call(this, o, cam, order, L, clip);
        for (const c of scene.children) if ((c as Any).isLight) keep.project.call(this, c, cam, order, L, clip);
        keep.project.call(this, m, cam, order, L, clip);
      };
      be.beginRender = be.finishRender = be.draw = () => {};
      scene.onBeforeRender = scene.onAfterRender = () => {};
      r._renderObjects = (items: Any[], cam: Any, s: Any, lights: Any) => { if (s === scene && items.length) self.note(cam, lights, items[0].clippingContext); };
      node.updateShadow({ renderer: r, scene, camera: this.camera });
    } catch (e) { console.warn('[door] could not learn the shadow pass', e); } finally {
      pipe.project = keep.project; r._renderObjects = keep.list;
      scene.onBeforeRender = keep.before; scene.onAfterRender = keep.after;
      if (ownB) be.beginRender = keep.begin; else delete be.beginRender;
      if (ownF) be.finishRender = keep.finish; else delete be.finishRender;
      if (ownD) be.draw = keep.draw; else delete be.draw;
      node.shadowMap = had.map;
      if (had.own) node.renderShadow = had.render; else delete node.renderShadow;
      cs.dirty = true;
      g.dispose(); (m.material as THREE.Material).dispose();
    }
  }
}
