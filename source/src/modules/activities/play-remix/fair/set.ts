import * as THREE from 'three/webgpu';
import type { Arena } from '../../packs/quadlife/arena.ts';
import { DISPLAY } from '../../packs/quadlife/board.ts';
import { banner, bunting, canopy, CHROME, CREAM, IRON, type Parts } from '../../packs/quadlife/mesh.ts';
import { AISLE } from '../../packs/quadlife/venues.ts';
import { piece } from '../../play-real/sweep/quadlife.ts';
import type { Kind, PerkId } from './kinds.ts';

export const hex = (c: string) => parseInt(c.slice(1), 16);
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
export const HOME = { x: -(AISLE.half + 1.8), z: -2.5 };
export const ACROSS = { x: AISLE.half + 1.8, z: 2.5 };
function table(p: Parts, x: number, y: number, z: number, turn: number, color: number) {
  p.place(x, y, z, turn);
  p.pad(CREAM, 0, 0.75, 0, 1.9, 0.04, 0.8, 0.01);
  p.box(color, 0, 0.45, 0.41, 1.9, 0.6, 0.015);
  p.box(CREAM, 0, 0.6, 0.42, 1.9, 0.05, 0.01);
  for (const s of [-0.95, 0.95]) p.box(color, s, 0.5, 0, 0.015, 0.5, 0.8);
  for (const sx of [-0.85, 0.85]) for (const sz of [-0.3, 0.3]) p.box(IRON, sx, 0.37, sz, 0.03, 0.74, 0.03);
  p.box(0xf2f0ea, 0, 1.12, -0.25, 0.7, 0.7, 0.015);
  for (const s of [-1, 1]) p.add(new THREE.BoxGeometry(0.35, 0.7, 0.015).rotateY(-s * 0.6).translate(s * 0.49, 1.12, -0.15), 0xf2f0ea);
  p.box(color, 0, 1.36, -0.238, 0.6, 0.12, 0.01);
  for (let i = 0; i < 4; i++) p.box([0xc8d6e5, 0xf0d9a0, 0xb7d3b0, 0xe8b4b8][i], -0.15 + (i % 2) * 0.3, 0.95 + (i >> 1) * 0.2, -0.238, 0.22, 0.14, 0.01);
  p.box(0xffffff, -0.65, 0.79, 0.15, 0.22, 0.04, 0.3); p.box(0x7a5230, 0.55, 0.776, 0.18, 0.24, 0.012, 0.32); p.box(0xffffff, 0.55, 0.785, 0.19, 0.2, 0.005, 0.26);
  p.lathe(0xbfc6cc, [[0, 0], [0.07, 0], [0.12, 0.08], [0.11, 0.08], [0.06, 0.05], [0, 0.05]], 0.05, 0.77, 0.15, 12);
  for (let i = 0; i < 6; i++) p.ball([0xe33b3b, 0xf2c230, 0x3aa655][i % 3], 0.05 + Math.cos(i) * 0.05, 0.835, 0.15 + Math.sin(i) * 0.05, 0.022);
  p.home();
}


function balloons(p: Parts, x: number, y: number, z: number, a: number, b: number) {
  for (let i = 0; i < 6; i++) {
    const ox = Math.cos(i * 1.3) * 0.28, oz = Math.sin(i * 1.3) * 0.28, oy = 3.1 + (i % 3) * 0.28;
    p.ball(i % 2 ? a : b, x + ox, y + oy, z + oz, 0.19, 1, 1.2, 1);
    p.rod(0xdddddd, [x, y + 2, z], [x + ox, y + oy - 0.2, z + oz], 0.006, 0.006, 3);
  }
}

export function raise(A: Arena, kind: Kind, club: { short: string; color: string }, rival?: { short: string; color: number }) {
  const k = A.kit, F = A.field, mine = hex(club.color), props = k.parts(10), keepers: { x: number; z: number; side: number; club: string }[] = [];
  let n = 0;
  for (const side of [-1, 1]) for (const z of [2.5, -2.5, 7.5, -7.5]) {
    const own = side === -1 && z === HOME.z, foe = !!rival && side === 1 && z === ACROSS.z, x = side * (AISLE.half + 1.8), y = A.floor(x, z), turn = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    if (!own && !k.fine && z > 5) continue;
    const [name, a] = own ? [club.short, mine] : foe ? [rival.short, rival.color] : kind.others[n++ % kind.others.length];
    const g = k.group(F, x, y, z, turn);
    canopy(k, g, a, CREAM);
    piece(k, F, props, x - side * 0.7, y, z, turn, 'table', 'club table', (p, x, y, z, t) => table(p, x, y, z, t, a));
    const sign = k.panel(g, 2.7, 0.4, (c, w, h) => { c.fillStyle = css(a); c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 ${h * 0.72}px ${DISPLAY}`; c.fillText(name, w / 2, h * 0.55, w * 0.92); }, { px: 512, lit: 0.15 });
    sign.position.set(0, 2.02, 1.53);
    if (own || foe) { balloons(props, x - side * 1.4, y, z - 1.4, a, own ? 0xf2c230 : 0xf4f4f4); A.lamp(x - side, y + 3, z, 5, 12); }
    else if (k.fine && Math.abs(z) < 5) keepers.push({ x: x + side * 0.2, z: z + 0.4, side, club: name });
  }
  const flags = [hex(kind.flag[0]), CREAM, hex(kind.flag[1]), mine];
  for (const x of [-4.6, 4.6]) {
    const y = A.floor(x, 0) + 3.4;
    bunting(k, F, [x, y, -11.5], [x, y, 10.5], flags, 0.25);
    for (const z of [-11.5, 10.5]) props.rod(IRON, [x, A.floor(x, z) - 0.2, z], [x, y + 0.05, z], 0.03, 0.03, 6);
  }
  bunting(k, F, [-4.6, 3.4 + A.floor(-4.6, 0), -11.5], [4.6, 3.4 + A.floor(4.6, 0), -11.5], flags, 0.5);
  k.mesh(props, F);
  A.lamp(0, 7, 0, 10, 28);
  for (const x of [-5.6, 5]) banner(k, F, x, A.floor(x, -11), -11, kind.flag[0], kind.flag[1], kind.banner);
  return keepers;
}

export function furnish(A: Arena, id: PerkId, color: string): THREE.Group {
  const k = A.kit, x = -5.2, z = 0, g = k.group(A.field, x, A.floor(x, z), z, Math.PI / 2), p = k.parts(12), c = hex(color);
  const stand = () => { p.cyl(CREAM, 0, 0.72, 0, 0.38, 0.04); p.cyl(IRON, 0, 0.36, 0, 0.03, 0.72); p.cyl(IRON, 0, 0.02, 0, 0.25, 0.04); };
  switch (id) {
    case 'pizza':
      stand();
      for (let i = 0; i < 4; i++) p.box(i % 2 ? 0xe8dcc0 : 0xf4ecd8, 0, 0.77 + i * 0.055, 0, 0.44, 0.05, 0.44);
      p.cyl(0xd9a050, 0, 0.98, 0, 0.2, 0.025); p.cyl(0xf2c94c, 0, 0.995, 0, 0.17, 0.01);
      for (let i = 0; i < 6; i++) p.cyl(0xb8322d, Math.cos(i) * 0.1, 1.003, Math.sin(i) * 0.1, 0.03, 0.01);
      break;
    case 'megaphone':
      p.cyl(IRON, 0, 0.9, 0, 0.03, 1.8); p.cyl(IRON, 0, 0.03, 0, 0.25, 0.06);
      p.rod(0xf4f4f4, [0, 1.85, -0.2], [0, 1.9, 0.3], 0.06, 0.24, 14); p.rod(0xd23a43, [0, 1.9, 0.26], [0, 1.905, 0.32], 0.23, 0.25, 14);
      break;
    case 'sneakers':
      stand(); p.box(c, 0, 0.82, 0, 0.5, 0.16, 0.32);
      for (const s of [-0.1, 0.1]) { p.pad(0xffffff, s, 0.92, 0, 0.12, 0.04, 0.3, 0.015); p.pad(0xff7a2e, s, 0.97, -0.02, 0.11, 0.08, 0.24, 0.03); }
      break;
    case 'wheel': {
      p.rod(IRON, [-0.3, 0, 0], [0, 1.5, 0], 0.03); p.rod(IRON, [0.3, 0, 0], [0, 1.5, 0], 0.03);
      const cols = [0xd23a43, 0xf2c230, 0x3aa655, 0x2b86cc, 0x8a5cd6, 0xe0500c];
      for (let i = 0; i < 12; i++) p.add(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 4, 1, false, (i / 12) * Math.PI * 2, Math.PI / 6).rotateX(Math.PI / 2).translate(0, 1.5, 0.06), cols[i % 6]);
      p.ball(CHROME, 0, 1.5, 0.1, 0.06);
      break;
    }
    case 'banner':
      banner(k, g, 0, 0, 0, color, '#f2c230', 'JOIN US', -Math.PI / 2, 4);
      return g;
    default: { const never: never = id; return never; }
  }
  k.mesh(p, g);
  return g;
}
