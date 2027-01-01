import * as THREE from 'three/webgpu';
import type { Assets } from '../../../../../core/assets.ts';
import type { XZ } from '../../../../../core/data.ts';
import { levelWithin } from '../../../../../core/hifi.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { prop } from '../../../packs/roadtrips/props.ts';
import { local } from '../../../packs/jobs/roads.ts';
import type { Shift } from '../../../packs/jobs/shift.ts';
import type { Piece } from './plan.ts';

const IDS: Record<Piece['kind'], string[]> = { barricade: ['prop_barricade'], cone: ['prop_traffic_cone', 'prop_sl_cone'] };
type Kit = Partial<Record<Piece['kind'], THREE.Object3D>>;
const kits = new WeakMap<Assets, Kit>();

export function stock(assets: Assets | undefined, low: boolean): Kit {
  if (!assets?.get) return {};
  let kit = kits.get(assets);
  if (kit) return kit;
  kits.set(assets, (kit = {}));
  const k = kit;
  for (const kind of ['barricade', 'cone'] as const) {
    const e = IDS[kind].map((id) => assets.get(id)).find((x) => x);
    if (!e) continue;
    const levels = e.lods?.filter((l) => l.path).map((l) => l.level).sort((a, b) => a - b) ?? [0];
    const lod = levelWithin(e, 3000, levels[Math.min(low ? 1 : 0, levels.length - 1)] ?? 0);
    assets.model(e.id, lod).then((m) => { if (m) k[kind] = m; }, () => {});
  }
  return kit;
}

interface Bit { o: THREE.Object3D; half: number; down: boolean; sound: string }

export class Props {
  readonly root = new THREE.Group();
  private bits: Bit[] = [];
  private sh: Shift<unknown>;
  private heard = -9;

  constructor(sh: Shift<unknown>, kit: Kit, center: XZ, pieces: Piece[]) {
    this.sh = sh;
    const o = sh.s.ground(center);
    this.root.name = 'pursuit-roadblock';
    this.root.position.set(o.x, o.y, o.z);
    for (const p of pieces) {
      const m = kit[p.kind];
      if (m) this.add(m.clone(), p.at, p.yaw, p.kind);
      else if (p.kind === 'cone') this.add(prop('cone', !sh.low), p.at, p.yaw, 'cone');
      else for (const r of [-0.8, 0, 0.8]) this.add(prop('cone', !sh.low), local(p.at, p.yaw, 0, r), p.yaw, 'cone');
    }
    sh.root.add(this.root);
  }

  private add(m: THREE.Object3D, p: XZ, yaw: number, kind: Piece['kind']) {
    const g = this.sh.s.ground(p), o = new THREE.Group(), r = this.root.position;
    m.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = !this.sh.low; c.receiveShadow = true; } });
    o.add(m);
    o.position.set(g.x - r.x, g.y - r.y, g.z - r.z);
    o.rotation.order = 'YXZ'; o.rotation.y = yaw;
    this.root.add(o);
    this.bits.push({ o, half: kind === 'barricade' ? 1.1 : 0.2, down: false, sound: kind === 'barricade' ? 'impact_wood' : 'impact_plastic' });
  }

  tick() {
    if (!this.root.parent) return;
    const r = this.root.position;
    for (const v of this.sh.S.vehicles.near(r.x, r.z, 30)) {
      if (Math.abs(v.speed) < 1.5 || v.size.z < 2.5) continue;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      for (const b of this.bits) {
        if (b.down) continue;
        const dx = b.o.position.x + r.x - v.position.x, dz = b.o.position.z + r.z - v.position.z;
        const f = -dx * s - dz * c, side = dx * c - dz * s;
        if (Math.abs(f) < v.size.z / 2 + 0.5 && Math.abs(side) < v.size.x / 2 + b.half) this.knock(b, v, side);
      }
    }
  }

  private knock(b: Bit, v: Vehicle, side: number) {
    b.down = true;
    const o = b.o, sp = Math.min(16, Math.abs(v.speed)), dir = v.yaw + (v.speed < 0 ? Math.PI : 0) - Math.sign(side || 1) * 0.5;
    const from = o.position.clone(), go = 1.5 + sp * 0.45, heavy = b.half > 1;
    const tx = from.x - Math.sin(dir) * go, tz = from.z - Math.cos(dir) * go;
    const r = this.root.position, ty = this.sh.s.ground([tx + r.x, tz + r.z]).y - r.y + (heavy ? 0.35 : 0.15);
    const y0 = o.rotation.y, spin = (side > 0 ? 1 : -1) * (heavy ? 0.8 : 2.5);
    const now = this.sh.s.ctx.time;
    if (now - this.heard > 0.15) { this.heard = now; this.sh.sound(b.sound, 0.8, { x: from.x + r.x, y: from.y + r.y, z: from.z + r.z }); }
    this.sh.stage.animate(0.7 + sp * 0.04, (k) => {
      const e = 1 - (1 - k) * (1 - k);
      o.position.set(from.x + (tx - from.x) * e, from.y + (ty - from.y) * e + Math.sin(Math.PI * Math.min(1, k * 1.6)) * (0.3 + sp * 0.05), from.z + (tz - from.z) * e);
      o.rotation.y = y0 + spin * e;
      o.rotation.x = 1.45 * Math.min(1, k * 1.8);
    });
  }

  remove() { this.root.removeFromParent(); this.bits = []; }
}
