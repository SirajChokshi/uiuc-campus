import * as THREE from 'three/webgpu';
import { Pilot, type Sky } from './air/flight.ts';
import { Craft } from './nreact/craft.ts';

export class Chopper {
  readonly object = new THREE.Group();
  readonly pos = new THREE.Vector3();
  readonly spot = new THREE.Vector3();
  readonly pilot: Pilot;
  readonly craft = new Craft(this.object);

  constructor(x: number, y: number, z: number, tx: number, tz: number, rng?: () => number) {
    this.pilot = new Pilot(x, y, z, tx, tz, rng);
    this.pos.set(x, y, z);
    this.spot.set(tx, y - 60, tz);
    this.craft.hull.position.copy(this.pos);
  }

  get heading() { return this.pilot.yaw; }
  get sees() { return this.pilot.sees; }
  get gone() { return this.pilot.gone; }
  get leaving() { return this.pilot.leaving; }
  set leaving(on: boolean) { this.pilot.leaving = on; }

  update(dt: number, sky: Sky, night: number) {
    const f = this.pilot;
    f.update(dt, sky);
    this.pos.set(f.pos.x, f.pos.y, f.pos.z);
    this.spot.set(f.spot.x, f.spot.y, f.spot.z);
    this.craft.update(dt, f, night);
  }

  dispose() {
    this.object.removeFromParent();
    this.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); const k = m.material as THREE.MeshBasicNodeMaterial; k.map?.dispose(); k.dispose(); } });
  }
}
