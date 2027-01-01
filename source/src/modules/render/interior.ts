import * as THREE from 'three/webgpu';
import type { Polygon } from '../../core/data.ts';
import { boundsOf, inPolygon } from '../../core/geo.ts';
import type { EnvDaylight } from './api.ts';
import { luminance, type RGB } from './atmosphere.ts';
import { T, float, vec3, mix, smoothstep, texture, uf, u2, u3, type N } from './tsl.ts';
import { smooth, type WeatherParams } from './weather.ts';

const SIZE = 256, PAD = 2;

export interface Lit { polygon: Polygon; area: number; windows: { at: [number, number]; yaw: number; width: number }[] }

export function generatedFloor(scene: THREE.Object3D): THREE.Group | null {
  for (const o of scene.children) {
    const t = o.userData?.light as THREE.DataTexture | undefined;
    if (o.name.startsWith('interior:') && t?.isDataTexture && t.image?.data) return o as THREE.Group;
  }
  return null;
}

export function isShell(scene: THREE.Object3D, floor: { rooms: unknown[]; group?: THREE.Object3D } | null | undefined) {
  if (!floor) return false;
  const said = floor.group?.userData?.shell;
  return typeof said === 'boolean' ? said : floor.rooms.length === 0;
}

export class Daylight implements EnvDaylight {
  level = 1;
  readonly color = new THREE.Color(1, 1, 1);
  readonly uniform = u3(1, 1, 1);

  update(y: number, p: WeatherParams) {
    const high = smooth(-0.14, 0.3, y) * (0.85 + 0.15 * smooth(0.25, 0.6, y));
    const cloud = smooth(0.4, 1, p.cover), shut = 1 - p.sun;
    const level = (this.level = high * (1 - 0.05 * cloud - 0.47 * p.gloom) * (1 - 0.12 * smooth(0.004, 0.022, p.fog)));
    const warm = smooth(0.45, 0.08, y) * smooth(-0.08, 0.06, y) * (1 - shut * 0.85);
    const cool = Math.max(smooth(0.08, -0.08, y), cloud * 0.5);
    const c: RGB = [1 + 0.14 * warm - 0.08 * cool, 1 - 0.01 * cool, 1 - 0.16 * warm + 0.1 * cool];
    const k = level / luminance(c);
    this.uniform.value.set(c[0] * k, c[1] * k, c[2] * k);
    this.color.setRGB(c[0] * k, c[1] * k, c[2] * k);
  }
}

export class InteriorVolume {
  readonly on = uf(0);
  private everywhere = uf(0);
  private origin = u2();
  private invSize = u2(1, 1);
  private span = u2();
  readonly ambient = u3(0.5, 0.47, 0.43);
  readonly day = u3();
  readonly dayDir = u2(0, 1);
  readonly storey = u2(0, 3.2);
  readonly sunLeak = uf(0);
  model: { takes(m: N, model: object): boolean; light(b: N): { diffuse: N; specular: N }; lamps?: N } | null = null;
  enclosed: { outside: N; inside: N } | null = null;
  private polys: { poly: Polygon; b: ReturnType<typeof boundsOf> }[] = [];
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private node: N;

  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
    this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.flipY = false;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    this.node = texture(this.tex);
  }

  set(polys: Polygon[] | null, y0 = 0, y1 = 0, rooms: Lit[] = []) {
    this.on.value = 1;
    this.everywhere.value = polys ? 0 : 1;
    this.polys = [];
    if (!polys) return;
    this.polys = polys.map((poly) => ({ poly, b: boundsOf(poly[0]) }));
    const b = boundsOf(polys.flatMap((p) => p[0]));
    const x0 = b.minX - PAD, z0 = b.minZ - PAD, w = b.maxX - b.minX + 2 * PAD, h = b.maxZ - b.minZ + 2 * PAD;
    this.origin.value.set(x0, z0); this.invSize.value.set(1 / w, 1 / h); this.span.value.set(y0, y1);
    const g = this.canvas.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
    g.setTransform(SIZE / w, 0, 0, SIZE / h, (-x0 * SIZE) / w, (-z0 * SIZE) / h);
    const trace = (poly: Polygon) => {
      g.beginPath();
      for (const ring of poly) { ring.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); }
    };
    const level = (v: number) => `rgb(255,${Math.round(Math.min(1, v) * 255)},0)`;
    g.fillStyle = g.strokeStyle = level(rooms.length ? 0.4 : 0.6);
    g.lineWidth = 0.3;
    for (const poly of polys) { trace(poly); g.fill('evenodd'); g.stroke(); }
    g.lineWidth = Math.max(w, h) / SIZE;
    for (const r of [...rooms].sort((a, b) => b.area - a.area)) {
      trace(r.polygon);
      const glazed = r.windows.reduce((s, o) => s + o.width, 0);
      g.fillStyle = g.strokeStyle = level(glazed ? 0.25 + Math.min(0.3, (glazed / Math.sqrt(Math.max(r.area, 4))) * 0.4) : 0.12);
      g.fill('evenodd'); g.stroke();
      if (!glazed) continue;
      g.save(); g.clip('evenodd');
      g.globalCompositeOperation = 'lighten';
      for (const o of r.windows) {
        const reach = Math.min(12, 6 + o.width * 1.5), x = o.at[0] - Math.sin(o.yaw) * 0.5, z = o.at[1] - Math.cos(o.yaw) * 0.5;
        const grad = g.createRadialGradient(x, z, 0, x, z, reach + o.width / 2);
        grad.addColorStop(0, level(1)); grad.addColorStop(0.45, level(0.6)); grad.addColorStop(1, level(0));
        g.fillStyle = grad; g.fillRect(x - 30, z - 30, 60, 60);
      }
      g.restore();
    }
    this.tex.needsUpdate = true;
  }

  clear() { this.on.value = 0; this.polys = []; }

  contains(x: number, y: number, z: number, y0: number = this.span.value.x, y1: number = this.span.value.y) {
    if (!this.on.value || y < y0 || y > y1) return false;
    return this.polys.some(({ poly, b }) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(poly, x, z));
  }

  mask(p: N): N {
    const st = p.xz.sub(this.origin).mul(this.invSize);
    const inY = T.step(this.span.x, p.y).mul(T.step(p.y, this.span.y));
    return T.max(this.everywhere, smoothstep(0.35, 0.65, this.node.sample(st).level(0).r).mul(inY)).mul(this.on);
  }

  light(d: N, p: N, sharp: N = float(0)): N {

    const h = T.saturate(p.y.sub(this.storey.x).div(this.storey.y));
    const up = d.y.mul(0.5).add(0.5);
    const lean = d.x.mul(0.8).add(d.z.mul(0.6));
    const falloff = mix(0.86, 1.12, h);
    const bounce = mix(vec3(0.5, 0.44, 0.38), vec3(0.92, 0.9, 0.88), smoothstep(0.05, 0.5, up));
    const room = mix(bounce, vec3(1.55, 1.55, 1.52), smoothstep(0.5, 1, up)).mul(lean.mul(0.14).add(1));
    const panel = smoothstep(0.75, 0.9, d.y).mul(smoothstep(0.55, 0.8, T.fract(p.x.mul(0.3).add(d.x.mul(0.5))).sub(0.5).abs().mul(2).oneMinus())).mul(2.2);
    const q = p.xz.add(d.xz.mul(0.5)).sub(this.origin).mul(this.invSize);
    const reach = T.max(this.node.sample(q).level(0).g, this.everywhere.mul(0.6));
    const face = T.max(d.x.mul(this.dayDir.x).add(d.z.mul(this.dayDir.y)), 0);
    const window = smoothstep(0.8, 0.95, face).mul(smoothstep(0.25, 0.4, T.abs(d.y.sub(0.1))).oneMinus());
    const day = this.day.mul(face.mul(0.6).add(up.mul(0.45)).add(0.2).add(window.mul(sharp).mul(3))).mul(reach).mul(1.5);
    return this.ambient.mul(room.add(panel.mul(sharp))).mul(falloff).add(day);
  }
}
