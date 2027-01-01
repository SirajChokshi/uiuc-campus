import * as THREE from 'three/webgpu';
import { LETTERS, TINTS } from './sheet.ts';

export class Badges {
  private owned: { dispose(): void }[] = [];
  readonly all: THREE.Sprite[];

  constructor(root: THREE.Object3D) {
    this.all = TINTS.map((tint, i) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fillStyle = tint; g.fill(); g.lineWidth = 9; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.font = '800 74px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(LETTERS[i], 64, 69);
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.SpriteNodeMaterial({ map, transparent: true, depthWrite: false, fog: false });
      const s = new THREE.Sprite(m); s.visible = false; s.renderOrder = 12;
      this.owned.push(map, m); root.add(s);
      return s;
    });
  }
  hide() { for (const s of this.all) s.visible = false; }
  show(i: number, x: number, y: number, z: number, d: number, t: number) {
    const s = this.all[i], k = Math.min(2.6, Math.max(0.75, d * 0.045)) * Math.min(1, Math.max(0, (110 - d) / 25));
    s.visible = k > 0.05;
    s.position.set(x, y + 2.6 + k * 0.5 + Math.sin(t * 2 + i) * 0.08, z); s.scale.setScalar(k);
  }
  dispose() { for (const s of this.all) s.removeFromParent(); for (const o of this.owned) o.dispose(); }
}
