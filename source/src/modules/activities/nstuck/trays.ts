import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeProp } from '../missions/props.ts';
import { clearLater } from '../play-fix/deliver/trayfix.ts';
import { PER_OFFICE, stack } from './cateringrules.ts';

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), c = new THREE.Color(hex), col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv');
  return g;
}
let geo: THREE.BufferGeometry | undefined;
const H = 0.1;

export function makeTray() {
  if (!geo) {
    geo = mergeGeometries([box(0.5, 0.07, 0.36, 0, 0.035, 0, 0xb8bec6), box(0.54, 0.015, 0.4, 0, 0.075, 0, 0xe3e7ec), box(0.44, 0.02, 0.3, 0, 0.09, 0, 0xf4efe4), box(0.06, 0.104, 0.405, 0, 0.05, 0, 0xe8641c)])!;
    geo.userData.shared = true;
  }
  const m = new THREE.Mesh(geo, makeProp('bag').material);
  m.name = 'activities.tray'; m.castShadow = true;
  return m;
}

type At = { x: number; y: number; z: number };

const seen = new WeakSet<THREE.Object3D>();

export function wearTrays(pack: THREE.Object3D, scene: THREE.Object3D, job: { deals: Map<unknown, { tag: string }> }) {
  if (seen.has(pack)) return;
  seen.add(pack);
  stack.now?.clear(); stack.now = undefined;
  if ([...job.deals.values()][0]?.tag !== 'Catering') return;
  const root = new THREE.Group(); root.position.set(0, 0.2, 0.02); root.scale.setScalar(0.9); pack.add(root);
  const list = Array.from({ length: PER_OFFICE * 2 }, (_, i) => { const t = makeTray(); t.position.set((i % 2) * 0.03 - 0.015, i * H, 0); t.rotation.y = (i % 2 ? 1 : -1) * 0.08; root.add(t); return t; });
  let flying: { m: THREE.Mesh; from: THREE.Vector3; to: () => At; t: number; up: number; lie: number }[] = [], t = 0, sway = 0, lean = 0;
  const fly = (to: () => At, up: number, lie: number) => {
    const m = makeTray(), from = root.getWorldPosition(new THREE.Vector3());
    from.y += 0.3; m.position.copy(from); m.scale.setScalar(0.8); scene.add(m);
    flying.push({ m, from, to, t: 0, up, lie });
  };
  const self = {
    rock: 0, side: 1, count: PER_OFFICE * 2,
    toss(to: () => At) { fly(() => { const q = to(); return { x: q.x, y: q.y + 1.1, z: q.z }; }, 1.1, 0); },
    drop(x: number, y: number, z: number) { const q = { x, y, z }; fly(() => q, 0.3, 4); },
    update(dt: number) {
      sway += (self.rock - sway) * Math.min(1, dt * 6); lean += (self.rock * self.side - lean) * Math.min(1, dt * 5); t += dt * (4 + sway * 8);
      root.rotation.x = -pack.rotation.x * 0.6;
      root.rotation.z = Math.sin(t) * (0.015 + sway * 0.06) - lean * 0.16;
      list.forEach((m, i) => { m.visible = i < self.count; m.position.x = (i % 2) * 0.03 - 0.015 + lean * i * 0.035; });
      if (flying.length) flying = flying.filter((f) => {
        const k = Math.min(1, (f.t += dt) / 0.45), q = f.to();
        f.m.position.set(f.from.x + (q.x - f.from.x) * k, f.from.y + (q.y - f.from.y) * k + Math.sin(k * Math.PI) * f.up * 0.5, f.from.z + (q.z - f.from.z) * k);
        if (f.t < 0.45 + f.lie) return true;
        f.m.removeFromParent();
        return false;
      });
    },
    leave() { clearLater(flying); },
    clear() { root.removeFromParent(); for (const f of flying) f.m.removeFromParent(); flying = []; },
  };
  stack.now = self;
}
