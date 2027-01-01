import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { cloud, drawn, emboss, materialsOf, move, noise, onLevel, type Face, type Onto, type RGB } from './_green.ts';

const ASHLAR = /^limestone_ashlar$/, PAINT = /^paint$/;
const coarse = (f: Face) => f.sv > 7.5;
const dressed = (f: Face) => coarse(f) && Math.max(f.p[0].y, f.p[1].y, f.p[2].y) < 7.7;
const IMAGE: RGB = [0.715, 0.697, 0.661];
const wood = (f: Face) => Math.abs(f.n.y) < 0.1 && f.color[0] < 0.2 && f.color[0] > f.color[2] * 1.6;

interface Leaf { mid: THREE.Vector3; n: THREE.Vector3 }

const fix: HeroFix = {
  revisions: ['2026-12-29T02:57:27Z', '2026-12-29T10:30:11Z'],
  model: onLevel(1, async (scene) => {
    for (const m of materialsOf(scene, /^limestone_variegated$/)) await emboss(m, 9);
    const [ashlar] = materialsOf(scene, ASHLAR);
    if (!ashlar) return;
    await emboss(ashlar, 4);

    const leaves: Leaf[] = [];
    move(scene, PAINT, (f) => { if (wood(f) && f.area > 0.05) leaves.push({ mid: f.mid.clone(), n: f.n.clone() }); return null; });
    const tri = new THREE.Triangle(), buried: Leaf[] = [];
    const covers = (f: Face) => {
      if (f.area < 1 || Math.abs(f.n.y) > 0.1) return false;
      tri.set(...f.p);
      const hit = leaves.filter((l) => l.n.dot(f.n) > 0.98 && Math.abs(l.mid.dot(f.n) - f.mid.dot(f.n)) < 0.04 && tri.containsPoint(l.mid));
      buried.push(...hit);
      return hit.length > 0;
    };

    const S = 256;
    const stone = await drawn('dressed_stone', S, [2.4, 2.4], 0.85, IMAGE, [1, 1, 1], (x, y, o) => {
      const row = Math.floor(y / 64), sx = (x + row * 64) % S, edge = Math.min(sx % 128, 127 - (sx % 128), y % 64, 63 - (y % 64));
      const grain = cloud((x / S) * 8, (y / S) * 8, 8, 11) - 0.5, fine = noise(x, y, 4) - 0.5, joint = edge < 1 ? 1 : 0;
      o[0] = (0.85 + 0.08 * grain + 0.08 * fine + 0.04 * (noise(Math.floor(sx / 128), row, 2) - 0.5)) * (1 - 0.07 * joint);
      o[1] = grain + fine * 0.3 - joint * 0.5;
    });
    if (leaves.length) move(scene, ASHLAR, (f) => { if (dressed(f)) covers(f); return null; });
    const near = (f: Face, reach: number) => buried.some((l) => l.n.dot(f.n) > 0.98 && l.mid.distanceTo(f.mid) < reach && Math.abs(l.mid.dot(f.n) - f.mid.dot(f.n)) < 0.05);
    const sunk: Onto = { ...stone, lift: -0.12 };
    move(scene, ASHLAR, (f) => (dressed(f) ? (near(f, 4) ? sunk : stone) : null));
    if (!buried.length) return;
    const [paint] = materialsOf(scene, PAINT), door: Onto = { material: paint, lift: 0.04 };
    move(scene, PAINT, (f) => (wood(f) && near(f, 2.5) ? door : null));
  }),
};
export default fix;
