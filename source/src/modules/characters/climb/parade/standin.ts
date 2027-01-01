import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FITS, SNARE, type Fit } from './grip.ts';
import type { ParadeItem } from './names.ts';

const ORANGE = 0xe84a27, NAVY = 0x13294b, WHITE = 0xeeeeea, PURPLE = 0x7b3fe4, GREY = 0xb8bcc2, WOOD = 0xd8b88a;
type Shape = [THREE.BufferGeometry, number];
const Y = new THREE.Vector3(0, 1, 0);

const along = (f: Fit, g: THREE.BufferGeometry, from = 0, off = f.seat) => g.translate(0, from, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, f.axis)).translate(off.x, off.y, off.z);
const rod = (r0: number, r1: number, len: number, n = 10) => new THREE.CylinderGeometry(r1, r0, len, n);

function shapes(i: ParadeItem): [number, number, Shape[]] {
  const F = FITS;
  switch (i) {
    case 'kazoo': return [0.4, 0, [[along(F.kazoo, rod(0.016, 0.009, 0.16), 0.08, F.kazoo.at), PURPLE]]];
    case 'megaphone': {
      const f = F.megaphone;
      return [0.4, 0, [[along(f, rod(0.05, 0.05, 0.14, 14), 0.1, f.at), ORANGE], [along(f, rod(0.046, 0.11, 0.2, 16), 0.27, f.at), WHITE], [rod(0.016, 0.016, 0.12), 0x2a2a2e]]];
    }
    case 'stick': return [0.5, 0, [[along(F.stick, rod(0.009, 0.006, 0.42, 6), -0.21, F.stick.at), WOOD]]];
    case 'pompom': return [0.4, 0.3, [[along(F.pompom, new THREE.IcosahedronGeometry(0.15, 1), 0.12), ORANGE], [along(F.pompom, new THREE.IcosahedronGeometry(0.155, 1).scale(1, 0.45, 1), 0.12), NAVY], [along(F.pompom, rod(0.016, 0.016, 0.12), 0), WHITE]]];
    case 'paddle': {
      const f = F.paddle, face = (r: number, d: number) => along(f, rod(r, r, d, 20).rotateX(Math.PI / 2), 0, f.at);
      return [0.4, 0, [[along(f, rod(0.016, 0.016, 0.14), 0.01), ORANGE], [face(0.135, 0.008), NAVY], [face(0.118, 0.012), WHITE]]];
    }
    case 'flag': return [0.7, 0, [[along(F.flag, rod(0.006, 0.006, 0.76, 6), 0.29), WOOD], [along(F.flag, new THREE.BoxGeometry(0.42, 0.3, 0.006).translate(0.215, 0, 0), 0.5), ORANGE], [along(F.flag, new THREE.BoxGeometry(0.42, 0.1, 0.01).translate(0.215, 0, 0), 0.5), NAVY]]];
    case 'balloon': return [0.25, 0, [[new THREE.SphereGeometry(0.062, 14, 10), 0x9b4dff], [rod(0.008, 0.02, 0.04, 8).translate(0, 0.08, 0), 0x9b4dff]]];
    case 'snare': {
      const { x, y, z } = SNARE.head;
      return [0.35, 0.1, [[rod(0.178, 0.178, 0.305, 24).translate(x, y - 0.1525, z), NAVY], [rod(0.19, 0.19, 0.03, 24).translate(x, y, z), GREY], [rod(0.19, 0.19, 0.03, 24).translate(x, y - 0.3, z), GREY],
        [rod(0.176, 0.176, 0.004, 24).translate(x, y + 0.016, z), WHITE], [rod(0.18, 0.18, 0.09, 24).translate(x, y - 0.15, z), ORANGE], [new THREE.BoxGeometry(0.2, 0.04, 0.06).translate(0, 0, -0.03), 0x2a2c30]]];
    }
    default: { const never: never = i; throw new Error(`unknown parade item ${never}`); }
  }
}

export function standIn(i: ParadeItem) {
  const [roughness, metalness, list] = shapes(i), c = new THREE.Color();
  const geometry = mergeGeometries(list.map(([g, hex]) => {
    const s = g.index ? g.toNonIndexed() : g, n = s.attributes.position.count, col = new Float32Array(n * 3);
    c.setHex(hex);
    for (let j = 0; j < n; j++) c.toArray(col, j * 3);
    s.setAttribute('color', new THREE.BufferAttribute(col, 3)); s.deleteAttribute('uv');
    return s;
  }));
  return { geometry, material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness }) };
}
