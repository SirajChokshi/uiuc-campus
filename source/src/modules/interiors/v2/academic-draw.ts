import type { Item } from '../furnish.ts';
import type { Mesher } from '../mesher.ts';
import type { Plan } from '../plan.ts';

const BRIGHT = [0xb86a58, 0xc99a5e, 0xcdbb78, 0x7d9a74, 0x7089a6, 0x92829e];
const BACKS = [0x5d7590, 0xa86f5c, 0x6f8a6c, 0xb59a62, 0x857a92];
const mix = (a: number, b: number) => (Math.imul(a * 131 + b * 17 + 7, 0x9e3779b1) >>> 7);

const face = (M: Mesher, c: number, x: number, y: number, z: number, w: number, h: number) => M.quad('paint', c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]);
const flat = (M: Mesher, c: number, x: number, y: number, z: number, w: number, d: number) => M.quad('fabric', c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]);

function display(M: Mesher, it: Item) {
  const { w, h, d, tint } = it, z = -d / 2, back = BACKS[mix(tint, 1) % BACKS.length];
  M.box('wood', 0xa88a66, 0, 0, 0, w, h, d);
  face(M, back, 0, 0.04, z - 0.004, w - 0.08, h - 0.08);
  face(M, 0xf6f1e4, 0, h - 0.24, z - 0.008, w * 0.5, 0.12);
  const cols = Math.max(2, Math.floor((w - 0.2) / 0.34)), rows = h > 0.9 ? 2 : 1, cw = (w - 0.2) / cols, ch = (h - 0.36) / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = mix(tint, j * 10 + i + 3), x = -w / 2 + 0.1 + (i + 0.5) * cw, y = 0.1 + j * ch + 0.03, pw = cw - 0.08, ph = ch - 0.06, f = z - 0.008;
    face(M, 0xfaf7ef, x, y, f, pw, ph);
    face(M, BRIGHT[(k % 2) + 3], x, y + 0.03, f - 0.004, pw - 0.06, ph * 0.2);
    face(M, BRIGHT[k % 3], x - pw * (0.1 + (k % 3) * 0.07), y + ph * 0.62, f - 0.004, pw * 0.2, ph * 0.2);
    face(M, BRIGHT[(k >>> 3) % 6], x + pw * 0.12, y + 0.03 + ph * 0.2, f - 0.004, pw * 0.26, ph * (0.2 + (k % 4) * 0.07));
  }
}

function rug(M: Mesher, it: Item) {
  const { w, d, tint } = it, nx = Math.max(2, Math.round(w / 0.6)), nz = Math.max(2, Math.round(d / 0.6)), cw = (w - 0.2) / nx, cd = (d - 0.2) / nz;
  flat(M, 0x34466a, 0, 0.012, 0, w, d);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) flat(M, BRIGHT[(i + j * 2 + tint) % 6], -w / 2 + 0.1 + (i + 0.5) * cw, 0.016, -d / 2 + 0.1 + (j + 0.5) * cd, cw - 0.05, cd - 0.05);
}

const DRAW: Record<string, (M: Mesher, it: Item) => void> = { display, rug };

export function drawAcademic(plan: Plan, M: Mesher) {
  for (const it of plan.items) {
    if (it.kind !== 'custom' || !it.src?.startsWith('academic:')) continue;
    const draw = DRAW[it.src.slice(9)];
    if (!draw) continue;
    M.place(it.x, it.y, it.z, it.yaw);
    draw(M, it);
  }
  M.place();
}
