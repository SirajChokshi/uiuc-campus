import type * as THREE from 'three/webgpu';

type Batched = { maxSpotLights?: number };

export class IdleLight {
  private light: THREE.Light;
  private batched: boolean;
  private on = true;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, light: THREE.Light) {
    this.light = light;
    const node = renderer.lighting?.getNode(scene) as Batched | undefined;
    this.batched = typeof node?.maxSpotLights === 'number';
    this.sync();
  }

  get enabled() { return this.on; }
  set enabled(v: boolean) { this.on = v; this.sync(); }

  sync() { this.light.visible = !(this.batched && this.on) || this.light.intensity > 0; }
}
