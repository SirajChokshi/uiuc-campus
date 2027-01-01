import * as THREE from 'three/webgpu';
import { piece } from '../props.ts';
import { banner, bunting, canopy, CHROME, cooler, CREAM, IRON, Kit, type P3 } from '../../../packs/quadlife/mesh.ts';
import type { CrewId } from '../contract.ts';
import { COLORS, type Built, type Thing } from './layout.ts';

const WOOD = 0x8a5a36, DARK = 0x2a2230, FONT = "'GC Display', 'Arial Narrow', 'GC Sans', system-ui, sans-serif";

function lettering(k: Kit, parent: THREE.Object3D, of: CrewId, w: number, h: number, text: string, sub?: string) {
  const c = COLORS[of];
  const m = k.panel(parent, w, h, (g, W, H) => {
    g.fillStyle = c.a; g.fillRect(0, 0, W, H);
    g.strokeStyle = c.b; g.lineWidth = H * 0.06; g.strokeRect(H * 0.07, H * 0.07, W - H * 0.14, H * 0.86);
    g.fillStyle = c.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 ${H * (sub ? 0.44 : 0.56)}px ${FONT}`; g.fillText(text, W / 2, H * (sub ? 0.4 : 0.53), W * 0.88);
    if (sub) { g.fillStyle = c.b; g.font = `700 ${H * 0.22}px ${FONT}`; g.fillText(sub.toUpperCase(), W / 2, H * 0.75, W * 0.84); }
  }, { px: w > 3 ? 768 : 384, lit: 0.15 });
  m.rotation.y = Math.PI;
  return m;
}

function board(k: Kit, g: THREE.Object3D, of: CrewId, y: number, z: number, w: number, h: number, text: string, sub?: string) {
  k.mesh(k.parts(8).box(COLORS[of].n[0], 0, y, z, w + 0.08, h + 0.08, 0.06), g);
  lettering(k, g, of, w, h, text, sub).position.set(0, y, z - 0.035);
}

export function build(k: Kit, what: Built, of: CrewId, t: Thing): THREE.Object3D {
  const g = new THREE.Group(), [a, b, c] = COLORS[of].n, p = k.parts(12), w = t.w ?? 2;
  switch (what) {
    case 'tent': canopy(k, g, a, b, 3, 2.3); break;
    case 'counter':
      p.box(CREAM, 0, 0.78, 0, 1.9, 0.05, 0.75).box(a, 0, 0.42, 0, 1.86, 0.7, 0.7);
      if (t.text) lettering(k, g, of, 1.7, 0.5, t.text).position.set(0, 0.44, -0.36);
      break;
    case 'flag': banner(k, g, 0, 0, 0, COLORS[of].a, COLORS[of].b, t.text ?? '', 0, 3.6); break;
    case 'sign': {
      const y = t.up ?? 3.6, h = w * 0.2;
      for (const s of [-1, 1]) { p.cyl(WOOD, s * (w / 2 + 0.05), (y + h / 2) / 2, 0.05, 0.07, y + h / 2); p.cyl(IRON, s * (w / 2 + 0.05), 0.1, 0.05, 0.25, 0.2); }
      board(k, g, of, y, 0, w, h, t.text ?? '', t.sub);
      if (of === 'bea') for (let i = 0; i <= 16; i++) for (const s of [-1, 1]) p.ball(0xffe08a, -w / 2 + (i / 16) * w, y + s * (h / 2 + 0.1), -0.02, 0.07);
      else for (const s of [-1, 1]) bunting(k, g, [s * w / 2, y - h / 2 - 0.05, 0], [0, y - h / 2 - 0.05, 0], [a, b, c], 0.35);
      if (of === 'bea') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.cyl(c, s * (w / 2 - 0.1 - i * 0.18), (y - h / 2) / 2, 0.12 + (i % 2) * 0.07, 0.12, y - h / 2);
      if (of === 'sal') for (const s of [-1, 1]) for (let i = 1; i < 7; i++) p.ball(0xffd36e, s * (w / 2 - 0.08), 0.8 + i * ((y - h / 2 - 0.8) / 7), -0.05, 0.09);
      break;
    }
    case 'easel':
      for (const s of [-1, 1]) p.rod(WOOD, [s * 0.5, 0, -0.1], [s * 0.25, 1.9, 0.05], 0.03);
      p.rod(WOOD, [0, 0, 0.6], [0, 1.8, 0.08], 0.03);
      board(k, g, of, 1.35, -0.08, 1.2, 0.75, t.text ?? '', t.sub);
      break;
    case 'stage': {
      const d = 2.2, top = 3.4;
      p.box(DARK, 0, 0.2, 0, w, 0.4, d).box(b, 0, 0.36, -d / 2 - 0.01, w, 0.06, 0.03).box(a, 0, top / 2, d / 2 - 0.1, w, top, 0.1);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) p.cyl(c, s * (w / 2 - 0.15 - i * 0.2), (top + 0.4) / 2, -d / 2 + 0.5 + (i % 2) * 0.08, 0.14, top - 0.4);
        p.box(b, s * (w / 2 - 0.45), 1.4, -d / 2 + 0.36, 0.8, 0.1, 0.06);
      }
      p.box(c, 0, top - 0.2, -d / 2 + 0.45, w + 0.1, 0.5, 0.3).box(b, 0, top - 0.45, -d / 2 + 0.3, w + 0.1, 0.08, 0.04);
      for (let i = 0; i < 7; i++) p.ball(0xffe08a, -w / 2 + 0.4 + (i / 6) * (w - 0.8), 0.44, -d / 2 + 0.1, 0.07);
      break;
    }
    case 'speaker':
      p.pad(IRON, 0, 0.65, 0, 0.7, 1.3, 0.55, 0.04);
      for (const [y, r] of [[0.42, 0.25], [0.98, 0.15]]) { p.rod(0x55585f, [0, y, -0.27], [0, y, -0.3], r); p.rod(a, [0, y, -0.3], [0, y, -0.32], r * 0.4); }
      break;
    case 'lamp':
      for (let i = 0; i < 3; i++) { const q = i * 2.09; p.rod(IRON, [Math.cos(q) * 0.4, 0, Math.sin(q) * 0.4], [0, 0.7, 0], 0.025); }
      p.cyl(IRON, 0, 1.4, 0, 0.03, 1.6).rod(IRON, [0, 2.2, 0.25], [0, 2.3, -0.25], 0.2, 0.24).rod(0xfff0b0, [0, 2.3, -0.25], [0, 2.302, -0.27], 0.2);
      break;
    case 'rope': {
      const h = (t.w ?? 2) / 2;
      for (const s of [-1, 1]) p.cyl(0xd4a93a, s * h, 0.03, 0, 0.17, 0.06).cyl(0xd4a93a, s * h, 0.5, 0, 0.035, 1).ball(0xd4a93a, s * h, 1.02, 0, 0.07);
      p.tube(of === 'arlo' ? a : 0xb3203a, [[-h, 0.92, 0], [0, 0.68, 0], [h, 0.92, 0]], 0.035);
      break;
    }
    case 'rug':
      p.cyl(a, 0, 0.03, 0, w / 2, 0.04).cyl(c, 0, 0.055, 0, w * 0.4, 0.02).cyl(b, 0, 0.07, 0, w * 0.28, 0.02);
      break;
    case 'beanbag': {
      const col = t.x < 0 ? a : t.x > 0 ? b : 0xd9534f;
      p.ball(col, 0, 0.28, 0, 0.55, 1, 0.55, 1).ball(col, 0, 0.5, 0.25, 0.42, 1.1, 0.9, 0.7);
      break;
    }
    case 'lights': {
      for (const s of [-1, 1]) p.cyl(WOOD, (s * w) / 2, 1.4, 0, 0.06, 2.8);
      const pts: P3[] = Array.from({ length: 11 }, (_, i) => [-w / 2 + (i / 10) * w, 2.7 - Math.sin((i / 10) * Math.PI) * 0.5, 0]);
      p.tube(IRON, pts, 0.012, 20, 4);
      for (const q of pts.slice(1, -1)) p.ball(0xffd36e, q[0], q[1] - 0.1, 0, 0.09);
      bunting(k, g, [-w / 2, 2.3, 0], [w / 2, 2.3, 0], [a, b, c], 0.4);
      break;
    }
    case 'floor':
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) p.box([a, b, 0xff5fa2, 0xf2d16b][(i + j * 2 + (j % 2)) % 4], (i - 1.5) * (w / 4), 0.04, (j - 1.5) * (w / 4), w / 4 - 0.03, 0.06, w / 4 - 0.03);
      break;
    case 'cooler': cooler(p, 0, 0, 0, 0, b); p.box(CHROME, 0, 0.3, -0.21, 0.1, 0.06, 0.02); break;
    case 'balloons': {
      const h = (t.w ?? 1.8) / (t.size ?? 1), m = piece('balloons');
      m.castShadow = false; m.position.y = h; g.add(m);
      p.rod(0xdddddd, [0, 0, 0], [0, h, 0], 0.008, 0.008, 4).cyl(a, 0, 0.06, 0, 0.1, 0.12);
      break;
    }
    case 'plinth': g.add(piece('plinth')); break;
    default: { const never: never = what; return never; }
  }
  if (!p.empty) k.mesh(p, g, k.paint, what !== 'rug' && what !== 'floor');
  return g;
}
