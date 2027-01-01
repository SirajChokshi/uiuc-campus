import { al, dark, lite, mix, TAU, type P } from './paint.ts';
import { bokeh, bricks, cam, cloud, foliage, grass, lamp, LEAF, limb, NAVY, ORANGE, person, rays, sky, tree, treeline, wisps } from './kit.ts';

function backdrop(p: P, y: number, top: string, mid: string, pal: readonly string[] = LEAF, amt = 6) {
  p.blur(amt, () => {
    p.all(p.v(p.t, y, top, mid));
    for (let x = p.l - 40; x < p.r + 60; x += 70) {
      p.rect(x + p.rnd(-10, 10), y - 120, p.rnd(8, 16), 130, '#4a3c34');
      foliage(p, x, y - p.rnd(70, 130), 70, 60, pal, -0.6, -0.8, 0.15);
    }
  });
}

export function bike(p: P) {
  bricks(p, p.l, p.t, p.w, 230 - p.t, '#9a5a44', 7);
  p.dabs(400, 'rgba(230,200,180,0.12)', 1, () => { const r = Math.floor(p.rnd(0, (230 - p.t) / 7)), x = p.l + Math.floor(p.rnd(0, p.w / 18.2)) * 18.2 + (r % 2) * 9.1; return [x, p.t + r * 7, x, p.t + r * 7 + 7]; });
  p.rect(250, p.t, 120, 120 - p.t, '#d8ccb4');
  p.rect(258, p.t, 104, 112 - p.t, p.lin(258, 0, 360, 110, '#8aa4b4', '#3a4a58', '#26303a'));
  p.in(() => { p.g.beginPath(); p.g.rect(258, p.t, 104, 112 - p.t); p.g.clip(); p.soft(290, 40, 60, 50, '#6a8a50', 0.5, 0.3); p.poly([300, 120, 340, -100, 370, -100, 330, 120], 'rgba(255,255,255,0.1)'); });
  p.rect(308, p.t, 4, 112 - p.t, '#e8e0d0'); p.rect(258, 60, 104, 4, '#e8e0d0');
  p.rect(244, 118, 132, 9, '#e6dcc8'); p.rect(246, 127, 128, 10, p.v(127, 137, 'rgba(30,15,10,0.5)', 'rgba(30,15,10,0)'));
  for (const [x, y, rx, ry] of [[30, 20, 80, 60], [90, 0, 60, 30], [10, 90, 30, 50], [60, 70, 30, 25]]) foliage(p, x, y, rx, ry, LEAF, 0.6, -0.6);
  for (let x = -80; x > p.l - 60; x -= 90) foliage(p, x, 20, 70, 50);
  p.rect(p.l, 214, p.w, 18, p.v(214, 232, '#b8ae9c', '#8a8070'));
  p.mul(1, () => { p.all(p.lin(0, 0, 400, 250, 'rgba(80,80,130,0.1)', 'rgba(60,60,110,0.55)')); for (let i = 0; i < 18; i++) p.soft(p.rnd(p.l, p.r), p.rnd(p.t, 220), p.rnd(20, 50), p.rnd(15, 35), '#5a5a90', 0.35, 0.3); });
  p.band(230, p.b, p.v(230, 310, '#a89e90', '#cfc4b0', '#b0a594'));
  p.tex('speck', p.l, 230, p.w, p.b - 230, 0.3); p.tex('mottle', p.l, 230, p.w, p.b - 230, 0.15, 1.5);
  p.dabs(12, 'rgba(70,60,50,0.3)', 1.2, (i) => { const x = -300 + i * 90; return [x, 232, 200 + (x - 200) * 1.8, 232 + 200]; });
  p.band(230, 244, p.v(230, 244, 'rgba(30,20,20,0.4)', 'rgba(30,20,20,0)'));

  const hoop = (x: number) => {
    p.d(`M${x - 26} 262 L${x - 26} 170 Q${x - 26} 140 ${x} 140 Q${x + 26} 140 ${x + 26} 170 L${x + 26} 262`);
    p.stroke('#3a4048', 7); p.stroke('#8a949e', 4);
    p.in(() => { p.g.translate(-1, -1); p.d(`M${x - 26} 262 L${x - 26} 170 Q${x - 26} 140 ${x} 140 Q${x + 26} 140 ${x + 26} 170 L${x + 26} 262`); p.stroke('rgba(255,255,255,0.5)', 1.2); });
  };
  p.shadow(210, 272, 150, 12, 0.6);
  p.blur(3, () => p.at(222, 262, 0, [1, 0.92], () => frame(p, '#000000', true)), 0.35);
  hoop(262); hoop(150);
  p.at(200, 272, -0.02, 1.08, () => frame(p, '#2f7f86'));
  p.at(160, 186, 0.25, 1, () => {
    p.d('M-20 -9 L14 -9 Q28 -9 28 0 Q28 9 14 9 L-20 9'); p.stroke('#1c1c22', 5); p.stroke('#5a606c', 1.3);
    p.box(-26, -15, 9, 30, 4, p.hz(-26, -17, '#ffd050', '#d89a10')); p.rect(-26, -15, 9, 5, '#222'); p.rect(-26, 10, 9, 5, '#222');
  });
  p.dots(14, '#8a8a3a', () => [p.rnd(p.l, p.r), p.rnd(250, p.b), 4, 2, p.rnd(0, 3)]);
  p.glow(60, 20, 260, '#ffd8a0', 0.3);
}

function frame(p: P, c: string, sil = false) {
  const R = 50, rx = -82, fx = 86, hy = -R;
  const bb = [-12, -44], seat = [-32, -118], head = [56, -116], low = [62, -96];
  const wheel = (x: number) => {
    if (sil) { p.ring(x, hy, R, R, c, 6); return; }
    p.dabs(24, 'rgba(230,230,235,0.75)', 0.7, (i) => { const a = (i / 24) * TAU, o = i % 2 ? 0.5 : -0.5; return [x + Math.cos(a + o) * 5, hy + Math.sin(a + o) * 5, x + Math.cos(a) * (R - 5), hy + Math.sin(a) * (R - 5)]; });
    p.ring(x, hy, R, R, '#1e1c20', 6.5);
    p.ring(x, hy, R - 1.5, R - 1.5, '#b08a60', 2.2);
    p.ring(x, hy, R - 4.5, R - 4.5, '#c8ccd2', 2.4);
    p.g.beginPath(); p.g.arc(x, hy, R + 1.5, 3.6, 4.6); p.stroke('rgba(255,255,255,0.35)', 1.5);
    p.dot(x, hy, 5, '#9aa0a8'); p.dot(x, hy, 2, '#333');
  };
  wheel(rx); wheel(fx);
  const tube = (a: number[], b: number[], w: number) => {
    p.line([...a, ...b], sil ? c : dark(c, 0.35), w);
    if (sil) return;
    p.line([...a, ...b], c, w * 0.65);
    p.line([a[0] - 0.6, a[1] - w * 0.2, b[0] - 0.6, b[1] - w * 0.2], al(lite(c, 0.7), 0.8), w * 0.22);
  };
  const k = sil ? c : '#26262c';
  if (!sil) { p.line([rx, hy - 7, bb[0], bb[1] - 14], '#55555c', 1.6); p.line([rx, hy + 7, bb[0], bb[1] + 14], '#55555c', 1.6); p.ring(rx, hy, 8, 8, '#77777e', 3); }
  tube([rx, hy], bb, 5); tube([rx, hy], [seat[0] + 2, seat[1] + 8], 4.5);
  tube(bb, seat, 7); tube(seat, head, 7); tube(bb, low, 8.5); tube(head, low, 9);
  p.arc([...low, 70, -70, fx, hy], sil ? c : dark(c, 0.2), 5.5);
  if (!sil) {
    p.line([8, -62, 30, -77], '#f2ece0', 5);
    p.at(22, -82, -0.62, 1, () => { p.box(-13, -6, 24, 10, 3, p.v(-6, 4, '#ffb070', ORANGE, '#a8401a')); p.rect(11, -3, 5, 5, '#222'); });
  }
  p.line([...seat, -36, -134], sil ? c : '#b8bcc4', 4.5);
  p.shape('M-56 -138 Q-50 -143 -36 -140 L-16 -138 Q-14 -135 -20 -134 L-40 -132 Q-54 -131 -56 -138Z', sil ? c : p.v(-143, -131, '#8a5a3a', '#4a2a1a'));
  p.line([...head, 53, -128, 68, -130], sil ? c : '#9aa0a8', 4.5);
  p.arc([64, -130, 80, -130, 88, -120, 84, -108, 74, -106], sil ? c : '#2a2420', 5);
  if (!sil) { p.arc([66, -131.5, 80, -131.5, 87, -122], 'rgba(255,230,200,0.4)', 1.2); p.ell(80, -133, 4, 5, '#1a1a1e', 0.4); }
  if (!sil) {
    p.ring(bb[0], bb[1], 14, 14, '#c0c4cc', 3); p.dabs(5, '#a0a4ac', 2.5, (i) => { const a = (i / 5) * TAU; return [bb[0], bb[1], bb[0] + Math.cos(a) * 13, bb[1] + Math.sin(a) * 13]; });
    p.dot(bb[0], bb[1], 4, '#555');
  }
  p.line([...bb, 2, -22], k, 4.5); p.box(-6, -24, 16, 4.5, 1.5, k);
}

export function car(p: P) {
  const hz = 170;
  p.blur(4, () => {
    sky(p, hz + 20, '#5a7ab0', '#c8a0a0', '#f8c890', '#ffe0a8');
    p.glow(320, 130, 160, '#ffc070', 0.8);
    treeline(p, hz, 40, '#7a6a78', '#a08080');
    for (let x = -200; x < 640; x += 120) {
      const c = p.pick(['#8a6a6a', '#a08a78', '#6a6a80', '#9a7060']);
      p.rect(x, 100, 90, 75, c); p.poly([x - 8, 102, x + 45, 66, x + 98, 102], dark(c, 0.4));
      for (let i = 0; i < 3; i++) p.rect(x + 10 + i * 28, 118, 14, 18, i === 1 ? '#ffd890' : '#4a4458');
    }
    for (let x = -160; x < 640; x += 130) tree(p, x + p.rnd(-20, 20), hz + 10, 190, ['#3a3a48', '#4e5048', '#7a7048', '#c09a58'], 0.8, undefined, 0.3);
    p.band(hz, hz + 30, '#8a7a70');
  });
  bokeh(p, 18, p.l, 40, p.r, 170, ['#ffd090', '#ffb070', '#fff0c0'], 4, 12, 0.35);
  p.band(186, 196, '#b0a090'); p.band(196, 200, '#6a5e5e');
  p.band(200, p.b, p.v(200, 320, '#7a6a6c', '#4e4650', '#3a3440'));
  p.tex('speck', p.l, 200, p.w, p.b - 200, 0.35, 0.9); p.tex('mottle', p.l, 200, p.w, p.b - 200, 0.18, 2);
  p.soft(300, 230, 200, 30, '#ffc890', 0.3);
  for (let x = -400; x < 800; x += 110) p.poly([x, 284, x + 60, 284, x + 64, 290, x - 2, 290], 'rgba(240,200,110,0.7)');

  p.at(200, 258, 0, 1.12, () => {
    const body = '#b8322a';
    p.shadow(-6, 0, 175, 14, 0.85, '#0c0810');
    p.ell(0, -2, 120, 5, 'rgba(10,5,10,0.6)');
    const shell = 'M-150 -22 C-154 -34 -153 -50 -146 -58 C-140 -63 -120 -65 -104 -67 C-84 -84 -66 -100 -40 -103 C-10 -106 20 -105 38 -101 C56 -96 74 -80 90 -70 C112 -67 134 -63 146 -55 C153 -50 155 -38 153 -24 C152 -18 148 -15 140 -15 L-142 -15 C-147 -15 -149 -18 -150 -22Z';
    p.shape(shell, p.v(-106, -15, 0, lite(body, 0.35), 0.3, lite(body, 0.1), 0.42, body, 0.62, dark(body, 0.25), 0.8, mix(body, '#e8a080', 0.25), 1, dark(body, 0.6)));
    p.clip(() => {
      p.soft(60, -64, 120, 8, '#ffd8b0', 0.55);
      p.soft(-60, -98, 60, 6, '#ffe8d0', 0.5);
      p.poly([-160, -48, 160, -54, 160, -44, -160, -36], 'rgba(40,20,40,0.25)');
      p.arc([-150, -56, -40, -60, 60, -60, 150, -52], 'rgba(255,230,210,0.75)', 1.6);
      p.arc([-80, -30, 0, -32, 80, -31], 'rgba(255,200,170,0.3)', 2);
      p.rect(-160, -22, 320, 10, 'rgba(20,10,20,0.55)');
      for (const d of ['M-62 -66 C-66 -50 -64 -34 -60 -22', 'M4 -68 L4 -22', 'M78 -68 C82 -52 80 -36 76 -22']) { p.d(d); p.stroke('rgba(40,10,15,0.6)', 1.1); }
      p.line([-60, -22, 76, -22], 'rgba(40,10,15,0.5)', 1);
      for (const x of [-96, 100]) p.dot(x, -24, 31, '#140c12');
    });
    const glass = 'M-92 -69 C-76 -84 -62 -95 -40 -97 C-12 -99 16 -99 34 -96 C50 -91 64 -80 78 -70Z';
    p.shape(glass, p.lin(-80, -100, 60, -66, '#f0c8a0', '#8a8098', '#3a3a50', '#2a2a3c'));
    p.clip(() => {
      for (let i = 0; i < 6; i++) p.soft(-80 + i * 30, -76 + p.rnd(-4, 4), 18, 10, '#2a2434', 0.6, 0.4);
      p.box(-44, -88, 12, 20, 5, 'rgba(20,15,25,0.6)'); p.box(14, -88, 12, 20, 5, 'rgba(20,15,25,0.6)');
      p.poly([20, -100, 40, -100, 10, -66, -10, -66], 'rgba(255,240,220,0.18)');
      p.poly([48, -100, 54, -100, 24, -66, 18, -66], 'rgba(255,240,220,0.14)');
    });
    p.d(glass); p.stroke('#1a141c', 2.4); p.stroke('rgba(230,220,220,0.6)', 0.8);
    p.poly([-2, -99, 6, -99, 8, -69, -1, -69], '#1a141c');
    p.poly([-66, -90, -62, -92, -60, -69, -64, -69], '#1a141c');
    for (const x of [-50, 14]) { p.box(x, -60, 13, 3.4, 1.7, dark(body, 0.4)); p.rect(x + 1, -60, 11, 1, 'rgba(255,220,200,0.7)'); }
    p.shape('M66 -70 Q64 -80 72 -80 Q82 -80 82 -73 Q80 -69 66 -70Z', p.v(-80, -69, lite(body, 0.3), dark(body, 0.4)));
    p.shape('M128 -60 C138 -59 146 -56 150 -50 L134 -50 C130 -52 128 -56 128 -60Z', p.lin(128, -60, 150, -50, '#ffffff', '#c8d4e8'));
    p.glow(146, -54, 26, '#fff0d0', 0.6);
    p.shape('M-151 -54 L-134 -57 Q-132 -52 -136 -49 L-152 -47Z', '#ff3a2a'); p.line([-150, -52, -137, -54], '#ffb0a0', 1.2);
    p.glow(-150, -52, 16, '#ff3020', 0.5);
    p.box(132, -32, 20, 6, 2, '#1e141a');
    p.arc([-40, -102.5, 0, -104.5, 36, -100.5], 'rgba(255,230,200,0.8)', 1.4);
    for (const x of [-96, 100]) wheel(p, x, -25, 26);
  });
  p.glow(360, 120, 220, '#ffb070', 0.25);
  p.add(0.5, () => p.soft(330, 150, 160, 3, '#ffd0a0', 0.5));
}

function wheel(p: P, x: number, y: number, r: number) {
  p.dot(x, y, r, p.rad(x - r * 0.3, y - r * 0.3, r * 0.2, r * 1.1, '#3a3640', '#141218'));
  p.g.beginPath(); p.g.arc(x, y, r - 1.5, 3.8, 5.6); p.stroke('rgba(255,220,200,0.3)', 1.5);
  const rr = r * 0.66;
  p.dot(x, y, rr, p.rad(x, y, rr * 0.2, rr, '#5a5a64', '#2a2a30'));
  p.box(x + rr * 0.35, y - rr * 0.5, rr * 0.3, rr * 0.7, 2, '#c8a030');
  for (let i = 0; i < 5; i++) p.at(x, y, (i / 5) * TAU + 0.3, 1, () => {
    p.poly([-rr * 0.16, 0, -rr * 0.1, -rr * 0.95, rr * 0.1, -rr * 0.95, rr * 0.16, 0], p.hz(-3, 3, '#f0f0f4', '#8a8c98'));
    p.poly([rr * 0.1, -rr * 0.3, rr * 0.32, -rr * 0.9, rr * 0.42, -rr * 0.85, rr * 0.18, -rr * 0.2], '#a8aab4');
  });
  p.ring(x, y, rr, rr, p.lin(x - rr, y - rr, x + rr, y + rr, '#ffffff', '#7a7c88', '#d0d0d8'), 2);
  p.dot(x, y, rr * 0.2, '#c8cad2'); p.dot(x, y, rr * 0.08, '#444');
}

export function skate(p: P) {
  const hz = 150;
  p.blur(5, () => {
    sky(p, hz + 10, '#4a86c8', '#9cc4e4', '#f4e4cc');
    cloud(p, 280, 60, 140, 24);
    p.rect(p.l, 70, 230 - p.l, 90, '#a8604a'); p.rect(p.l, 64, 236 - p.l, 8, '#e8dcc8');
    for (let x = -300; x < 220; x += 34) for (const y of [84, 116]) p.rect(x, y, 14, 20, '#3e4656');
    for (let x = 250; x < p.r + 60; x += 60) tree(p, x, hz + 6, 120, LEAF, -0.6, undefined, 0.3);
    p.band(hz, p.b, '#b8b0a4');
  });
  const C = cam(250, hz - 20, 240, 1.1);
  p.band(hz, p.b, p.v(hz, 320, '#d8cfc0', '#b4ab9e', '#958c82'));
  p.band(hz - 4, hz + 16, p.v(hz - 4, hz + 16, 'rgba(216,207,192,0)', 'rgba(216,207,192,1)'));
  p.tex('speck', p.l, hz, p.w, p.b - hz, 0.35); p.tex('mottle', p.l, hz, p.w, p.b - hz, 0.18, 2);
  p.dabs(24, 'rgba(60,50,45,0.3)', 1, (i) => C.q(-24 + i * 2, 0, 1, -24 + i * 2, 0, 60));
  p.dabs(14, 'rgba(60,50,45,0.3)', 1, (i) => C.q(-40, 0, 1.5 + i * i * 0.25 + i * 0.6, 40, 0, 1.5 + i * i * 0.25 + i * 0.6));
  const { q } = C, LX = 1.0, LZ = 3.2;
  p.poly(q(LX + 0.6, 0, LZ, LX + 1.3, 0, LZ - 0.3, LX + 1.3, 0, 20, LX + 0.6, 0, 20), 'rgba(40,40,70,0.3)');
  p.poly(q(LX, 0, LZ, LX, 0.45, LZ, LX, 0.45, 20, LX, 0, 20), p.lin(330, 220, 262, 140, '#857e78', '#aaa294'));
  p.clip(() => { p.tex('mottle', 250, 120, 300, 200, 0.25); p.dabs(24, 'rgba(40,30,30,0.25)', 1.5, () => { const z = p.rnd(LZ, 12), y = p.rnd(0.32, 0.43); return q(LX, y, z, LX, y, z + p.rnd(0.3, 1.5)); }); });
  p.poly(q(LX, 0.45, LZ, LX + 0.6, 0.45, LZ, LX + 0.6, 0.45, 20, LX, 0.45, 20), p.lin(340, 200, 262, 140, '#e8e0d2', '#cfc6b8'));
  p.poly(q(LX, 0, LZ, LX, 0.45, LZ, LX + 0.6, 0.45, LZ, LX + 0.6, 0, LZ), p.v(180, 215, '#cfc6b8', '#aaa092'));
  p.line(q(LX, 0.45, LZ, LX, 0.45, 20), '#4a4e58', 2.6); p.line(q(LX, 0.455, LZ, LX, 0.455, 20), '#eef0f4', 0.8);
  p.line(q(-3.4, 0, 6, -2.6, 0, 14), 'rgba(40,40,70,0.25)', 3);
  for (const z of [6.5, 10, 13.5]) p.line(q(-3.4, 0, z, -3.4, 0.8, z), '#3a3e48', 2.5);
  p.line(q(-3.4, 0.8, 6, -3.4, 0.8, 14), '#3a3e48', 3.2);
  p.line(q(-3.4, 0.82, 6, -3.4, 0.82, 14), 'rgba(255,255,255,0.6)', 0.8);
  p.blur(1.2, () => person(p, 214, 166, 30, { top: '#e8e2d6', legs: '#3a3a40', pack: ORANGE }));
  board(p, 180, 240, 370, 0.5, 0.42);
  p.glow(360, 40, 240, '#ffe0b0', 0.3);
}

function board(p: P, cx: number, cy: number, k: number, yaw: number, pitch: number) {
  const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const P3 = (x: number, y: number, z: number): number[] => {
    const X = x * cyw - z * syw, Z = x * syw + z * cyw, Y = y * cp + Z * sp, D = Z * cp - y * sp, f = 2.2 / (2.2 + D);
    return [cx + X * k * f, cy - Y * k * f];
  };
  const flat = (a: number[][]) => a.flat();
  const L = 0.4, W = 0.105, H = 0.1;
  const lift = (x: number) => { const t = Math.max(0, Math.abs(x) - 0.25) / 0.15; return t * t * 0.055; };
  const half = (x: number) => { const t = Math.max(0, Math.abs(x) - (L - W)) / W; return W * Math.sqrt(Math.max(0, 1 - t * t)); };
  const outline = (dy: number, inset = 0) => {
    const a: number[] = [], n = 28;
    for (let i = 0; i <= n; i++) { const x = -L + (2 * L * i) / n; a.push(...P3(x, H + lift(x) + dy, half(x) - inset * (half(x) / W))); }
    for (let i = n; i >= 0; i--) { const x = -L + (2 * L * i) / n; a.push(...P3(x, H + lift(x) + dy, -half(x) + inset * (half(x) / W))); }
    return a;
  };
  const sh: number[] = [];
  for (let i = 0; i < 20; i++) { const t = (i / 20) * TAU; sh.push(...P3(Math.cos(t) * 0.4 + 0.03, 0, Math.sin(t) * 0.12 + 0.03)); }
  p.cast(() => p.curve(sh), 0, 0, 12, 0.5, '#1a1424');

  const wheelAt = (x: number, z: number) => {
    const r = 0.034, face = (dz: number, rr = r) => { const a: number[] = []; for (let i = 0; i < 18; i++) { const t = (i / 18) * TAU; a.push(...P3(x + Math.cos(t) * rr, r + Math.sin(t) * rr, z + dz)); } return a; };
    const [mx, my] = P3(x, r, z);
    for (let i = 4; i >= 0; i--) p.poly(face(i * 0.008), mix('#d8ccb4', '#a89a84', i / 4));
    p.poly(face(0), p.rad(mx - 3, my - 3, 1, r * k * 1.3, '#fffaf0', '#eadfc8', '#b8aa90'));
    p.path(face(0, r * 0.68)); p.stroke(al(ORANGE, 0.85), 1.5);
    p.poly(face(0, r * 0.32), '#7a7e88'); p.poly(face(0, r * 0.14), '#2a2a30');
  };
  const truck = (x: number) => {
    wheelAt(x, 0.075);
    p.line(flat([P3(x, 0.034, -0.09), P3(x, 0.034, 0.09)]), '#8a8e98', 4);
    p.poly(flat([P3(x - 0.035, H - 0.012, -0.03), P3(x + 0.035, H - 0.012, -0.03), P3(x + 0.035, H - 0.012, 0.03), P3(x - 0.035, H - 0.012, 0.03)]), '#55585f');
    p.poly(flat([P3(x - 0.03, H - 0.012, 0), P3(x + 0.03, H - 0.012, 0), P3(x + 0.015, 0.034, -0.07), P3(x - 0.015, 0.034, -0.07)]), p.lin(...(P3(x - 0.02, 0.06, 0) as [number, number]), ...(P3(x + 0.02, 0.06, 0) as [number, number]), '#f0f2f6', '#8a8e98'));
    p.poly(flat([P3(x, 0.045, 0.08), P3(x, 0.075, 0), P3(x, 0.045, -0.08), P3(x, 0.024, -0.08), P3(x, 0.024, 0.08)]), p.v(P3(x, 0.075, 0)[1], P3(x, 0.024, 0)[1], '#e4e8ee', '#7a7e88'));
    const [bx, by] = P3(x, 0.07, 0); p.dot(bx, by, 3, ORANGE);
    wheelAt(x, -0.105);
  };
  truck(0.19); truck(-0.19);
  ['#7a4e2a', '#e0bc84', '#c8452a', '#e8c890', '#2a5a9a', '#e8c890'].forEach((c, i) => p.poly(outline(-0.014 + i * 0.0026), c));
  const top = outline(0.002);
  const [ax, ay] = P3(-L, H, 0), [bx, by] = P3(L, H, 0);
  p.poly(top, p.lin(ax, ay, bx, by, '#55555e', '#2c2c33', '#1e1e24'));
  p.clip(() => {
    const x0 = Math.min(ax, bx) - 40, y0 = Math.min(ay, by) - 60, w = Math.abs(bx - ax) + 80, h = Math.abs(by - ay) + 120;
    const strip = (x: number, wd: number, c: string) => p.poly(flat([P3(x, H, 0.2), P3(x + wd, H, 0.2), P3(x + wd - 0.08, H, -0.2), P3(x - 0.08, H, -0.2)]), c);
    strip(0.0, 0.09, al(ORANGE, 0.9)); strip(0.11, 0.025, al('#f2ece0', 0.85)); strip(-0.05, 0.025, al('#f2ece0', 0.85));
    for (const x of [-0.2, 0.22]) { const [u, v] = P3(x, H, 0); p.soft(u, v, 34, 12, '#9a9284', 0.3, 0, 0.15); }
    for (const x of [-0.36, 0.36]) { const [u, v] = P3(x, H + 0.03, 0); p.soft(u, v, 20, 16, x < 0 ? '#000000' : '#ffffff', 0.18); }
    p.tex('speck', x0, y0, w, h, 0.55, 0.6); p.tex('grain', x0, y0, w, h, 0.25, 0.7);
  });
  p.path(top); p.stroke('rgba(255,240,220,0.4)', 0.8);
  p.dots(8, '#d0d4dc', (i) => [...P3((i < 4 ? -0.19 : 0.19) + (i % 2 ? 0.027 : -0.027), H + 0.003, i % 4 < 2 ? 0.02 : -0.02), 1.7, 1.1]);
}

export function sunset(p: P) {
  const hz = 196, sx = 236;
  sky(p, hz, '#2a2c64', '#6a3c7a', '#c8506a', '#f4844a', '#ffc860');
  p.glow(sx, hz - 10, 320, '#ff8a40', 0.5, 180);
  const banks = [[90, 60, 150, 22], [300, 40, 130, 16], [330, 112, 120, 13], [60, 128, 110, 11], [190, 150, 90, 6], [380, 160, 80, 5], [150, 100, 60, 7], [-80, 90, 140, 18], [500, 80, 140, 18], [200, -60, 200, 26], [60, -140, 200, 30]];
  for (const [x, y, w, h] of banks) {
    if (x + w < p.l || x - w > p.r || y + h < p.t) continue;
    const t = Math.max(0, Math.min(1, y / hz)), near = Math.max(0, 1 - Math.abs(x - sx) / 320);
    const body = mix(mix('#3e3066', '#9a4a6e', t), '#d86a5a', near * t * 0.5), rim = mix('#f07a78', '#ffd890', t);
    const ph = p.rnd(0, 6);
    for (let j = 0; j < 12; j++) { const u = p.rnd(-1, 1), e = 1 - u * u * 0.8; p.soft(x + u * w * 0.7, y + h * 0.35 * e, w * p.rnd(0.2, 0.4), h * p.rnd(0.35, 0.6) * e + 1, rim, 0.65, 0.3); }
    const body2 = mix(body, rim, 0.2);
    for (let j = 0; j < 18; j++) { const u = p.rnd(-1, 1), e = (1 - u * u * 0.85) * (0.7 + 0.3 * Math.sin(u * 6 + ph)); p.soft(x + u * w * 0.7, y - h * p.rnd(0, 0.7) * e, w * p.rnd(0.16, 0.34), h * p.rnd(0.4, 0.75) * e + 1, j % 3 ? body : body2, 0.7, 0.35); }
    const hi = lite(rim, 0.3);
    for (let j = 0; j < 5; j++) { const u = p.rnd(-0.8, 0.8); p.soft(x + u * w * 0.7 + (sx - x) * 0.03, y + h * 0.3, w * 0.14, h * 0.2 + 0.5, hi, 0.55); }
  }
  wisps(p, 10, 120, 185, '#ffd8a0', 0.4, 120);
  p.glow(sx, hz - 8, 120, '#ffc060', 0.8);
  p.dot(sx, hz - 8, 17, '#fff6d8');
  p.glow(sx, hz - 8, 40, '#ffffff', 0.7);
  for (const [x, y, s] of [[120, 92, 5], [134, 100, 4], [108, 104, 3.5], [146, 90, 3], [300, 70, 3]]) p.arc([x - s, y - s * 0.3, x - s * 0.4, y - s * 0.6, x, y, x + s * 0.4, y - s * 0.6, x + s, y - s * 0.3], 'rgba(50,25,50,0.8)', 1);

  const sil = '#4a2a44';
  for (const [x, h] of [[40, 46], [78, 36], [330, 40], [372, 52], [410, 34], [-40, 40], [470, 44]]) {
    const c = mix(sil, '#c86a6a', 0.45);
    p.poly([x - 1.2, hz, x - 0.5, hz - h, x + 0.5, hz - h, x + 1.2, hz], c);
    const a0 = p.rnd(0, 2);
    p.dabs(3, c, 1.1, (i) => { const a = a0 + (i * TAU) / 3; return [x, hz - h, x + Math.cos(a) * h * 0.42, hz - h + Math.sin(a) * h * 0.42]; });
  }
  treeline(p, hz + 2, 7, mix(sil, '#a85a6a', 0.4));
  const farm = '#3a2238';
  for (const [x, w, h] of [[128, 12, 30], [142, 12, 26], [160, 20, 16]]) { p.rect(x - w / 2, hz - h, w, h + 2, farm); p.poly([x - w / 2 - 1, hz - h, x, hz - h - w * 0.45, x + w / 2 + 1, hz - h], farm); p.rect(x + w / 2 - 1.5, hz - h, 1.5, h, 'rgba(255,170,100,0.6)'); }
  p.line([128, hz - 36, 160, hz - 24], farm, 1.5); p.line([134, hz - 44, 134, hz], farm, 2);
  p.poly([176, hz + 2, 176, hz - 12, 182, hz - 20, 190, hz - 23, 198, hz - 20, 204, hz - 12, 204, hz + 2], farm);
  p.line([190, hz - 23, 198, hz - 20, 204, hz - 12], 'rgba(255,170,100,0.7)', 1);
  for (const x of [96, 110, 214, 286, 300]) foliage(p, x, hz - 8, 11, 10, [farm, farm, '#5a2e40'], x < sx ? 1 : -1, 0);
  p.dot(186, hz - 6, 1.2, '#ffd080');

  p.band(hz, p.b, p.v(hz, 310, '#c8704a', '#8a4a40', '#4a2c34', '#24182a'));
  const C = cam(sx, hz, 200, 3);
  for (let i = -30; i < 30; i++) p.poly(C.q(i * 2.2, 0, 400, i * 2.2 + 1.1, 0, 400, i * 2.2 + 1.1, 0, 3, i * 2.2, 0, 3), i % 2 ? 'rgba(40,15,35,0.16)' : 'rgba(255,170,90,0.07)');
  p.band(hz + 8, hz + 14, 'rgba(90,40,60,0.35)'); p.band(hz + 22, hz + 25, 'rgba(255,170,100,0.15)');
  p.glow(sx, hz + 10, 160, '#ff9a50', 0.4, 26);
  p.tex('streak', p.l, hz, p.w, 80, 0.15, 1.5);
  p.poly([150, hz + 2, 154, hz + 2, 120, p.b + 5, 40 - (p.b - 300), p.b + 5], p.v(hz, 300, 'rgba(255,180,120,0.6)', 'rgba(160,90,80,0.35)'));
  let prev: number[] | null = null;
  for (let i = 0; i < 12; i++) {
    const t = Math.pow(1.32, i), x = 160 + t * 3.2, y = hz + 2 + t * 3.4, h = t * 1.5;
    p.rect(x - h * 0.07, y - h, Math.max(0.6, h * 0.14), h, '#2a1a2a');
    if (prev) for (const f of [0.45, 0.85]) p.line([prev[0], prev[1] - prev[2] * f, x, y - h * f], 'rgba(42,26,42,0.8)', Math.max(0.4, h * 0.03));
    prev = [x, y, h];
  }
  p.at(330, 236, 0, 1, () => {
    limb(p, [0, 0, 1, -20, -2, -40], 9, 5, '#2a1a2a');
    limb(p, [-1, -28, -14, -40, -24, -46], 4, 1.5, '#2a1a2a'); limb(p, [0, -32, 14, -44, 22, -52], 4, 1.5, '#2a1a2a');
    foliage(p, 0, -56, 38, 26, ['#2a1a2c', '#33202f', '#4a2a38', '#8a4438'], -1, -0.2);
  });

  const n = Math.round(p.w / 2.2);
  for (let layer = 0; layer < 3; layer++) {
    const c = ['#7a4040', '#40242e', '#1e1422'][layer], base = 250 + layer * 24;
    p.band(base + 24, Math.max(p.b, base + 26), c);
    const g = p.g; g.beginPath(); g.fillStyle = c;
    const tips: number[] = [];
    for (let i = 0; i < n; i++) {
      if (i % 30 === 29) { g.fill(); g.beginPath(); }
      const x = p.l - 10 + ((i + p.R()) / n) * (p.w + 20), edge = Math.min(1, Math.abs(x - sx + 30) / 200), h = p.rnd(10, 40) * (1 + layer * 0.4) * (0.6 + edge * 0.9), lean = p.rnd(-8, 16), y = base + 22 + p.rnd(-6, 6) - edge * 14, w = 1.2 + layer * 0.7;
      g.moveTo(x - w, base + 26); g.lineTo(x - w, Math.min(y, base + 25)); g.quadraticCurveTo(x, y - h * 0.6, x + lean, y - h); g.quadraticCurveTo(x + w, y - h * 0.5, x + w, Math.min(y, base + 25)); g.lineTo(x + w, base + 26); g.closePath();
      if (i % 9 === 0) tips.push(x + lean, y - h - 8, x, y);
    }
    p.fill(c);
    for (let i = 0; i < tips.length; i += 4) {
      const [tx, ty, bx, by] = tips.slice(i, i + 4);
      p.arc([bx, by, (bx + tx) / 2, (by + ty) / 2, tx, ty], c, 0.9);
      const lit = Math.max(0.15, 1 - Math.abs(tx - sx) / 220) * (1 - layer * 0.3);
      p.dots(4, mix(c, '#ffb860', lit * 0.6), (e) => [tx + (e % 2 ? 1 : -1) * (1 + layer * 0.3) - e * 0.5, ty + e * (2.5 + layer), 3 + layer, 1.1 + layer * 0.3, 1.57 + (e % 2 ? 0.5 : 0)]);
    }
    if (layer < 2) p.dabs(n / 3, al('#ffb060', 0.35 - layer * 0.12), 0.7, () => { const x = sx + p.rnd(-160, 160), y = base + p.rnd(-14, 10); return [x, y, x + 3, y - 8]; });
  }
  p.glow(sx, hz - 8, 200, '#ff9a60', 0.2, 60);
}

export function rain(p: P) {
  const C = cam(210, 140, 240, 1.6), { q, pr, s } = C;
  p.all(p.v(p.t, 160, '#5a6878', '#8a98a4', '#b4bec4'));
  p.blur(3, () => {
    p.all(p.v(p.t, 160, '#56647a', '#8494a2', '#b8c2c8'));
    for (let i = 0; i < 10; i++) p.soft(p.rnd(p.l, p.r), p.rnd(p.t, 90), 90, 20, '#c8d0d8', 0.3);
    p.rect(160, 92, 100, 60, '#7a7078'); p.poly([152, 94, 210, 66, 268, 94], '#5a6070');
    p.rect(204, 50, 12, 24, '#6a6a78'); p.poly([202, 50, 210, 34, 218, 50], '#5a6070');
    for (let i = 0; i < 5; i++) p.rect(170 + i * 18, 108, 8, 16, i % 2 ? '#f0c880' : '#4a5060');
    for (const sd of [-1, 1]) {
      p.poly(q(sd * 16, 0, 8, sd * 16, 14, 8, sd * 16, 14, 90, sd * 16, 0, 90), p.hz(sd < 0 ? 0 : 420, 210, '#6a5a60', '#8a8a94'));
      for (let z = 10; z < 80; z += 5) for (let f = 0; f < 3; f++) p.poly(q(sd * 16, 3 + f * 3.6, z, sd * 16, 5 + f * 3.6, z, sd * 16, 5 + f * 3.6, z + 2, sd * 16, 3 + f * 3.6, z + 2), p.R() < 0.35 ? '#e8b870' : '#4a5262');
    }
    p.band(140, p.b, p.v(140, 300, '#7a8a84', '#4a5e50'));
    for (let z = 80; z > 6; z -= 9) for (const sd of [-1, 1]) { const [x, y] = pr(sd * 9, 0, z + sd * 2); tree(p, x, y, s(z) * 11, ['#2a3a3a', '#3a4c48', '#4e6258', '#6a7c70'].map((c) => mix(c, '#a8b4bc', Math.min(0.7, z / 90))), -0.5, mix('#3a3434', '#a8b4bc', Math.min(0.7, z / 90)), 0.3); }
  });
  p.band(140, p.b, p.v(140, 300, 'rgba(120,135,130,0.9)', 'rgba(60,80,66,0.9)'));
  p.dabs(300, 'rgba(30,50,40,0.35)', 1, () => { const t = p.R(), x = p.rnd(p.l, p.r), y = 145 + t * (p.b - 145); return [x, y, x + 1, y - 2 - t * 6]; });
  const walk = q(-2.6, 0, 200, 2.6, 0, 200, 2.6, 0, 1, -2.6, 0, 1);
  p.poly(walk, p.v(140, 310, '#c0c8cc', '#8a96a0', '#5e6a76'));
  p.clip(() => {
    p.tex('mottle', p.l, 140, p.w, p.b - 140, 0.25, 1.6);
    p.dabs(16, 'rgba(40,50,60,0.25)', 1, (i) => q(-3, 0, 2 + i * i * 0.3 + i * 0.5, 3, 0, 2 + i * i * 0.3 + i * 0.5));
    for (const sd of [-1, 1]) for (let i = 0; i < 8; i++) { const z = 3 + i * i * 0.8 + i, [a, b] = pr(sd * 2.4, 0, z), k = s(z); p.soft(a, b, k * 1.3, k * 0.5, '#1e2d2d', 0.4); }
    for (const [x, z, r] of [[-0.8, 5, 0.9], [1, 8, 0.8], [-0.3, 12, 1], [0.9, 3.6, 0.6]]) {
      const [a, b] = pr(x, 0, z), k = s(z);
      const pts: number[] = [];
      for (let i = 0; i < 12; i++) { const t = (i / 12) * TAU, w = r * k * p.rnd(0.75, 1.15); pts.push(a + Math.cos(t) * w, b + Math.sin(t) * w * 0.2); }
      p.blob(pts, p.v(b - r * k * 0.2, b + r * k * 0.2, 'rgba(70,84,96,0.7)', 'rgba(190,202,212,0.75)'));
      p.curve(pts); p.stroke('rgba(40,50,60,0.25)', 1);
      for (let i = 0; i < 5; i++) { const rr = k * p.rnd(0.05, 0.16); p.ring(a + p.rnd(-0.6, 0.6) * r * k, b + p.rnd(-0.08, 0.08) * r * k, rr, rr * 0.25, 'rgba(255,255,255,0.5)', 0.7); }
    }
  });
  for (const z of [50, 30, 18, 10]) for (const sd of [-1, 1]) {
    const zz = z + (sd > 0 ? 5 : 0), [x, y] = pr(sd * 3.3, 0, zz), k = s(zz);
    const [rx] = pr(sd * 2.2, 0, zz);
    p.add(1, () => { p.soft(rx, y + k * 1.6, k * 0.35, k * 2, '#ffb860', 0.4); for (let i = 0; i < 5; i++) p.soft(rx + p.rnd(-3, 3), y + k * (0.5 + i * 0.5), k * 0.5, k * 0.06, '#ffd090', 0.4); });
    lamp(p, x, y, k * 4, true);
  }
  p.band(90, 190, p.v(90, 190, 'rgba(190,200,206,0)', 'rgba(190,200,206,0.55)', 'rgba(190,200,206,0)'));

  const walker = (x: number, z: number, c: string, coat: string) => {
    const [a, b] = pr(x, 0, z), k = s(z), h = k * 1.75;
    p.soft(a, b + h * 0.3, h * 0.16, h * 0.35, '#1a2028', 0.45, 0.3);
    p.soft(a, b + h * 0.8, h * 0.25, h * 0.2, c, 0.25);
    person(p, a, b, h, { top: coat, legs: '#2a303c', pack: z === 6.5 ? '#3a4a3a' : undefined, long: false, stride: 0.6 });
    limb(p, [a + h * 0.1, b - h * 0.76, a + h * 0.2, b - h * 0.64, a + h * 0.1, b - h * 0.74], h * 0.09, h * 0.07, dark(coat, 0.2));
    umbrella(p, a + h * 0.06, b - h * 1.0, h * 0.42, c);
  };
  walker(1.2, 34, '#3a6ab0', '#333a48'); walker(-1, 24, '#d8a030', '#4a3a3a'); walker(0.4, 17, '#2a2e38', '#6a5a48'); walker(1.5, 12, '#3a8a6a', '#2e3440');
  walker(-0.7, 6.5, '#d8452e', '#34405a');

  const n = Math.round((p.w * p.h) / 260);
  p.dabs(n, 'rgba(220,230,240,0.22)', 0.6, () => { const x = p.rnd(p.l, p.r + 30), y = p.rnd(p.t - 20, p.b); return [x, y, x - 3, y + 12]; });
  p.dabs(n / 4, 'rgba(230,238,248,0.3)', 1.1, () => { const x = p.rnd(p.l, p.r + 30), y = p.rnd(p.t - 20, p.b); return [x, y, x - 7, y + 28]; });
  p.dots(80, 'rgba(230,238,248,0.5)', () => [p.rnd(p.l, p.r), p.rnd(200, p.b), 1.2, 0.6]);
  for (const [x, y, r] of [[40, 50, 14], [70, 84, 7], [350, 236, 16], [322, 262, 8], [366, 64, 10]]) { p.soft(x, y, r, r, '#dfe8f0', 0.16, 0.6); p.soft(x + r * 0.2, y + r * 0.4, r * 0.6, r * 0.3, '#ffffff', 0.14); }
}

function umbrella(p: P, x: number, y: number, r: number, c: string) {
  p.at(x, y, -0.08, r / 50, () => {
    p.line([0, -30, 2, 34], '#1a1a20', 2.5);
    const dome = 'M-52 4 C-48 -26 -22 -38 0 -38 C22 -38 48 -26 52 4 Q39 -4 26 4 Q13 -4 0 4 Q-13 -4 -26 4 Q-39 -4 -52 4Z';
    p.shape(dome, p.rad(-16, -28, 2, 70, lite(c, 0.35), c, dark(c, 0.5)));
    p.clip(() => {
      p.shape('M0 -38 C10 -30 22 -14 26 4 L0 4Z', 'rgba(0,0,20,0.12)'); p.shape('M0 -38 C-10 -30 -22 -14 -26 4 L-60 6 L-60 -40Z', 'rgba(255,255,255,0.08)');
      p.shape('M0 -38 C24 -32 44 -16 52 4 L26 4 C22 -14 10 -30 0 -38Z', 'rgba(0,0,20,0.22)');
      p.soft(-18, -24, 18, 7, '#ffffff', 0.35, 0, -0.4);
    });
    for (const e of [-26, 0, 26]) { p.d(`M0 -38 Q${e * 0.8} -28 ${e} 4`); p.stroke('rgba(0,0,0,0.25)', 1.2); }
    p.line([0, -38, 0, -45], '#1a1a20', 2.5);
  });
}

export function squirrel(p: P) {
  backdrop(p, 190, '#c8d8b0', '#e8dcb0', ['#3a5a34', '#5a7a3a', '#8aa04a', '#c8c070'], 7);
  p.soft(120, 120, 200, 90, '#f4ecc0', 0.35);
  bokeh(p, 22, p.l, p.t, p.r, 160, ['#fff4c8', '#e8f0b0', '#ffe0a0'], 6, 18, 0.28);
  p.band(160, p.b, p.v(160, 320, 0, 'rgba(140,160,80,0)', 0.2, '#8aa050', 0.6, '#5e8038', 1, '#3e5e2a'));
  p.tex('mottle', p.l, 180, p.w, p.b - 180, 0.2, 2);
  for (const [c, a, w] of [['#3a5a28', 0.5, 1.6], ['#a8b860', 0.45, 1.3], ['#6e9040', 0.6, 2]] as const) p.dabs(Math.round(p.w * 0.35 * Math.max(1, (p.b - 185) / 130)), al(c, a), w, () => { const x = p.rnd(p.l, p.r), y = p.rnd(185, p.b), t = Math.min(1.3, (y - 185) / 125), L = 4 + t * 14; return [x, y, x + p.rnd(-4, 4), y - L]; });
  for (let i = 0; i < 9; i++) { const x = p.rnd(20, 380), y = p.rnd(225, 295); p.at(x, y, p.rnd(-0.5, 0.5), [1, 0.5], () => { p.shape('M-9 0 Q0 -7 9 0 Q0 7 -9 0Z', p.pick(['#a8843c', '#7a5e2c', '#b89a50'])); p.line([-9, 0, 9, 0], 'rgba(60,40,20,0.5)', 1); }); }

  p.shadow(214, 262, 100, 14, 0.6, '#14200c');
  p.at(186, 264, 0, 1.15, () => squirrelBody(p));
  p.dabs(60, '#5a7c34', 2, () => { const x = p.rnd(130, 290), y = p.rnd(264, 272); return [x, y, x + p.rnd(-3, 3), y - p.rnd(5, 11)]; });
  p.blur(4, () => { const y0 = Math.max(p.b, 300); if (y0 > 330) p.band(y0 - 20, y0 + 10, '#3e6028'); p.dabs(70, '#3e6028', 6, () => { const x = p.rnd(p.l, p.r), y = y0 - (y0 > 330 ? 10 : -5); return [x, y, x + p.rnd(-10, 10), y - p.rnd(15, 40)]; }); });
  p.glow(40, 30, 240, '#fff0c0', 0.3);
}

function fur(p: P, n: number, x0: number, y0: number, x1: number, y1: number, ang: (x: number, y: number) => number, cols: readonly string[], len = 7, w = 1) {
  for (const c of cols) p.dabs(n / cols.length, c, w, () => { const x = p.rnd(x0, x1), y = p.rnd(y0, y1), a = ang(x, y) + p.rnd(-0.3, 0.3), L = len * p.rnd(0.6, 1.4); return [x, y, x + Math.cos(a) * L, y + Math.sin(a) * L]; });
}

function squirrelBody(p: P) {
  const back = '#8a7058', mid = '#aa8a68', belly = '#d49a60', cream = '#e8c49a', deep = '#54402f';
  const g = p.g;
  const K = [30, -14, 64, -20, 86, -50, 90, -92, 80, -128, 84, -154, 100, -168];
  const N = K.length / 2, pt = (i: number, o: number) => K[Math.max(0, Math.min(N - 1, i)) * 2 + o];
  const at = (t: number) => {
    const f = Math.min(0.9999, t) * (N - 1), i = Math.floor(f), u = f - i;
    const c = (o: number) => { const a = pt(i - 1, o), b = pt(i, o), d = pt(i + 1, o), e = pt(i + 2, o); return 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u * u * u); };
    return [c(0), c(1)];
  };
  const wid = (t: number) => 9 + 22 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.9)), 0.7);
  const S: number[][] = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40, a = at(t), b = at(Math.min(1, t + 0.02)), c = at(Math.max(0, t - 0.02)); S.push([a[0], a[1], Math.atan2(b[1] - c[1], b[0] - c[0]), wid(t)]); }
  const hairs = (n: number, c: string, r0: number, r1: number, w: number, side = 0) => {
    n = Math.round(n * 0.7); g.beginPath(); g.lineCap = 'butt'; g.lineJoin = 'bevel'; g.strokeStyle = c; g.lineWidth = w;
    for (let i = 0; i < n; i++) {
      if (i % 50 === 49) { g.stroke(); g.beginPath(); }
      const [x, y, a, W] = S[Math.floor((i / n) * 41)], sd = side || (p.R() < 0.5 ? -1 : 1), o = a + sd * p.rnd(0.2, 1.5), L = W * r1 * p.rnd(0.75, 1.1), L0 = W * r0 * p.rnd(0.3, 1);
      const ox = x + p.rnd(-4, 4), oy = y + p.rnd(-4, 4), bend = sd * p.rnd(0.1, 0.5);
      g.moveTo(ox + Math.cos(o) * L0, oy + Math.sin(o) * L0);
      g.lineTo(ox + Math.cos(o) * L * 0.75, oy + Math.sin(o) * L * 0.75); g.lineTo(ox + Math.cos(o - bend) * L, oy + Math.sin(o - bend) * L);
    }
    g.stroke(); g.lineCap = 'round'; g.lineJoin = 'round';
  };
  hairs(360, 'rgba(236,200,156,0.38)', 0.9, 1.3, 0.7);
  for (let i = 0; i <= 40; i += 3) { const [x, y, , W] = S[i]; p.soft(x, y, W * 1.25, W * 1.25, '#94765a', 0.95, 0.55); }
  hairs(380, 'rgba(160,124,90,0.55)', 0.8, 1.15, 1);
  for (let i = 0; i <= 40; i += 3) { const [x, y, , W] = S[i]; p.soft(x + 3, y + 2, W * 0.9, W * 0.9, '#6a5240', 0.7, 0.3); }
  hairs(320, 'rgba(90,68,52,0.5)', 0.6, 0.95, 1);
  hairs(280, 'rgba(176,138,100,0.5)', 0.5, 0.85, 1);
  hairs(160, 'rgba(120,92,70,0.5)', 0.3, 0.6, 1);
  hairs(100, 'rgba(255,230,190,0.4)', 1, 1.22, 0.7, -1);

  const coat = ['rgba(55,40,30,0.3)', 'rgba(235,205,165,0.28)', 'rgba(130,102,78,0.35)'];
  const fringe = (pts: number[], c: string, n = 160) => {
    const m = pts.length / 2; g.beginPath();
    for (let i = 0; i < n; i++) { const f = p.R() * m, j = Math.floor(f), u = f - j, k = (j + 1) % m; const x = pts[j * 2] + (pts[k * 2] - pts[j * 2]) * u, y = pts[j * 2 + 1] + (pts[k * 2 + 1] - pts[j * 2 + 1]) * u; const a = Math.atan2(pts[k * 2 + 1] - pts[j * 2 + 1], pts[k * 2] - pts[j * 2]) + p.rnd(-0.9, 0.2); g.moveTo(x - Math.cos(a) * 3, y - Math.sin(a) * 3); g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4); }
    p.stroke(c, 0.9);
  };
  p.shape('M-30 -146 C-33 -158 -30 -166 -25 -167 C-19 -164 -16 -156 -16 -148Z', '#6e5844');
  const out = [-66, -118, -62, -128, -50, -140, -34, -150, -14, -152, 2, -144, 12, -128, 26, -106, 42, -80, 52, -52, 52, -26, 42, -8, 20, -1, -8, -2, -24, -14, -36, -40, -42, -66, -42, -88, -44, -102, -56, -108, -64, -112];
  fringe(out, 'rgba(150,120,90,0.6)', 260);
  p.blob(out, p.lin(-50, -150, 50, -10, '#b89a78', back, deep));
  p.clip(() => {
    for (const [x, y, r] of [[-58, -110, 12], [-44, -108, 14], [-38, -94, 16], [-38, -76, 17], [-36, -58, 17], [-30, -40, 16], [-22, -22, 14], [-14, -8, 12]]) p.soft(x, y, r * 1.2, r * 1.2, belly, 0.85, 0.45);
    p.soft(-50, -110, 22, 9, cream, 0.9, 0.3);
    p.soft(-36, -92, 12, 18, cream, 0.7);
    p.soft(-22, -120, 16, 11, '#c89a68', 0.6);
    p.soft(-30, -100, 18, 6, '#6a4a30', 0.35);
    p.soft(44, -40, 26, 60, '#3a2a20', 0.55);
    p.soft(-30, -150, 30, 10, '#f0d8b0', 0.4);
    fur(p, 420, -50, -130, 56, 0, (x, y) => 1.5 - (x + 30) * 0.012 + (y + 60) * 0.002, coat, 6, 0.9);
    fur(p, 240, -70, -156, 14, -104, (_x, y) => 0.15 + (y + 128) * 0.018, coat, 4.5, 0.8);
  });
  const thigh = [-8, -6, -16, -26, -8, -52, 14, -64, 38, -56, 50, -32, 42, -10, 18, -1];
  p.soft(10, -30, 36, 36, '#3a2818', 0.35, 0.5);
  p.curve(out);
  p.clip(() => {
  p.blob(thigh, p.rad(8, -46, 3, 56, '#a88a6c', back, deep));
  p.clip(() => { p.soft(-12, -24, 12, 20, belly, 0.5); fur(p, 240, -20, -68, 54, 2, (x, y) => Math.atan2(y + 20, x - 30) + 1.9, coat, 6, 0.9); });
  fringe(thigh.slice(0, 10), 'rgba(170,140,110,0.45)', 120);
  p.soft(40, -50, 22, 26, '#6e5642', 0.7);
  });
  p.shape('M22 -9 C8 -11 -14 -9 -30 -6 C-38 -4 -39 1 -32 2 L22 2 C28 0 28 -7 22 -9Z', p.v(-10, 2, '#c09870', '#86664a'));
  p.dabs(3, 'rgba(60,40,28,0.55)', 0.8, (i) => [-35 + i * 4, -3.5, -33 + i * 4, 1.5]);

  p.shape('M-12 -146 C-13 -160 -8 -170 -2 -171 C5 -168 7 -154 3 -140Z', p.lin(-10, -170, 6, -142, '#b89a78', '#7a624c'));
  p.shape('M-8 -149 C-8 -158 -5 -164 -2 -165 C1 -161 2 -154 0 -146Z', 'rgba(150,96,76,0.75)');
  p.soft(-38, -132, 10, 9, '#e8cca4', 0.6, 0.5);
  p.ell(-38, -132, 6.4, 6, '#1a100c', -0.2);
  p.ell(-38, -131.5, 5, 4.8, p.rad(-37, -130, 0.5, 6, '#4a3020', '#0a0605'));
  p.ell(-40, -134.3, 2, 1.6, '#ffffff', -0.3); p.dot(-35.8, -129.8, 0.8, 'rgba(255,240,220,0.6)');
  p.ell(-65.5, -120, 3.4, 3, '#5a3a30', 0.3); p.dot(-66.5, -121, 0.9, 'rgba(255,255,255,0.45)');
  p.arc([-64, -116.5, -62, -113.5, -57, -113], 'rgba(70,45,30,0.6)', 0.9);
  p.dots(5, 'rgba(70,45,30,0.5)', (i) => [-58 + (i % 3) * 3, -119 + Math.floor(i / 3) * 3, 0.6]);

  limb(p, [-30, -96, -40, -86, -54, -92], 11, 8, '#7a6048');
  p.at(-56, -98, -0.35, 0.95, () => {
    p.shape('M-10 -3 C-11 9 -4 16 0 19 C4 16 11 9 10 -3Z', p.hz(-10, 10, '#d8a458', '#a86c2c', '#6a3c18'));
    p.soft(-4.5, 4, 2.5, 7, '#fff0c0', 0.6);
    p.shape('M-12 -1 C-13 -13 13 -13 12 -1 C6 2 -6 2 -12 -1Z', p.v(-11, 1, '#8e7050', '#5a4028'));
    p.clip(() => p.dabs(40, 'rgba(30,20,10,0.45)', 0.9, () => { const x = p.rnd(-12, 12), y = p.rnd(-11, 1); return [x, y, x + 2, y + 2]; }));
    p.line([0, -10, 2, -15], '#4a3420', 2.2);
  });
  p.soft(-22, -80, 16, 10, '#4a3020', 0.35, 0, -0.3);
  const armO = [-8, -100, -14, -84, -28, -78, -44, -84, -50, -92, -42, -94, -30, -92, -22, -104];
  p.blob(armO, p.lin(-20, -104, -30, -78, '#b0927a', '#8a7058', '#6e5642'));
  p.clip(() => fur(p, 160, -52, -106, -6, -76, () => 2.9, coat, 5, 0.8));
  p.soft(-12, -98, 14, 12, mix(back, mid, 0.5), 0.9, 0.3);
  p.ell(-50, -91, 6, 5, p.rad(-52, -93, 0.5, 7, '#d0a47a', '#94704e'), -0.5);
  p.dabs(3, 'rgba(70,45,30,0.55)', 0.8, (i) => [-55 + i, -93 + i * 2.6, -50 + i, -92 + i * 2.6]);
  for (let i = 0; i < 5; i++) p.arc([-57, -119 + i * 0.8, -72, -124 + i * 3.5, -86 + (i % 2) * 5, -127 + i * 7], 'rgba(50,38,30,0.35)', 0.5);
}
