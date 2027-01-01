
import type { Atlas } from '../atlas.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { Mesher, shade, type Mat, type UV } from '../mesher.ts';
import { DEEP, IRON, Pen, STEEL } from './tpl-e-pen.ts';

type G = CanvasRenderingContext2D;
type Sheet = Pick<Atlas, 'add'>;
const say = (g: G, s: string, x: number, y: number, size: number, c: string, max: number) => {
  g.fillStyle = c; g.font = `700 ${size}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, max);
};
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

const LEAF = [0x3e6a34, 0x4e7a3a, 0x34582e, 0x5a8a40], BLOOM = [0xd84a5a, 0xf0c040, 0xf4f0e8, 0xe88aa8, 0x9a6ac8, 0xf08a3a];
const TEAK = 0x8a6444;

function lyrics(A: Sheet, v: number): UV {
  return A.add(`rest|lyrics|${v % 2}`, 256, 144, (g, w, h) => {
    const t = g.createLinearGradient(0, 0, w, h); t.addColorStop(0, '#3a1a6a'); t.addColorStop(1, '#a02a6a');
    g.fillStyle = t; g.fillRect(-2, -2, w + 4, h + 4);
    for (let i = 0; i < 14; i++) disc(g, 'rgba(255,255,255,0.18)', (i * 67 + v * 20) % w, (i * 41) % h, 6 + (i % 4) * 4);
    say(g, v % 2 ? 'Sing it out loud' : 'Under the city lights', w / 2, 60, 24, '#ffd84a', w - 24);
    say(g, v % 2 ? 'Tonight is ours' : 'We dance until the dawn', w / 2, 96, 22, '#ffffff', w - 24);
  });
}

export function drawPiece(M: Mesher, it: Item, A: Sheet | undefined, fine = true) {
  const [, what, hex, text = ''] = (it.src ?? '').split(':'), c = parseInt(hex, 16) || 0x5a6a78;
  const { w, h, d } = it, hw = w / 2, hd = d / 2, v = Math.abs(it.tint) % 12, p = new Pen(M, fine, v + 5);
  const each = (n: number, len: number, f: (x: number, i: number) => void) => { for (let i = 0; i < n; i++) f(((i + 0.5) / n - 0.5) * len, i); };
  const pic = (uv: UV | undefined, x: number, y: number, z: number, pw: number, ph: number, k = 1) => {
    if (uv) M.quad('sign', 0xffffff, [x + pw / 2, y, z], [-pw, 0, 0], [0, ph, 0], uv, k); else p.face(0x30343a, x, y, z, pw, ph);
  };
  const legs = (col: number, lw: number, ld: number, top: number, t = 0.05, m: Mat = 'wood') => { for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(col, i * (lw / 2 - t), 0, j * (ld / 2 - t), t, top, t, m); };
  const shrub = (x: number, y: number, z: number, r: number, k: number, flowers = false) => {
    const n = fine ? 8 : 3;
    for (let i = 0; i < n; i++) { const a = i * 2.4 + k, o = i ? r * (0.35 + (i % 3) * 0.15) : 0, s = r * (0.4 + p.r(i, k) * 0.2); p.ball(shade(LEAF[(i + k) % 4], 0.8 + p.r(k, i) * 0.3), x + Math.cos(a) * o, y + r * (0.35 + (1 - o / r) * 0.6), z + Math.sin(a) * o * 0.8, s, s * 0.8, s, 'paint', 6); }
    if (flowers && fine) for (let i = 0; i < 6; i++) { const a = i * 1.1 + k; p.ball(BLOOM[(k + v) % 6], x + Math.cos(a) * r * 0.75, y + r * (0.8 + (i % 3) * 0.25), z + Math.sin(a) * r * 0.75, 0.05, 0.04, 0.05, 'paint', 5); }
  };
  switch (what) {
    case 'parasol': {
      p.cyl(IRON, 0, 0, 0, 0.25, 0.03, 0.25, 'metal'); p.cyl(TEAK, 0, 0.71, 0, hw, 0.04, hw, 'wood', 16);
      if (text === 'bare') { p.cyl(IRON, 0, 0, 0, 0.04, 0.71, 0.04, 'metal', 6); break; }
      p.cyl(IRON, 0, 0, 0, 0.025, 2.3, 0.025, 'metal', 6);
      M.cyl('fabric', c, 0, 2.05, 0, 1.25, 0.4, 0.04, 8);
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * 6.2832, t = 1.25 * Math.tan(Math.PI / 8), r = 1.25 * Math.cos(Math.PI / 8);
        const o: [number, number, number] = [Math.cos(a) * r + Math.sin(a) * t, 2.04, Math.sin(a) * r - Math.cos(a) * t];
        M.quad('fabric', shade(c, i % 2 ? 0.75 : 0.85), o, [-Math.sin(a) * 2 * t, 0, Math.cos(a) * 2 * t], [0, -0.14, 0]);
        M.quad('fabric', shade(c, i % 2 ? 0.75 : 0.85), o, [0, -0.14, 0], [-Math.sin(a) * 2 * t, 0, Math.cos(a) * 2 * t]);
      }
      M.quad('fabric', shade(c, 0.7), [-0.85, 2.1, -0.85], [1.7, 0, 0], [0, 0, 1.7]);
      break;
    }
    case 'patiochair': {
      legs(IRON, w, d, 0.42, 0.035, 'metal'); p.box(IRON, 0, 0.4, 0, w, 0.04, d, 'metal');
      p.soft(c, 0, 0.44, 0, w - 0.04, 0.07, d - 0.04, 0.03, 'fabric');
      for (const s of [-1, 1]) { p.box(IRON, s * (hw - 0.03), 0.42, hd - 0.03, 0.035, h - 0.42, 0.035, 'metal'); p.box(IRON, s * (hw - 0.02), 0.62, 0, 0.04, 0.03, d, 'metal'); }
      for (let i = 0; i < 3; i++) p.box(TEAK, 0, 0.55 + i * ((h - 0.55) / 3), hd - 0.04, w - 0.06, (h - 0.55) / 3 - 0.03, 0.03, 'wood');
      break;
    }
    case 'patiosofa': {
      legs(IRON, w, d, 0.2, 0.05, 'metal'); p.box(0x5a4a3c, 0, 0.15, 0, w, 0.18, d, 'fabric');
      p.box(0x5a4a3c, 0, 0.33, hd - 0.07, w, h - 0.33, 0.14, 'fabric');
      for (const s of [-1, 1]) p.box(0x5a4a3c, s * (hw - 0.07), 0.33, 0, 0.14, 0.28, d, 'fabric');
      const n = Math.max(1, Math.round((w - 0.28) / 0.65)), cw = (w - 0.28) / n;
      each(n, w - 0.28, (x) => { p.soft(c, x, 0.33, -0.06, cw - 0.02, 0.13, d - 0.16, 0.05, 'fabric'); p.soft(shade(c, 0.95), x, 0.44, hd - 0.22, cw - 0.03, h - 0.42, 0.16, 0.06, 'fabric'); });
      break;
    }
    case 'firepit': {
      p.cyl(0x8a847a, 0, 0, 0, hw, h, hw, 'stone', 16); p.cyl(0x6a645c, 0, h, 0, hw + 0.04, 0.06, hw + 0.04, 'stone', 16);
      p.cyl(0x2a2420, 0, h + 0.06, 0, hw * 0.7, 0.01, hw * 0.7, 'paint', 14);
      for (let i = 0; i < 5; i++) { const a = i * 1.26; p.cyl(i % 2 ? 0xe87a20 : 0xf0b040, Math.cos(a) * hw * 0.25, h + 0.06, Math.sin(a) * hw * 0.25, 0.09, 0.22 + (i % 3) * 0.08, 0.01, 'glow', 6); }
      break;
    }
    case 'bed': {
      p.box(c, 0, 0, 0, w, 0.5, d, text === 'stone' ? 'stone' : 'wood'); p.top(0x3a2c20, 0, 0.505, 0, w - 0.1, d - 0.1);
      const n = Math.max(1, Math.round(w / 0.6));
      each(n, w - 0.2, (x, i) => shrub(x, 0.5, 0, Math.min(0.32, hd * 0.9), i + v, i % 2 === 0));
      break;
    }
    case 'grill': {
      p.box(0x8a847a, 0, 0, 0, w, 0.88, d, 'stone'); p.box(0x5a5a5c, 0, 0.88, 0, w + 0.04, 0.05, d + 0.04, 'stone');
      p.steel(0, 0.93, 0.02, 0.9, 0.12, d - 0.1); p.soft(STEEL, 0, 1.05, 0.06, 0.9, 0.25, d - 0.2, 0.1, 'metal');
      p.steel(0, 1.1, -hd + 0.08, 0.7, 0.03, 0.03, DEEP);
      p.face(STEEL, 0, 0.2, -hd - 0.004, 0.8, 0.5, 'metal');
      each(4, 0.7, (x) => p.disc(IRON, x, 0.99, -hd + 0.066, 0.025));
      break;
    }
    case 'picnic': {
      for (let i = 0; i < 5; i++) p.box(shade(TEAK, 0.9 + (i % 2) * 0.1), 0, 0.72, -0.32 + i * 0.16, w, 0.04, 0.15, 'wood');
      for (const s of [-1, 1]) {
        p.box(TEAK, 0, 0.42, s * (hd - 0.15), w, 0.04, 0.28, 'wood');
        for (const t of [-1, 1]) p.rod(shade(TEAK, 0.8), [s * (hw - 0.3), 0, t * (hd - 0.15)], [s * (hw - 0.3), 0.72, t * 0.2], 0.07, 'wood');
        p.box(shade(TEAK, 0.8), s * (hw - 0.3), 0.36, 0, 0.06, 0.06, d - 0.05, 'wood');
      }
      break;
    }
    case 'cornhole': {
      for (const s of [-1, 1]) p.box(TEAK, s * (hw - 0.05), 0, hd - 0.1, 0.05, 0.28, 0.05, 'wood');
      M.quad('paint', c, [-hw, 0.3, hd], [w, 0, 0], [0, -0.22, -d]); M.quad('paint', 0xe8602c, [-0.08, 0.305, hd], [0.16, 0, 0], [0, -0.22, -d]);
      p.box(TEAK, 0, 0, -hd + 0.03, w, 0.08, 0.06, 'wood');
      break;
    }
    case 'lounger': {
      legs(TEAK, w, d, 0.25, 0.05); p.box(TEAK, 0, 0.22, 0, w, 0.06, d, 'wood');
      p.soft(c, 0, 0.28, -d * 0.15, w - 0.06, 0.08, d * 0.66, 0.03, 'fabric');
      M.quad('fabric', c, [hw - 0.03, 0.34, d * 0.18], [-w + 0.06, 0, 0], [0, 0.4, d * 0.3]);
      M.quad('wood', TEAK, [-hw, 0.3, d * 0.2], [w, 0, 0], [0, 0.4, d * 0.3]);
      break;
    }
    case 'karaoke': {
      p.box(0x1e1c22, 0, 0, 0, w * 0.6, 0.55, d, 'gloss'); p.face(c, 0, 0.05, -hd - 0.004, w * 0.6, 0.03, 'glow');
      p.box(IRON, 0, 0.9, hd - 0.05, w * 0.62, h - 0.9, 0.06); pic(A && lyrics(A, v), 0, 0.94, hd - 0.084, w * 0.62 - 0.08, h - 0.98, 1.3);
      for (const s of [-1, 1]) { p.box(0x1a1a1c, s * (hw - 0.2), 0, 0, 0.4, 1.1, d * 0.8); p.disc(0x3a3a3e, s * (hw - 0.2), 0.35, -d * 0.4 - 0.004, 0.14); p.disc(0x3a3a3e, s * (hw - 0.2), 0.8, -d * 0.4 - 0.004, 0.08); }
      for (const s of [-1, 1]) { p.rod(IRON, [s * 0.3, 0.58, -0.1], [s * 0.45, 0.58, 0.05], 0.03); p.ball(STEEL, s * 0.46, 0.59, 0.06, 0.035, 0.035, 0.035, 'metal', 6); }
      break;
    }
    case 'banquette': {
      p.box(0x1e1c22, 0, 0, 0, w, 0.3, d - 0.06); p.face(shade(c, 1.4), 0, 0.04, -hd + 0.026, w - 0.1, 0.03, 'glow');
      p.soft(c, 0, 0.3, -0.08, w, 0.16, d - 0.16, 0.06, 'fabric');
      const n = Math.max(2, Math.round(w / 0.4));
      each(n, w, (x) => p.soft(shade(c, 0.92), x, 0.4, hd - 0.1, w / n, h - 0.4, 0.2, 0.06, 'fabric'));
      break;
    }
    case 'glowtable': {
      p.box(0x1e1c22, 0, 0, 0, w - 0.1, h - 0.05, d - 0.1, 'gloss'); p.box(c, 0, h - 0.07, 0, w - 0.04, 0.03, d - 0.04, 'glow'); p.box(0x2a2830, 0, h - 0.04, 0, w, 0.04, d, 'gloss');
      for (let i = 0; i < 3; i++) p.cyl(0xc8d8e0, -hw * 0.5 + i * hw * 0.5, h, (i % 2) * 0.15 - 0.07, 0.035, 0.12, 0.04, 'gloss', 8);
      break;
    }
    case 'lowtable': legs(IRON, w, d, h, 0.04, 'metal'); p.box(TEAK, 0, h - 0.05, 0, w, 0.05, d, 'wood'); break;
    case 'neon': {
      p.box(0x1a1820, 0, 0, hd - 0.01, w, h, 0.02);
      for (let i = 0; i < 5; i++) p.rod(i % 2 ? c : 0x40c8e8, [-hw + 0.1 + (i * (w - 0.2)) / 5, i % 2 ? h - 0.1 : 0.1, -0.01], [-hw + 0.1 + ((i + 1) * (w - 0.2)) / 5, i % 2 ? 0.1 : h - 0.1, -0.01], 0.035, 'glow');
      break;
    }
    case 'bleacher': {
      const n = Math.max(1, Math.round(d / 0.75)), up = text === 'raised' ? 1 : 0, rise = n + up > 1 ? (h - 0.45) / (n + up - 1) : 0, dd = d / n;
      for (let i = 0; i < n; i++) {
        const z = -hd + (i + 0.5) * dd, y = (i + up) * rise;
        if (y > 0) p.box(0x8a8680, 0, 0, z, w, y, dd, 'concrete');
        p.box(c, 0, y + 0.4, z + dd * 0.2, w, 0.05, 0.3, 'wood');
        each(Math.max(2, Math.round(w / 2)), w - 0.2, (x) => p.box(DEEP, x, y, z + dd * 0.2, 0.05, 0.4, 0.25, 'metal'));
      }
      break;
    }
  }
}

export function drawRest(S: Stage) {
  for (const it of S.plan.items) {
    if (it.kind !== 'custom' || it.model || !it.src?.startsWith('rest:')) continue;
    const m = new Mesher();
    drawPiece(m, it, S.atlas, !S.low);
    S.M.place(it.x, it.y, it.z, it.yaw).add(m);
  }
  S.M.place();
}
