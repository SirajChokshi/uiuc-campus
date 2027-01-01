import { al, dark, HAND, lite, mix, SERIF, TAU, type P } from './paint.ts';
import { blockI, bokeh, NAVY, ORANGE, wood } from './kit.ts';

function sunpatch(p: P, a = 0.22, c = '#ffe2b0') {
  p.blur(6, () => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = 20 + i * 150 + j * 50, y = 10 + j * 130; p.poly([x, y, x + 135, y, x + 180, y + 118, x + 45, y + 118], c); } }, a, 'lighter');
}

export function pizza(p: P) {
  wood(p, '#6a4630', 64);
  p.at(360, 270, -0.5, 1, () => {
    p.rect(-120, -90, 400, 400, '#efe6d8');
    for (let i = -120; i < 280; i += 24) { p.rect(i, -90, 12, 400, 'rgba(190,40,40,0.5)'); }
    for (let i = -90; i < 310; i += 24) p.rect(-120, i, 400, 12, 'rgba(190,40,40,0.5)');
  });
  const cx = 196, cy = 156, R = 112;
  p.at(cx, cy, 0, 1, () => {
    p.cast(() => p.rr(-138, -138, 276, 276, 4), 10, 12, 12, 0.6);
    p.rect(-138, -400, 276, 262, p.v(-300, -138, '#b08a5c', '#c8a070'));
    p.rect(-138, -138, 276, 276, '#d8b88a');
    p.tex('mottle', -138, -300, 276, 438, 0.15, 1.5);
    p.g.strokeStyle = '#b8946a'; p.g.lineWidth = 7; p.g.strokeRect(-135, -135, 270, 270);
    p.rect(-131, -131, 262, 14, p.v(-131, -117, 'rgba(80,50,20,0.4)', 'rgba(80,50,20,0)'));
    p.rect(-131, -131, 14, 262, p.hz(-131, -117, 'rgba(80,50,20,0.35)', 'rgba(80,50,20,0)'));
    for (let i = 0; i < 6; i++) p.soft(p.rnd(30, 100), p.rnd(-100, -30), p.rnd(10, 22), p.rnd(8, 16), '#8a6030', 0.25, 0.4);
    p.dots(20, '#b07a3a', () => [p.rnd(40, 110), p.rnd(-100, -20), p.rnd(0.8, 2)]);

    const gap0 = -Math.PI / 4 - 0.39, gap1 = gap0 + TAU / 8;
    const wedge = (r: number, a0: number, a1: number) => { p.g.beginPath(); p.g.moveTo(0, 0); const n = Math.ceil((a1 - a0) * 14); for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, rr = r + Math.sin(a * 5) * 1.8 + Math.sin(a * 11 + 1) * 1.2; p.g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } p.g.closePath(); };
    const pie = (a0: number, a1: number) => {
      p.cast(() => wedge(R, a0, a1), 4, 6, 6, 0.5, '#3a2008');
      wedge(R, a0, a1); p.fill(p.rad(0, 0, R * 0.7, R + 2, 0, '#e8b060', 0.55, '#e0a050', 0.8, '#b86a28', 1, '#7a4018'));
      p.clip(() => {
        const span = a1 - a0, n = (k: number) => Math.max(1, Math.round((k * span) / TAU));
        const inA = (r0: number, r1: number) => { const a = a0 + p.R() * span, r = Math.sqrt(p.rnd((r0 / r1) ** 2, 1)) * r1; return [Math.cos(a) * r, Math.sin(a) * r]; };
        p.dots(n(90), 'rgba(110,55,20,0.35)', () => [...inA(R - 14, R), p.rnd(1, 4), p.rnd(1, 2.5), p.rnd(0, 3)]);
        p.dots(n(50), 'rgba(255,230,170,0.4)', () => [...inA(R - 13, R - 4), p.rnd(2, 5), 1.5, p.rnd(0, 3)]);
        p.dots(n(26), 'rgba(60,30,10,0.55)', () => [...inA(R - 12, R), p.rnd(1.5, 4), p.rnd(1, 2.5), p.rnd(0, 3)]);
        for (let i = 0; i < n(24); i++) { const [x, y] = inA(R - 12, R - 4); p.soft(x, y, 9, 6, i % 2 ? '#8a4a1a' : '#ffe0a0', 0.4); }
        const edge: number[] = [];
        for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, r = R - 15 + Math.sin(a * 7) * 2 + Math.sin(a * 13) * 1.5; edge.push(Math.cos(a) * r, Math.sin(a) * r); }
        p.blob(edge, '#b8321c');
        p.blob(edge.map((v, i) => v * (0.93 + 0.025 * Math.sin(Math.floor(i / 2) * 1.9))), p.rad(-20, -20, 5, R, '#f6cc70', '#eeae48', '#dc8e34'));
        for (let i = 0; i < n(56); i++) { const [x, y] = inA(0, R - 20); p.soft(x, y, p.rnd(6, 16), p.rnd(5, 12), ['#fbe8b0', '#d0602a', '#fff2c8', '#c8782a'][i % 4], [0.7, 0.4, 0.6, 0.35][i % 4], 0.3); }
        p.tex('mottle', -R, -R, R * 2, R * 2, 0.18, 0.6);
        p.dots(n(70), 'rgba(180,90,30,0.35)', () => [...inA(0, R - 20), p.rnd(1.5, 4), p.rnd(1, 3), p.rnd(0, 3)]);
        for (let i = 0; i < 22; i++) {
          const a = i * 2.4 + 0.3 + Math.sin(i * 7) * 0.12, r = 14 + Math.sqrt(i / 22) * 70 + Math.sin(i * 3) * 4, x = Math.cos(a) * r, y = Math.sin(a) * r, pr = 10.5 + ((i * 7) % 5) * 0.8;
          const rel = (((a - a0) % TAU) + TAU) % TAU;
          if (rel > span + 0.3 && rel < TAU - 0.3) continue;
          p.soft(x + 1, y + 1, pr * 1.6, pr * 1.6, '#e07a20', 0.5); p.dot(x + 1.5, y + 2, pr + 0.5, 'rgba(150,60,10,0.4)');
          p.dot(x, y, pr, p.rad(x - 3, y - 3, 1, pr + 2, '#d8503a', '#b02a1c', '#7a1a12'));
          p.ring(x, y, pr - 1, pr - 1, 'rgba(80,20,10,0.6)', 2); p.soft(x + 2, y + 2, pr * 0.6, pr * 0.6, '#e8703a', 0.5);
          p.dots(3, 'rgba(240,150,120,0.6)', (j) => [x + Math.cos(j * 2.1 + i) * pr * 0.55, y + Math.sin(j * 2.1 + i) * pr * 0.55, 1.7]);
          p.dots(3, 'rgba(100,20,10,0.5)', (j) => [x + Math.cos(j * 2.1 + i + 1) * pr * 0.5, y + Math.sin(j * 2.1 + i + 1) * pr * 0.5, 1.3]);
          p.soft(x - 4, y - 4, 5, 3.5, '#ffd8c0', 0.5);
        }
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4 + 1.5, r = 24 + ((i * 37) % 60), rel = (((a - a0) % TAU) + TAU) % TAU;
          if (rel > span + 0.3 && rel < TAU - 0.3) continue;
          p.at(Math.cos(a) * r, Math.sin(a) * r, i * 1.7, 1, () => { p.shape('M-10 0 Q-2 -8 10 0 Q-2 8 -10 0Z', p.lin(0, -5, 0, 5, '#5a9a3a', '#2a5a22')); p.line([-9, 0, 9, 0], 'rgba(200,240,160,0.5)', 0.7); });
        }
        p.dots(n(80), 'rgba(70,60,20,0.5)', () => [...inA(0, R - 18), 0.8]);
      });
    };
    pie(gap1, gap0 + TAU);
    p.dabs(7, 'rgba(140,60,20,0.45)', 1.3, (i) => { const a = gap1 + ((i + 1) * TAU) / 8; return [0, 0, Math.cos(a) * (R - 2), Math.sin(a) * (R - 2)]; });
    const mid = (gap0 + gap1) / 2, dx = Math.cos(mid) * 46, dy = Math.sin(mid) * 46;
    for (let i = 0; i < 7; i++) {
      const a = i % 2 ? gap0 : gap1, r = 20 + i * 11, x = Math.cos(a) * r, y = Math.sin(a) * r;
      p.arc([x, y, x + dx * 0.5 + p.rnd(-4, 4), y + dy * 0.5 + 6, x + dx, y + dy], 'rgba(250,220,140,0.9)', p.rnd(1.2, 2.6));
    }
    p.at(dx, dy, 0, 1, () => pie(gap0, gap1));
  });
  p.cast(() => p.oval(52, 262, 24, 24), 5, 6, 6, 0.5);
  p.dot(52, 262, 24, p.rad(46, 256, 2, 28, '#ffffff', '#d8d4cc'));
  p.dot(52, 262, 19, p.rad(48, 258, 2, 22, '#fbf6e8', '#e6dcc0'));
  p.dots(14, 'rgba(90,110,50,0.6)', () => [52 + p.rnd(-12, 12), 262 + p.rnd(-12, 12), 0.9]);
  p.arc([44, 262, 52, 256, 60, 263], 'rgba(180,160,120,0.5)', 1.5);
  sunpatch(p, 0.16);
  p.glow(60, 40, 260, '#ffc890', 0.18);
}

export function coffee(p: P) {
  p.blur(6, () => {
    p.all(p.v(p.t, 130, '#f4e6c8', '#e8d0a8'));
    p.rect(p.l, p.t, p.w, 120 - p.t, p.v(0, 120, '#bcd4e0', '#f8ecd0'));
    for (let i = 0; i < 8; i++) p.soft(p.rnd(p.l, p.r), p.rnd(40, 110), 50, 40, p.pick(['#8aa070', '#c8a080', '#a8b890']), 0.7, 0.4);
    for (let x = -200; x < 700; x += 130) p.rect(x, p.t, 10, 130 - p.t, '#5a4030');
    p.rect(p.l, 112, p.w, 20, '#6a4a34');
  });
  bokeh(p, 12, p.l, 10, p.r, 100, ['#fff4d8', '#ffe0b0'], 8, 18, 0.4);
  p.band(124, p.b, '#8a5c3a');
  for (let i = 0, y = 124; y < p.b; i++) { const h = 16 + i * 7; p.rect(p.l, y, p.w, h, mix('#8a5c3a', i % 2 ? '#a87448' : '#6e4628', p.rnd(0.3, 1))); p.rect(p.l, y, p.w, 1.3, 'rgba(40,20,10,0.5)'); y += h; }
  p.tex('streak', p.l, 124, p.w, p.b - 124, 0.25, 1.8); p.tex('mottle', p.l, 124, p.w, p.b - 124, 0.15, 2);
  p.soft(150, 150, 260, 50, '#ffe0b0', 0.35);

  p.at(62, 214, -0.22, [1, 0.72], () => {
    p.cast(() => p.rr(-80, -70, 150, 150, 5), 8, 10, 8, 0.5);
    p.box(-80, -70, 150, 150, 5, NAVY); p.box(-76, -68, 142, 142, 3, '#f6f0e2');
    p.dabs(11, 'rgba(90,120,170,0.35)', 1, (i) => [-70, -50 + i * 11, 60, -50 + i * 11]);
    for (let i = 0; i < 6; i++) { const pts: number[] = []; const L = p.rnd(50, 100); for (let x = 0; x < L; x += 4) pts.push(-50 + x, -42 + i * 11 + p.rnd(-3, 1)); p.line(pts, 'rgba(40,40,60,0.55)', 1.1); }
    p.at(20, 30, 0.7, 1, () => { p.rect(-50, -1, 100, 7, 'rgba(0,0,0,0.2)'); p.rect(-50, -4, 90, 7, p.v(-4, 3, '#ffb060', ORANGE, '#a8401a')); p.poly([40, -4, 54, -0.5, 40, 3], '#e8c8a0'); p.poly([50, -1.5, 54, -0.5, 50, 0.5], '#333'); });
  });
  p.at(338, 236, 0, 1, () => {
    p.shadow(10, 14, 80, 40, 0.5);
    p.ell(0, 4, 72, 40, '#cfc8bc'); p.ell(0, 0, 72, 40, p.lin(-60, -30, 60, 30, '#ffffff', '#e4ddd2'));
    p.ell(0, 2, 50, 26, p.lin(0, -24, 0, 28, '#d8d0c4', '#f4efe6'));
    p.shadow(4, 10, 50, 16, 0.4, '#5a3010');
    const segs = [[-38, 8, 10, 0.9], [38, 8, 10, -0.9], [-24, -2, 15, 0.5], [24, -2, 15, -0.5], [0, -6, 21, 0]];
    for (const [x, y, r, a] of segs) {
      p.ell(x, y, r * 0.85, r * 1.15, p.rad(x - r * 0.3, y - r * 0.5, 1, r * 1.4, '#f8c878', '#d0842e', '#8a4a18'), a);
      p.at(x, y, a, 1, () => { for (let i = -1; i <= 1; i++) p.arc([-r * 0.6, i * r * 0.4, 0, i * r * 0.4 - r * 0.25, r * 0.6, i * r * 0.4], 'rgba(120,60,20,0.35)', 1.2); p.soft(-r * 0.2, -r * 0.5, r * 0.4, r * 0.2, '#fff0c8', 0.6); });
    }
  });

  const x = 196, y = 168;
  p.shadow(x + 22, y + 74, 120, 40, 0.55);
  p.ell(x, y + 66, 108, 50, '#b8b0a6');
  p.ell(x, y + 61, 108, 50, p.lin(x - 90, y + 20, x + 90, y + 100, '#fffdf8', '#e6dfd6', '#cfc6bc'));
  p.ell(x, y + 63, 70, 31, p.lin(0, y + 32, 0, y + 94, '#cfc6bc', '#f4efe8'));
  p.ring(x, y + 61, 100, 46, al(NAVY, 0.5), 1.5);
  p.at(x + 62, y + 84, -0.35, 1, () => { p.line([-6, 3, 44, 3], 'rgba(0,0,0,0.2)', 4); p.line([-8, 0, 42, 0], '#b8bcc4', 3.5); p.line([-8, -1, 42, -1], '#ffffff', 1); p.ell(-16, 0, 11, 6.5, p.lin(-26, -6, -6, 6, '#ffffff', '#8a8e98')); });
  p.shadow(x + 10, y + 66, 66, 24, 0.6);
  p.d(`M${x + 62} ${y + 6} C${x + 112} ${y - 4} ${x + 108} ${y + 50} ${x + 50} ${y + 48}`); p.stroke('#b8aa9c', 13); p.stroke('#efe6da', 8);
  p.d(`M${x + 70} ${y + 3} C${x + 100} ${y} ${x + 104} ${y + 20} ${x + 96} ${y + 32}`); p.stroke('#ffffff', 2.5);
  const cup = `M${x - 74} ${y - 20} C${x - 74} ${y + 40} ${x - 50} ${y + 70} ${x} ${y + 72} C${x + 50} ${y + 70} ${x + 74} ${y + 40} ${x + 74} ${y - 20}Z`;
  p.shape(cup, p.hz(x - 74, x + 74, 0, '#e8dccb', 0.22, '#fffaf2', 0.6, '#d8ccbe', 1, '#9a8c84'));
  p.clip(() => {
    p.g.beginPath(); p.g.ellipse(x, y - 20, 76, 62, 0, 0.05, Math.PI - 0.05); p.stroke(p.hz(x - 74, x + 74, '#e8783a', '#f08a48', '#a8481e'), 7);
    p.soft(x - 44, y + 22, 9, 30, '#ffffff', 0.8, 0.3, 0.25);
    p.soft(x + 50, y + 50, 30, 20, '#c88a50', 0.3);
  });
  p.ell(x, y - 20, 75, 40, p.lin(x - 70, y - 50, x + 70, y + 10, '#ffffff', '#e0d6ca'));
  p.ell(x, y - 19, 68, 35, p.v(y - 54, y + 16, '#b8aa9a', '#f4ece2'));
  p.oval(x, y - 14, 64, 31);
  p.fill(p.rad(x, y - 14, 10, 70, '#c88a50', '#a8683a', '#7a4424'));
  p.clip(() => {
    p.at(x, y - 13, 0, [1, 0.5], () => {
      p.soft(0, 0, 62, 62, '#e0a868', 0.6, 0.5);
      const milk = '#fbf0dc';
      const heart = (k: number, dy: number, c: string) => p.at(0, dy, 0, k, () => p.shape('M0 40 C-20 24 -46 6 -44 -16 C-42 -38 -12 -42 0 -20 C12 -42 42 -38 44 -16 C46 6 20 24 0 40Z', c));
      heart(1.12, 2, 'rgba(240,200,150,0.5)'); heart(1, 2, milk); heart(0.74, 6, '#c08450'); heart(0.66, 9, milk); heart(0.42, 12, '#c08450'); heart(0.35, 15, milk);
      p.shape('M-1.5 -30 L1.5 -30 L0.5 50 L-0.5 50Z', milk);
    });
    p.ell(x, y - 22, 70, 34, p.v(y - 46, y - 20, 'rgba(60,30,10,0.45)', 'rgba(60,30,10,0)'));
  });
  p.blur(4, () => { for (let i = 0; i < 3; i++) { const sx = x - 24 + i * 24; p.arc([sx, y - 30, sx - 12, y - 60, sx + 10, y - 90, sx - 6, y - 120, sx + 8, y - 150], p.v(y - 150, y - 30, 'rgba(255,255,255,0)', 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)'), 8 - i); } }, 0.7);
  for (const [bx, by, a] of [[120, 280, 0.4], [134, 288, 1.9], [262, 284, 2.6], [108, 292, 1]]) p.at(bx, by, a, 1, () => { p.ell(1, 2, 6, 4, 'rgba(0,0,0,0.3)'); p.ell(0, 0, 6, 4.2, p.rad(-2, -2, 0.5, 7, '#8a5a3a', '#3a2014')); p.arc([-5, 0, 0, 1, 5, 0], '#1e100a', 1); });
  p.glow(80, 40, 260, '#ffe8c0', 0.2);
}

function tome(p: P, x: number, y: number, w: number, h: number, c: string, title: string, o: { pages?: boolean; dx?: number; band?: string } = {}) {
  const dx = o.dx ?? 26, dy = -h * 0.55 - 8;
  p.poly([x, y, x + dx, y + dy, x + w + dx, y + dy, x + w, y], p.lin(x, y + dy, x + w, y, lite(c, 0.3), lite(c, 0.08)));
  p.line([x + 1, y, x + w, y], al(lite(c, 0.6), 0.8), 1);
  if (o.pages) {
    p.poly([x + w, y, x + w + dx, y + dy, x + w + dx, y + h + dy, x + w, y + h], '#cfc4ac');
    p.rect(x, y, w, h, p.v(y, y + h, '#f4ecd8', '#ddd2b8'));
    p.dabs(Math.floor(h / 2), 'rgba(140,120,90,0.25)', 0.5, (i) => [x + 2, y + 2 + i * 2 + p.rnd(0, 1), x + w, y + 2 + i * 2]);
    p.dabs(Math.floor(h / 3), 'rgba(120,100,70,0.25)', 0.5, (i) => [x + w, y + 3 + i * 3, x + w + dx, y + 3 + i * 3 + dy]);
    for (const yy of [y, y + h - 3]) { p.rect(x - 1, yy, w + 1, 3, c); p.poly([x + w, yy, x + w + dx, yy + dy, x + w + dx, yy + dy + 3, x + w, yy + 3], dark(c, 0.3)); }
    p.rect(x - 1, y, 5, h, dark(c, 0.15));
  } else {
    p.poly([x + w, y, x + w + dx, y + dy, x + w + dx, y + h + dy, x + w, y + h], '#cfc4ac');
    p.dabs(Math.floor(h / 3), 'rgba(120,100,70,0.3)', 0.5, (i) => [x + w, y + 3 + i * 3, x + w + dx - 2, y + 3 + i * 3 + dy]);
    for (const yy of [y, y + h - 2.5]) p.poly([x + w, yy, x + w + dx, yy + dy, x + w + dx, yy + dy + 2.5, x + w, yy + 2.5], dark(c, 0.3));
    p.box(x, y, w, h, 2.5, p.v(y, y + h, 0, lite(c, 0.25), 0.25, c, 0.75, dark(c, 0.15), 1, dark(c, 0.45)));
    const b = o.band ?? '#e8c878';
    for (const u of [10, 15, w - 17, w - 12]) p.rect(x + u, y + 1, 2, h - 2, al(b, 0.8));
    if (title) p.text(title, x + w / 2, y + h / 2 + h * 0.17, Math.min(13, h * 0.48), b, { font: SERIF, max: w - 50 });
    p.tex('grain', x, y, w, h, 0.12);
  }
}

export function books(p: P) {
  p.blur(5, () => {
    p.all(p.v(p.t, 220, '#2a2a3a', '#4a3c3c'));
    p.rect(230, 20, 150, 150, p.v(20, 170, '#1a2448', '#3a4a78'));
    p.rect(300, 20, 6, 150, '#2a2430'); p.rect(230, 90, 150, 6, '#2a2430');
    p.rect(20, 70, 170, 6, '#6a4a34');
    for (let x = 26; x < 180; x += p.rnd(8, 14)) p.rect(x, 70 - p.rnd(0, 1) - 34, 9, 34, p.pick(['#7a3a30', '#3a5a6a', '#8a7a50', '#4a6a4a']));
    p.soft(90, 120, 160, 130, '#c88a50', 0.5);
  });
  bokeh(p, 14, 235, 60, 380, 165, ['#ffc880', '#90b0ff', '#ff9070'], 3, 8, 0.5);
  p.band(206, p.b, p.v(206, 310, '#6a4630', '#8a5c3a', '#5a3a26'));
  p.tex('streak', p.l, 206, p.w, p.b - 206, 0.28, 1.6);
  p.rect(p.l, 206, p.w, 1.5, 'rgba(255,220,170,0.3)');
  p.glow(150, 240, 200, '#ffb060', 0.35, 60);

  p.shadow(210, 262, 140, 16, 0.7);
  const stack: [number, number, number, string, string, boolean?, string?][] = [
    [92, 232, 30, '#7a2a26', 'ORGANIC CHEMISTRY', false, '#f0d090'],
    [104, 206, 26, '#2a4a6e', '', true],
    [96, 176, 30, '#2f5e4a', 'CALCULUS III', false, '#f0e0b0'],
    [112, 154, 22, '#c8782a', 'PHYSICS', false, '#fff4e0'],
    [104, 132, 22, '#d8ccb0', '', true],
    [120, 112, 20, '#3a3450', 'POETRY', false, '#e8c878'],
  ];
  stack.forEach(([x, y, h, c, t, pages, band], i) => {
    const w = 176 - i * 9;
    if (i) p.rect(x + 4, y + h, w, 5, 'rgba(0,0,0,0.25)');
    tome(p, x, y, w, h, i === 4 ? '#8a3a5a' : c, t, { pages, band });
  });
  for (const [x, y, c] of [[150, 212, '#f8e04a'], [190, 218, '#ff7aa0'], [214, 138, '#7ad8c8'], [160, 142, '#f8e04a']] as const) { p.rect(x, y + 1, 12, 7, 'rgba(0,0,0,0.2)'); p.rect(x, y, 12, 7, c); }
  p.at(186, 104, -0.04, 1, () => {
    p.line([-30, -2, -8, -14], '#1a1a20', 2.2); p.line([30, -2, 44, -14], '#1a1a20', 2.2);
    for (const s of [-1, 1]) { p.ell(s * 17, 0, 13, 10, 'rgba(200,220,255,0.18)'); p.ring(s * 17, 0, 13, 10, '#1a1a20', 3); p.line([s * 17 - 6, -4, s * 17 - 1, -7], 'rgba(255,255,255,0.7)', 1.5); }
    p.arc([-4, -2, 0, -5, 4, -2], '#1a1a20', 2.5);
  });

  p.at(334, 250, 0, 1, () => {
    p.shadow(14, 2, 44, 9, 0.6);
    p.d('M24 -44 C46 -46 46 -14 22 -14'); p.stroke(dark(ORANGE, 0.3), 7);
    p.shape('M-26 -58 L26 -58 L24 -6 Q24 2 14 2 L-14 2 Q-24 2 -24 -6Z', p.hz(-26, 26, '#ffb070', ORANGE, '#8a3414'));
    p.ell(0, -58, 26, 7, '#f0a070'); p.ell(0, -57, 22, 5, '#3a2014');
    blockI(p, -3, -29, 24, NAVY);
    p.blur(3, () => p.arc([334, 186, 326, 170, 338, 154, 330, 136], 'rgba(255,255,255,0.35)', 5));
  });
  p.at(70, 284, -0.08, 1, () => {
    p.poly([-70, -14, 60, -18, 84, 30, -80, 30], 'rgba(0,0,0,0.25)');
    p.poly([-72, -17, 58, -21, 80, 30, -84, 30], '#efe6d2');
    p.dabs(5, 'rgba(60,60,90,0.4)', 1, (i) => [-60 - i * 2, -10 + i * 7, 20 + (i % 3) * 14, -12 + i * 7]);
    p.rect(-40, -6, 50, 5, 'rgba(255,230,60,0.6)');
  });
  p.at(250, 284, 0.12, 1, () => { p.rect(-50, 2, 100, 5, 'rgba(0,0,0,0.3)'); p.rect(-50, -3, 90, 6, p.v(-3, 3, '#ffe070', '#e0a020')); p.rect(-58, -3, 8, 6, '#e88a8a'); p.rect(-51, -3, 4, 6, '#bbb'); p.poly([40, -3, 54, 0, 40, 3], '#e8c8a0'); p.poly([49, -1.2, 54, 0, 49, 1.2], '#333'); });

  p.line([10, 250, 30, 120, 70, 40], '#1e2a26', 6); p.line([12, 250, 32, 120, 71, 41], 'rgba(255,220,170,0.3)', 1.2);
  p.dot(30, 120, 6, '#2a3a34');
  p.ell(14, 252, 34, 9, '#1e2a26');
  p.blur(8, () => p.poly([60, 60, 120, 40, 330, 280, 40, 290], p.lin(90, 50, 180, 280, 'rgba(255,200,120,0.32)', 'rgba(255,200,120,0)')), 1, 'lighter');
  p.at(84, 48, -0.5, 1, () => {
    p.ell(0, 18, 36, 10, '#fff4d0');
    p.shape('M-38 18 C-34 -10 -14 -24 0 -24 C14 -24 34 -10 38 18 C20 10 -20 10 -38 18Z', p.hz(-38, 38, '#4a7a64', '#2a4a3e', '#14241e'));
    p.soft(-16, -4, 8, 12, '#c8f0d8', 0.35, 0, 0.5);
  });
  p.glow(96, 70, 120, '#ffc070', 0.5);
  p.glow(96, 68, 30, '#fff4d0', 0.8);
}

function pin(p: P, x: number, y: number, c: string) {
  p.soft(x + 5, y + 6, 7, 6, '#000000', 0.45, 0.3);
  p.dot(x, y, 6, p.rad(x - 2, y - 2, 0.5, 8, lite(c, 0.6), c, dark(c, 0.5)));
  p.dot(x - 2, y - 2, 1.6, '#ffffff');
}

export function flyer(p: P) {
  p.all('#b88a58');
  p.tex('mottle', p.l, p.t, p.w, p.h, 0.25, 1.5); p.tex('speck', p.l, p.t, p.w, p.h, 0.6, 1.3); p.tex('speck', p.l, p.t, p.w, p.h, 0.5, 0.7); p.tex('grain', p.l, p.t, p.w, p.h, 0.2, 1.5);
  const n = Math.round((p.w * p.h) / 300);
  p.dots(n, 'rgba(90,55,25,0.35)', () => [p.rnd(p.l, p.r), p.rnd(p.t, p.b), p.rnd(0.6, 2), p.rnd(0.5, 1.2), p.rnd(0, 3)]);
  p.dots(n / 2, 'rgba(240,200,150,0.35)', () => [p.rnd(p.l, p.r), p.rnd(p.t, p.b), p.rnd(0.6, 1.6)]);

  const sheet = (x: number, y: number, w: number, h: number, r: number, c: string, fn: () => void) => p.at(x, y, r, 1, () => {
    p.cast(() => p.path([-w / 2, -h / 2, w / 2, -h / 2, w / 2, h / 2, -w / 2, h / 2]), 4, 6, 5, 0.45);
    p.rect(-w / 2, -h / 2, w, h, c); fn();
    p.rect(-w / 2, -h / 2, w, h, p.lin(-w / 2, -h / 2, w / 2, h / 2, 'rgba(255,255,255,0.12)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.12)'));
  });
  const greek = (x: number, y: number, w: number, k: number, c = 'rgba(40,40,50,0.45)') => p.dabs(k, c, 2.2, (i) => [x, y + i * 7, x + w * (i === k - 1 ? 0.6 : p.rnd(0.85, 1)), y + i * 7]);
  for (let o = -400; o <= 400; o += 400) {
    sheet(40 + o, 80, 110, 140, -0.08, '#f4e27a', () => { p.text('TUTOR', 0, -36, 20, '#2a2a30', { weight: 900 }); greek(-40, -18, 80, 6); p.dabs(8, 'rgba(40,40,50,0.4)', 1, (i) => [-42 + i * 12, 36, -42 + i * 12, 70]); });
    pin(p, 44 + o, 18, '#2a7ad8');
    sheet(30 + o, 240, 120, 100, 0.06, '#bfe0f0', () => { p.dot(-28, -14, 16, '#3a7ab8'); greek(-4, -26, 50, 4); greek(-44, 16, 88, 4); });
    pin(p, 32 + o, 198, '#e8c020');
    sheet(372 + o, 90, 110, 150, 0.07, '#f6f2ea', () => { p.rect(-55, -75, 110, 44, '#3a8a5a'); p.text('YOGA', 0, -46, 20, '#fff', { weight: 900 }); p.ring(0, 4, 18, 18, '#3a8a5a', 4); greek(-40, 36, 80, 4); });
    pin(p, 376 + o, 24, '#d83a3a');
    sheet(366 + o, 250, 100, 110, -0.1, '#f4b8c8', () => { p.text('LOST CAT', 0, -28, 14, '#5a2a3a', { weight: 900 }); p.rect(-26, -18, 52, 40, '#fff'); p.dot(0, 6, 12, '#555'); p.poly([-11, 0, -9, -14, -2, -5], '#555'); p.poly([11, 0, 9, -14, 2, -5], '#555'); greek(-36, 32, 72, 2); });
    pin(p, 362 + o, 204, '#3aa86a');
  }
  for (const o of [-320, 320]) if (150 + o > p.t - 80 && 150 + o < p.b + 80) for (let i = 0; i < 4; i++) sheet(50 + i * 100, 150 + o, 90, 120, (i % 2 - 0.5) * 0.15, ['#f6f2ea', '#c8e8c0', '#f8c890', '#d0c8f0'][i], () => { p.rect(-45, -60, 90, 30, ['#c84a3a', '#3a6a8a', '#5a4a8a', '#2a7a6a'][i]); greek(-34, -16, 68, 8); });

  p.at(202, 150, -0.035, 1, () => {
    const w = 196, h = 262, x0 = -w / 2, y0 = -h / 2;
    p.cast(() => p.path([x0, y0, -x0, y0, -x0, -y0, x0, -y0]), 6, 9, 8, 0.55);
    p.rect(x0, y0, w, h, '#fbf7ee');
    p.in(() => {
      p.g.beginPath(); p.g.rect(x0 + 8, y0 + 8, w - 16, 150); p.g.clip();
      p.rect(x0, y0, w, 170, p.v(y0, y0 + 160, '#1c2a5a', '#3a3a8a', '#c8507a'));
      p.g.beginPath();
      for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; p.g.moveTo(0, -30); p.g.lineTo(Math.cos(a) * 220, -30 + Math.sin(a) * 220); p.g.lineTo(Math.cos(a + 0.17) * 220, -30 + Math.sin(a + 0.17) * 220); }
      p.fill('rgba(255,255,255,0.07)');
      p.dot(0, -22, 50, p.v(-72, 28, '#ffd25a', '#ff7a3a', '#f04a5a'));
      for (let i = 0; i < 5; i++) p.rect(-60, -14 + i * 9, 120, 2 + i * 0.9, '#8a4a84');
      p.poly([x0, 30, x0, 6, -50, -8, -10, 12, 40, -4, -x0, 10, -x0, 30], '#1c2a5a');
      for (const [sx, sy, r] of [[-66, -62, 7], [64, -70, 9], [72, -30, 5], [-74, -24, 4], [-40, -84, 3]]) p.poly(Array.from({ length: 16 }, (_, i) => { const a = (Math.floor(i / 2) / 8) * TAU, rr = Math.floor(i / 2) % 2 ? r * 0.3 : r; return i % 2 ? sy + Math.sin(a) * rr : sx + Math.cos(a) * rr; }), '#fff4d0');
      p.dots(60, 'rgba(255,255,255,0.18)', () => [p.rnd(x0, -x0), p.rnd(y0, 30), 0.8]);
      p.text('JOIN THE CLUB', 1.5, -92.5, 25, '#ff5a7a', { weight: 900, italic: true, max: 164 });
      p.text('JOIN THE CLUB', 0, -94, 25, '#ffffff', { weight: 900, italic: true, max: 164 });
    });
    p.text('COME HANG WITH US', 0, 50, 15, '#1c2a5a', { weight: 900, max: 170 });
    p.text('Meet people  ·  Have fun  ·  Join in', 0, 67, 9.5, '#5a5a6a', { weight: 600, max: 170 });
    p.box(-70, 77, 140, 22, 11, ORANGE);
    p.text('NEW MEMBERS WELCOME', 0, 92, 11, '#ffffff', { weight: 800, max: 124 });
    p.text('No experience needed. Bring a friend!', 0, 116, 9, '#7a7a88', { weight: 500, italic: true, max: 160 });
    p.rect(x0, -1, w, 1, 'rgba(0,0,0,0.08)'); p.rect(x0, 0, w, 1, 'rgba(255,255,255,0.4)');
    p.rect(x0, y0, w, h, p.lin(x0, y0, -x0, -y0, 'rgba(255,255,255,0.14)', 'rgba(0,0,0,0)', 'rgba(40,20,0,0.14)'));
    p.poly([-x0 - 22, -y0, -x0, -y0 - 22, -x0, -y0], '#a87a4a');
    p.cast(() => p.path([-x0 - 22, -y0, -x0, -y0 - 22, -x0 - 18, -y0 - 18]), -2, -2, 3, 0.3);
    p.poly([-x0 - 22, -y0, -x0, -y0 - 22, -x0 - 19, -y0 - 19], p.lin(-x0 - 20, -y0 - 20, -x0 - 10, -y0 - 10, '#ffffff', '#d8d0c0'));
    pin(p, -84, -122, '#e8402a'); pin(p, 84, -122, '#e8402a');
  });
  p.glow(80, 20, 300, '#fff0d0', 0.2);
}

export function trophy(p: P) {
  p.all(p.rad(200, 130, 10, 320, '#3a4a7a', '#1c2444', '#0c0f1e'));
  p.rect(p.l, p.t, p.w, p.h, p.rad(200, 120, 0, Math.max(p.w, p.h) * 0.6, 'rgba(60,80,140,0.3)', 'rgba(0,0,0,0.3)'));
  for (let x = Math.floor(p.l / 40) * 40; x < p.r; x += 40) p.rect(x, p.t, 40, 250 - p.t, p.hz(x, x + 40, 'rgba(0,0,10,0.35)', 'rgba(120,140,220,0.08)', 'rgba(0,0,10,0.35)'));
  bokeh(p, 30, p.l, p.t, p.r, 230, ['#ffcf70', '#ff9a50', '#8aa8ff', '#fff0c0'], 4, 14, 0.35);
  p.blur(8, () => p.poly([170, p.t - 10, 230, p.t - 10, 330, 270, 70, 270], p.v(p.t, 270, 'rgba(255,230,180,0.24)', 'rgba(255,230,180,0.05)')), 1, 'lighter');
  p.glow(200, 110, 150, '#ffb040', 0.35);
  p.band(244, p.b, p.v(244, 320, '#3a2a3a', '#1a1420'));
  p.rect(p.l, 244, p.w, 1.5, 'rgba(255,220,180,0.25)');
  p.soft(200, 262, 150, 22, '#ffcf90', 0.3);
  p.glow(200, 285, 40, '#ffb040', 0.25, 30);

  const gold = (x0: number, x1: number) => p.hz(x0, x1, 0, '#6a3e0c', 0.12, '#c88a20', 0.25, '#fff2b0', 0.33, '#f0b840', 0.55, '#a86a14', 0.75, '#d89a28', 0.88, '#ffe08a', 1, '#8a5410');
  p.at(200, 0, 0, 1, () => {
    p.shadow(0, 262, 80, 12, 0.8, '#000000');
    for (const s of [-1, 1]) p.at(0, 0, 0, [s, 1], () => {
      const h = 'M44 62 C92 44 100 84 78 108 C64 124 44 128 30 138';
      p.d(h); p.stroke('#6a3e0c', 11); p.stroke(p.lin(40, 50, 90, 130, '#ffe08a', '#c88a20', '#f0b840'), 7.5);
      p.d('M50 60 C88 50 94 82 76 104'); p.stroke('rgba(255,250,220,0.8)', 1.8);
    });
    p.poly([-58, 262, -54, 222, 54, 222, 58, 262], p.hz(-58, 58, '#1a1210', '#4a3028', '#2a1c18', '#120c0c'));
    p.poly([-54, 222, -46, 214, 46, 214, 54, 222], '#5a3c30');
    p.poly([-44, 214, -40, 196, 40, 196, 44, 214], p.hz(-44, 44, '#1a1210', '#5a3a2e', '#2a1c18', '#120c0c'));
    p.rect(-60, 258, 120, 6, '#0e0a0a');
    p.box(-32, 230, 64, 22, 2, gold(-40, 40));
    p.text('CHAMPIONS', 0, 244.5, 9.5, '#5a3408', { font: SERIF, weight: 900, max: 56 });
    p.shape('M-34 198 C-30 186 -12 184 -9 170 L9 170 C12 184 30 186 34 198Z', gold(-34, 34));
    p.ell(0, 197, 34, 5, gold(-34, 34));
    p.rect(-7, 146, 14, 28, gold(-8, 8));
    p.ell(0, 166, 15, 8, gold(-15, 15)); p.ell(-5, 163, 5, 2, 'rgba(255,255,230,0.8)');
    const cup = 'M-56 52 C-58 110 -34 146 0 152 C34 146 58 110 56 52Z';
    p.shape(cup, gold(-56, 56));
    p.clip(() => {
      p.rect(-60, 50, 120, 110, p.v(50, 152, 'rgba(255,240,200,0.15)', 'rgba(80,40,0,0)', 'rgba(60,30,0,0.55)'));
      p.soft(10, 120, 40, 14, '#3a4a8a', 0.25);
      p.arc([-44, 70, -38, 108, -18, 136], 'rgba(255,255,235,0.75)', 4);
      p.arc([42, 74, 38, 104, 26, 124], 'rgba(255,240,200,0.4)', 2.5);
      p.g.beginPath(); p.g.ellipse(0, 62, 58, 12, 0, 0, Math.PI); p.stroke('rgba(110,60,10,0.5)', 2);
      p.g.beginPath(); p.g.ellipse(0, 64, 58, 12, 0, 0, Math.PI); p.stroke('rgba(255,240,190,0.6)', 1);
    });
    const star = (r: number, R: number, y: number) => Array.from({ length: 20 }, (_, i) => { const k = Math.floor(i / 2), a = -Math.PI / 2 + (k / 10) * TAU, rr = k % 2 ? r : R; return i % 2 ? y + Math.sin(a) * rr : Math.cos(a) * rr; });
    p.dot(0, 100, 21, 'rgba(120,70,10,0.35)'); p.ring(0, 100, 21, 21, 'rgba(255,240,190,0.7)', 1.5);
    p.at(1, 1.5, 0, 1, () => p.poly(star(7, 16, 100), '#8a5410'));
    p.poly(star(7, 16, 100), p.lin(-12, 86, 12, 114, '#fff6c8', '#e8a830'));
    p.ell(0, 52, 58, 12, gold(-58, 58));
    p.ell(0, 52, 52, 9, p.hz(-52, 52, '#e8b040', '#8a5410', '#5a340a', '#a86a14'));
    p.g.beginPath(); p.g.ellipse(0, 52, 57, 11.5, 0, 0.1, Math.PI - 0.1); p.stroke('#fff2c0', 1.5);
  });
  const cc = ['#ffcf40', ORANGE, '#f4f0e8', '#5a8ae8', '#ff6a8a'];
  for (const c of cc) {
    p.g.beginPath();
    for (let i = 0; i < Math.round(p.w / 22); i++) {
      const x = p.rnd(p.l, p.r), y = p.rnd(p.t, 290), a = p.rnd(0, 3), w = p.rnd(2, 4.5), h = p.rnd(1, 2.5), dx = Math.cos(a) * w, dy = Math.sin(a) * w;
      if (Math.abs(x - 200) < 70 && y > 40 && y < 260) continue;
      p.g.moveTo(x - dx, y - dy - h); p.g.lineTo(x + dx, y + dy - h); p.g.lineTo(x + dx, y + dy + h); p.g.lineTo(x - dx, y - dy + h); p.g.closePath();
    }
    p.fill(c);
  }
  const glint = (x: number, y: number, r: number) => { p.glow(x, y, r * 1.6, '#fff0c0', 0.7); p.poly([x, y - r, x + r * 0.12, y - r * 0.12, x + r, y, x + r * 0.12, y + r * 0.12, x, y + r, x - r * 0.12, y + r * 0.12, x - r, y, x - r * 0.12, y - r * 0.12], '#ffffff'); };
  glint(160, 60, 16); glint(240, 118, 9); glint(284, 66, 8);
}

export function map(p: P) {
  wood(p, '#7a5a40', 70, true);
  p.at(200, 152, 0, 1, () => {
    const W = 340, H = 262, x0 = -W / 2, y0 = -H / 2;
    p.cast(() => p.path([x0, y0, -x0, y0, -x0, -y0, x0, -y0]), 6, 8, 8, 0.55);
    const edge: number[] = [];
    for (let i = 0; i <= 20; i++) edge.push(x0 + (W * i) / 20, y0 + p.rnd(-1, 1));
    for (let i = 0; i <= 16; i++) edge.push(-x0 + p.rnd(-1.5, 1.5), y0 + (H * i) / 16);
    for (let i = 20; i >= 0; i--) edge.push(x0 + (W * i) / 20, -y0 + p.rnd(-1, 1));
    for (let i = 16; i >= 0; i--) edge.push(x0 + p.rnd(-2.5, 2.5), y0 + (H * i) / 16);
    p.poly(edge, '#f7f1e1');
    p.clip(() => {
      p.g.lineCap = 'butt';
      p.dabs(Math.floor(W / 12), 'rgba(90,140,190,0.22)', 0.7, (i) => [x0 + i * 12, y0, x0 + i * 12, -y0]);
      p.dabs(Math.floor(H / 12), 'rgba(90,140,190,0.22)', 0.7, (i) => [x0, y0 + i * 12, -x0, y0 + i * 12]);
      p.g.lineCap = 'round';
      p.tex('mottle', x0, y0, W, H, 0.08, 2);
      p.g.beginPath(); p.g.arc(120, 90, 34, 0.3, 5.6); p.stroke('rgba(150,100,50,0.22)', 4); p.g.beginPath(); p.g.arc(121, 91, 31, 1, 4); p.stroke('rgba(150,100,50,0.12)', 2);
    });
    const ink = '#2a3350';
    const sketch = (pts: number[], c = ink, w = 1.6, close = false) => {
      for (let pass = 0; pass < 2; pass++) {
        const o: number[] = [], n = pts.length / 2;
        for (let i = 0; i < (close ? n + 1 : n); i++) {
          const a = (i % n) * 2, b = ((i + 1) % n) * 2;
          if (i === n || (!close && i === n - 1)) { o.push(pts[a] + p.rnd(-1, 1), pts[a + 1] + p.rnd(-1, 1)); break; }
          const L = Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1]), k = Math.max(1, Math.round(L / 18));
          for (let j = 0; j < k; j++) o.push(pts[a] + ((pts[b] - pts[a]) * j) / k + p.rnd(-0.9, 0.9), pts[a + 1] + ((pts[b + 1] - pts[a + 1]) * j) / k + p.rnd(-0.9, 0.9));
        }
        p.line(o, pass ? al(c, 0.4) : c, pass ? w * 0.7 : w);
      }
    };
    const scribble = (x: number, y: number, w: number, h: number, c: string) => {
      const o: number[] = [];
      for (let i = 0, d = 0; d < w + h; i++, d += 5) { const a = Math.max(0, d - h), b = Math.min(w, d); const A = [x + a, y + d - a], B = [x + b, y + d - b]; o.push(...(i % 2 ? [...B, ...A] : [...A, ...B])); }
      p.line(o, al(c, 0.4), 3.5);
    };
    const label = (s: string, x: number, y: number, size = 13, c = ink, r = 0) => p.at(x, y, r, 1, () => p.text(s, 0, 0, size, c, { font: HAND, weight: 700, max: 120 }));
    const bldg = (x: number, y: number, w: number, h: number, c: string) => { scribble(x, y, w, h, c); sketch([x, y, x + w, y, x + w, y + h, x, y + h], ink, 1.5, true); };
    const treeD = (x: number, y: number) => { p.dot(x + 1, y + 1, 6, 'rgba(90,160,80,0.45)'); const o: number[] = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * TAU, r = i % 2 ? 7 : 5.5; o.push(x + Math.cos(a) * r, y + Math.sin(a) * r); } p.curve(o); p.stroke('#3a6a3a', 1.2); };

    const creek = [-170, -40, -120, -30, -90, -52, -40, -60, 20, -96, 90, -100, 170, -84];
    p.arc(creek, 'rgba(80,150,220,0.4)', 11); p.arc(creek.map((v, i) => v + (i % 2 ? -5 : 0)), '#3a78c0', 1.2); p.arc(creek.map((v, i) => v + (i % 2 ? 5 : 0)), '#3a78c0', 1.2);
    for (const y of [-22, -10]) sketch([-165, y + 8, 165, y + 8], ink, 1.4);
    label('Green St', 110, -6, 11);
    for (const x of [-70, -58]) sketch([x, -2, x, 128], ink, 1.4);
    scribble(-30, 30, 70, 80, '#6ab060'); sketch([-30, 30, 40, 30, 40, 110, -30, 110], '#3a6a3a', 1.3, true);
    sketch([-30, 30, 40, 110], '#8a7a60', 1); sketch([40, 30, -30, 110], '#8a7a60', 1);
    label('Quad', 5, 124, 13, '#2f6a34');
    bldg(-34, 6, 78, 18, '#e07a4a'); label('Union', 5, 19.5, 11);
    bldg(-50, 40, 13, 26, '#e07a4a'); bldg(-50, 76, 13, 26, '#e07a4a'); bldg(47, 40, 13, 26, '#e07a4a'); bldg(47, 76, 13, 26, '#e07a4a');
    bldg(-150, 14, 50, 34, '#e8b84a'); label('home', -125, 36, 13);
    sketch([-150, 14, -125, -2, -100, 14], ink, 1.5);
    bldg(84, 70, 60, 40, '#a88ad8'); label('library', 114, 94, 12);
    for (const [x, y] of [[-140, 80], [-120, 96], [-96, 76], [-146, 110], [80, 20], [100, 40], [140, 24], [-20, -40 + 4], [60, -50], [-130, -70], [130, -60]]) treeD(x, y);
    p.in(() => { p.g.setLineDash([7, 6]); p.arc([-122, 52, -110, 66, -64, 62, -62, -8, 20, -8, 70, -40, 96, -66], '#d8322a', 3); });
    p.dot(-122, 52, 4.5, '#d8322a');
    sketch([88, -84, 110, -62], '#d8322a', 4.5); sketch([110, -84, 88, -62], '#d8322a', 4.5);
    p.curve([99, -96, 124, -86, 126, -64, 104, -50, 78, -58, 74, -80, 92, -95, 108, -94], false); p.stroke(al('#d8322a', 0.8), 1.8);
    label('HERE!!', 40, -112 + 4, 17, '#d8322a', -0.08);
    sketch([62, -108, 76, -100, 80, -92], '#d8322a', 1.8); sketch([73, -93, 80, -91, 82, -99], '#d8322a', 1.8);
    p.at(-140, -98, 0.1, 1, () => { sketch([0, 16, 0, -12], ink, 1.6); sketch([-6, -4, 0, -13, 6, -4], ink, 1.6); sketch([-9, 6, 9, 6], ink, 1.2); label('N', 0, -16, 12); });
    label('start', -140, 66, 11, '#d8322a', 0.04);
    p.rect(-1, y0, 1.2, H, 'rgba(120,100,70,0.25)'); p.rect(0, y0, 14, H, p.hz(0, 14, 'rgba(120,100,70,0.12)', 'rgba(120,100,70,0)'));
    p.rect(x0, 0, W, 1.2, 'rgba(120,100,70,0.22)'); p.rect(x0, -12, W, 12, p.v(-12, 0, 'rgba(255,255,255,0)', 'rgba(255,255,255,0.3)'));
    p.rect(x0, y0, W, H, p.lin(x0, y0, -x0, -y0, 'rgba(255,240,200,0.1)', 'rgba(80,50,20,0.12)'));
  });
  p.at(330, 262, -0.6, 1, () => {
    p.cast(() => p.rr(-60, -7, 120, 14, 5), 2, 9, 5, 0.5);
    p.box(-60, -7, 100, 14, 4, p.v(-7, 7, '#ff8a7a', '#d8322a', '#8a1a18'));
    p.box(-66, -8, 40, 16, 5, p.v(-8, 8, '#e85a50', '#b82420', '#6a1212'));
    p.rect(-60, -10, 28, 3, '#8a1a18');
    p.rect(-10, -7, 36, 14, p.v(-7, 7, '#ffffff', '#e8e4e0', '#a8a4a0'));
    p.rect(40, -5, 8, 10, '#8a1a18');
  });
  sunpatch(p, 0.12);
}
