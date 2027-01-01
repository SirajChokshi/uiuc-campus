import { seeded, type Picture } from '../../kit.ts';

type G = CanvasRenderingContext2D;
const SERIF = 'Georgia, "Times New Roman", serif', SANS = '"Helvetica Neue", Arial, sans-serif', HEAVY = '"Arial Black", Impact, Arial, sans-serif';

function text(g: G, t: string, x: number, y: number, size: number, font: string, color: string, maxW = 9999, style = '700') {
  const set = (s: number) => (g.font = `${style} ${s}px ${font}`);
  set(size); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(t).width;
  if (w > maxW) set((size * maxW) / w);
  g.fillText(t, x, y);
}
function speckle(g: G, w: number, h: number, n: number, R: () => number, color: string, a: number, size = 3) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) { g.globalAlpha = R() * a; g.fillRect(R() * w, R() * h, size * (0.5 + R()), size * (0.5 + R())); }
  g.globalAlpha = 1;
}
function course(g: G, w: number, h: number, rows: number, R: () => number, a: number) {
  const bh = h / rows, bw = bh * 3, line = Math.max(1, bh * 0.12);
  for (let r = 0; r < rows; r++) {
    g.fillStyle = `rgba(30,20,15,${a})`; g.fillRect(0, r * bh, w, line);
    for (let x = ((r % 2) * bw) / 2 - bw; x < w; x += bw) {
      g.fillStyle = `rgba(30,20,15,${a})`; g.fillRect(x, r * bh, line, bh);
      g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${R() * a * 0.5})` : `rgba(255,240,220,${R() * a * 0.4})`; g.fillRect(x, r * bh, bw, bh);
    }
  }
}
const disc = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };

export const BANNER: Picture = {
  id: 'downtown-champaign/banner', w: 384, h: 768, rough: 0.85, glow: 0.06,
  paint(g, w, h) {
    const R = seeded('banner');
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#13294c'); sky.addColorStop(0.7, '#28558a'); sky.addColorStop(1, '#28558a');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    disc(g, w / 2, 400, 120, '#e8c77a');
    g.fillStyle = '#10213d';
    const blocks: [number, number, number][] = [[0, 60, 450], [58, 62, 410], [118, 40, 380], [150, 84, 320], [232, 40, 390], [270, 60, 430], [328, 60, 400]];
    for (const [x, bw, y] of blocks) g.fillRect(x, y, bw, 600 - y);
    g.fillRect(162, 300, 60, 30); g.beginPath(); g.moveTo(164, 302); g.quadraticCurveTo(180, 270, 192, 250); g.quadraticCurveTo(204, 270, 220, 302); g.fill(); g.fillRect(189, 225, 6, 40);
    g.fillStyle = '#f0c674';
    for (const [x, bw, y] of blocks) for (let yy = y + 16; yy < 560; yy += 32) for (let xx = x + 10; xx < x + bw - 14; xx += 18) if (R() < 0.6) g.fillRect(xx, yy, 8, 17);
    g.fillStyle = '#a8432a'; g.fillRect(0, 580, w, 188);
    g.fillStyle = '#e9d9b4'; g.fillRect(0, 574, w, 8);
    text(g, 'DOWNTOWN', w / 2, 92, 62, HEAVY, '#f3e9d2', 320);
    text(g, 'Champaign', w / 2, 168, 66, SERIF, '#f0c674', 320, 'italic 700');
    text(g, 'HISTORIC', w / 2, 648, 44, SERIF, '#f3e9d2', 300);
    text(g, 'DISTRICT', w / 2, 704, 44, SERIF, '#f3e9d2', 300);
    g.strokeStyle = 'rgba(243,233,210,0.6)'; g.lineWidth = 4; g.strokeRect(14, 14, w - 28, h - 28);
    for (let i = 0; i < 5; i++) { const x = R() * w, f = g.createLinearGradient(x - 40, 0, x + 40, 0); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(0.5, 'rgba(0,0,0,0.1)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(x - 40, 0, 80, h); }
    speckle(g, w, h, 900, R, '#000', 0.08);
  },
};

export const CLOCK: Picture = {
  id: 'downtown-champaign/clock', w: 512, h: 512, rough: 0.3, glow: 0.9, cutout: true,
  paint(g, w) {
    const c = w / 2, R = seeded('clock');
    const f = g.createRadialGradient(c, c, 20, c, c, 250); f.addColorStop(0, '#fbf8ee'); f.addColorStop(0.85, '#e9e3d0'); f.addColorStop(1, '#b9b19c');
    g.fillStyle = f; g.beginPath(); g.arc(c, c, 252, 0, Math.PI * 2); g.fill();
    speckle(g, w, w, 500, R, '#6b5a40', 0.08, 4);
    g.strokeStyle = '#161616'; g.lineWidth = 3;
    for (const r of [238, 220, 150]) { g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke(); }
    const nums = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let i = 0; i < 60; i++) {
      g.save(); g.translate(c, c); g.rotate((i / 60) * Math.PI * 2);
      g.fillStyle = '#161616'; g.fillRect(i % 5 ? -1.5 : -4, -238, i % 5 ? 3 : 8, 18);
      if (i % 5 === 0) text(g, nums[i / 5], 0, -186, 54, SERIF, '#161616', 70);
      g.restore();
    }
    text(g, 'CHAMPAIGN', c, c + 80, 22, SERIF, '#33302a', 150);
    text(g, '1916', c, c - 80, 24, SERIF, '#33302a');
    const hand = (a: number, L: number, wd: number) => {
      g.save(); g.translate(c, c); g.rotate(a); g.fillStyle = '#111';
      g.beginPath(); g.moveTo(-wd / 2, 40); g.lineTo(-wd / 3, -L * 0.7); g.lineTo(-wd * 1.3, -L * 0.78); g.lineTo(0, -L); g.lineTo(wd * 1.3, -L * 0.78); g.lineTo(wd / 3, -L * 0.7); g.lineTo(wd / 2, 40); g.fill(); g.restore();
    };
    hand((3.1 / 12) * Math.PI * 2, 140, 14); hand(0.6, 205, 9);
    disc(g, c, c, 16, '#111');
    g.globalCompositeOperation = 'destination-in'; disc(g, c, c, 250, '#000'); g.globalCompositeOperation = 'source-over';
  },
};

export const MURAL: Picture = {
  id: 'downtown-champaign/mural', w: 1024, h: 360, rough: 0.9,
  paint(g, w, h) {
    const R = seeded('mural'), cols = ['#6b3fa0', '#1f9a94', '#efc12e', '#c23a7c', '#e8742c', '#2b2f7a', '#e85a4a'];
    g.fillStyle = cols[2]; g.fillRect(0, 0, w, h);
    const cuts = [0, 130, 290, 400, 620, 730, 880, 1024];
    for (let i = 0, x = 0; i < cuts.length - 1; i++) {
      g.fillStyle = cols[i];
      x = cuts[i]; g.beginPath(); g.moveTo(x, 0); g.lineTo(cuts[i + 1] + 30, 0); g.lineTo(cuts[i + 1] - 10, h); g.lineTo(x - 40, h); g.fill();
    }
    const burst = (cx: number, cy: number, r: number, n: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let j = 0; j < n * 2; j++) { const a = (j / n) * Math.PI, q = j % 2 ? r * 0.55 : r; g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.fill(); };
    burst(510, 180, 230, 16, '#e0609a');
    burst(455, 0, 120, 12, '#efc12e');
    disc(g, 800, 95, 62, '#f6e7b0'); disc(g, 826, 80, 54, '#2b2f7a');
    for (let j = 0; j < 14; j++) burst(735 + R() * 130, 20 + R() * 320, 5 + R() * 7, 5, '#f6e7b0');
    g.lineCap = 'round';
    for (const [dx, dy, r] of [[205, 110, 60], [255, 230, 40], [170, 260, 32]]) {
      g.strokeStyle = '#f3e9c8'; g.lineWidth = 5; g.beginPath(); g.moveTo(dx, dy); g.quadraticCurveTo(dx - 20, (dy + h) / 2, dx + 6, h); g.stroke();
      g.lineWidth = 2;
      for (let j = 0; j < 70; j++) { const a = R() * 6.28, q = r * (0.6 + R() * 0.4); g.beginPath(); g.moveTo(dx, dy); g.lineTo(dx + Math.cos(a) * q, dy + Math.sin(a) * q); g.stroke(); disc(g, dx + Math.cos(a) * q, dy + Math.sin(a) * q, 2.5, '#fff'); }
      disc(g, dx, dy, r * 0.18, '#efc12e');
    }
    g.fillStyle = '#e8742c'; g.fillRect(950 - 55, 190, 110, 90); g.fillStyle = '#f3e9c8'; g.beginPath(); g.ellipse(950, 190, 55, 18, 0, 0, 7); g.fill();
    g.strokeStyle = '#f3e9c8'; g.lineWidth = 5; g.beginPath(); for (let j = 0; j <= 8; j++) g.lineTo(895 + j * 13.75, j % 2 ? 278 : 208); g.stroke();
    g.strokeStyle = '#2b2f7a'; g.lineWidth = 7; g.beginPath(); g.moveTo(900, 120); g.lineTo(950, 185); g.moveTo(1000, 115); g.lineTo(958, 183); g.stroke();
    g.save(); g.translate(70, 250); g.rotate(0.25);
    for (let j = 0; j < 9; j++) { g.fillStyle = j % 2 ? '#efc12e' : '#e8742c'; g.beginPath(); const fx = -45 + j * 11; g.moveTo(fx - 14, 60); g.quadraticCurveTo(fx - 10, -40, fx + (R() - 0.5) * 20, -90 - R() * 50); g.quadraticCurveTo(fx + 18, -30, fx + 14, 60); g.fill(); }
    disc(g, 0, 30, 44, '#c23a7c'); disc(g, 0, -15, 32, '#c23a7c'); disc(g, 0, 5, 13, '#2a1830');
    g.fillStyle = '#2a1830'; g.fillRect(-7, -200, 14, 190); g.fillRect(-11, -230, 22, 34); g.fillRect(-16, 45, 32, 8);
    g.strokeStyle = '#f3e9c8'; g.lineWidth = 1; for (let j = -4; j <= 4; j += 4) { g.beginPath(); g.moveTo(j, -210); g.lineTo(j, 48); g.stroke(); }
    g.restore();
    g.save(); g.translate(675, 250); g.rotate(-0.5);
    g.fillStyle = '#f6d35a'; g.strokeStyle = '#7a3d12'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-50, -6); g.lineTo(15, -6); g.lineTo(50, -34); g.lineTo(50, 34); g.lineTo(15, 6); g.lineTo(-50, 6); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(-35, 6, 45, 26, 12); g.stroke(); for (let j = 0; j < 3; j++) g.fillRect(-25 + j * 12, -22, 7, 18);
    g.restore();
    burst(675, 100, 55, 10, '#f6e7b0'); burst(675, 100, 28, 10, '#c23a7c');
    g.save(); g.translate(340, 250); g.rotate(-0.15);
    g.fillStyle = '#1f9a94'; g.beginPath(); g.moveTo(-35, -70); g.lineTo(5, -70); g.lineTo(10, -25); g.quadraticCurveTo(50, -22, 50, 5); g.lineTo(-38, 5); g.fill();
    g.fillStyle = '#f3e9c8'; g.fillRect(-40, 5, 92, 8); for (let j = 0; j < 4; j++) g.fillRect(-8, -60 + j * 11, 16, 4);
    disc(g, -24, 26, 15, '#c23a7c'); disc(g, 30, 26, 15, '#c23a7c'); g.restore();
    for (let j = 0; j < 3; j++) { const ny = 60 + j * 35, nx = 320 + j * 22; disc(g, nx, ny, 10, '#6b3fa0'); g.fillStyle = '#6b3fa0'; g.fillRect(nx + 6, ny - 40, 4, 40); g.fillRect(nx + 6, ny - 40, 16, 8); }
    disc(g, 805, 270, 60, '#e8742c'); for (let j = 0; j < 4; j++) { g.fillStyle = '#2b2f7a'; g.fillRect(740, 280 + j * 13, 130, 5); }
    burst(955, 60, 34, 8, '#f6e7b0');
    g.save(); g.translate(510, 180); g.rotate(-0.06);
    text(g, 'STAY', 6, -48, 104, HEAVY, '#3a1640', 230, '900'); text(g, 'TENDER', 6, 58, 80, HEAVY, '#3a1640', 260, '900');
    text(g, 'STAY', 0, -54, 104, HEAVY, '#fbf0c9', 230, '900'); text(g, 'TENDER', 0, 52, 80, HEAVY, '#fbf0c9', 260, '900');
    g.restore();
    course(g, w, h, 36, R, 0.22);
    speckle(g, w, h, 2500, R, '#8a5040', 0.25, 2.5);
    const wear = g.createLinearGradient(0, h * 0.7, 0, h); wear.addColorStop(0, 'rgba(60,40,30,0)'); wear.addColorStop(1, 'rgba(60,40,30,0.25)'); g.fillStyle = wear; g.fillRect(0, 0, w, h);
  },
};

function wayfinding(id: string, art: (g: G, w: number, h: number) => void): Picture {
  return {
    id: `downtown-champaign/${id}`, w: 400, h: 800, rough: 0.4, glow: 0.35,
    paint(g, w, h) {
      g.fillStyle = '#1b2a40'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#b4502a'; g.fillRect(0, 0, w, 110);
      text(g, 'DOWNTOWN', w / 2, 40, 44, HEAVY, '#fff3dc', 350); text(g, 'CHAMPAIGN', w / 2, 84, 30, SERIF, '#fff3dc', 300);
      art(g, w, h);
    },
  };
}

export const MAP_BOARD = wayfinding('map', (g, w) => {
  const X = (x: number) => 20 + ((x + 1580) / 480) * (w - 40), Y = (z: number) => 130 + ((z + 1400) / 520) * 440;
  g.save(); g.beginPath(); g.rect(20, 130, w - 40, 440); g.clip();
  g.fillStyle = '#d9d3c4'; g.fillRect(20, 130, w - 40, 440);
  g.fillStyle = '#b9b09c';
  const R = seeded('map'); for (let i = 0; i < 260; i++) g.fillRect(20 + R() * 360, 130 + R() * 440, 10 + R() * 20, 10 + R() * 16);
  g.fillStyle = '#8fb07a'; g.beginPath(); g.moveTo(X(-1390), Y(-1200)); g.lineTo(X(-1390), Y(-1255)); g.lineTo(X(-1355), Y(-1250)); g.fill();
  const road = (pts: number[][], wd = 7, c = '#fff') => { g.strokeStyle = c; g.lineWidth = wd; g.beginPath(); pts.forEach(([x, z]) => g.lineTo(X(x), Y(z))); g.stroke(); };
  road([[-1394, -1400], [-1391, -880]], 10); road([[-1533, -1400], [-1532, -880]], 9); road([[-1600, -978], [-1100, -978]], 11);
  road([[-1600, -1195], [-1394, -1192]], 9); road([[-1600, -1087], [-1394, -1087]]); road([[-1600, -1379], [-1100, -1379]], 8);
  road([[-1394, -1190], [-1148, -1101]], 9); road([[-1383, -1103], [-1224, -1053]]); road([[-1392, -1028], [-1250, -985]]);
  road([[-1350, -880], [-1194, -1379]], 10); road([[-1280, -880], [-1202, -1120]]); road([[-1172, -1018], [-1148, -1100]]);
  road([[-1210, -860], [-1040, -1400]], 6, '#555');
  text(g, 'NEIL', X(-1405), Y(-1330), 13, SANS, '#333'); text(g, 'UNIVERSITY AVE', 200, Y(-978) + 16, 13, SANS, '#333'); text(g, 'MAIN ST', X(-1250), Y(-1150), 13, SANS, '#333');
  for (const [x, z] of [[-1190, -925], [-1562, -1055], [-1310, -1330], [-1356, -997]]) disc(g, X(x), Y(z), 9, '#b4502a');
  g.restore();
  legend(g, w, ['Illinois Terminal', 'Virginia Theatre', 'Orpheum Theatre', 'City Building']);
});
function legend(g: G, w: number, rows: string[]) {
  rows.forEach((t, i) => {
    const y = 600 + i * 44;
    disc(g, 38, y, 9, '#b4502a');
    g.font = `600 25px ${SANS}`; g.fillStyle = '#f3e9d2'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, 60, y, w - 90);
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(24, y + 22, w - 48, 2);
  });
}
