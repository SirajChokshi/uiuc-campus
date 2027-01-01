import { al, dark, HAND, lite, mix, type P } from './paint.ts';
import { bokeh, foliage, LEAF, limb, NAVY, ORANGE } from './kit.ts';

function floorboards(p: P, y: number, c: string, vx = 200) {
  p.band(y, p.b, p.v(y, y + 120, dark(c, 0.25), c, dark(c, 0.1)));
  const n = Math.ceil(p.w / 14) + 20;
  p.g.beginPath();
  for (let i = -n; i <= n; i++) { const x = vx + i * 22; p.g.moveTo(x, y); p.g.lineTo(vx + (x - vx) * 4, y + 400); }
  p.stroke(al(dark(c, 0.6), 0.35), 1);
  p.dabs(60, al(dark(c, 0.6), 0.3), 1, () => { const i = Math.floor(p.rnd(-20, 20)), t = p.rnd(0, 0.3), k = 1 + 3 * t, yy = y + 400 * t; return [vx + i * 22 * k, yy, vx + (i + 1) * 22 * k, yy]; });
  p.tex('streak', p.l, y, p.w, p.b - y, 0.16, 1.4, Math.PI / 2);
  p.band(y, y + 16, p.v(y, y + 16, 'rgba(20,10,5,0.35)', 'rgba(20,10,5,0)'));
}

function wall(p: P, y: number, c: string) {
  p.band(p.t, y, p.v(Math.min(0, p.t), y, dark(c, 0.12), c, dark(c, 0.06)));
  p.tex('mottle', p.l, p.t, p.w, y - p.t, 0.07, 2.5);
  p.rect(p.l, y - 9, p.w, 9, p.v(y - 9, y, '#f4efe6', '#cfc6b8'));
}

function plant(p: P, x: number, y: number, s: number, pot = '#c8683a') {
  p.at(x, y, 0, s, () => {
    p.shadow(6, 0, 30, 6, 0.5);
    for (let i = 0; i < 11; i++) {
      const a = -Math.PI / 2 + (i / 10 - 0.5) * 2.3 + p.rnd(-0.1, 0.1), L = p.rnd(50, 90) * (1 - Math.abs(i / 10 - 0.5) * 0.6);
      const ex = Math.cos(a) * L, ey = -30 + Math.sin(a) * L;
      p.arc([0, -30, ex * 0.4, ey + (ey + 30) * -0.3 - 10, ex, ey], '#3e5a2a', 2);
      p.at(ex, ey, a + (ex > 0 ? 0.5 : -0.5), 1, () => { const c = p.pick(LEAF.slice(1, 4)); p.shape('M-6 0 Q10 -14 30 0 Q10 14 -6 0Z', p.lin(0, -10, 0, 10, lite(c, 0.2), dark(c, 0.25))); p.line([-4, 0, 28, 0], 'rgba(220,240,180,0.35)', 1); });
    }
    p.poly([-20, -34, 20, -34, 15, 0, -15, 0], p.hz(-20, 20, lite(pot, 0.2), pot, dark(pot, 0.4)));
    p.rect(-22, -38, 44, 8, p.hz(-22, 22, lite(pot, 0.3), dark(pot, 0.3)));
  });
}

export function couch(p: P) {
  const fy = 214;
  wall(p, fy, '#c9b8a0');
  floorboards(p, fy, '#9a6a44');
  p.rect(p.l, 20, 70 - p.l, 150, '#f4efe6');
  p.rect(p.l, 28, 62 - p.l, 134, p.v(28, 162, '#bfe0f4', '#f4f0dc'));
  p.in(() => { p.g.beginPath(); p.g.rect(p.l, 28, 62 - p.l, 134); p.g.clip(); foliage(p, 20, 150, 60, 40, ['#7a9a6a', '#94b07a', '#b4c890']); });
  p.rect(24, 28, 5, 134, '#f4efe6'); p.rect(p.l, 92, 62 - p.l, 5, '#f4efe6');
  p.shape('M58 10 L92 10 Q96 100 88 200 L60 200 Q66 100 58 10Z', p.hz(58, 94, '#e8dccb', '#c8b8a4'));
  p.clip(() => { for (let i = 0; i < 5; i++) p.rect(60 + i * 7, 10, 7, 190, p.hz(60 + i * 7, 67 + i * 7, 'rgba(255,255,255,0.3)', 'rgba(90,70,50,0.25)')); });
  const art = (x: number, y: number, w: number, h: number, fn: () => void) => { p.cast(() => p.path([x, y, x + w, y, x + w, y + h, x, y + h]), 4, 5, 4, 0.35); p.rect(x, y, w, h, '#3a2e28'); p.rect(x + 3, y + 3, w - 6, h - 6, '#f6f0e4'); p.in(() => { p.g.beginPath(); p.g.rect(x + 9, y + 9, w - 18, h - 18); p.g.clip(); p.g.translate(x + 9, y + 9); fn(); }); };
  art(140, 34, 84, 64, () => { p.rect(0, 0, 70, 50, '#f0d8b8'); p.dot(44, 20, 11, ORANGE); p.shape('M0 50 L0 32 Q18 18 36 32 T70 28 L70 50Z', '#3a6a7a'); p.shape('M0 50 L0 40 Q30 30 70 42 L70 50Z', NAVY); });
  art(236, 44, 44, 54, () => { p.rect(0, 0, 30, 40, '#e8c8a0'); p.dot(13, 26, 12, '#7a8a5a'); p.rect(11, 4, 4, 20, '#3a4a3a'); });
  p.glow(330, 90, 120, '#ffc880', 0.35);
  p.line([334, 110, 334, 236], '#2a2420', 3); p.ell(334, 237, 14, 4, '#2a2420');
  p.poly([318, 76, 350, 76, 360, 112, 308, 112], p.hz(308, 360, '#fff0d0', '#f4d8a8', '#d8b080'));
  p.glow(334, 112, 40, '#ffd890', 0.5, 16);
  plant(p, 384, 244, 0.95);
  for (let x = 470; x < p.r + 40; x += 160) plant(p, x, 240, 0.9, '#d8d0c0');

  p.poly([70, 236, 330, 236, 420, 330, -20, 330], '#ddd0ba');
  p.line([-20, 331, 420, 331], 'rgba(40,20,10,0.3)', 3); p.path([70, 236, 330, 236, 420, 330, -20, 330]);
  p.clip(() => { p.poly([84, 244, 316, 244, 380, 310, 20, 310], 'rgba(190,110,80,0.35)'); p.path([84, 244, 316, 244, 380, 310, 20, 310]); p.stroke('rgba(40,60,90,0.45)', 3); for (let i = -4; i <= 4; i++) { const x = 200 + i * 36; p.poly([x, 266, x + 14, 278, x, 292, x - 14, 278], 'rgba(250,240,225,0.6)'); } p.tex('grain', -20, 236, 440, 100, 0.25); p.tex('mottle', -20, 236, 440, 100, 0.12); });

  const c = '#5d7a72';
  p.shadow(206, 254, 160, 14, 0.7);
  p.at(200, 250, 0, 1, () => {
    for (const x of [-112, 108]) p.poly([x, -14, x + 7, -14, x + 5, 2, x + 2, 2], '#4a3020');
    p.box(-118, -122, 236, 90, 18, p.v(-122, -40, lite(c, 0.12), dark(c, 0.25)));
    for (let i = 0; i < 3; i++) {
      const x = -108 + i * 72;
      p.box(x, -116, 72, 70, 14, p.lin(x, -116, x + 50, -50, lite(c, 0.18), c, dark(c, 0.28)));
      p.rr(x + 1, -115, 70, 68, 13); p.stroke(al(dark(c, 0.5), 0.4), 1.2);
      p.soft(x + 36, -84, 5, 5, dark(c, 0.6), 0.6); p.dot(x + 36, -84, 1.8, dark(c, 0.4));
      for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.78; p.line([x + 36 + Math.cos(a) * 3, -84 + Math.sin(a) * 3, x + 36 + Math.cos(a) * 12, -84 + Math.sin(a) * 10], al(dark(c, 0.5), 0.25), 1.2); }
    }
    p.box(-116, -40, 232, 28, 6, p.v(-40, -12, dark(c, 0.15), dark(c, 0.45)));
    for (let i = 0; i < 3; i++) {
      const x = -108 + i * 72;
      p.shape(`M${x + 4} -62 L${x + 68} -62 Q${x + 73} -62 ${x + 73} -50 L${x - 1} -50 Q${x - 1} -62 ${x + 4} -62Z`, p.v(-62, -50, dark(c, 0.2), lite(c, 0.2)));
      p.box(x - 1, -53, 74, 20, 8, p.v(-53, -33, lite(c, 0.25), c, dark(c, 0.3)));
      p.line([x + 6, -51, x + 66, -51], al(lite(c, 0.5), 0.5), 1);
    }
    for (const s of [-1, 1]) p.at(s * 120, 0, 0, [s, 1], () => {
      p.shape('M-14 -12 L-14 -70 Q-14 -84 2 -84 Q18 -84 18 -68 L16 -12Z', p.hz(-14, 18, s < 0 ? dark(c, 0.35) : lite(c, 0.1), c, s < 0 ? lite(c, 0.2) : dark(c, 0.4)));
      p.ell(2, -72, 15, 11, p.v(-84, -62, lite(c, 0.3), c));
      p.arc([-8, -70, 2, -64, 12, -70], al(dark(c, 0.5), 0.35), 1.2);
    });
    p.in(() => { p.rr(-136, -122, 272, 110, 16); p.g.clip(); p.tex('grain', -136, -122, 272, 110, 0.16, 0.8); p.tex('mottle', -136, -122, 272, 110, 0.1, 1); });
    const pillow = (x: number, y: number, r: number, col: string, pat: number) => p.at(x, y, r, 1, () => {
      const d = 'M-22 -20 Q0 -15 22 -20 Q18 0 22 20 Q0 16 -22 20 Q-18 0 -22 -20Z';
      p.cast(() => p.d(d), 3, 5, 5, 0.4);
      p.shape(d, p.rad(-8, -8, 2, 34, lite(col, 0.25), col, dark(col, 0.35)));
      p.clip(() => {
        if (pat === 0) for (let i = -20; i < 24; i += 10) p.line([-24, i, -12, i - 6, 0, i, 12, i - 6, 24, i], 'rgba(255,245,230,0.7)', 2.5);
        if (pat === 1) p.dots(16, 'rgba(255,255,255,0.5)', (i) => [-15 + (i % 4) * 10, -15 + Math.floor(i / 4) * 10, 2]);
        p.soft(10, 12, 22, 16, '#000000', 0.25);
      });
    });
    pillow(-80, -76, -0.2, '#d8783a', 0); pillow(-50, -72, 0.12, '#e8dcc0', 2); pillow(78, -76, 0.22, '#d8a83a', 1);
    const th = 'M96 -86 Q118 -94 138 -80 Q142 -50 140 -18 L128 -14 L118 -20 L106 -16 Q104 -50 96 -86Z';
    p.cast(() => p.d(th), 2, 4, 4, 0.35);
    p.shape(th, p.hz(96, 142, '#f0e6d6', '#d8c8b0', '#a89880'));
    p.clip(() => { for (let i = 0; i < 6; i++) p.arc([90, -76 + i * 12, 120, -80 + i * 12, 146, -72 + i * 12], i % 2 ? 'rgba(180,80,50,0.6)' : 'rgba(40,60,90,0.5)', 3); for (const x of [110, 122, 132]) p.arc([x, -86, x + 4, -50, x + 2, -14], 'rgba(80,60,40,0.2)', 3); });
    p.dabs(12, '#e0d4c0', 1.2, (i) => [107 + i * 3, -17, 107 + i * 3, -10]);
  });
  p.blur(5, () => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = 110 + i * 62 + j * 30, y = 70 + j * 70; p.poly([x, y + 20, x + 54, y, x + 80, y + 62, x + 26, y + 82], '#ffd8a0'); } }, 0.3, 'lighter');
  p.glow(40, 90, 160, '#fff0d0', 0.3);
  p.mul(0.5, () => p.all(p.hz(100, 420, 'rgba(80,70,110,0)', 'rgba(80,70,110,0.6)')));
}

export function party(p: P) {
  p.all(p.v(p.t, 300, '#1a0c2e', '#3a1450', '#1a0a24'));
  p.glow(80, 90, 220, '#ff2a8a', 0.55); p.glow(330, 80, 220, '#2a6aff', 0.6); p.glow(200, 200, 180, '#a02aff', 0.4);
  p.blur(3, () => {
    p.rect(150, 50, 100, 90, 'rgba(20,20,60,0.6)'); p.rect(198, 50, 4, 90, '#1a0c2e'); p.rect(150, 92, 100, 4, '#1a0c2e');
    p.rect(30, 70, 44, 60, 'rgba(255,120,180,0.35)'); p.dot(52, 96, 13, 'rgba(255,220,120,0.5)');
    p.box(320, 120, 46, 90, 4, '#120a1e'); p.dot(343, 145, 11, '#2a1a40'); p.dot(343, 182, 16, '#2a1a40');
  });
  p.ring(343, 182, 16, 16, 'rgba(80,200,255,0.6)', 1.5); p.glow(343, 182, 30, '#30c0ff', 0.4);
  p.blur(4, () => {
    const beams: [number, number, string][] = [[60, 0.9, '#ff3aa0'], [60, 1.3, '#ffb03a'], [340, 2.2, '#3a8aff'], [340, 1.8, '#b04aff'], [200, 1.57, '#30e0c0']];
    for (const [x, a, c] of beams) p.poly([x, -10, x + Math.cos(a - 0.09) * 420, Math.sin(a - 0.09) * 420, x + Math.cos(a + 0.09) * 420, Math.sin(a + 0.09) * 420], p.lin(x, 0, x + Math.cos(a) * 300, Math.sin(a) * 300, al(c, 0.55), al(c, 0)));
  }, 1, 'lighter');
  p.line([200, p.t, 200, 30], '#0a0612', 1.5);
  p.dots(90, 'rgba(255,240,255,0.55)', () => [p.rnd(p.l, p.r), p.rnd(p.t, 200), p.rnd(0.8, 2.2), p.rnd(0.8, 1.6), p.rnd(0, 3)]);
  p.glow(200, 44, 60, '#d0c0ff', 0.5);
  p.dot(200, 44, 17, '#6a6090');
  p.clip(() => { for (let y = -17; y < 17; y += 4.2) for (let x = -17; x < 17; x += 4.2) p.rect(200 + x + ((y / 4.2) % 2) * 2, 44 + y, 3.6, 3.6, p.pick(['#ffffff', '#c8c0ff', '#ff9ad0', '#8a80c0', '#9ad8ff', '#4a4070'])); p.dot(200, 44, 17, p.rad(194, 38, 2, 24, 'rgba(255,255,255,0.3)', 'rgba(20,0,40,0.7)')); });
  for (const [y0, sag, n] of [[14, 40, 22], [60, 26, 26]]) {
    const pts: number[] = [], x0 = Math.min(p.l, 0) - 10, x1 = Math.max(p.r, 400) + 10, cnt = Math.round((n * (x1 - x0)) / 420);
    for (let i = 0; i <= cnt; i++) { const x = x0 + ((x1 - x0) * i) / cnt, u = (((x + 10) % 210) + 210) % 210 / 210; pts.push(x, y0 + Math.sin(u * Math.PI) * sag); }
    p.line(pts, 'rgba(10,5,20,0.8)', 1);
    for (let i = 0; i <= cnt; i++) { const c = ['#ffd080', '#ff80c0', '#80d0ff'][i % 3]; p.glow(pts[i * 2], pts[i * 2 + 1] + 2, 9, c, 0.7); p.dot(pts[i * 2], pts[i * 2 + 1] + 2, 1.8, '#fff8e8'); }
  }
  bokeh(p, 20, p.l, 20, p.r, 200, ['#ff4aa0', '#4a8aff', '#ffc060', '#b06aff'], 5, 14, 0.35);

  const crowd = (n: number, y: number, h: number, col: string, rims: string[]) => {
    const span = p.w + 40;
    for (let i = 0; i < n; i++) {
      const x = p.l - 20 + ((i + p.rnd(0.2, 0.8)) / n) * span, hh = h * p.rnd(0.9, 1.1);
      dancer(p, x, y + p.rnd(-6, 6), hh, col, rims[i % rims.length], i);
    }
  };
  const k = p.w / 400;
  p.blur(2.2, () => crowd(Math.round(11 * k), 250, 120, '#4a2470', ['#ff6ac0', '#6aa8ff']));
  p.glow(200, 170, 200, '#ff4ab0', 0.25, 60);
  p.blur(1.2, () => crowd(Math.round(7 * k), 290, 160, '#26103e', ['#ff4aa8', '#4ab0ff', '#ffb050']));
  dancer(p, 214, 318, 175, '#1c0c2c', '#c070ff', 0);
  dancer(p, 62, 345, 225, '#12081e', '#ff4aa8', 1);
  dancer(p, 330, 350, 235, '#12081e', '#4ab0ff', 2);

  p.blur(1.5, () => {
    p.poly([p.l - 10, 282, p.r + 10, 270, p.r + 10, p.b + 10, p.l - 10, p.b + 10], p.v(270, 330, '#5a2a6a', '#1a0c24'));
    p.line([p.l - 10, 282, p.r + 10, 270], 'rgba(255,140,220,0.6)', 2);
  });
  cup(p, 132, 300, 1.15, -0.05); cup(p, 262, 296, 1.05, 0.06); cup(p, 160, 312, 1.25, 0.03);
  for (const c of ['#ffd060', '#ff60b0', '#60d0ff']) p.dots(16, al(c, 0.85), () => [p.rnd(p.l, p.r), p.rnd(p.t, 260), 2.4, 1.1, p.rnd(0, 3)]);
}

function cup(p: P, x: number, y: number, s: number, r: number) {
  p.at(x, y, r, s, () => {
    p.poly([-17, -46, 17, -46, 12, 0, -12, 0], p.hz(-17, 17, '#ff5a6a', '#d8202e', '#6a0c2a'));
    for (const yy of [-34, -30, -12]) p.line([-15 + (yy + 46) * 0.1, yy, 15 - (yy + 46) * 0.1, yy], 'rgba(80,0,20,0.35)', 1.2);
    p.line([-10, -42, -7, -4], 'rgba(255,200,230,0.5)', 2.5);
    p.line([13, -42, 10, -4], 'rgba(120,160,255,0.6)', 1.5);
    p.ell(0, -46, 17.5, 4.5, '#f4e8f4'); p.ell(0, -45.5, 15, 3.4, '#c88a3a');
  });
}

function dancer(p: P, x: number, y: number, h: number, col: string, rim: string, i: number) {
  const pose = i % 5, lean = p.rnd(-0.12, 0.12), long = p.R() < 0.5, bun = !long && p.R() < 0.3;
  const arms: number[][][] = [
    [[-12, -76, -24, -92, -26, -112], [12, -76, 24, -92, 28, -110]],
    [[-12, -76, -22, -60, -14, -50], [12, -76, 26, -90, 24, -114]],
    [[-12, -76, -28, -84, -40, -98], [12, -76, 26, -66, 34, -80]],
    [[-12, -76, -24, -64, -30, -78], [12, -76, 24, -64, 30, -80]],
    [[-12, -76, -26, -88, -34, -106], [12, -76, 22, -62, 12, -70]],
  ];
  const draw = (c: string) => {
    for (const a of arms[pose]) { limb(p, [a[0] * 0.85, a[1] + 1, a[2], a[3]], 10, 7.5, c); limb(p, [a[2], a[3], (a[2] + a[4]) / 2, (a[3] + a[5]) / 2, a[4], a[5]], 7.5, 5, c); p.ell(a[4], a[5], 3.4, 4.4, c, Math.atan2(a[5] - a[3], a[4] - a[2]) + 1.57); }
    p.shape('M-5 -83 Q-13 -82 -15 -76 Q-16 -68 -12 -56 Q-11 -48 -13 -40 L-15 30 L15 30 L13 -40 Q11 -48 12 -56 Q16 -68 15 -76 Q13 -82 5 -83Z', c);
    p.rect(-3.5, -88, 7, 10, c);
    p.ell(0, -93, 8, 9.5, c);
    if (long) p.shape('M-9 -94 Q-9 -104 0 -104 Q9 -104 9 -94 Q10 -84 13 -76 Q0 -72 -13 -76 Q-10 -84 -9 -94Z', c);
    if (bun) p.dot(0, -104, 5, c);
  };
  p.at(x, y, lean, h / 110, () => {
    const s = x < 200 ? 1 : -1;
    p.at(s * 1.1, -0.9, 0, 1, () => draw(mix(col, rim, 0.6)));
    draw(col);
  });
}

 
function carton(p: P, x: number, y: number, w: number, h: number, dx: number, dy: number, label = '', o: { open?: boolean; c?: string; arrow?: boolean } = {}) {
  const c = o.c ?? '#c4935c', sx = dx > 0 ? x + w : x;
  const side = [sx, y, sx + dx, y + dy, sx + dx, y + h + dy, sx, y + h], top = [x, y, x + dx, y + dy, x + w + dx, y + dy, x + w, y];
  p.poly(side, p.lin(sx, y, sx + dx, y + h, dark(c, 0.3), dark(c, 0.45)));
  p.clip(() => p.tex('mottle', Math.min(sx, sx + dx), y + dy, Math.abs(dx), h - dy, 0.15));
  p.rect(x, y, w, h, p.lin(x, y, x + w, y + h, lite(c, 0.08), c, dark(c, 0.15)));
  p.tex('mottle', x, y, w, h, 0.14, 1.2); p.tex('streak', x, y, w, h, 0.08, 0.8, Math.PI / 2);
  p.line([x, y, x, y + h], al(lite(c, 0.4), 0.5), 1); p.line([sx, y, sx, y + h], al(dark(c, 0.5), 0.4), 1);
  if (o.open) {
    p.poly(top, p.v(y + dy, y, dark(c, 0.6), dark(c, 0.35)));
    return;
  }
  p.poly(top, p.lin(x, y + dy, x + w, y, lite(c, 0.3), lite(c, 0.15)));
  p.line([x + dx / 2, y + dy / 2, x + w + dx / 2, y + dy / 2], al(dark(c, 0.4), 0.5), 1);
  const tx = x + w / 2 - 8;
  p.poly([tx, y, tx + dx, y + dy, tx + 16 + dx, y + dy, tx + 16, y], 'rgba(240,220,180,0.55)');
  p.poly([tx, y, tx + 16, y, tx + 16, y + 16, tx + 12, y + 14, tx + 8, y + 17, tx + 4, y + 14, tx, y + 16], 'rgba(235,210,165,0.6)');
  p.line([tx + 4, y + 1, tx + 4 + dx, y + dy + 1], 'rgba(255,255,255,0.35)', 1.5);
  if (label) p.at(x + w / 2, y + h * 0.58, p.rnd(-0.06, 0.06), 1, () => {
    p.text(label, 0, 0, Math.min(20, h * 0.28), 'rgba(30,26,30,0.85)', { font: HAND, weight: 700, max: w * 0.8 });
    p.arc([-w * 0.3, 6, 0, 8, w * 0.3, 5], 'rgba(30,26,30,0.7)', 1.6);
  });
  if (o.arrow) p.in(() => { p.g.transform(1, dy / dx, 0, 1, sx, y); const m = dx / 2; for (const u of [-6, 6]) { p.line([m + u, h * 0.6, m + u, h * 0.35], 'rgba(40,25,15,0.6)', 2); p.line([m + u - 4, h * 0.35 + 6, m + u, h * 0.35, m + u + 4, h * 0.35 + 6], 'rgba(40,25,15,0.6)', 2); } });
}

export function boxes(p: P) {
  const fy = 200;
  wall(p, fy, '#d8d2c6');
  p.rect(60, 50, 60, 44, 'rgba(255,255,255,0.25)'); p.dot(90, 46, 1.2, '#555');
  p.rect(250, 40, 40, 52, 'rgba(255,255,255,0.22)');
  p.rect(300, 46, 84, fy - 46, '#f6f2ea');
  p.rect(307, 53, 70, fy - 53, p.v(53, fy, '#fff4dc', '#f0d8b0'));
  p.poly([377, 53, 404, 40, 404, fy + 14, 377, fy], p.hz(377, 404, '#cfc6b6', '#e8e0d2'));
  p.dot(398, 130, 2.5, '#8a7a50');
  floorboards(p, fy, '#b08058');
  p.blur(5, () => p.poly([307, fy, 377, fy, 330, p.b + 20, 150, p.b + 20], '#ffe0a8'), 0.35, 'lighter');

  p.shadow(190, 262, 170, 22, 0.55);
  carton(p, 196, 150, 92, 76, 26, -16, 'BOOKS', { c: '#b8864f' });
  carton(p, 204, 92, 76, 58, 24, -14, 'misc', { c: '#c99a62', arrow: true });
  p.poly([52, 250, 162, 250, 192, 232, 250, 240, 200, 262, 60, 256], 'rgba(40,20,10,0.25)'); p.shadow(120, 250, 80, 10, 0.7); p.shadow(250, 226, 70, 8, 0.6);
  carton(p, 52, 160, 110, 90, 30, -18, 'KITCHEN', { arrow: true });
  carton(p, 66, 104, 80, 56, 24, -14, 'FRAGILE', { c: '#cfa06a' });
  p.rect(66, 150, 80, 5, 'rgba(200,50,40,0.6)');

  const bx = 196, by = 214, bw = 120, bh = 70, dx = 34, dy = -22;
  p.shadow(bx + 80, by + bh, 100, 14, 0.65);
  p.poly([bx + dx, by + dy, bx + bw + dx, by + dy, bx + bw + dx + 6, by + dy - 34, bx + dx + 8, by + dy - 36], p.v(by + dy - 36, by + dy, '#d8aa70', '#b08050'));
  carton(p, bx, by, bw, bh, dx, dy, 'BEDROOM', { open: true, c: '#c8985e' });
  p.at(bx + bw / 2, by + 54, -0.04, 1, () => p.text('BEDROOM', 0, 0, 18, 'rgba(30,26,30,0.85)', { font: HAND, max: 96 }));
  p.in(() => {
    p.path([bx - 40, by - 120, bx + bw + dx + 40, by - 120, bx + bw + dx + 40, by + dy, bx + bw + dx, by + dy, bx + bw, by, bx, by, bx - 40, by]); p.g.clip();
    p.at(bx + 40, by - 4, -0.25, 1, () => { p.rect(-7, -74, 14, 90, p.hz(-7, 7, '#ffffff', '#cfc6b8')); p.ell(0, -74, 7, 3, '#b8b0a4'); p.ell(0, -74, 3, 1.3, '#6a645c'); p.rect(-7, -48, 14, 4, '#d84a3a'); });
    p.at(bx + 118, by - 12, 0.15, 1, () => {
      for (let i = 0; i < 7; i++) p.at(0, -14, -Math.PI / 2 + (i - 3) * 0.42, 1, () => p.shape('M0 0 Q18 -10 40 0 Q18 10 0 0Z', p.lin(0, -6, 0, 6, i % 2 ? '#7aa04a' : '#5e8a3e', '#34562a')));
      p.poly([-14, -18, 14, -18, 11, 10, -11, 10], p.hz(-14, 14, '#f4eee4', '#b8b0a4'));
    });
    p.at(bx + 80, by - 10, 0.08, 1, () => {
      for (const s of [-1, 1]) { p.dot(s * 14, -32, 8, '#9a6a44'); p.dot(s * 14, -32, 4.5, '#d8a878'); }
      p.ell(0, 6, 19, 18, '#8a5c3a');
      p.dot(0, -18, 18, p.rad(-6, -24, 2, 24, '#c08a5a', '#8a5c3a'));
      p.ell(0, -12, 8, 6, '#e8c8a0'); p.ell(0, -14, 3, 2.2, '#2a1a14');
      for (const s of [-1, 1]) { p.dot(s * 7, -22, 2.3, '#1a1210'); p.dot(s * 7 - 0.7, -22.8, 0.8, '#fff'); }
    });
    p.poly([bx + 14, by + 4, bx + 16, by - 14, bx + 58, by - 18, bx + 60, by + 4], NAVY);
    p.poly([bx + 16, by - 14, bx + 58, by - 18, bx + 66, by - 24, bx + 24, by - 20], '#f0e8d8');
    p.soft(bx + 70, by, 80, 10, '#3a2008', 0.5);
  });
  p.poly([bx, by, bx + bw, by, bx + bw - 8, by + 28, bx - 12, by + 30], p.v(by, by + 30, '#e0b47c', '#c8985e'));
  p.poly([bx, by + 30, bx + bw - 8, by + 28, bx + bw - 6, by + 36, bx, by + 38], 'rgba(60,30,10,0.2)');
  p.poly([bx + bw, by, bx + bw + dx, by + dy, bx + bw + dx + 26, by + dy + 14, bx + bw + 24, by + 22], p.lin(bx + bw, by, bx + bw + 50, by, '#b08050', '#8a6038'));

  p.at(110, 276, 0, 1, () => {
    p.shadow(4, 8, 24, 7, 0.5);
    p.ell(0, 4, 20, 10, '#a8844e'); p.rect(-20, -3, 40, 7, '#b8925a'); p.ell(0, -3, 20, 10, '#e0c088'); p.ell(0, -3, 12, 6, '#8a6a44'); p.ell(0, -2, 10, 4.5, '#a87850');
    p.poly([14, 4, 40, 12, 36, 18, 8, 12], 'rgba(230,200,150,0.7)');
  });
  p.at(160, 290, 0.3, 1, () => { p.box(-16, -3, 26, 6, 2, '#2a2a30'); p.box(10, -3, 10, 6, 2, '#888'); });
  p.glow(340, 120, 200, '#ffe0b0', 0.25);
}

export function lostfound(p: P) {
  const fy = 196;
  wall(p, fy, '#b8c4c0');
  p.g.beginPath();
  for (let r = 0, y = fy - 10; y > p.t; r++, y -= 26) { p.g.moveTo(p.l, y); p.g.lineTo(p.r, y); for (let x = Math.floor(p.l / 52) * 52 + (r % 2) * 26; x < p.r; x += 52) { p.g.moveTo(x, y); p.g.lineTo(x, y - 26); } }
  p.stroke('rgba(60,80,80,0.18)', 1.2);
  p.rect(p.l, 120, p.w, 10, 'rgba(232,98,42,0.55)'); p.rect(p.l, 133, p.w, 4, 'rgba(29,51,88,0.5)');
  p.band(fy, p.b, p.v(fy, 320, '#8a8478', '#b8b0a0'));
  p.g.beginPath();
  for (let i = -30; i <= 30; i++) { p.g.moveTo(200 + i * 30, fy); p.g.lineTo(200 + i * 120, fy + 400); }
  for (let i = 0, y = fy; y < p.b; i++) { p.g.moveTo(p.l, y); p.g.lineTo(p.r, y); y += 8 + i * 5; }
  p.stroke('rgba(60,50,40,0.25)', 1);
  p.tex('speck', p.l, fy, p.w, p.b - fy, 0.3);
  p.soft(200, 250, 200, 40, '#ffffff', 0.2);

  const bx = 92, by = 168, bw = 196, bh = 104, dx = 40, dy = -34;
  p.shadow(bx + 120, by + bh - 4, 160, 20, 0.7);
  p.poly([bx + dx, by + dy, bx + bw + dx, by + dy, bx + bw + dx + 4, by + dy - 50, bx + dx + 10, by + dy - 54], p.v(by - 90, by + dy, '#dcb07a', '#a87a4a'));
  carton(p, bx, by, bw, bh, dx, dy, '', { open: true, c: '#c4935c' });
  p.poly([bx, by, bx + dx, by + dy, bx + dx - 40, by + dy - 30, bx - 44, by - 22], p.lin(bx - 40, by - 60, bx + 30, by, '#d8ac74', '#b88850'));

  p.in(() => {
    p.path([bx - 80, by - 220, bx + bw + 120, by - 220, bx + bw + 120, by + dy, bx + bw + dx, by + dy, bx + bw, by, bx, by, bx - 80, by]); p.g.clip();
    p.at(bx + 74, by - 6, -0.5, 0.95, () => {
      p.rect(-4, -60, 8, 70, '#2a2a30'); p.dabs(8, '#55555e', 1, (i) => [-4, -56 + i * 7, 4, -52 + i * 7]);
      p.line([-3, -58, -14, -80], '#2a8a8a', 5); p.line([3, -58, 14, -80], '#2a8a8a', 5);
      p.oval(0, -112, 30, 38);
      p.clip(() => { p.dabs(12, 'rgba(250,250,240,0.75)', 0.8, (i) => [-28 + i * 5, -152, -28 + i * 5, -72]); p.dabs(15, 'rgba(250,250,240,0.75)', 0.8, (i) => [-30, -148 + i * 5, 30, -148 + i * 5]); });
      p.ring(0, -112, 30, 38, '#1e6a70', 6); p.ring(0, -112, 30, 38, '#3ab0a8', 3);
      p.g.beginPath(); p.g.ellipse(0, -112, 30, 38, 0, 3.6, 4.6); p.stroke('#e8f060', 3.5);
    });
    p.at(bx + 200, by - 20, 0.5, 0.95, () => {
      p.line([0, 10, 0, -120], '#888c94', 3);
      p.shape('M-3 -10 C-14 -40 -12 -80 0 -104 C12 -80 14 -40 3 -10Z', p.hz(-12, 12, '#a07ad8', '#6a3aa8', '#3a1a68'));
      p.dabs(3, 'rgba(30,10,60,0.4)', 1, (i) => [(i - 1) * 5, -20, (i - 1) * 3, -96]);
      p.rect(-11, -56, 22, 5, '#3a1a68');
      p.arc([0, -118, 0, -132, 10, -140, 20, -132, 20, -124], '#6a3a1a', 6); p.arc([0, -124, 2, -134, 10, -139], 'rgba(255,220,180,0.5)', 1.5);
    });
    p.at(bx + 122, by - 20, -0.05, 1, () => {
      p.line([0, 10, 0, -136], '#c8a070', 4); p.dot(0, -137, 4, '#e8c070');
      const d = 'M2 -132 C30 -128 60 -118 92 -104 C60 -98 30 -88 2 -80Z';
      p.shape(d, p.lin(0, -130, 60, -90, '#ff8a40', ORANGE, '#c04a1a'));
      p.clip(() => { p.rect(0, -140, 12, 70, NAVY); p.soft(40, -104, 14, 30, '#000000', 0.18, 0, 0.3); });
      p.at(40, -106, 0.08, 1, () => p.text('GO TEAM', 0, 4, 12, '#ffffff', { weight: 900, max: 44 }));
    });
    p.at(bx + 132, by - 52, 0.15, 1, () => {
      p.arc([14, 10, 26, 0, 28, -30], '#f4d020', 5); p.rect(25, -36, 6, 8, '#f06a20');
      p.box(-20, -12, 40, 24, 10, '#2ab0c8'); p.box(-16, -8, 32, 16, 7, p.lin(-16, -8, 16, 8, '#d8f4ff', '#6aa8c8'));
      p.line([-10, 4, -2, -6], 'rgba(255,255,255,0.8)', 2); p.ell(0, 10, 6, 5, '#2ab0c8');
    });
    p.at(bx + 176, by - 30, 0.1, 1, () => {
      p.ell(0, 0, 24, 16, p.rad(-6, -8, 2, 28, '#fff080', '#f4c820', '#c89010'));
      p.shape('M14 -6 Q30 -20 28 -4 Q24 6 14 6Z', '#e8b818');
      p.dot(-10, -20, 13, p.rad(-14, -25, 1, 16, '#fff59a', '#f4c820', '#d09a10'));
      p.shape('M-20 -22 Q-34 -22 -33 -16 Q-28 -12 -19 -15Z', '#f07a20');
      p.dot(-14, -24, 2.4, '#1a1a1a'); p.dot(-14.7, -24.8, 0.8, '#fff');
      p.arc([-4, -2, 6, 4, 14, -4], 'rgba(180,120,10,0.6)', 1.5);
    });
    p.at(bx + 40, by - 6, -0.5, 1, () => {
      p.shape('M-16 10 L-18 -40 C-18 -62 -6 -76 4 -76 C16 -76 20 -60 18 -40 L16 10Z', p.hz(-18, 20, '#ffffff', '#e4e4ea', '#a8a8b8'));
      p.shape('M-18 -44 C-16 -66 -6 -78 4 -78 C16 -78 21 -62 19 -44 C10 -52 -8 -52 -18 -44Z', '#3a6ad0');
      p.dabs(5, '#555a66', 1.6, (i) => [-7, -44 + i * 7, 8, -40 + i * 7]); p.dabs(5, '#555a66', 1.6, (i) => [8, -44 + i * 7, -7, -40 + i * 7]);
      p.shape('M18 -40 C26 -20 24 0 22 10 L16 10Z', '#c8322a');
    });
    p.at(bx + 96, by, 0.12, 1, () => {
      p.box(-13, -62, 26, 80, 7, p.hz(-13, 13, '#8ad0e8', '#3a9ac8', '#1a5a88'));
      p.box(-9, -74, 18, 14, 3, '#2a2e38'); p.ring(0, -78, 6, 5, '#2a2e38', 3);
      p.rect(-8, -56, 4, 50, 'rgba(255,255,255,0.45)');
      p.dot(3, -36, 7, '#ffd040'); p.dot(1, -38, 1.2, '#333'); p.dot(5, -38, 1.2, '#333'); p.arc([0, -34, 3, -32, 6, -34], '#333', 1);
    });
    p.blob([bx + 110, by + 6, bx + 118, by - 18, bx + 150, by - 26, bx + 190, by - 22, bx + 230, by - 36, bx + 236, by - 20, bx + 200, by + 6], p.v(by - 36, by, '#7a8a6a', '#4a5a40'));
    p.arc([bx + 130, by - 12, bx + 150, by - 18, bx + 170, by - 10], 'rgba(30,40,25,0.4)', 2);
    p.blob([bx - 4, by + 4, bx + 10, by - 16, bx + 50, by - 20, bx + 90, by - 8, bx + 90, by + 6], p.v(by - 20, by, '#c85a6a', '#8a2a40'));
    p.soft(bx + 110, by, 120, 10, '#2a1808', 0.5);
  });
  p.poly([bx + bw, by, bx + bw + dx, by + dy, bx + bw + dx + 40, by + dy + 22, bx + bw + 38, by + 34], p.lin(bx + bw, by - 20, bx + bw + 70, by + 30, '#b88850', '#8a6038'));
  p.line([bx, by, bx + bw, by], '#e8c08a', 2);
  const scarf = `M${bx + 150} ${by - 8} C${bx + 160} ${by - 14} ${bx + 176} ${by - 12} ${bx + 182} ${by - 4} C${bx + 186} ${by + 30} ${bx + 178} ${by + 60} ${bx + 186} ${by + 84} L${bx + 160} ${by + 88} C${bx + 154} ${by + 60} ${bx + 160} ${by + 30} ${bx + 150} ${by - 8}Z`;
  p.cast(() => p.d(scarf), 4, 4, 4, 0.4);
  p.shape(scarf, p.hz(bx + 150, bx + 188, '#3a5aa8', NAVY));
  p.clip(() => { for (let i = 0; i < 9; i++) p.rect(bx + 140, by - 6 + i * 12, 60, 5, i % 2 ? ORANGE : '#f0e8d8'); p.rect(bx + 140, by - 20, 60, 120, p.hz(bx + 150, bx + 188, 'rgba(255,255,255,0.15)', 'rgba(0,0,0,0.3)')); });
  p.dabs(9, '#e8e0d0', 1.6, (i) => [bx + 161 + i * 3, by + 87 - i * 0.4, bx + 161 + i * 3.2, by + 97 - i * 0.4]);
  p.at(bx + 22, by - 2, 0.1, 1, () => {
    const d = 'M-9 -6 L9 -6 L9 30 C9 40 22 40 24 48 C26 58 10 60 0 54 C-8 50 -9 44 -9 36Z';
    p.cast(() => p.d(d), 3, 3, 3, 0.35);
    p.shape(d, '#f4f0e8');
    p.clip(() => { for (let i = 0; i < 4; i++) p.rect(-12, 2 + i * 9, 24, 4, '#3aa86a'); p.dot(22, 52, 9, '#3aa86a'); p.dot(-6, 46, 7, '#3aa86a'); });
  });
  p.at(bx + 92, by + 54, -0.04, 1, () => {
    p.cast(() => p.path([-50, -32, 50, -32, 50, 32, -50, 32]), 2, 3, 3, 0.35);
    p.rect(-50, -32, 100, 64, '#fbf8f0');
    p.text('LOST', 0, -6, 24, '#26242c', { font: HAND, weight: 900, max: 90 });
    p.text('& FOUND', 0, 20, 21, '#c8322a', { font: HAND, weight: 900, max: 92 });
    for (const s of [-1, 1]) p.at(s * 46, -30, s * 0.7, 1, () => p.rect(-12, -5, 24, 10, 'rgba(240,230,190,0.75)'));
  });
  p.at(52, 268, -0.4, [1, 0.7], () => {
    const g = () => { for (let i = 0; i < 4; i++) p.line([-9 + i * 6, 0, -11 + i * 7.5, -22 + Math.abs(i - 1.5) * 4], '#d8a020', 6.5); p.line([10, 6, 22, -4], '#d8a020', 7); p.box(-13, -4, 26, 24, 7, '#d8a020'); };
    p.soft(3, 8, 24, 26, '#000000', 0.35, 0.4); g(); p.rect(-13, 16, 26, 10, '#b07a14'); p.dabs(6, 'rgba(120,80,10,0.5)', 1, (i) => [-11 + i * 4.4, 17, -11 + i * 4.4, 25]);
  });
  p.at(352, 270, 0.25, [1, 0.6], () => {
    for (const s of [-1, 1]) { p.ell(s * 13, 0, 11, 9, '#1a1a22'); p.ell(s * 13 - 3, -3, 4, 2, 'rgba(255,255,255,0.5)'); }
    p.line([-3, -2, 3, -2], '#1a1a22', 3); p.line([-23, -3, -30, -26], '#1a1a22', 2.5); p.line([23, -3, 30, -26], '#1a1a22', 2.5);
  });
  p.glow(160, 0, 280, '#fff8e8', 0.25);
}
