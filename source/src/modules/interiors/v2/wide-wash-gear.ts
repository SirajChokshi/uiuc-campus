import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import type { Kit } from './tpl-home-stock.ts';
import { signAspect, signFace, type Sheet, type Sign } from './wide-wash-signs.ts';

const PREFIX = 'wash_';
const CHROME = 0xc4c8cc, STEEL = 0xa4a8ac, INK = 0x34383c, PAPER = 0xf2f0ea, SHELL = 0xdcdad4, PARTITION = 0x6c7c88, MAPLE = 0xb88a58;
const TOWELS = [0xe8e6e0, 0xa4b4bc, 0xcfc6b4, 0xb0b8a8];
const SOAP = [0xe07a28, 0x2f6ab0, 0x4a9a68, 0x8a68b0, 0xe4e2da];

class Brush {
  M: Mesher; fine: boolean; seed: number; sheet: Sheet | undefined; w: number; h: number; d: number;
  constructor(M: Mesher, it: Item, fine: boolean, sheet?: Sheet) { this.M = M; this.fine = fine; this.seed = it.tint; this.sheet = sheet; this.w = it.w; this.h = it.h; this.d = it.d; }
  get f() { return -this.d / 2; }
  get b() { return this.d / 2; }
  of(l: number[], i = 0) { return l[(this.seed + i * 3) % l.length]; }
  box(m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, d: number) { this.M.box(m, c, x, y, z, w, h, d); }
  soft(m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.02) { if (this.fine) this.M.soft(m, c, x, y, z, w, h, d, r); else this.M.box(m, c, x, y, z, w, h, d); }
  face(m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, uv?: UV) { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv); }
  top(m: Mat, c: number, x: number, y: number, z: number, w: number, d: number) { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  cyl(m: Mat, c: number, x: number, y: number, z: number, r: number, h: number, r1 = r) { this.M.cyl(m, c, x, y, z, r, h, r1, this.fine ? 10 : 6); }
  rod(m: Mat, c: number, a: [number, number, number], b: [number, number, number], t = 0.03) { this.M.rod(m, c, a, b, t); }
  sign(s: Sign, x: number, y: number, z: number, w: number, h: number) { if (this.sheet) this.face('sign', 0xffffff, x, y, z, w, h, signFace(this.sheet, s)); else this.face('paint', PAPER, x, y, z, w, h); }

  pile(x: number, y: number, z: number, n: number, i = 0, cols = TOWELS, w = 0.3, d = 0.26) {
    const c = this.of(cols, i);
    for (let k = 0; k < n; k++) this.soft('fabric', shade(c, k % 2 ? 0.9 : 1), x + ((k * 7 + i) % 3 - 1) * 0.006, y + k * 0.04, z, w - (k % 2) * 0.012, 0.042, d, 0.03);
  }
  jug(x: number, y: number, z: number, i = 0) {
    const c = this.of(SOAP, i);
    this.soft('gloss', c, x, y, z, 0.17, 0.22, 0.12, 0.035);
    this.soft('gloss', c, x + 0.02, y + 0.2, z, 0.1, 0.05, 0.1, 0.03);
    this.cyl('gloss', i % 2 ? 0xf0f0ec : 0xc83a30, x + 0.03, y + 0.25, z, 0.025, 0.035);
    this.face('paint', 0xf0ece0, x, y + 0.06, z - 0.063, 0.11, 0.09);
    this.face('paint', shade(c, 0.7), x, y + 0.09, z - 0.066, 0.07, 0.025);
  }
  bottle(x: number, y: number, z: number, i = 0, h = 0.17) {
    const c = this.of([0x5a9aa8, 0xd8c8b0, 0x7a8a5a, 0xc88a7a, 0x3a4a6a], i);
    this.cyl('gloss', c, x, y, z, 0.03, h, 0.028);
    this.cyl('gloss', 0xeeeeea, x, y + h, z, 0.014, 0.03);
  }
  hung(x: number, y: number, z: number, c: number, len = 0.62) {
    this.box('metal', CHROME, x, y, this.b - 0.03, 0.03, 0.03, 0.06);
    this.soft('fabric', c, x, y - len, z, 0.3, len, 0.05, 0.02);
    this.face('fabric', shade(c, 0.82), x, y - len + 0.06, z - 0.028, 0.28, 0.04);
    this.soft('fabric', shade(c, 0.93), x + 0.02, y - len * 0.6, z - 0.03, 0.26, len * 0.6, 0.03, 0.012);
  }
  rail(y: number, len = this.w) {
    const z = this.b - 0.07;
    this.box('metal', CHROME, 0, y, z, len, 0.036, 0.036);
    for (const s of [-1, 1]) {
      this.box('metal', CHROME, s * (len / 2 - 0.03), y + 0.003, this.b - 0.035, 0.03, 0.03, 0.07);
      this.box('metal', STEEL, s * (len / 2 - 0.03), y - 0.02, this.b - 0.006, 0.075, 0.075, 0.012);
    }
  }
  ledge(y: number, c = 0xd8d2c6, m: Mat = 'paint') {
    this.box(m, c, 0, y, 0, this.w, 0.03, this.d);
    for (const s of [-1, 1]) { const x = s * (this.w / 2 - 0.12); this.box('metal', STEEL, x, y - 0.16, this.b - 0.01, 0.025, 0.16, 0.02); this.rod('metal', STEEL, [x, y - 0.15, this.b - 0.01], [x, y, this.f + 0.05], 0.02); }
  }
}

type Draw = (p: Brush) => void;
interface Spec { size: [number, number, number]; y?: number; solid?: boolean; front?: number; draw: Draw }

const GEAR = {
  soap: { size: [0.12, 0.22, 0.1], y: 1.08, draw(p) {
    p.soft('gloss', p.seed % 2 ? 0x4a4e54 : SHELL, 0, 0, 0, 0.12, 0.22, 0.1, 0.025);
    p.face('gloss', 0x8ab0c0, 0, 0.1, p.f - 0.003, 0.03, 0.07);
    p.box('gloss', INK, 0, 0.02, p.f, 0.07, 0.04, 0.015);
  } },
  towels: { size: [0.3, 0.42, 0.2], y: 1.05, draw(p) {
    p.soft('gloss', p.seed % 2 ? 0x4a4e54 : SHELL, 0, 0.06, 0, 0.3, 0.36, 0.2, 0.05);
    p.face('gloss', 0x2a2e32, 0, 0.24, p.f - 0.003, 0.14, 0.08);
    p.box('fabric', PAPER, 0, 0, -0.02, 0.2, 0.08, 0.012);
  } },
  tissue: { size: [0.28, 0.28, 0.12], y: 0.55, draw(p) {
    p.soft('gloss', p.seed % 2 ? 0x4a4e54 : SHELL, 0, 0.04, 0, 0.28, 0.24, 0.12, 0.04);
    p.face('gloss', 0x8a9096, 0, 0.14, p.f - 0.003, 0.12, 0.05);
    p.box('fabric', PAPER, 0, 0, 0, 0.1, 0.06, 0.012);
  } },
  grab: { size: [0.9, 0.08, 0.09], y: 0.82, draw(p) { p.rail(0.02); } },
  covers: { size: [0.4, 0.28, 0.06], y: 1.05, draw(p) {
    p.box('metal', STEEL, 0, 0, 0, 0.4, 0.28, 0.06);
    p.face('gloss', INK, 0, 0.08, p.f - 0.003, 0.24, 0.1);
    p.face('paint', PAPER, 0, 0.09, p.f - 0.006, 0.2, 0.07);
  } },
  changing: { size: [0.9, 0.56, 0.11], y: 0.85, draw(p) {
    p.soft('gloss', 0xcfc8ba, 0, 0, 0, 0.9, 0.56, 0.11, 0.03);
    p.face('gloss', 0xb4ac9e, 0, 0.05, p.f - 0.003, 0.8, 0.46);
    p.face('gloss', 0xd8d2c6, 0, 0.065, p.f - 0.006, 0.77, 0.43);
    p.sign('baby', 0, 0.2, p.f - 0.009, 0.32, 0.2);
    p.box('gloss', 0x8a8478, 0, 0.45, p.f - 0.01, 0.2, 0.025, 0.02);
  } },
  screen: { size: [0.03, 1.15, 0.46], y: 0.35, draw(p) {
    p.box('paint', PARTITION, 0, 0, 0, 0.028, p.h, p.d);
    for (const y of [0.12, p.h - 0.2]) p.box('metal', CHROME, 0, y, p.b - 0.025, 0.06, 0.08, 0.05);
    p.box('paint', shade(PARTITION, 0.85), 0, p.h - 0.01, 0, 0.032, 0.015, p.d);
  } },
  drain: { size: [0.16, 0.005, 0.16], draw(p) {
    p.top('metal', STEEL, 0, 0.006, 0, 0.16, 0.16);
    for (let i = 0; i < 5; i++) p.top('paint', INK, (i - 2) * 0.026, 0.008, 0, 0.012, 0.11);
  } },
  hooks: { size: [1.0, 0.75, 0.12], y: 1.0, draw(p) {
    p.box('wood', MAPLE, 0, 0.62, p.b - 0.012, p.w, 0.1, 0.024);
    const n = Math.max(2, Math.round(p.w / 0.36));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * p.w;
      if ((i + p.seed) % 3 === 2) p.box('metal', CHROME, x, 0.65, p.b - 0.04, 0.025, 0.025, 0.07);
      else p.hung(x, 0.65, p.b - 0.06, p.of(TOWELS, i));
    }
  } },
  caddy: { size: [0.26, 0.24, 0.16], draw(p) {
    p.soft('gloss', p.of([0x5a8aa0, 0x8a6aa0, 0x6a9a70, 0xc0c0bc]), 0, 0, 0, 0.26, 0.1, 0.16, 0.03);
    p.bottle(-0.07, 0.05, 0.02, 0, 0.16); p.bottle(0.0, 0.05, -0.02, 1, 0.13); p.bottle(0.07, 0.05, 0.02, 2, 0.15);
  } },
  ledge: { size: [0.7, 0.25, 0.16], y: 1.25, draw(p) {
    p.ledge(0, 0xd8d4cc);
    p.bottle(-0.22, 0.03, 0, 0); p.bottle(-0.13, 0.03, 0.01, 1, 0.14);
    p.pile(0.14, 0.03, 0, 3, 2, TOWELS, 0.26, 0.14);
  } },

  duffel: { size: [0.55, 0.28, 0.3], draw(p) {
    const c = p.of([0x2e3e5a, 0x3a3c40, 0x7a3a34, 0x4a5a44]);
    p.soft('fabric', c, 0, 0, 0, 0.55, 0.24, 0.28, 0.1);
    p.box('fabric', shade(c, 0.6), 0, 0.235, 0, 0.36, 0.012, 0.03);
    for (const s of [-1, 1]) { p.box('fabric', INK, s * 0.12, 0.02, 0, 0.035, 0.23, 0.29); p.rod('fabric', INK, [s * 0.12, 0.24, 0], [0, 0.3, 0], 0.025); }
    p.face('fabric', 0xd8d4c8, 0, 0.09, -0.143, 0.14, 0.05);
  } },
  flask: { size: [0.08, 0.24, 0.08], draw(p) {
    p.cyl('gloss', p.of([0x3a7aa8, 0xd86a30, 0x5a9a6a, 0xb0b4b8]), 0, 0, 0, 0.037, 0.2);
    p.cyl('gloss', INK, 0, 0.2, 0, 0.03, 0.04);
  } },
  towelStack: { size: [0.32, 0.12, 0.28], draw(p) { p.pile(0, 0, 0, 3, 0, TOWELS, 0.32, 0.28); } },
  hamper: { size: [0.9, 0.9, 0.6], solid: true, front: 0.5, draw(p) {
    const c = p.of([0xb8a888, 0x5a6e84, 0x8a8478]);
    for (const i of [-1, 1]) for (const j of [-1, 1]) { p.box('metal', STEEL, i * 0.43, 0.08, j * 0.28, 0.03, 0.8, 0.03); p.box('gloss', INK, i * 0.4, 0, j * 0.25, 0.05, 0.09, 0.09); }
    p.soft('fabric', c, 0, 0.2, 0, 0.82, 0.66, 0.52, 0.06);
    p.top('fabric', shade(c, 0.55), 0, 0.863, 0, 0.72, 0.42);
    for (const j of [-1, 1]) p.box('metal', STEEL, 0, 0.86, j * 0.28, 0.9, 0.03, 0.03);
    for (const i of [-1, 1]) p.box('metal', STEEL, i * 0.43, 0.86, 0, 0.03, 0.03, 0.58);
    for (let k = 0; k < 4; k++) p.M.ball('fabric', p.of(TOWELS, k), (k - 1.5) * 0.17, 0.87, (k % 2 - 0.5) * 0.14, 0.15, 0.07, 0.13, 8);
  } },
  linen: { size: [1.1, 1.8, 0.42], solid: true, front: 0.7, draw(p) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.box('metal', STEEL, i * 0.53, 0, j * 0.19, 0.03, 1.8, 0.03);
    const works = p.seed >= 100;
    for (let s = 0; s < 4; s++) {
      const y = 0.15 + s * 0.42;
      p.box('metal', CHROME, 0, y, 0, 1.08, 0.025, 0.4);
      for (let k = 0; k < 3; k++) {
        const x = (k - 1) * 0.34;
        if (works && (s + k) % 3 === 0) { p.jug(x - 0.08, y + 0.025, 0, s + k); p.jug(x + 0.1, y + 0.025, 0.02, s + k + 1); }
        else if ((s * 3 + k + p.seed) % 7 !== 3) p.pile(x, y + 0.025, 0, 3 + ((s + k + p.seed) % 3), s + k, works ? TOWELS : [0xe8e6e0, 0xdcdad4, 0xe8e6e0], 0.3, 0.32);
      }
    }
    p.box('metal', CHROME, 0, 1.77, 0, 1.08, 0.025, 0.4);
  } },

  soapJug: { size: [0.2, 0.3, 0.14], draw(p) { p.jug(0, 0, 0); } },
  supplies: { size: [1.4, 0.34, 0.28], y: 1.4, draw(p) {
    p.ledge(0.0, 0xd8d2c6);
    const n = Math.floor(p.w / 0.4);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * p.w, k = (i + p.seed) % 4;
      if (k === 0) { p.jug(x - 0.08, 0.03, 0, i); p.jug(x + 0.11, 0.03, 0.02, i + 1); }
      else if (k === 1) p.pile(x, 0.03, 0, 4, i, TOWELS, 0.3, 0.24);
      else if (k === 2) { p.soft('fabric', 0xb89a70, x, 0.03, 0, 0.32, 0.2, 0.24, 0.03); p.face('fabric', 0x8a7050, x, 0.12, -0.123, 0.1, 0.03); }
      else if (p.seed % 2) { p.box('paint', 0x5a8ac0, x - 0.06, 0.03, 0, 0.16, 0.22, 0.1); p.face('paint', 0xf0e8d0, x - 0.06, 0.1, -0.053, 0.11, 0.08); p.bottle(x + 0.1, 0.03, 0, i, 0.2); }
    }
  } },
  vendor: { size: [0.6, 0.85, 0.26], y: 0.95, draw(p) {
    p.box('metal', STEEL, 0, 0, 0, 0.6, 0.85, 0.26);
    p.sign('vendor', 0.04, 0.3, p.f - 0.004, 0.44, 0.45);
    p.box('gloss', INK, 0.04, 0.08, p.f, 0.36, 0.12, 0.01);
    p.box('gloss', INK, -0.24, 0.45, p.f, 0.06, 0.14, 0.012);
  } },
  iron: { size: [0.14, 0.15, 0.26], draw(p) {
    p.soft('metal', CHROME, 0, 0, 0, 0.13, 0.02, 0.25, 0.05);
    p.soft('gloss', p.of([0x3a6aa8, 0xe0e0dc, 0x4a9a8a]), 0, 0.02, 0.01, 0.12, 0.06, 0.22, 0.05);
    p.box('gloss', INK, 0, 0.12, 0.02, 0.035, 0.03, 0.16); p.box('gloss', INK, 0, 0.07, 0.09, 0.035, 0.06, 0.03);
  } },
  bag: { size: [0.42, 0.62, 0.4], draw(p) {
    const c = p.of([0x5a6e8a, 0x8a7a68, 0x6a7a64, 0x7a5a6a]);
    p.M.ball('fabric', c, 0, 0.26, 0, 0.21, 0.28, 0.2, 10);
    p.cyl('fabric', shade(c, 0.9), 0, 0.48, 0, 0.1, 0.12, 0.07);
    p.cyl('fabric', 0xe0dcd0, 0, 0.52, 0, 0.095, 0.02);
  } },
} satisfies Record<string, Spec>;
export type Gear = keyof typeof GEAR;
export const GEARS = Object.keys(GEAR) as Gear[];

const kit = (name: string, [w, h, d]: [number, number, number], s: Partial<Spec>): Kit => ({ name, kind: 'custom', src: PREFIX + name, w, h, d, y: s.y ?? 0, solid: !!s.solid, front: s.front ?? 0, side: 0, n: 1 });
export const gear = (g: Gear, w?: number): Kit => { const s: Spec = GEAR[g]; return kit(g, [w ?? s.size[0], s.size[1], s.size[2]], s); };
export const notice = (s: Sign, h: number, y = 1.3): Kit => kit(`sign_${s}`, [h * signAspect(s), h, 0.025], { y });

export const isGear = (it: Item) => it.kind === 'custom' && !it.model && !!it.src?.startsWith(PREFIX);

export function drawGear(M: Mesher, it: Item, fine: boolean, sheet?: Sheet): boolean {
  if (!isGear(it)) return false;
  const name = it.src!.slice(PREFIX.length), p = new Brush(M, it, fine, sheet);
  if (name.startsWith('sign_')) {
    const s = name.slice(5) as Sign, cork = /Board|staffLocker|crew/.test(s), edge = cork ? 0.04 : 0.018;
    if (s !== 'team') p.box(cork ? 'wood' : 'metal', cork ? 0x8a6440 : STEEL, 0, -edge, 0, p.w + edge * 2, p.h + edge * 2, p.d);
    p.sign(s, 0, 0, p.f - 0.004, p.w, p.h);
    return true;
  }
  if (!Object.hasOwn(GEAR, name)) return false;
  GEAR[name as Gear].draw(p);
  return true;
}

export function drawAllGear(st: Stage) {
  for (const it of st.plan.items) if (isGear(it)) drawGear(st.M.place(it.x, it.y, it.z, it.yaw), it, !st.low, st.atlas);
  st.M.place();
}
