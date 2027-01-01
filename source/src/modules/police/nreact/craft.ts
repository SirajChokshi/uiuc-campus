import * as THREE from 'three/webgpu';
import type { P3, Pilot } from '../air/flight.ts';
import { strobe, type Glows } from '../visuals.ts';
import { airframe, blades, blur, HUB, LAMP, TAIL, tailBlades } from './airframe.ts';
import { Searchlight, type Lit } from './searchlight.ts';

const at = new THREE.Vector3();

export class Craft {
  readonly hull = new THREE.Group();
  readonly light = new Searchlight();
  world?: Lit;
  private rotor: THREE.Mesh;
  private disc: THREE.Mesh;
  private tail: THREE.Mesh;
  private lamp = new THREE.Vector3();
  private t = 0;

  constructor(into: THREE.Object3D) {
    const paint = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.15 });
    const body = new THREE.Mesh(airframe(), paint);
    body.castShadow = true;
    const smear = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6, transparent: true, opacity: 0.35, depthWrite: false });
    this.rotor = new THREE.Mesh(blades(), smear); this.rotor.position.set(...HUB);
    this.disc = blur(5.4); this.disc.position.set(...HUB);
    this.tail = new THREE.Mesh(tailBlades(), smear); this.tail.position.set(...TAIL);
    const fan = blur(0.9); fan.rotation.z = Math.PI / 2; fan.position.set(...TAIL);
    this.hull.add(body, this.rotor, this.disc, this.tail, fan);
    this.hull.rotation.order = 'YXZ';
    into.add(this.hull, this.light.group);
  }

  private point(x: number, y: number, z: number, o = at) { return o.set(x, y, z).applyEuler(this.hull.rotation).add(this.hull.position); }

  update(dt: number, f: Pilot, night: number) {
    this.t += dt;
    this.hull.position.set(f.pos.x, f.pos.y + Math.sin(this.t * 1.3) * 0.12, f.pos.z);
    this.hull.rotation.set(f.pitch, f.yaw, f.roll, 'YXZ');
    this.rotor.rotation.y += dt * 23; this.disc.rotation.y += dt * 9; this.tail.rotation.x += dt * 31;
    const lit = !f.leaving && (f.mode !== 'approach' || Math.hypot(f.pos.x - f.spot.x, f.pos.z - f.spot.z) < 170);
    this.light.update(dt, lit, this.point(LAMP[0], LAMP[1] - 0.2, LAMP[2], this.lamp), f.spot, night, this.world);
  }

  draw(g: Glows, cam: THREE.Camera, t: number, night: number) {
    const halo = (p: P3, s: number, r: number, gg: number, b: number, k: number) => g.addHalo(cam, p.x, p.y, p.z, s, r, gg, b, k);
    if (this.light.on > 0) {
      const L = this.lamp, E = this.light.end, c = cam.position;
      const ax = E.x - L.x, ay = E.y - L.y, az = E.z - L.z, bx = c.x - L.x, by = c.y - L.y, bz = c.z - L.z;
      const face = Math.max(0, (ax * bx + ay * by + az * bz) / ((Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz)) || 1)) ** 8;
      halo(L, 1.2 + face * 1.8, 0.95, 0.97, 1, this.light.on * (0.25 + 0.35 * face));
    }
    const nav = 0.5 + night * 0.5;
    halo(this.point(-1.4, 1.0, 5.5), 1.6, 1, 0.08, 0.05, nav);
    halo(this.point(1.4, 1.0, 5.5), 1.6, 0.1, 1, 0.3, nav);
    const ph = t % 1.2;
    if (ph < 0.06 || (ph > 0.16 && ph < 0.22)) halo(this.point(0, 2.1, 7.4), 2.6, 1, 1, 1, 1);
    if (ph > 0.6 && ph < 0.75) halo(this.point(0, 1.5, 1.3), 1.8, 1, 0.1, 0.05, 1);
    halo(this.point(-0.6, -1.05, 0.3), 1.8, 1, 0.08, 0.06, strobe(t, 0));
    halo(this.point(0.6, -1.05, 0.3), 1.8, 0.1, 0.3, 1, strobe(t, 1));
  }
}
