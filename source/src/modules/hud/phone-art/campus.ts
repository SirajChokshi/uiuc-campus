import { al, dark, lite, mix, SERIF, TAU, type P } from './paint.ts';
import { blockI, bokeh, bricks, cam, cloud, column, foliage, grass, lamp, LEAF, limb, NAVY, ORANGE, person, rays, sash, sitter, sky, STONE, tree, treeline, wisps } from './kit.ts';

const HAZE = '#c9d6dc';
const far = (c: string, t: number) => mix(c, HAZE, t);

function daySky(p: P, y: number) {
  sky(p, y, '#3f78b8', '#78a8d4', '#c4dbe6', '#f1e6d2');
  wisps(p, 8, 10, y - 40, '#ffffff', 0.35);
}

export function quad(p: P) {
  const hz = 150;
  daySky(p, hz);
  cloud(p, 90, 62, 150, 26); cloud(p, 300, 44, 120, 20, '#fff8ee', '#b4c2d8', 0.8); 
  if (p.t < -20) cloud(p, 160, p.t * 0.5, 180, 30);
  p.glow(40, 30, 200, '#ffe2b0', 0.35);

  const C = cam(200, hz - 14, 260, 2.2);
  const fx = 200, fy = 152, br = far('#a0604a', 0.22), st = far('#ece2cc', 0.1);
  treeline(p, fy, 26, far('#3d5a3a', 0.45), far('#6f8a4a', 0.45));
  p.rect(fx - 34, fy - 62, 68, 30, p.hz(fx - 34, fx + 34, lite(br, 0.15), br, dark(br, 0.3)));
  p.dabs(9, al(st, 0.6), 1.2, (i) => { const x = fx + Math.sin((i - 4) / 5.2) * 34; return [x, fy - 60, x, fy - 40]; });
  p.rect(fx - 36, fy - 64, 72, 3.5, st);
  p.rect(fx - 33, fy - 68, 66, 4, '#4a5058');
  p.dabs(14, '#c9b48a', 1.4, (i) => { const x = fx + Math.sin((i - 6.5) / 8) * 32; return [x, fy - 67, x, fy - 65]; });
  p.d(`M${fx - 33} ${fy - 68} C${fx - 30} ${fy - 86} ${fx - 12} ${fy - 92} ${fx} ${fy - 92} C${fx + 12} ${fy - 92} ${fx + 30} ${fy - 86} ${fx + 33} ${fy - 68}Z`);
  p.fill(p.rad(fx - 14, fy - 86, 2, 50, '#c3ccd0', '#7d8a94', '#4c5560'));
  p.clip(() => { for (let i = -5; i <= 5; i++) { const x = Math.sin(i / 3.6) * 33; p.arc([fx + x, fy - 68, fx + x * 0.8, fy - 82, fx + x * 0.2, fy - 92], 'rgba(40,48,58,0.35)', 0.8); } });
  p.rect(fx - 5, fy - 97, 10, 6, '#7d918a'); p.rect(fx - 6, fy - 98, 12, 1.6, '#a9b8b0'); p.ell(fx, fy - 101, 2.4, 3.4, '#7d918a');
  for (const s of [-1, 1]) {
    const x = s < 0 ? fx - 62 : fx + 30;
    p.rect(x, fy - 30, 32, 30, s < 0 ? lite(br, 0.08) : dark(br, 0.12));
    p.rect(x - 1, fy - 33, 34, 4, st);
    for (let i = 0; i < 3; i++) p.rect(x + 5 + i * 9, fy - 24, 4.5, 12, '#4c4a4c');
  }
  p.rect(fx - 32, fy - 44, 64, 44, br);
  p.rect(fx - 34, fy - 48, 68, 6, st); p.rect(fx - 30, fy - 53, 60, 5, dark(st, 0.08));
  p.rect(fx - 22, fy - 40, 44, 32, '#5a3c34');
  for (let i = -1; i <= 1; i++) { p.d(`M${fx + i * 13 - 4} ${fy - 8} L${fx + i * 13 - 4} ${fy - 24} Q${fx + i * 13} ${fy - 32} ${fx + i * 13 + 4} ${fy - 24} L${fx + i * 13 + 4} ${fy - 8}Z`); p.fill('#3a3034'); }
  for (const x of [-20, -16, -7, 7, 16, 20]) column(p, fx + x, fy - 42, fy - 8, 3.4, st);
  for (const s of [-1, 1]) { p.rect(fx + s * 27 - 4, fy - 42, 8, 34, s < 0 ? st : dark(st, 0.12)); p.ring(fx + s * 27, fy - 34, 2.2, 2.2, dark(st, 0.3), 0.8); }
  p.poly([fx - 24, fy - 8, fx + 24, fy - 8, fx + 30, fy + 2, fx - 30, fy + 2], '#d6cfc0');
  p.dabs(4, 'rgba(90,80,70,0.3)', 0.6, (i) => [fx - 25 - i, fy - 6 + i * 2, fx + 25 + i, fy - 6 + i * 2]);

  for (const s of [-1, 1]) {
    const X = s * 34;
    for (const [z0, z1, hh] of [[150, 110, 13], [100, 62, 14], [54, 24, 15]]) {
      const haze = Math.min(0.4, z0 / 400), wall = far(s < 0 ? '#b06a4c' : '#7a4636', haze), roofc = far(s < 0 ? '#6a5a58' : '#4a4044', haze);
      p.poly(C.q(X, 0, z1, X, hh, z1, X, hh, z0, X, 0, z0), wall);
      p.poly(C.q(X, hh, z1, X + s * 6, hh + 5, z1 + 4, X + s * 6, hh + 5, z0 - 4, X, hh, z0), roofc);
      p.poly(C.q(X, hh - 1, z1, X, hh, z1, X, hh, z0, X, hh - 1, z0), far(STONE, haze));
      p.poly(C.q(X, 0, z1, X, 1.6, z1, X, 1.6, z0, X, 0, z0), far(dark(STONE, 0.15), haze));
      const g = p.g; g.beginPath();
      for (let z = z1 + 2; z < z0 - 2; z += 4) for (let f = 0; f < 3; f++) {
        const q = C.q(X, 3 + f * 3.6, z, X, 5.4 + f * 3.6, z, X, 5.4 + f * 3.6, z + 1.8, X, 3 + f * 3.6, z + 1.8);
        g.moveTo(q[0], q[1]); g.lineTo(q[2], q[3]); g.lineTo(q[4], q[5]); g.lineTo(q[6], q[7]); g.closePath();
      }
      p.fill(far('#3a3c48', haze));
    }
  }

  grass(p, fy, '#9aa860', '#4f7a34', 200);
  p.band(fy - 6, fy + 14, p.v(fy - 6, fy + 14, al(HAZE, 0), al('#f4e8cc', 0.35), al(HAZE, 0)));
  for (let i = -12; i < 12; i += 2) p.poly(C.q(i * 3, 0, 120, i * 3 + 3, 0, 120, i * 3 + 3, 0, 2.5, i * 3, 0, 2.5), 'rgba(255,255,200,0.05)');

  const walk = '#cfc2aa';
  const path = (pts: number[]) => { p.poly(pts, p.v(fy, 300, '#e2d4b8', walk, '#a89a86')); };
  path(C.q(-60, 0, 40, 60, 0, 40, 60, 0, 35, -60, 0, 35));
  for (const s of [-1, 1]) path(C.q(s * 2, 0, 16, s * 40, 0, 60, s * 46, 0, 60, s * 4, 0, 14));
  for (const s of [-1, 1]) path(C.q(s * 21, 0, 200, s * 25, 0, 200, s * 25, 0, 2, s * 21, 0, 2));
  path(C.q(-2.2, 0, 300, 2.2, 0, 300, 2.2, 0, 1.5, -2.2, 0, 1.5));
  p.path(C.q(-2.2, 0, 300, 2.2, 0, 300, 2.2, 0, 1.5, -2.2, 0, 1.5));
  p.clip(() => {
    p.tex('mottle', p.l, fy, p.w, p.b - fy, 0.14, 1.5);
    p.tex('speck', p.l, fy, p.w, p.b - fy, 0.25, 0.8);
    const zs = [3, 4, 5, 6.5, 8, 10, 12.5, 15, 18, 22, 27, 33, 40, 50, 62];
    p.dabs(zs.length, 'rgba(90,75,60,0.28)', 0.9, (i) => C.q(-3, 0, zs[i], 3, 0, zs[i]));
    p.dabs(1, 'rgba(90,75,60,0.25)', 0.9, () => C.q(0, 0, 2, 0, 0, 80));
  });
  for (const s of [-1, 1]) p.line(C.q(s * 2.2, 0, 200, s * 2.2, 0, 1.5), 'rgba(40,60,25,0.5)', 1.2);

  const rows = [130, 100, 78, 62, 50, 40, 32, 25, 19, 14.5];
  for (const z of rows) for (const s of [-1, 1]) {
    const [x, y] = C.pr(s * (17 + (z % 3)), 0, z + (s > 0 ? 3 : 0)), h = C.s(z) * 14;
    if (x + h * 0.4 < p.l || x - h * 0.4 > p.r) continue;
    const haze = Math.max(0, Math.min(0.4, (z - 15) / 220));
    p.shadow(x + h * 0.25, y, h * 0.45, h * 0.07, 0.35, '#14261a');
    tree(p, x, y, h, (z > 60 ? [LEAF[0], LEAF[2], LEAF[3]] : LEAF).map((c) => far(c, Math.round(haze * 10) / 10)), -0.7, far('#4a3a30', haze), 0.55);
  }
  p.mul(1, () => {
    for (let i = 0; i < 26; i++) { const y = p.rnd(200, p.b), t = (y - 150) / 150; p.soft(p.rnd(p.l, 260 + t * 60), y, p.rnd(25, 60) * t * 1.3, p.rnd(5, 10) * t * 1.3, '#6a78a0', 0.4, 0.4); }
    for (let i = 0; i < 12; i++) { const y = p.rnd(190, 260), t = (y - 150) / 150; p.soft(p.rnd(280, p.r), y, 50 * t * 1.3, 7 * t * 1.3, '#6a78a0', 0.35, 0.4); }
  });
  p.add(1, () => { for (let i = 0; i < 30; i++) { const y = p.rnd(210, p.b), t = (y - 150) / 150; p.soft(p.rnd(p.l, 300), y, p.rnd(4, 12) * t, p.rnd(1.5, 3) * t, '#ffd890', 0.14, 0.2); } });

  for (const z of [60, 36, 22, 13]) for (const s of [-1, 1]) { const [x, y] = C.pr(s * 3.4, 0, z + (s > 0 ? 4 : 0)); lamp(p, x, y, C.s(z) * 4.2); }

  const blanket = (x: number, z: number, c: string) => p.poly(C.q(x - 1.2, 0, z + 1, x + 1.2, 0, z + 1.2, x + 1.4, 0, z - 0.6, x - 1, 0, z - 0.8), c);
  blanket(-7, 16, '#d8cfc0'); blanket(8, 20, '#c8553a'); blanket(-11, 28, '#3d5a8a');
  for (const [x, z, c] of [[-11, 28, '#e8e2d6'], [-10, 28.5, ORANGE], [7.6, 20, '#e8e2d6'], [8.6, 20.4, NAVY], [-7.4, 16, '#d8a848'], [-6.4, 16.3, '#5d7f9e']] as const) { const [a, b] = C.pr(x, 0, z); sitter(p, a, b, C.s(z) * 0.95, c); }
  const walkers: [number, number, string?, string?][] = [[0.5, 90], [-1.2, 70], [1.4, 55], [-0.4, 44], [1.8, 34, ORANGE], [-1.6, 27, '#e8e2d6', '#7a3030'], [-0.8, 26.5, NAVY], [12, 30], [-14, 38], [1.0, 15, '#5d7f9e', '#2c3038'], [-1.0, 9.5, ORANGE, NAVY], [-0.2, 9.8, '#e8e2d6', '#6a3030'], [5.5, 12, '#3c3f48', '#8a6a3a']];
  for (const [x, z, top, pack] of walkers) { const [a, b] = C.pr(x, 0, z); person(p, a, b, C.s(z) * 1.75, { top, pack, long: z === 9.5 ? true : z === 9.8 ? false : undefined }); }

  p.blur(2.5, () => {
    foliage(p, p.l + 20, p.t + 5, 130, 62, LEAF.slice(0, 4), 0.5, 0.6, 0.4);
    foliage(p, p.r - 10, p.t - 5, 110, 50, LEAF.slice(0, 4), -0.6, 0.5, 0.4);
  });
  rays(p, p.l - 20, p.t - 20, 0.6, 0.3, 420, '#ffe0a0', 0.07);
  p.glow(60, 60, 160, '#ffd9a0', 0.18);
}

export function union(p: P) {
  const base = 232, eave = 128, cx = 200;
  sky(p, base + 20, '#2f6cb4', '#5f9ad2', '#a9cde6', '#e8e6da');
  cloud(p, 70, 70, 130, 26); cloud(p, 335, 52, 120, 22); cloud(p, 250, 100, 90, 10, '#fff', '#c0cce0', 0.5);
  if (p.t < -20) cloud(p, 120, p.t * 0.5, 180, 30);
  const brick = '#a85a3e', white = '#f6f1e6', roof = '#6a4638';
  const L = Math.min(-60, p.l - 60), R = Math.max(460, p.r + 60);
  p.g.save(); p.g.translate(cx, 22); p.g.scale(0.94, 0.94); p.g.translate(-cx, 0);
  const keep = [p.l, p.r, p.b, p.t]; p.l = cx + (p.l - cx) / 0.94; p.r = cx + (p.r - cx) / 0.94; p.b = (p.b - 22) / 0.94; p.t = (p.t - 22) / 0.94;

  for (const x of [70, 330, -60, 460]) { bricks(p, x - 9, 78, 18, 40, dark(brick, 0.08), 2.4); p.rect(x + 3, 78, 6, 40, 'rgba(30,20,40,0.3)'); p.rect(x - 11, 75, 22, 4, white); p.rect(x - 10, 84, 20, 2, dark(brick, 0.3)); }
  p.poly([L, eave, L + 60, 96, R - 60, 96, R, eave], p.v(96, eave, lite(roof, 0.12), dark(roof, 0.15)));
  p.clip(() => { p.tex('streak', L, 96, R - L, 32, 0.3, 0.6); p.tex('mottle', L, 96, R - L, 32, 0.25, 0.8); p.dabs(10, 'rgba(20,10,10,0.18)', 0.7, (i) => [L, 99 + i * 3, R, 99 + i * 3]); });
  for (let i = -12; i <= 12; i++) {
    if (Math.abs(i) < 2) continue;
    const x = cx + i * 30 + (i > 0 ? 8 : -8);
    if (x < p.l - 10 || x > p.r + 10) continue;
    p.poly([x + 7, 106, x + 16, 112, x + 16, 124, x + 7, 124], 'rgba(20,10,10,0.4)');
    p.rect(x - 7, 106, 14, 18, white); p.rect(x + 5, 106, 2, 18, '#c8c2b8');
    sash(p, x - 4, 108, 8, 13, { arch: true, cols: 2, rows: 3 });
    p.poly([x - 9, 107, x, 99, x + 9, 107], white); p.poly([x - 5, 106, x, 101.5, x + 5, 106], '#d6cfc2');
  }

  const cw = (w: number, y0: number, y1: number) => {
    p.rect(cx - w, y0, w * 2, y1 - y0, white);
    p.rect(cx - w, y0, w * 0.42, y1 - y0, '#e6e0d6');
    p.rect(cx + w * 0.58, y0, w * 0.42, y1 - y0, '#b9bcc8');
    p.rect(cx - w, y0, w * 2, 4, p.v(y0, y0 + 4, 'rgba(60,60,90,0.35)', 'rgba(60,60,90,0)'));
  };
  const cornice = (w: number, y: number) => { p.rect(cx - w, y, w * 2, 3.2, white); p.rect(cx + w * 0.55, y, w * 0.45, 3.2, '#c4c6d0'); p.rect(cx - w, y + 3.2, w * 2, 1, 'rgba(60,60,90,0.4)'); };
  p.rect(cx - 60, 90, 120, 1.8, white);
  p.dabs(40, white, 1.1, (i) => [cx - 59 + i * 3, 91, cx - 59 + i * 3, 97]);
  cw(24, 92, 104);
  cw(19, 64, 94); cornice(22, 92); cornice(22, 62);
  for (const s of [-1, 1]) p.rect(cx + s * 11 - 1.2, 66, 2.4, 26, s < 0 ? '#fffdf6' : '#d8d6d4');
  p.dot(cx, 79, 9.5, '#c9c2b4'); p.dot(cx, 79, 8.3, p.rad(cx - 2, 77, 1, 10, '#a9cfe4', '#6f9fc0'));
  p.ring(cx, 79, 8.3, 8.3, '#b08a40', 1.1);
  p.dabs(12, '#f4ecd8', 0.8, (i) => { const a = (i / 12) * TAU; return [cx + Math.cos(a) * 6, 79 + Math.sin(a) * 6, cx + Math.cos(a) * 7.2, 79 + Math.sin(a) * 7.2]; });
  p.line([cx - 3.5, 77, cx, 79, cx + 1.5, 73.5], '#2c3440', 1.1);
  cw(14, 36, 62); cornice(17, 34);
  const arch = (x: number, y: number, w: number, h: number) => { const g = p.g; g.beginPath(); g.moveTo(x - w / 2, y + h); g.lineTo(x - w / 2, y + w / 2); g.arc(x, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w / 2, y + h); g.closePath(); };
  arch(cx, 40, 11, 19); p.fill(p.v(40, 59, '#2a3446', '#4a5468'));
  p.shape(`M${cx - 3} 52 Q${cx - 3} 45 ${cx} 45 Q${cx + 3} 45 ${cx + 3} 52 L${cx + 4} 54 L${cx - 4} 54Z`, '#b08a40');
  for (const s of [-1, 1]) { arch(cx + s * 11, 42, 3, 16); p.fill(s < 0 ? '#4a5468' : '#2a3040'); }
  p.dabs(6, white, 0.8, (i) => [cx - 5 + i * 2, 56, cx - 5 + i * 2, 59]);
  cw(10, 29, 34);
  p.shape(`M${cx - 12} 30 C${cx - 12} 20 ${cx - 3} 20 ${cx - 1.5} 12 L${cx + 1.5} 12 C${cx + 3} 20 ${cx + 12} 20 ${cx + 12} 30Z`, p.hz(cx - 12, cx + 12, '#a0505a', '#6e2e36', '#3e1a24'));
  p.line([cx, 13, cx, -2], '#3a3a40', 1.1); p.dot(cx, 11, 2.4, '#d8b050'); p.dot(cx - 0.7, 10.3, 0.9, '#fff0b0');
  p.line([cx - 8, 3, cx + 8, 3], '#3a3a40', 1); p.poly([cx + 10, 3, cx + 6, 1.3, cx + 6, 4.7], '#3a3a40'); p.poly([cx - 9, 1, cx - 5, 3, cx - 9, 5], '#3a3a40');
  p.line([cx - 4, 7, cx + 4, 7], '#3a3a40', 0.7);

  bricks(p, L, eave, R - L, base - eave, brick, 2.6);
  p.rect(L, base - 12, R - L, 12, p.v(base - 12, base, '#d8cfbc', '#b0a690'));
  p.rect(L, 196, R - L, 3, '#e6dcc8');
  for (let i = -14; i <= 14; i++) {
    if (Math.abs(i) < 2) continue;
    const x = cx + i * 30 + (i > 0 ? 8 : -8) - 7;
    if (x < p.l - 20 || x > p.r + 10) continue;
    sash(p, x, 139, 14, 18, { rows: 4 });
    sash(p, x, 167, 14, 22, { rows: 5 });
    p.poly([x - 3, 165, x + 17, 165, x + 15, 161, x - 1, 161], '#e6dcc8');
    sash(p, x, 204, 14, 15, { rows: 3, lit: i % 4 === 1 });
  }
  p.rect(L, eave + 4, R - L, 8, p.v(eave + 4, eave + 12, 'rgba(40,15,20,0.45)', 'rgba(40,15,20,0)'));
  p.rect(L, eave - 2, R - L, 6, white); p.rect(L, eave + 3, R - L, 1.5, '#cfc8bc');
  p.dabs(Math.ceil((R - L) / 4), '#b8b0a4', 1.4, (i) => [L + i * 4, eave + 4.5, L + i * 4, eave + 6]);

  p.rect(cx + 52, eave, 8, base - eave, p.hz(cx + 52, cx + 60, 'rgba(40,15,25,0.45)', 'rgba(40,15,25,0)'));
  bricks(p, cx - 52, eave, 104, base - eave - 12, lite(brick, 0.05), 2.6);
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) p.rect(cx + s * 52 - (s > 0 ? (i % 2 ? 6 : 9) : 0), eave + 8 + i * 7.2, i % 2 ? 6 : 9, 5.6, s > 0 ? '#d8cfbc' : '#ece3d0');
  p.poly([cx - 58, eave, cx, eave - 26, cx + 58, eave], white);
  p.poly([cx - 46, eave - 3, cx, eave - 22, cx + 46, eave - 3], p.v(eave - 22, eave, dark(brick, 0.3), brick));
  p.dot(cx, eave - 10, 6, white); p.dot(cx, eave - 10, 4.2, '#34404e'); p.line([cx - 4, eave - 10, cx + 4, eave - 10], white, 0.6); p.line([cx, eave - 14, cx, eave - 6], white, 0.6);
  p.rect(cx - 58, eave, 116, 6, white); p.rect(cx - 52, eave + 6, 104, 7, p.v(eave + 6, eave + 13, 'rgba(40,15,20,0.45)', 'rgba(40,15,20,0)'));
  for (const i of [-1, 0, 1]) { sash(p, cx + i * 26 - 7, 141, 14, 16); sash(p, cx + i * 26 - 7, 166, 14, 20, { arch: true }); }
  for (const s of [-1, 1]) {
    const x = cx + s * 39;
    p.rect(x - 4, 142, 11, 40, 'rgba(40,10,10,0.3)');
    p.poly([x - 6, 140, x + 6, 140, x + 6, 180, x, 175, x - 6, 180], p.hz(x - 6, x + 6, lite(ORANGE, 0.15), dark(ORANGE, 0.15)));
    blockI(p, x, 156, 14, NAVY, '#fff');
  }
  p.rect(cx - 40, 194, 80, base - 194, p.v(194, base, '#4a2a24', '#7a4434'));
  for (const i of [-1, 0, 1]) {
    const x = cx + i * 22;
    arch(x, 200, 15, 32); p.fill(white); arch(x, 202, 11, 30); p.fill(p.v(202, 232, '#ffd890', '#c8783a'));
    p.rect(x - 5.5, 210, 11, 1.5, white); p.rect(x - 0.6, 210, 1.2, 22, white);
    p.rect(x - 5.5, 222, 11, 10, '#e8e0d0');
  }
  p.poly([cx + 40, 196, cx + 52, 204, cx + 52, base, cx + 40, base], 'rgba(40,15,25,0.35)');
  for (const x of [-38, -32, -11, 11, 32, 38]) column(p, cx + x, 198, base, 5, white);
  p.rect(cx - 45, 189, 90, 9, white); p.rect(cx - 45, 196, 90, 2, '#cfc8bc'); p.rect(cx - 47, 188, 94, 2.5, '#fffaf0');
  p.text('ILLINI UNION', cx, 195.6, 5.2, '#5a5048', { font: SERIF, max: 60 });
  p.rect(cx - 44, 182, 88, 1.6, white); p.dabs(30, white, 1, (i) => [cx - 43 + i * 3, 183, cx - 43 + i * 3, 188]);

  p.screen(0.5, () => p.rect(L, 90, R - L, base - 90, p.lin(0, 100, 400, 240, 'rgba(255,190,120,0.5)', 'rgba(255,190,120,0)')));
  p.mul(0.5, () => p.rect(L, 90, R - L, base - 90, p.lin(150, 100, 420, 240, 'rgba(90,90,140,0)', 'rgba(90,90,140,0.6)')));

  grass(p, base, '#7f9a48', '#4a7432', 220);
  const C = cam(cx, 170, 300, 4);
  p.poly(C.q(-6, 0, 19.4, 6, 0, 19.4, 3.6, 0, 6, 3.6, 0, 1, -3.6, 0, 1, -3.6, 0, 6), p.v(base, 300, '#c9a48c', '#a8786a'));
  p.clip(() => { p.tex('speck', -200, base, 800, p.b - base, 0.3); p.tex('mottle', -200, base, 800, p.b - base, 0.15, 1.5); p.dabs(16, 'rgba(80,40,30,0.2)', 0.8, (i) => C.q(-9 + i * 1.2, 0, 20, -9 + i * 1.2, 0, 5)); p.dabs(10, 'rgba(80,40,30,0.2)', 0.8, (i) => C.q(-10, 0, 19 - i * i * 0.15 - i * 0.3, 10, 0, 19 - i * i * 0.15 - i * 0.3)); });
  for (let i = 0; i < 4; i++) { p.rect(cx - 50 - i * 4, base + i * 3, 100 + i * 8, 3, i % 2 ? '#d6cebf' : '#e6dfd0'); p.rect(cx - 50 - i * 4, base + i * 3 + 2, 100 + i * 8, 1, 'rgba(80,70,60,0.35)'); }
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const x = cx + s * (70 + i * 26); if (x > p.l - 30 && x < p.r + 30) foliage(p, x, base + 2, 18, 9, [LEAF[0], LEAF[2], LEAF[3]]); }
  for (const [x, y] of [[96, 252], [306, 254], [52, 266]]) {
    p.shadow(x + 8, y + 2, 22, 4, 0.4);
    p.line([x, y, x, y - 26], '#555', 1);
    p.ell(x, y - 9, 9, 2.4, '#2c4fa8'); p.line([x - 5, y - 8, x - 6, y], '#24408a', 1); p.line([x + 5, y - 8, x + 6, y], '#24408a', 1);
    for (const s of [-1, 1]) { p.line([x + s * 13, y - 14, x + s * 13, y, x + s * 13, y - 6, x + s * 9, y - 6, x + s * 9, y], '#2c4fa8', 1.2); }
    p.shape(`M${x - 18} ${y - 22} Q${x} ${y - 36} ${x + 18} ${y - 22} Q${x} ${y - 19} ${x - 18} ${y - 22}Z`, p.hz(x - 18, x + 18, '#fffaf0', '#e8e2d8', '#b8b8c0'));
  }
  sitter(p, 110, 254, 13, ORANGE); sitter(p, 320, 256, 13, NAVY);
  for (const [x, y, h, c, k] of [[186, 246, 17, NAVY], [214, 247, 17, '#e8e2d6'], [232, 262, 24, '#8c3b3b', '#333'], [170, 276, 32, ORANGE, '#2c3038'], [184, 279, 33, '#e8e2d6', NAVY]] as [number, number, number, string, string?][]) person(p, x, y, h, { top: c, pack: k });
  tree(p, -6, 290, 250, LEAF, -0.3);
  tree(p, 410, 296, 230, LEAF, -0.8);
  for (let x = -90; x > p.l - 80; x -= 110) tree(p, x, 290, 220);
  for (let x = 500; x < p.r + 80; x += 110) tree(p, x, 290, 220);
  p.mul(0.45, () => { p.soft(330, 290, 120, 22, '#4a5a80', 0.7, 0.4); p.soft(60, 296, 100, 16, '#4a5a80', 0.7, 0.4); });
  [p.l, p.r, p.b, p.t] = keep; p.g.restore();
  p.glow(30, 40, 220, '#ffe0b0', 0.2);
}

export function library(p: P) {
  const C = cam(236, 150, 230, 1.7), { q, pr, s } = C;
  const XL = -6, XR = 7, TOP = 9, ZN = 1.2, ZF = 46;
  p.all('#3a2a22');
  p.poly(q(XL, 0, ZN, XR, 0, ZN, XR, 0, ZF, XL, 0, ZF), p.v(150, 320, '#7a5236', '#5a3a26', '#3a2418'));
  p.clip(() => {
    p.tex('streak', p.l, 150, p.w, p.b - 150, 0.25, 1.2, 1.2);
    p.dabs(40, 'rgba(25,12,5,0.3)', 0.8, (i) => q(XL + i * 0.34, 0, ZN, XL + i * 0.34, 0, ZF));
  });
  p.poly(q(XL, TOP, ZN, XR, TOP, ZN, XR, TOP, ZF, XL, TOP, ZF), p.v(p.t, 120, '#2a1c16', '#6a4a34'));
  for (let z = ZF; z > 2; z -= 4) {
    p.poly(q(XL, TOP, z, XR, TOP, z, XR, TOP - 0.6, z, XL, TOP - 0.6, z), '#3a261a');
    p.poly(q(XL, TOP - 0.6, z, XR, TOP - 0.6, z, XR, TOP - 0.6, z - 0.5, XL, TOP - 0.6, z - 0.5), '#7a5a3c');
  }
  p.dabs(6, 'rgba(30,18,10,0.6)', 2, (i) => q(XL + 1 + i * 2.2, TOP, 2, XL + 1 + i * 2.2, TOP, ZF));
  const [ex0, ey0] = pr(XL, TOP, ZF), [ex1, ey1] = pr(XR, 0, ZF);
  p.rect(ex0, ey0, ex1 - ex0, ey1 - ey0, p.v(ey0, ey1, '#8a6a4c', '#c8a67c'));
  p.d(`M${ex0 + 20} ${ey1 - 12} L${ex0 + 20} ${ey0 + 20} Q${(ex0 + ex1) / 2} ${ey0} ${ex1 - 20} ${ey0 + 20} L${ex1 - 20} ${ey1 - 12}Z`);
  p.fill(p.v(ey0, ey1, '#fff6dc', '#f0d0a0'));
  p.dabs(5, '#8a6a4c', 1, (i) => [ex0 + 24 + i * 4.4, ey0 + 8, ex0 + 24 + i * 4.4, ey1 - 12]);
  p.rect(ex0, ey1 - 12, ex1 - ex0, 12, '#5a3a26');

  p.poly(q(XR, 0, ZN, XR, TOP, ZN, XR, TOP, ZF, XR, 0, ZF), p.hz(260, 420, '#c8a67c', '#8a6a4c'));
  p.poly(q(XR, 0, ZN, XR, 3.4, ZN, XR, 3.4, ZF, XR, 0, ZF), '#4a2e1e');
  const spines = ['#8a2e26', '#2e4a6a', '#3e5a3a', '#b08a48', '#6a3a2a', '#c8b898', '#4a2e40'];
  const g = p.g;
  for (let c = 0; c < spines.length; c++) {
    g.beginPath();
    for (let z = 3; z < 40; z += 0.16 + z * 0.012) for (let r = 0; r < 6; r++) {
      if (Math.floor(p.R() * spines.length) !== c) continue;
      const y = 0.3 + r * 0.5, hh = p.rnd(0.3, 0.42), d = 0.12 + z * 0.01;
      const a = q(XR, y, z, XR, y + hh, z, XR, y + hh, z + d, XR, y, z + d);
      g.moveTo(a[0], a[1]); g.lineTo(a[2], a[3]); g.lineTo(a[4], a[5]); g.lineTo(a[6], a[7]); g.closePath();
    }
    p.fill(spines[c]);
  }
  for (let z = 4; z < ZF; z += 4) p.poly(q(XR, 0, z, XR, 3.5, z, XR, 3.5, z + 0.3, XR, 0, z + 0.3), '#3a2416');
  p.poly(q(XR, 3.3, ZN, XR, 3.7, ZN, XR, 3.7, ZF, XR, 3.3, ZF), '#6a4630');
  for (let z = 6; z < 40; z += 8) { p.poly(q(XR, 4.6, z, XR, 7.4, z, XR, 7.4, z + 3, XR, 4.6, z + 3), '#6a4a2a'); p.poly(q(XR, 4.8, z + 0.25, XR, 7.2, z + 0.25, XR, 7.2, z + 2.75, XR, 4.8, z + 2.75), p.v(60, 120, '#6a5a44', '#2e2620')); const [mx, my] = pr(XR, 6.1, z + 1.5), k = s(z + 1.5); p.ell(mx, my - k * 0.2, k * 0.25, k * 0.4, '#b08a68'); p.ell(mx, my + k * 0.7, k * 0.5, k * 0.4, '#1e1a1c'); }
  p.poly(q(XR, 0, ZN, XR, TOP, ZN, XR, TOP, ZF, XR, 0, ZF), p.hz(270, 420, 'rgba(40,20,10,0)', 'rgba(40,20,10,0.45)'));

  p.poly(q(XL, 0, ZN, XL, TOP, ZN, XL, TOP, ZF, XL, 0, ZF), p.hz(0, 210, '#6a4c38', '#a8845e'));
  p.poly(q(XL, 0, ZN, XL, 1.6, ZN, XL, 1.6, ZF, XL, 0, ZF), '#4a2e1e');
  const win = (z: number, e = 0) => {
    const pts: number[] = [], w = 1.5 + e, zc = z + 1.5, y0 = 2 - e, ys = 6;
    pts.push(...pr(XL, y0, zc - w));
    for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * Math.PI; pts.push(...pr(XL, ys + Math.sin(a) * w, zc + Math.cos(a) * w)); }
    pts.push(...pr(XL, y0, zc + w));
    return pts;
  };
  const zs = [40, 34, 28, 22, 16, 10, 4];
  for (const z of zs) {
    p.poly(win(z, 0.35), '#d8c4a0');
    p.poly(win(z, 0.12), '#5a4030');
    const w = win(z);
    p.poly(w, p.v(w[13], w[1], '#dcecf4', '#fff4d8', '#f4d8a0'));
    p.clip(() => {
      const [mx, my] = pr(XL, 3, z + 1.5), k = s(z + 1.5);
      p.dots(10, 'rgba(120,150,90,0.55)', () => [mx + p.rnd(-1.5, 1.5) * k, my + p.rnd(-0.5, 1.2) * k, k * 0.5, k * 0.6]);
      p.dabs(3, 'rgba(90,70,50,0.7)', Math.max(0.5, k * 0.07), (i) => q(XL, 2, z + 0.75 * (i + 1), XL, 8, z + 0.75 * (i + 1)));
      p.dabs(7, 'rgba(90,70,50,0.6)', Math.max(0.5, k * 0.06), (i) => q(XL, 2.8 + i * 0.8, z, XL, 2.8 + i * 0.8, z + 3));
    });
  }
  p.add(1, () => { for (const z of zs) p.poly(q(-4.5, 0, z, -4.5, 0, z + 3, 4, 0, z + 1.5, 4, 0, z - 1.5), p.lin(...pr(-4.5, 0, z), ...pr(4, 0, z), 'rgba(255,200,130,0.4)', 'rgba(255,200,130,0.08)')); });

  for (const z of [38, 28, 19, 12]) {
    const [x, y] = pr(0.5, 6, z), k = s(z);
    p.line([x, pr(0.5, TOP, z)[1], x, y], '#2a1c14', Math.max(0.5, k * 0.05));
    p.ring(x, y, k * 1.1, k * 0.22, '#3a2a1a', Math.max(0.6, k * 0.1));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; p.dot(x + Math.cos(a) * k * 1.1, y + Math.sin(a) * k * 0.22 - k * 0.15, Math.max(0.7, k * 0.1), '#fff0c8'); }
    p.glow(x, y, k * 2.6, '#ffb860', 0.4);
  }

  const table = (z: number, x0: number, x1: number, i: number) => {
    const k = s(z), d = 1.3, ty = 0.78;
    for (let x = x0 + 0.8; x < x1 - 0.4; x += 1.5) {
      if (p.R() < 0.45) continue;
      const [a, b] = pr(x + p.rnd(-0.2, 0.2), 0.55, z + d + 0.3);
      reader(p, a, b, k * 0.85);
    }
    p.poly(q(x0, 0, z - 0.2, x1, 0, z - 0.2, x1, 0, z + d, x0, 0, z + d), 'rgba(20,10,5,0.45)');
    for (const x of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.3]) p.poly(q(x, 0, z + 0.1, x, ty, z + 0.1, x + 0.14, ty, z + 0.1, x + 0.14, 0, z + 0.1), '#3a2214');
    p.poly(q(x0, ty, z, x1, ty, z, x1, ty, z + d, x0, ty, z + d), p.hz(pr(x0, ty, z)[0], pr(x1, ty, z)[0], '#d8a468', '#a8703e', '#7a4c2a'));
    p.poly(q(x0, ty, z, x1, ty, z, x1, ty - 0.14, z, x0, ty - 0.14, z), '#5a3620');
    p.line(q(x0, ty, z, x1, ty, z), 'rgba(255,220,160,0.5)', Math.max(0.5, k * 0.02));
    for (let x = x0 + 1; x < x1 - 0.5; x += 2) {
      const [a, b] = pr(x, ty, z + d / 2);
      p.glow(a, b, k * 1.1, '#ffc070', 0.35, k * 0.3);
      const [bx, by] = pr(x + 0.7, ty, z + 0.4);
      if ((i + Math.round(x)) % 2) { p.poly([bx - k * 0.3, by, bx, by - k * 0.08, bx + k * 0.3, by, bx, by + k * 0.05], '#f4ecd8'); p.line([bx, by - k * 0.08, bx, by + k * 0.05], '#b0a088', 0.6); }
      else { p.rect(bx - k * 0.18, by - k * 0.1, k * 0.36, k * 0.1, p.pick(spines)); p.rect(bx - k * 0.15, by - k * 0.18, k * 0.3, k * 0.08, p.pick(spines)); }
      banker(p, a, b, k);
    }
    for (let x = x0 + 0.7; x < x1 - 0.3; x += 1.3) {
      const [a, b] = pr(x, 0, z - 0.35), kk = s(z - 0.35);
      if (p.R() < 0.3) reader(p, a, b - kk * 0.5, kk * 0.85, true);
      p.line([a - kk * 0.2, b, a - kk * 0.2, b - kk * 0.95], '#2e1a10', Math.max(0.6, kk * 0.05));
      p.line([a + kk * 0.2, b, a + kk * 0.2, b - kk * 0.95], '#2e1a10', Math.max(0.6, kk * 0.05));
      p.box(a - kk * 0.23, b - kk * 0.98, kk * 0.46, kk * 0.14, kk * 0.04, '#5a3620');
      p.dabs(3, '#3a2214', Math.max(0.5, kk * 0.035), (j) => [a + (j - 1) * kk * 0.1, b - kk * 0.85, a + (j - 1) * kk * 0.1, b - kk * 0.48]);
      p.rect(a - kk * 0.24, b - kk * 0.48, kk * 0.48, kk * 0.06, '#4a2c1a');
    }
  };
  [36, 30, 24.5, 19.5, 15, 11, 7.6].forEach((z, i) => { table(z, -4.6, 0.2, i); table(z, 2.2, 6.2, i + 1); });

  p.blur(5, () => {
    for (const z of zs.slice(1)) {
      const a = pr(XL, 7, z + 1.5), b = pr(2, 0, z);
      p.poly([...pr(XL, 7.2, z + 0.4), ...pr(XL, 6, z + 3), ...pr(3, 0, z + 1.8), ...pr(1, 0, z - 1), ...pr(XL, 2.2, z)], p.lin(a[0], a[1], b[0], b[1], 'rgba(255,214,150,0.2)', 'rgba(255,214,150,0.03)'));
    }
  }, 1, 'lighter');
  for (const z of zs) { const [x, y] = pr(XL, 4.5, z + 1.5); p.glow(x, y, s(z) * 4, '#ffe0b0', 0.15); }
  p.glow(236, 140, 90, '#ffd8a0', 0.22);
  p.dots(50, 'rgba(255,230,180,0.5)', () => [p.rnd(40, 260), p.rnd(60, 220), p.rnd(0.3, 0.9)]);

  p.poly([p.l - 10, 262 - (p.l + 10) * -0.075, 150, 250, 150 + (Math.min(p.b, 330) - 240) * 1.67, Math.min(p.b, 330) + 10, 150 + (Math.min(p.b, 330) - 240) * 1.67, p.b + 10, p.l - 10, p.b + 10], p.lin(0, 250, 200, 320, '#c08850', '#7a4a28', '#4a2a18'));
  p.clip(() => { p.tex('streak', p.l, 245, p.w, p.b - 245, 0.3, 1.5, -0.08); p.glow(60, 270, 120, '#ffb860', 0.4, 40); });
  p.line([p.l - 10, 262 - (p.l + 10) * -0.075, 150, 250, 150 + (Math.min(p.b, 330) - 240) * 1.67, Math.min(p.b, 330) + 10, 150 + (Math.min(p.b, 330) - 240) * 1.67, p.b + 10], 'rgba(255,220,170,0.5)', 1.2);
  p.cast(() => p.path([70, 268, 150, 262, 190, 296, 96, 306]), 4, 4, 4, 0.5);
  p.poly([66, 268, 150, 261, 194, 297, 94, 309], '#6a2a24');
  p.shape('M70 266 Q100 258 112 264 Q130 256 150 260 L188 294 Q160 290 144 300 Q120 294 96 304Z', p.lin(70, 260, 180, 300, '#fff8e6', '#e6d8bc'));
  p.line([112, 264, 144, 300], 'rgba(120,90,60,0.5)', 1.2);
  p.dabs(14, 'rgba(80,70,60,0.4)', 0.8, (i) => { const t = (i % 7) / 8 + 0.12, r = i >= 7; const ax = r ? 112 + 32 * t + 5 : 70 + 26 * t + 6, ay = r ? 264 + 36 * t : 266 + 38 * t; return [ax, ay, ax + 28, ay - 4]; });
  p.shadow(40, 280, 30, 8, 0.6); banker(p, 36, 278, 110);
}

function banker(p: P, x: number, y: number, k: number) {
  const u = k / 10;
  p.ell(x, y, 1.6 * u, 0.45 * u, '#8a6a2a');
  p.line([x, y, x, y - 3.4 * u], '#c8a048', Math.max(0.5, 0.35 * u));
  p.glow(x, y - 2.4 * u, 5 * u, '#ffc878', 0.55);
  p.ell(x, y - 3 * u, 2.2 * u, 0.4 * u, '#fff0c0');
  p.shape(`M${x - 2.5 * u} ${y - 3 * u} Q${x - 2.3 * u} ${y - 4.8 * u} ${x} ${y - 4.8 * u} Q${x + 2.3 * u} ${y - 4.8 * u} ${x + 2.5 * u} ${y - 3 * u}Z`, p.v(y - 4.8 * u, y - 3 * u, '#5ac08a', '#1e7a4a', '#0e4a2e'));
  p.line([x - 1.4 * u, y - 4.2 * u, x + 0.6 * u, y - 4.4 * u], 'rgba(220,255,230,0.7)', Math.max(0.4, 0.3 * u));
}

function reader(p: P, x: number, y: number, h: number, back = false) {
  const c = p.pick(['#b85a30', '#2e4468', '#d8d0c0', '#6a7a50', '#7a3a3a', '#4a4a55', '#c8a050']), hair = p.pick(['#2a1d16', '#4a3020', '#17120f', '#a07a48']), skin = p.pick(['#e0b090', '#b07a54', '#7a4c34']);
  p.at(x, y, 0, h / 60, () => {
    p.shape('M-17 0 Q-18 -30 -8 -34 L8 -34 Q18 -30 17 0Z', p.hz(-17, 17, lite(c, 0.25), c, dark(c, 0.45)));
    p.rect(-3.5, -40, 7, 8, dark(skin, 0.25));
    p.ell(1, -46, 9, 11, back ? hair : p.hz(-8, 10, skin, dark(skin, 0.35)));
    if (!back) p.shape('M-9 -44 Q-11 -60 1 -59 Q13 -60 11 -44 Q8 -52 0 -51 Q-6 -51 -9 -44Z', hair);
    else p.soft(-4, -51, 6, 5, '#ffe0b0', 0.3);
  });
}

export function stadium(p: P) {
  const C = cam(330, 200, 220, 3.2), { q, pr, s } = C;
  sky(p, 220, '#2c5c9e', '#5a8cc4', '#a8c6dc', '#f0dcc0');
  cloud(p, 300, 70, 140, 24); cloud(p, 380, 120, 100, 14, '#fff4e4', '#c4c4d0', 0.7); cloud(p, 180, 30, 120, 16, '#fff', '#b8c4d8', 0.6);
  if (p.t < -20) cloud(p, 200, p.t * 0.5, 180, 30);
  treeline(p, 206, 16, '#6a7a6a', '#8a9a70');
  grass(p, 202, '#a0a868', '#56783a', 200);

  const X = -14, H = 14, Z0 = 4, Z1 = 130;
  const stone = '#e2d6bc', brick = '#9a5640';
  p.poly(q(X, 0, 3, X, 0, 200, 30, 0, 200, 30, 0, 3), p.v(180, 320, '#d8ccb8', '#b8ab98'));
  p.clip(() => {
    p.tex('mottle', p.l, 180, p.w, p.b - 180, 0.16, 1.5); p.tex('speck', p.l, 180, p.w, p.b - 180, 0.2);
    p.dabs(30, 'rgba(80,70,60,0.22)', 0.8, (i) => q(X + i * 1.5, 0, 3, X + i * 1.5, 0, 200));
    p.dabs(30, 'rgba(80,70,60,0.22)', 0.8, (i) => { const z = 4 + i * i * 0.12 + i; return q(X, 0, z, 30, 0, z); });
  });
  p.poly(q(11, 0, 3, 11, 0, 200, 200, 0, 200, 200, 0, 3), p.v(180, 320, '#98a060', '#4f7234'));

  p.poly(q(X - 22, H, 30, X - 22, H + 16, 30, X - 22, H + 16, 110, X - 22, H, 110), p.v(40, 140, '#d8d4cc', '#a8a49c'));
  for (let r = 0; r < 3; r++) p.poly(q(X - 22, H + 6 + r * 3.4, 32, X - 22, H + 8.4 + r * 3.4, 32, X - 22, H + 8.4 + r * 3.4, 108, X - 22, H + 6 + r * 3.4, 108), p.lin(150, 60, 280, 120, '#7a94ac', '#3a4a60'));
  p.dabs(20, '#cfcac0', 1.2, (i) => q(X - 22, H + 6, 32 + i * 4, X - 22, H + 16, 32 + i * 4));
  for (const z of [50, 100]) {
    const [x, y] = pr(X - 24, H + 30, z), k = s(z);
    p.line([x, y, x, y + k * 16], '#8a8c90', Math.max(1, k * 0.8));
    p.poly(q(X - 24, H + 28, z - 5, X - 24, H + 34, z - 5, X - 24, H + 34, z + 5, X - 24, H + 28, z + 5), '#5a5e66');
    p.dots(12, '#e8ecf0', (i) => [...pr(X - 24, H + 29.3 + (i % 3) * 1.8, z - 3.6 + Math.floor(i / 3) * 2.4), k * 0.6]);
  }
  const tower = (z0: number, z1: number, haze: number) => {
    const b = mix(brick, '#c8c8d0', haze), st = mix(stone, '#d8d8e0', haze), T = 26;
    p.poly(q(X + 2, 0, z0, X + 2, T, z0, X + 2, T, z1, X + 2, 0, z1), b);
    p.clip(() => p.tex('mottle', p.l, p.t, p.w, p.h, 0.2, 1));
    p.poly(q(X - 14, 0, z0, X - 14, T, z0, X + 2, T, z0, X + 2, 0, z0), dark(b, 0.35));
    for (const [y, t] of [[0, 3], [13, 0.7], [T - 1.5, 1.5], [T - 4, 0.5]]) {
      p.poly(q(X + 2, y, z0, X + 2, y + t, z0, X + 2, y + t, z1, X + 2, y, z1), st);
      p.poly(q(X - 14, y, z0, X - 14, y + t, z0, X + 2, y + t, z0, X + 2, y, z0), dark(st, 0.35));
    }
    for (let i = 0; i < 5; i++) { const [x, y] = pr(X + 2, T - 6.5, z0 + ((i + 0.7) / 5.4) * (z1 - z0)), k = s(z0 + 5); p.ell(x, y, k * 0.45, k * 0.8, st); }
    for (let i = 0; i < 3; i++) { const z = z0 + 3 + i * ((z1 - z0 - 6) / 2.4); p.poly(q(X + 2, 15, z, X + 2, 18, z, X + 2, 18, z + 1.6, X + 2, 15, z + 1.6), '#3a3440'); }
  };
  tower(Z1, Z1 + 18, 0.35);

  const XB = X - 5;
  p.poly(q(XB, 0, Z0, XB, H, Z0, XB, H, Z1, XB, 0, Z1), p.hz(0, 320, '#4a2c28', '#7a5048'));
  p.poly(q(XB, H - 0.2, Z0, X, H - 0.2, Z0, X, H - 0.2, Z1, XB, H - 0.2, Z1), '#5a4c48');
  for (let z = Z0 + 4; z < Z1; z += 12) {
    p.poly(q(XB, 1, z - 0.5, XB, 6.5, z - 0.5, XB, 6.5, z + 3.5, XB, 1, z + 3.5), '#a89880');
    p.poly(q(XB, 1, z, XB, 6, z, XB, 6, z + 3, XB, 1, z + 3), p.v(120, 200, '#ffcf80', '#8a5a30'));
  }
  for (let i = 0; i < 4; i++) {
    const x = X + 1 + (4 - i) * 0.6, y = i * 0.3;
    p.poly(q(x, y, Z0, x, y + 0.3, Z0, x, y + 0.3, Z1, x, y, Z1), i % 2 ? '#b0a48e' : '#a09480');
    p.poly(q(x, y + 0.3, Z0, x - 0.6, y + 0.3, Z0, x - 0.6, y + 0.3, Z1, x, y + 0.3, Z1), '#e6dcc6');
  }
  p.poly(q(XB, 1.2, Z0, X + 1.6, 1.2, Z0, X + 1.6, 1.2, Z1, XB, 1.2, Z1), '#8a7c6c');

  const bays: number[] = [];
  for (let z = Z1 - 3; z > Z0 + 2; z -= 5) bays.push(z);
  for (const z of bays) { const [x, y] = pr(X - 2.5, 1.2, z + 2.5), k = s(z + 2.5); column(p, x, pr(0, H, z + 2.5)[1], y, k * 0.8, '#a89c8c', true); }
  bays.forEach((z, i) => {
    if (i % 3 === 1 || i === bays.length - 2) {
      const zz = z + 2.5;
      p.poly(q(X + 0.3, 5, zz - 1.1, X + 0.3, 13.6, zz - 1.1, X + 0.3, 13.6, zz + 1.1, X + 0.3, 5, zz + 1.1), i % 2 ? ORANGE : NAVY);
      const [x, y] = pr(X + 0.3, 10, zz), k = s(zz), [xa] = pr(X + 0.3, 10, zz - 1.3), [xb] = pr(X + 0.3, 10, zz + 1.3);
      p.at(x, y, 0, [Math.max(0.2, (xb - xa) / (2.6 * k)), 1], () => blockI(p, 0, 0, k * 3.6, i % 2 ? NAVY : ORANGE, '#f4f0e6'));
    }
    for (const d of [0.65, -0.65]) {
      const [x, y] = pr(X, 1.2, z + d), k = s(z + d);
      column(p, x, pr(0, H, z + d)[1], y, k * 0.95, mix(stone, '#c8ccd4', Math.min(0.3, z / 400)), true);
    }
  });
  const E = X + 0.8;
  p.poly(q(E, H, Z0, E, H + 3.6, Z0, E, H + 3.6, Z1, E, H, Z1), p.hz(0, 320, '#efe4cc', '#d8ccb8'));
  p.poly(q(E, H + 1.2, Z0, E, H + 1.4, Z0, E, H + 1.4, Z1, E, H + 1.2, Z1), 'rgba(90,70,50,0.35)');
  p.poly(q(E + 0.6, H + 3.4, Z0, E + 0.6, H + 4.2, Z0, E + 0.6, H + 4.2, Z1, E + 0.6, H + 3.4, Z1), '#f6eedc');
  p.poly(q(E, H + 2.9, Z0, E, H + 3.4, Z0, E, H + 3.4, Z1, E, H + 2.9, Z1), 'rgba(80,60,60,0.4)');
  p.poly(q(E - 0.3, H + 4.2, Z0, E - 0.3, H + 5.6, Z0, E - 0.3, H + 5.6, Z1, E - 0.3, H + 4.2, Z1), '#d6cab2');
  p.dabs(60, 'rgba(90,70,50,0.3)', 1, (i) => q(E - 0.3, H + 4.4, Z0 + i * 2, E - 0.3, H + 5.4, Z0 + i * 2));
  const words = 'MEMORIAL STADIUM';
  for (let i = 0; i < words.length; i++) {
    const z = 17 + i * 2.4, [x, y] = pr(E, H + 1.6, z), [x2, y2] = pr(E, H + 1.6, z + 1), k = s(z);
    p.in(() => { p.g.transform((x2 - x) / k, (y2 - y) / k, 0, 1, x, y); p.text(words[i], 0, 0, k * 1.6, 'rgba(80,60,50,0.8)', { font: SERIF }); });
  }
  for (let z = 20; z < Z1; z += 18) {
    const [x, y] = pr(E, H + 5.6, z), k = s(z);
    p.line([x, y, x, y - k * 6], '#e8e8e8', Math.max(0.6, k * 0.15));
    p.shape(`M${x} ${y - k * 6} Q${x + k * 1.5} ${y - k * 6.6} ${x + k * 3.2} ${y - k * 5.6} L${x + k * 3.2} ${y - k * 3.8} Q${x + k * 1.5} ${y - k * 4.6} ${x} ${y - k * 4}Z`, (z / 18) % 2 < 1 ? ORANGE : NAVY);
  }
  p.screen(0.6, () => p.all(p.lin(400, 0, 100, 250, 'rgba(255,200,140,0.45)', 'rgba(255,200,140,0)')));

  const crowd: number[][] = [];
  for (let i = 0; i < 40; i++) crowd.push([p.rnd(-7, 10), p.rnd(18, 110)]);
  crowd.push([-6, 13.5], [-5, 14], [-1.5, 13], [-3, 18], [1.5, 17]);
  crowd.sort((a, b) => b[1] - a[1]);
  for (const [x, z] of crowd) {
    const [a, b] = pr(x, 0, z), k = s(z);
    p.soft(a - k * 0.8, b, k * 1.1, k * 0.15, '#3a3040', 0.35, 0.3);
    person(p, a, b, k * p.rnd(1.6, 1.85), { top: p.pick([ORANGE, ORANGE, '#f07a30', NAVY, NAVY, '#ece8e0']), arms: z === 13 ? 0.9 : 0 });
  }
  for (const z of [90, 60, 38, 24]) { const [x, y] = pr(14, 0, z); tree(p, x, y, s(z) * 10, LEAF, 0.7, undefined, 0.6); }
  for (const z of [70, 40, 24]) { const [x, y] = pr(11.5, 0, z), k = s(z); lamp(p, x, y, k * 6); p.rect(x - k * 1.3, y - k * 5, k * 1.2, k * 2.6, ORANGE); blockI(p, x - k * 0.7, y - k * 3.8, k * 1.3, NAVY); }
  p.glow(390, 60, 200, '#ffd8a0', 0.25);
}

export function greenstreet(p: P) {
  const C = cam(196, 168, 230, 1.9), { q, pr, s } = C;
  sky(p, 190, '#070a1e', '#141a3e', '#3a2a58', '#7a3e5a');
  p.dots(40, 'rgba(255,255,255,0.5)', () => [p.rnd(p.l, p.r), p.rnd(p.t, 90), p.rnd(0.3, 0.8)]);
  p.glow(196, 168, 160, '#ff7a50', 0.35, 70);
  for (const [x, w, h] of [[160, 18, 60], [178, 14, 40], [205, 22, 74], [226, 16, 46], [140, 20, 36]]) {
    p.rect(x, 178 - h, w, h, '#1c1a34');
    p.dots(Math.round(h / 3), 'rgba(255,210,140,0.7)', () => [x + 2 + Math.floor(p.rnd(0, w / 4 - 0.5)) * 4, 178 - h + 4 + Math.floor(p.rnd(0, h / 5 - 1)) * 5, 0.8, 1]);
  }
  p.band(172, p.b, p.v(172, 320, '#2a2236', '#15131e', '#0c0b12'));
  const RW = 5, BW = 9;
  for (const sd of [-1, 1]) {
    p.poly(q(sd * RW, 0, 1.5, sd * RW, 0, 300, sd * 40, 0, 300, sd * 40, 0, 1.5), p.v(172, 320, '#3a3044', '#221e2c'));
    p.line(q(sd * RW, 0, 1.5, sd * RW, 0, 300), 'rgba(200,180,220,0.25)', 1.2);
  }
  for (const o of [-0.15, 0.15]) p.poly(q(o - 0.06, 0, 1.5, o + 0.06, 0, 1.5, o + 0.06, 0, 200, o - 0.06, 0, 200), 'rgba(230,170,60,0.55)');
  for (let i = -6; i <= 6; i++) p.poly(q(i * 0.8 - 0.25, 0, 16, i * 0.8 + 0.25, 0, 16, i * 0.8 + 0.25, 0, 19, i * 0.8 - 0.25, 0, 19), 'rgba(220,220,230,0.3)');
  for (let i = -6; i <= 6; i++) p.poly(q(i * 0.8 - 0.25, 0, 4.2, i * 0.8 + 0.25, 0, 4.2, i * 0.8 + 0.25, 0, 6.5, i * 0.8 - 0.25, 0, 6.5), 'rgba(200,190,220,0.16)');
  p.tex('speck', p.l, 160, p.w, p.b - 160, 0.18);

  const neon = ['#ff3b6b', '#2ee6d6', '#ffb02e', '#ff6a2a', '#7a8cff', '#5cff8a', '#ff4fd8'];
  const names = ['KAM’S', 'MURPHY’S', 'LEGENDS', 'JOE’S', 'PIZZA', 'NOODLES', 'TACOS', 'COFFEE'];
  const fronts: { sd: number; z0: number; z1: number; h: number; c: string; n: string; wall: string }[] = [];
  for (const sd of [-1, 1]) p.poly(q(sd * BW, 0, 1, sd * BW, 12, 1, sd * BW, 12, 12, sd * BW, 0, 12), '#2a1e28');
  for (const sd of [-1, 1]) for (let z = sd < 0 ? 8 : 10, i = sd < 0 ? 0 : 1; z < 160; i += 2) {
    const len = p.rnd(8, 13);
    fronts.push({ sd, z0: z, z1: z + len, h: p.rnd(9, 16), c: neon[(i + (i >> 3)) % neon.length], n: names[i % names.length], wall: p.pick(['#4a2a2c', '#3a2c34', '#4a3a34', '#2e2c3c', '#52342a']) });
    z += len;
  }

  p.add(1, () => {
    for (const f of fronts) {
      if (f.z0 > 90) continue;
      const z = (f.z0 + f.z1) / 2, [x, y] = pr(f.sd * 6.5, 0, z), k = s(z);
      p.soft(x, y + k * 0.4, k * 3, k * 0.9, f.c, 0.3);
      const [rx, ry] = pr(f.sd * 3, 0, z * 0.8);
      p.soft(rx, ry + k * 1.5, k * 1.2, k * 3.5, f.c, 0.16);
      for (let i = 0; i < 9; i++) p.soft(rx + p.rnd(-1.2, 1.2) * k, ry + i * k * 0.45, k * p.rnd(0.3, 1.3), k * p.rnd(0.06, 0.16), f.c, 0.3);
    }
  });

  for (const f of [...fronts].sort((a, b) => b.z0 - a.z0)) {
    const X = f.sd * BW, { z0, z1, h, c } = f, zm = (z0 + z1) / 2, k = s(zm);
    const fog = Math.min(0.6, z0 / 200), wall = mix(f.wall, '#3a2a50', fog);
    p.poly(q(X, 0, z0, X, h, z0, X, h, z1, X, 0, z1), p.v(pr(X, h, zm)[1], pr(X, 0, zm)[1], dark(wall, 0.4), wall));
    if (z0 < 30) p.clip(() => p.tex('mottle', p.l, p.t, p.w, p.h, 0.2, 1.2));
    p.poly(q(X - f.sd * 0.2, h - 0.5, z0, X - f.sd * 0.2, h, z0, X - f.sd * 0.2, h, z1, X - f.sd * 0.2, h - 0.5, z1), lite(wall, 0.15));
    for (let y = 5.6; y < h - 2.2; y += 3.2) for (let z = z0 + 1.2; z < z1 - 1.8; z += 2.6) {
      const on = p.R();
      p.poly(q(X, y, z, X, y + 1.8, z, X, y + 1.8, z + 1.3, X, y, z + 1.3), on < 0.4 ? mix('#ffc878', '#c86a40', p.R()) : on < 0.5 ? '#7a8ad8' : '#15131f');
    }
    const warm = mix(c, '#ffcf90', 0.55);
    p.poly(q(X, 0.5, z0 + 0.8, X, 3.4, z0 + 0.8, X, 3.4, z1 - 0.8, X, 0.5, z1 - 0.8), p.v(pr(X, 3.4, zm)[1], pr(X, 0.5, zm)[1], lite(warm, 0.3), warm, dark(warm, 0.4)));
    if (z0 < 60) {
      p.clip(() => {
        for (let i = 0; i < 6; i++) { const [x, y] = pr(X, 0.4, p.rnd(z0 + 1, z1 - 1)), kk = s(zm); p.ell(x, y - kk * 1.5, kk * 0.16, kk * 0.2, 'rgba(40,20,30,0.6)'); p.ell(x, y - kk * 0.7, kk * 0.3, kk * 0.7, 'rgba(40,20,30,0.6)'); }
      });
      p.dabs(Math.floor((z1 - z0) / 2), '#1a1420', Math.max(0.6, k * 0.1), (i) => q(X, 0.5, z0 + 0.8 + i * 2, X, 3.4, z0 + 0.8 + i * 2));
    }
    const aw = dark(c, 0.45), X2 = X - f.sd * 1.4;
    p.poly(q(X, 4.4, z0 + 0.5, X2, 3.6, z0 + 0.5, X2, 3.6, z1 - 0.5, X, 4.4, z1 - 0.5), aw);
    p.poly(q(X2, 3.2, z0 + 0.5, X2, 3.6, z0 + 0.5, X2, 3.6, z1 - 0.5, X2, 3.2, z1 - 0.5), dark(aw, 0.3));
    p.line(q(X2, 3.25, z0 + 0.5, X2, 3.25, z1 - 0.5), lite(c, 0.3), Math.max(0.6, k * 0.08));
    const [gx, gy] = pr(X - f.sd, 2, zm);
    p.glow(gx, gy, k * 6, c, 0.28);
    if (z0 < 70) {
      const zs = Math.max(z0 + 1.5, f.sd < 0 ? 12.5 : 14), kk = s(zs), [sx, sy] = pr(X - f.sd * 1.6, 6.2, zs), horiz = f.n.length > 5 || f.sd > 0;
      if (zs > z1) continue;
      const w = horiz ? kk * 3.4 : kk * 1.1, hh = horiz ? kk * 1.1 : kk * (f.n.length * 0.75 + 0.5);
      const bx = f.sd < 0 ? sx - kk * 1.2 : sx + kk * 1.2 - w;
      p.line([pr(X, 6.2, zs)[0], sy - hh / 2, bx + w / 2, sy - hh / 2], '#0c0a12', Math.max(0.6, kk * 0.08));
      p.glow(bx + w / 2, sy, Math.max(w, hh) * 1.1, c, 0.45);
      p.box(bx, sy - hh / 2, w, hh, kk * 0.15, '#140f1e');
      p.rr(bx, sy - hh / 2, w, hh, kk * 0.15); p.stroke(al(c, 0.5), Math.max(1, kk * 0.22)); p.stroke(lite(c, 0.5), Math.max(0.5, kk * 0.07));
      const fs = kk * 0.68;
      if (horiz) { p.text(f.n, bx + w / 2, sy + fs * 0.36, fs, al(c, 0.6), { weight: 900, max: w * 0.86 }); p.g.lineWidth = fs * 0.18; p.g.strokeStyle = al(c, 0.5); p.g.strokeText(f.n, bx + w / 2, sy + fs * 0.36, w * 0.86); p.text(f.n, bx + w / 2, sy + fs * 0.36, fs, lite(c, 0.65), { weight: 800, max: w * 0.86 }); }
      else [...f.n].forEach((ch, i) => { const yy = sy - hh / 2 + kk * (0.85 + i * 0.75); p.text(ch, bx + w / 2, yy, fs, c, { weight: 900 }); p.g.lineWidth = fs * 0.16; p.g.strokeStyle = al(c, 0.5); p.g.strokeText(ch, bx + w / 2, yy); p.text(ch, bx + w / 2, yy, fs, lite(c, 0.65), { weight: 800 }); });
    }
  }

  for (const z of [70, 48, 33, 23, 16]) {
    const k = s(z), pts: number[] = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(...pr(-BW + t * BW * 2, 7.5 - Math.sin(t * Math.PI) * 1.6, z + t * 4)); }
    p.line(pts, 'rgba(10,8,16,0.8)', Math.max(0.4, k * 0.04));
    p.dots(17, '#ffe8b0', (i) => [pts[i * 2], pts[i * 2 + 1] + k * 0.1, Math.max(0.6, k * 0.09)]);
    p.add(1, () => { for (let i = 0; i < 17; i += z > 30 ? 2 : 1) p.soft(pts[i * 2], pts[i * 2 + 1], k * 0.7, k * 0.7, '#ffb050', 0.6); });
  }

  const carAt = (x: number, z: number, toward: boolean) => {
    const [a, b] = pr(x, 0, z), k = s(z);
    p.add(1, () => { for (const o of [-0.65, 0.65]) p.soft(a + o * k, b + k * 1.2, k * 0.35, k * 1.8, toward ? '#c8d8ff' : '#ff2a2a', 0.45); });
    p.shape(`M${a - k * 0.95} ${b - k * 0.2} L${a - k * 0.95} ${b - k * 0.8} L${a - k * 0.65} ${b - k * 1.45} L${a + k * 0.65} ${b - k * 1.45} L${a + k * 0.95} ${b - k * 0.8} L${a + k * 0.95} ${b - k * 0.2}Z`, p.v(b - k * 1.45, b, '#3a3450', '#12101a'));
    p.poly([a - k * 0.55, b - k * 1.35, a + k * 0.55, b - k * 1.35, a + k * 0.72, b - k * 0.95, a - k * 0.72, b - k * 0.95], '#4a4068');
    for (const o of [-0.65, 0.65]) {
      p.box(a + o * k - k * 0.22, b - k * 0.82, k * 0.44, k * 0.16, k * 0.05, toward ? '#ffffff' : '#ff5040');
      p.glow(a + o * k, b - k * 0.74, k * (toward ? 1.6 : 1), toward ? '#bcd0ff' : '#ff2010', 0.8);
    }
    if (toward) p.glow(a, b, k * 5, '#8090c0', 0.25, k * 1.5);
  };
  carAt(2.4, 80, false); carAt(-2.4, 60, true); carAt(-2.3, 24, true);

  const ppl: number[][] = [];
  for (let i = 0; i < 30; i++) ppl.push([(i % 2 ? 1 : -1) * p.rnd(5.8, 8.2), p.rnd(10, 60)]);
  ppl.push([-0.8, 17.5], [0.1, 17.8]);
  ppl.sort((a, b) => b[1] - a[1]);
  for (const [x, z] of ppl) {
    const [a, b] = pr(x, 0, z), k = s(z), c = p.pick(neon);
    p.soft(a, b + k * 0.5, k * 0.3, k * 0.7, '#000000', 0.5);
    person(p, a, b, k * 1.75, { sil: mix('#120e1c', p.pick(['#3a2a40', '#4a3020', '#20304a']), 0.6), rim: al(c, 0.8) });
  }
  carAt(2.6, 10, false);
  bokeh(p, 16, p.l, 140, p.r, 190, neon, 2, 6, 0.35);
  p.at(62, 196, 0, 0.95, () => {
    p.rect(-2.5, -10, 5, 400, p.hz(-2.5, 2.5, '#5a5a6a', '#1a1a24'));
    p.glow(0, 0, 70, '#40ff90', 0.12);
    p.box(-44, -11, 88, 22, 3, p.v(-11, 11, '#1f8a50', '#0f5a34'));
    p.rr(-42, -9, 84, 18, 2); p.stroke('#e8f4ec', 1.2);
    p.text('Green St', 0, 5, 14, '#f4fff8', { weight: 700, max: 74 });
  });
}

export function band(p: P) {
  p.all('#2a3048');
  p.blur(5, () => {
    p.all(p.v(p.t, 120, '#3a4a80', '#c87a6a', '#f0b080'));
    p.poly([p.l, 50, p.r, 30, p.r, 200, p.l, 200], p.v(40, 200, '#2a3050', '#5a4a58'));
    for (const c of [ORANGE, '#f08a40', NAVY, '#e8e0d0', '#c8502a', ORANGE]) p.dots(110, c, () => [p.rnd(p.l, p.r), p.rnd(48, 160), p.rnd(3, 6), p.rnd(4, 7)]);
    p.rect(p.l, 160, p.w, 14, NAVY);
    p.band(172, p.b, p.v(172, 300, '#5a8a40', '#2a5228'));
  });
  bokeh(p, 26, p.l, 40, p.r, 160, ['#ffb070', '#ffd8a0', '#ff8040', '#a0b8ff'], 4, 12, 0.3);
  for (const [x, y] of [[300, 22], [380, 30], [60, 26]]) { p.glow(x, y, 110, '#fff0d0', 0.4); p.glow(x, y, 18, '#ffffff', 0.9); }
  p.poly([p.l, 236, p.r, 196, p.r, 200, p.l, 244], 'rgba(255,255,255,0.4)');
  p.poly([p.l, 300, p.r, 214, p.r, 219, p.l, 312], 'rgba(255,255,255,0.35)');
  p.tex('speck', p.l, 175, p.w, p.b - 175, 0.25);

  const row = (i: number) => { const z = 1 + i * 0.42, k = 1 / z; return { x: 390 - 280 * k, y: 160 + 62 * k, k: 1.5 * k }; };
  p.blur(1.8, () => { for (let i = 9; i >= 4; i--) { const r = row(i); drummer(p, r.x, r.y, r.k, i, 0.12 + i * 0.03); } });
  for (let i = 3; i >= 0; i--) { const r = row(i); drummer(p, r.x, r.y, r.k, i, i * 0.05); }
  p.glow(330, 30, 260, '#ffc890', 0.22);
  p.mul(0.6, () => p.all(p.lin(0, 300, 250, 100, 'rgba(40,40,90,0.7)', 'rgba(40,40,90,0)')));
}

function drummer(p: P, x: number, y: number, sc: number, i: number, haze: number) {
  const f = (c: string) => (haze ? mix(c, '#6a6480', haze) : c);
  const navy = f('#1e3060'), org = f('#ee6424'), wh = f('#f2eee6'), skin = f(['#c8906c', '#8a5a3c', '#e0b090', '#a8704c'][i % 4]);
  p.at(x, y, 0, sc, () => {
    p.shadow(-6, 96, 50, 9, 0.55);
    for (const s of [-1, 1]) {
      limb(p, [s * 12, 10, s * 14, 55, s * 15, 92], 20, 13, p.hz(s * 13 - 10, s * 13 + 10, dark(navy, 0.5), navy));
      p.line([s * 21, 20, s * 21, 90], org, 2.6);
      p.ell(s * 16, 94, 9, 4.5, '#15151c');
    }
    p.shape('M-31 -58 Q0 -66 31 -58 Q36 -54 33 -38 L26 16 L-26 16Z', p.hz(-33, 33, dark(navy, 0.45), navy, lite(navy, 0.2)));
    p.clip(() => {
      p.poly([-36, -62, -16, -66, 36, -6, 36, 14, 26, 14], p.hz(-30, 30, dark(org, 0.35), org, lite(org, 0.15)));
      p.line([-14, -66, 38, -8], wh, 3); p.line([-38, -58, 24, 16], wh, 3);
      p.dabs(5, 'rgba(255,255,255,0.08)', 3, (j) => [-20 + j * 9, -50, -16 + j * 8, 0]);
      p.rect(-40, -70, 80, 90, p.hz(-36, 36, 'rgba(10,10,40,0.5)', 'rgba(10,10,40,0)', 'rgba(255,200,150,0.12)'));
    });
    p.rect(-6, -72, 12, 12, dark(skin, 0.4));
    p.shape('M-9 -66 L9 -66 L10 -58 Q0 -55 -10 -58Z', org);
    p.shape('M-11 -88 Q-12 -70 -5 -66 Q0 -63 5 -66 Q12 -70 11 -88Z', p.hz(-11, 11, dark(skin, 0.45), skin, lite(skin, 0.12)));
    p.rect(-12, -90, 24, 14, p.v(-90, -76, 'rgba(20,10,25,0.75)', 'rgba(20,10,25,0)'));
    p.ell(-4.5, -81, 2.2, 1, 'rgba(30,15,15,0.55)'); p.ell(4.5, -81, 2.2, 1, 'rgba(30,15,15,0.55)');
    p.line([0.5, -80, 1.5, -75, 0, -74.5], al(dark(skin, 0.5), 0.5), 1.2);
    p.arc([-3.5, -71, 0, -70, 3.5, -71], al(dark(skin, 0.6), 0.6), 1.2);
    p.arc([-11.5, -86, -10, -72, 0, -64.5, 10, -72, 11.5, -86], 'rgba(235,235,240,0.75)', 1);
    p.shape('M-2 -112 C-10 -128 -6 -146 3 -152 C9 -140 9 -126 3 -112Z', p.hz(-8, 9, dark(wh, 0.3), wh));
    p.shape('M-3 -138 C-2 -145 1 -149 3 -152 C6 -147 7 -142 7.5 -138 Q2 -135 -3 -138Z', org);
    p.shape('M-13 -88 L-15 -114 Q0 -118 15 -114 L13 -88 Q0 -85 -13 -88Z', p.hz(-15, 15, dark(navy, 0.5), navy, lite(navy, 0.3)));
    p.shape('M-13.4 -93 Q0 -90 13.4 -93 L13 -88 Q0 -85 -13 -88Z', org);
    p.arc([-15, -113, 0, -110, 15, -113], wh, 2.2);
    blockI(p, 0, -102, 11, org, wh);
    p.shape('M-14 -89 Q0 -92 14 -89 Q12 -83 0 -83 Q-12 -83 -14 -89Z', '#0c0c14');
    p.arc([-7, -87, 2, -88, 9, -87], 'rgba(255,255,255,0.35)', 0.9);
    for (const s of [-1, 1]) { p.ell(s * 29, -57, 10, 4.5, s < 0 ? dark(wh, 0.25) : wh, s * 0.25); p.dabs(5, '#d8b050', 1.2, (j) => [s * (22 + j * 3.4), -55 + j * 0.6, s * (22 + j * 3.4), -50 + j * 0.6]); }
    for (const s of [-1, 1]) { p.line([s * 17, -62, s * 13, -4], '#8a90a0', 4.5); p.line([s * 17.6, -62, s * 13.6, -4], '#e0e4ec', 1.6); }
    p.box(-15, -34, 30, 8, 2, p.v(-34, -26, '#e8ecf2', '#8a90a0'));

    const up = i % 2 ? 1 : -1;
    const arm = (s: number, ex: number, ey: number, hx: number, hy: number) => {
      const c = s < 0 ? dark(navy, 0.25) : lite(navy, 0.1);
      limb(p, [s * 30, -52, ex, ey], 16, 13, c);
      limb(p, [ex, ey, (ex + hx) / 2, (ey + hy) / 2, hx, hy], 13, 10, lite(c, 0.06));
      p.line([hx + (ex - hx) * 0.3, hy + (ey - hy) * 0.3, hx + (ex - hx) * 0.16, hy + (ey - hy) * 0.16], org, 10.5);
    };
    const glove = (gx: number, gy: number) => { p.ell(gx, gy, 6.5, 5.8, p.rad(gx + 2, gy - 2, 1, 8, '#ffffff', '#e8e8ee', '#a0a4b4')); p.arc([gx - 3, gy, gx, gy + 1.5, gx + 3, gy], 'rgba(80,80,100,0.4)', 0.8); };
    const stick = (ax: number, ay: number, bx: number, by: number) => { p.line([ax, ay, bx, by], '#5a3a20', 3.8); p.line([ax, ay - 0.7, bx, by - 0.7], '#ecd2a0', 2.2); p.dot(bx, by, 1.9, '#f4dcae'); };
    const lo = -up;
    arm(lo, lo * 42, -24, lo * 28, -10);
    arm(up, up * 46, -30, up * 36, -36);
    drum(p, 0, 0, 32, 10, 30, wh, org, navy);
    stick(lo * 33, -12, -lo * 4, -1); glove(lo * 28, -10);
    p.alpha(0.25, () => { stick(up * 40, -33, up * 6, -22); stick(up * 40, -33, up * 10, -40); });
    stick(up * 41, -32, up * 18, -58); glove(up * 36, -36);
  });
}

function drum(p: P, x: number, y: number, rx: number, ry: number, h: number, shell: string, a: string, b: string) {
  const g = p.g;
  g.beginPath(); g.moveTo(x - rx, y); g.lineTo(x - rx, y + h); g.ellipse(x, y + h, rx, ry, 0, Math.PI, 0, true); g.lineTo(x + rx, y); g.closePath();
  p.fill(p.hz(x - rx, x + rx, 0, dark(b, 0.4), 0.6, lite(b, 0.25), 0.75, lite(b, 0.5), 1, dark(b, 0.3)));
  p.clip(() => {
    const g2 = p.g; g2.beginPath(); g2.ellipse(x, y + h * 0.5, rx, ry, 0, 0, Math.PI); p.stroke(a, h * 0.4);
    g2.beginPath(); g2.ellipse(x, y + h * 0.5, rx, ry, 0, 0, Math.PI); p.stroke(al(shell, 0.8), h * 0.06);
    p.rect(x - rx, y, rx * 2, h + ry, p.hz(x - rx, x + rx, 'rgba(0,0,20,0.5)', 'rgba(0,0,20,0)', 'rgba(0,0,20,0.35)'));
  });
  for (let i = -2; i <= 2; i++) { const t = i / 2.6, lx = x + Math.sin(t * 1.5) * rx, ly = y + Math.cos(t * 1.5) * ry; p.line([lx, ly + 3, lx, ly + h - 3], '#d8dce4', Math.max(1, rx * 0.07)); }
  g.beginPath(); g.ellipse(x, y + h, rx, ry, 0, 0, Math.PI); p.stroke('#c8ccd4', Math.max(1.2, rx * 0.09));
  p.ell(x, y, rx, ry, p.lin(x - rx, y - ry, x + rx, y + ry, '#c8c4c0', shell, '#ffffff'));
  p.ring(x, y, rx, ry, '#e4e8f0', Math.max(1.2, rx * 0.09));
}
