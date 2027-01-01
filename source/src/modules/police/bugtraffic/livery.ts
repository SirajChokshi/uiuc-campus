import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { strobe } from '../visuals.ts';
import { Units, type Role, type UnitHost } from './units.ts';

interface Fit { roofZ: number; roofY: number; bar: number; noseY: number; noseZ: number; sideX: number; sideY: number; sideZ: number; sideL: number }
const FITS: Record<string, Fit> = {
  veh_car_coupe_sports: { roofZ: 0.08, roofY: 0.99, bar: 1.0, noseY: 0.34, noseZ: 0.49, sideX: 0.512, sideY: 0.45, sideZ: 0.04, sideL: 0.3 },
  veh_car_van_passenger: { roofZ: -0.08, roofY: 0.985, bar: 1.4, noseY: 0.27, noseZ: 0.49, sideX: 0.508, sideY: 0.42, sideZ: 0.16, sideL: 0.46 },
};
const fitOf = (v: Vehicle, r: Role): Fit => FITS[v.modelId ?? ''] ?? (r === 'heavy' ? FITS.veh_car_van_passenger : FITS.veh_car_coupe_sports);

let cube: THREE.BoxGeometry | null = null, plate: THREE.PlaneGeometry | null = null;
let dark: THREE.Material, red: THREE.MeshBasicNodeMaterial, blue: THREE.MeshBasicNodeMaterial, mark: THREE.Material;

function marking() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f4f0'; g.font = '900 78px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('POLICE', 256, 44, 480);
  g.fillStyle = '#e8b923'; g.fillRect(16, 84, 480, 10);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardNodeMaterial({ map: t, alphaTest: 0.5, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

function init() {
  if (cube) return;
  cube = new THREE.BoxGeometry(1, 1, 1); cube.userData.shared = true;
  plate = new THREE.PlaneGeometry(1, 1); plate.userData.shared = true;
  dark = new THREE.MeshStandardNodeMaterial({ color: 0x18191c, roughness: 0.5, metalness: 0.4 });
  red = new THREE.MeshBasicNodeMaterial({ color: 0xff2010 }); blue = new THREE.MeshBasicNodeMaterial({ color: 0x2050ff });
  mark = marking();
}

function dress(v: Vehicle, r: Exclude<Role, 'patrol'>) {
  init();
  const F = fitOf(v, r), { x: w, y: h, z: l } = v.size, g = new THREE.Group();
  g.name = 'police-livery';
  const box = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const o = new THREE.Mesh(cube!, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); g.add(o); return o; };
  const y = h * F.roofY, z = l * F.roofZ, b = F.bar;
  box(dark, b, 0.06, 0.26, 0, y + 0.02, z);
  for (const s of [-1, 1]) box(dark, 0.1, 0.14, 0.2, s * b * 0.36, y - 0.05, z);
  box(red, b * 0.42, 0.09, 0.22, -b * 0.27, y + 0.09, z);
  box(blue, b * 0.42, 0.09, 0.22, b * 0.27, y + 0.09, z);
  const nz = -l * F.noseZ, ny = h * F.noseY, k = r === 'heavy' ? 1.5 : 1;
  for (const s of [-1, 1]) box(dark, 0.08, 0.5 * k, 0.12, s * 0.42, ny, nz);
  box(dark, 1.0, 0.07, 0.1, 0, ny + 0.14 * k, nz - 0.03); box(dark, 1.0, 0.07, 0.1, 0, ny - 0.12 * k, nz - 0.03);
  box(red, 0.2, 0.06, 0.05, -0.22, ny + 0.02, nz - 0.04); box(blue, 0.2, 0.06, 0.05, 0.22, ny + 0.02, nz - 0.04);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(plate!, mark), L = l * F.sideL;
    p.scale.set(L, L * 0.19, 1); p.rotation.y = (s * Math.PI) / 2; p.position.set(s * w * F.sideX, h * F.sideY, l * F.sideZ);
    g.add(p);
  }
  v.object.add(g);
  return g;
}

type Drawn = Vehicle & { pitch?: number; roll?: number; heave?: number; waiting?: { since: number } | null };
const RANGE: Record<string, number> = { low: 180, medium: 260, high: 350, ultra: 450 };

export function units(ctx: Ctx, force: object) {
  const worn = new Map<Drawn, THREE.Group>(), range = RANGE[ctx.config?.quality] ?? 350;
  return new Units(ctx, force as UnitHost, (v, r) => { worn.set(v, dress(v, r)); }, () => {
    if (!cube || !worn.size) return;
    const a = strobe(ctx.time, 0), b = strobe(ctx.time, 1);
    red.color.setRGB(a ? 4 : 0.35, 0.05, 0.03); blue.color.setRGB(0.05, b ? 0.6 : 0.08, b ? 4 : 0.4);
    for (const [v, g] of worn) {
      if (!v.object.parent) { worn.delete(v); continue; }
      g.visible = v.object.position.distanceTo(ctx.camera.position) < range && !(v.waiting && ctx.time - v.waiting.since < 4);
      if (g.visible) { g.rotation.set(v.pitch ?? 0, 0, v.roll ?? 0); g.position.y = v.heave ?? 0; }
    }
  });
}
