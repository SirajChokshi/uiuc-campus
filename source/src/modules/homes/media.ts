import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Sky } from './int-homes/tv/program.ts';
import { Broadcast } from './int-homes/tv/screen.ts';

export const CHANNELS = ['Illini Basketball', 'Campus Weather', 'Nature Hour', 'Late Night News'];

export class TV {
  mesh: THREE.Mesh;
  channel = -1;
  private t: THREE.CanvasTexture;
  private off: THREE.MeshBasicNodeMaterial;
  private on: Broadcast | null = null;
  constructor(w: number, h: number) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 36;
    const g = c.getContext('2d')!, gr = g.createLinearGradient(0, 0, 64, 36);
    gr.addColorStop(0, '#15171b'); gr.addColorStop(0.5, '#0a0b0d'); gr.addColorStop(1, '#121418');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 36);
    this.t = new THREE.CanvasTexture(c); this.t.colorSpace = THREE.SRGBColorSpace;
    this.off = new THREE.MeshBasicNodeMaterial({ map: this.t });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(Math.PI), this.off);
    this.mesh.name = 'tv-screen';
  }
  set(ch: number) {
    this.channel = ch;
    if (ch >= 0) (this.on ??= new Broadcast()).tune(ch);
    this.mesh.material = ch >= 0 ? this.on!.material : this.off;
  }
  update(dt: number, time: number, sky?: Sky) { if (this.on && this.channel >= 0) this.on.update(dt, time, sky); }
  dispose() { this.mesh.geometry.dispose(); this.off.dispose(); this.on?.dispose(); this.t.dispose(); }
}

export function parts(mat: THREE.Material, boxes: [number, number, number, number, number, number, THREE.ColorRepresentation, number?][]) {
  const gs = boxes.map(([w, h, d, x, y, z, c, yaw = 0]) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).rotateY(yaw), col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  });
  const g = mergeGeometries(gs); gs.forEach((q) => q.dispose());
  return new THREE.Mesh(g, mat);
}
