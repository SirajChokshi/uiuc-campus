import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import { picture } from './tpl-leisure-groups.ts';
import { drawGymnastics } from './tpl-leisure-tpl-gymnastics.ts';
import { drawSign } from './tpl-leisure-tpl-signs.ts';
import { drawStudio } from './tpl-leisure-tpl-studio.ts';

const CURTAINS = [0x7a1e26, 0x2c2a2e, 0xd8ccb4];

function cloth(M: Mesher, c: number, x: number, y: number, z: number, w: number, h: number, low: boolean) {
  const n = Math.max(6, Math.round(w / (low ? 0.2 : 0.08))), s = w / n, at = (i: number) => z + Math.sin((i * s) / 0.32 * Math.PI * 2) * 0.06;
  for (let i = 0; i < n; i++) {
    const x0 = x - w / 2 + i * s, k = 0.85 + 0.15 * Math.cos((i * s) / 0.32 * Math.PI * 2);
    M.quad('fabric', shade(c, k), [x0 + s, y, at(i + 1)], [-s, 0, at(i) - at(i + 1)], [0, h, 0], undefined, 0.75, 1.05);
  }
}
const flat = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, d: number) => M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]);
const front = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, k = 1, k2 = k) => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], undefined, k, k2);

function film(g: CanvasRenderingContext2D, w: number, h: number, n: number) {
  const [a, b, c] = [['#2a3c66', '#d9805a', '#f6d08a'], ['#2c4a6a', '#7aa8c4', '#e4ece6'], ['#4a2c50', '#c86a64', '#f6bc80']][n % 3];
  const q = g.createLinearGradient(0, 0, 0, h * 0.75); q.addColorStop(0, a); q.addColorStop(0.65, b); q.addColorStop(1, c);
  g.fillStyle = q; g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = 'rgba(255,244,220,.95)'; g.beginPath(); g.arc(w * (0.3 + n * 0.18), h * 0.55, h * 0.1, 0, 7); g.fill();
  for (let k = 0; k < 3; k++) {
    g.fillStyle = ['rgba(80,60,80,.55)', 'rgba(50,40,56,.8)', '#1e1a24'][k]; g.beginPath(); g.moveTo(-2, h + 2);
    for (let x = -2; x <= w + 20; x += 12) g.lineTo(x, h * (0.62 + k * 0.1) + Math.sin(x * 0.014 + k * 2 + n) * h * 0.06 + Math.sin(x * 0.06 + k) * h * 0.015);
    g.lineTo(w + 20, h + 2); g.fill();
  }
}

export function drawLeisure(S: Stage) {
  const { M, low } = S;
  for (const it of S.plan.items) {
    if (it.kind !== 'custom' || it.model || !it.src?.startsWith('leisure-tpl:')) continue;
    const { w, h, d, tint } = it;
    M.place(it.x, it.y, it.z, it.yaw);
    switch (it.src.slice(12)) {
      case 'curtain': {
        const c = CURTAINS[tint] ?? CURTAINS[0], v = Math.min(0.6, h * 0.14);
        cloth(M, c, 0, 0, 0.02, w, h, low);
        cloth(M, shade(c, 0.9), 0, h - v, -0.12, w, v, low);
        M.box('metal', 0xa88848, 0, h - v - 0.03, -0.12, w, 0.03, 0.14);
        break;
      }
      case 'mirror': {
        const n = Math.max(1, Math.round(w / 1.6)), p = w / n;
        M.box('metal', 0x6a6e72, 0, -0.02, 0.01, w + 0.04, h + 0.04, 0.02);
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + (i + 0.5) * p, q = p - 0.015;
          front(M, 'metal', 0x6c7278, x, 0, -0.005, q, h * 0.28, 0.85, 1.1);
          front(M, 'metal', 0xa8b0b6, x, h * 0.28, -0.005, q, h * 0.54, 0.9, 1.05);
          front(M, 'metal', 0xb8c0c6, x, h * 0.82, -0.005, q, h * 0.18, 1, 0.92);
        }
        break;
      }
      case 'floor':
        flat(M, 'floor_wood', 0xc8a078, 0, 0.006, 0, w, d);
        for (const s of [-1, 1]) { flat(M, 'wood', 0x4a3020, 0, 0.008, s * (d / 2 - 0.06), w, 0.12); flat(M, 'wood', 0x4a3020, s * (w / 2 - 0.06), 0.008, 0, 0.12, d); }
        break;
      case 'mats': {
        const nx = Math.max(2, Math.round(w / 2)), nz = Math.max(2, Math.round(d / 2)), a = w / nx, b = d / nz;
        M.box('fabric', 0x8a2a2a, 0, 0, 0, w, h, d, 'b');
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) flat(M, 'fabric', (i + j) % 2 ? 0x2e4a7a : 0x34507e, -w / 2 + (i + 0.5) * a, h + 0.003, -d / 2 + (j + 0.5) * b, a - 0.02, b - 0.02);
        break;
      }
      case 'tv': case 'whiteboard': case 'screen': case 'crayons': drawSign(S, w, h, d, tint); break;
      case 'cinema': {
        const p = picture(w, h), z = -d / 2 + 0.25, drape = (w - p.w) / 2 - 0.15, uv: UV | undefined = S.atlas?.add(`leisure-tpl|film${tint % 3}`, 512, Math.round((512 * p.h) / p.w), (g, a, b) => film(g, a, b, tint % 3));
        M.box('fabric', 0x141416, 0, 0, (z + d / 2) / 2, w, h, d / 2 - z, 'b');
        M.quad('sign', 0xffffff, [p.w / 2, p.y, z - 0.04], [-p.w, 0, 0], [0, p.h, 0], uv);
        for (const s of [-1, 1]) cloth(M, CURTAINS[0], s * (w / 2 - drape / 2), 0, z - 0.14, drape, h, low);
        const v = Math.min(0.5, (h - p.y - p.h) * 0.8);
        cloth(M, 0x6a1a22, 0, h - v, z - 0.2, w, v, low);
        M.box('wood', 0x2a2020, 0, 0, z - 0.2, p.w + 0.4, Math.min(0.4, p.y * 0.6), 0.4, 'b');
        break;
      }
      default: if (!drawStudio(S, it.src.slice(12), w, h, d, tint)) drawGymnastics(M, it.src.slice(12), w, h, d, low);
    }
  }
  M.place();
}
