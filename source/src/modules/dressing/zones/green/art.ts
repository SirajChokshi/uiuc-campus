import { seeded, type Picture } from '../../kit.ts';

type G = CanvasRenderingContext2D;

export const BANNER: Picture = {
  id: 'green/banner', w: 256, h: 560, rough: 0.85, glow: 0.2,
  paint(g, w, h) {
    g.fillStyle = '#16284f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8702a'; g.fillRect(0, h - 92, w, 92);
    g.fillStyle = '#f0e6d2'; g.fillRect(14, 14, w - 28, 5); g.fillRect(14, 26, w - 28, 2);
    g.strokeStyle = '#f0e6d2'; g.lineWidth = 6; g.beginPath(); g.moveTo(w / 2, 450); g.lineTo(w / 2, 340); g.stroke();
    for (const [dx, y, r, c] of [[-34, 410, -0.9, '#6fae4a'], [34, 410, 0.9, '#8cc65a'], [-28, 368, -0.8, '#8cc65a'], [28, 368, 0.8, '#6fae4a'], [0, 330, 0, '#a6d66a']] as const) {
      g.fillStyle = c; g.beginPath(); g.ellipse(w / 2 + dx, y, 17, 36, r, 0, 7); g.fill();
    }
    g.save(); g.translate(w / 2 + 4, 165); g.rotate(-Math.PI / 2);
    g.fillStyle = '#f4efe4'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 84px "Arial Narrow", Impact, Arial, sans-serif'; g.fillText('GREEN', 0, -36, 270);
    g.fillStyle = '#f08a3c'; g.font = '700 62px Arial, sans-serif'; g.fillText('STREET', 0, 42, 270);
    g.restore();
  },
};

export const RIBBONS: Picture = {
  id: 'green/ribbons', w: 1024, h: 384, rough: 0.9, glow: 0.25,
  paint(g: G, w, h) {
    const R = seeded('ribbons');
    const cols = ['#d8692a', '#b8342c', '#2f5fa8', '#7fa6cf', '#3a3c42', '#e3a23a', '#9aa0a4'];
    g.fillStyle = '#e4ded2'; g.fillRect(0, 0, w, h);
    const poly = (pts: number[][], c: string | CanvasGradient) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
    for (let i = -1; i < 9; i++) {
      const x = i * 130 + R() * 40, lean = 90 + R() * 80;
      poly([[x, h], [x + 180, h], [x + 180 + lean, 0], [x + lean, 0]], cols[(i * 3 + 6) % 7]);
      poly([[x, h], [x + 180, h], [x + lean + 60, h * 0.4]], 'rgba(20,20,30,0.28)');
    }
    for (const [x0, flip] of [[150, 0], [690, 1]]) {
      g.save(); g.beginPath();
      if (flip) { g.moveTo(x0, h); g.lineTo(x0 + 200, h); g.lineTo(x0 + 130, h * 0.35); } else { g.moveTo(x0, 0); g.lineTo(x0 + 210, 0); g.lineTo(x0 + 40, h * 0.62); }
      g.closePath(); g.clip(); g.fillStyle = '#ece8e0'; g.fillRect(0, 0, w, h); g.fillStyle = '#26272b';
      for (let i = -400; i < 1400; i += 26) poly([[i, 0], [i + 12, 0], [i + 12 - 200, h], [i - 200, h]], '#26272b');
      g.restore();
    }
    ['#f0e6d0', '#2a2c33', '#e07a2c', '#f0e6d0'].forEach((c, i) => {
      g.strokeStyle = c; g.lineWidth = [18, 44, 26, 8][i];
      const o = [0, 30, 64, 84][i];
      g.beginPath(); g.moveTo(-20, h * 0.8 + o * 0.6); g.bezierCurveTo(w * 0.3, h * 1.05 + o * 0.4, w * 0.45, h * 0.05 + o, w + 20, h * 0.18 + o); g.stroke();
    });
    g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(w * 0.6, h * 0.5, 74, 0, 7); g.fill();
    g.save(); g.clip(); g.fillStyle = '#c4482a'; for (let i = 0; i < 7; i++) g.fillRect(0, h * 0.5 + i * 14, w, 3 + i); g.restore();
    weather(g, w, h, R);
  },
};

function weather(g: G, w: number, h: number, R: () => number) {
  const ch = 32, cw = 72;
  for (let y = 0, row = 0; y < h; y += ch, row++) {
    for (let x = -(row % 2) * cw / 2; x < w; x += cw) {
      g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${R() * 0.09})` : `rgba(255,255,255,${R() * 0.07})`; g.fillRect(x, y, cw, ch);
      g.fillStyle = 'rgba(30,25,20,0.16)'; g.fillRect(x, y, 2, ch);
    }
    g.fillStyle = 'rgba(30,25,20,0.18)'; g.fillRect(0, y, w, 2);
  }
  for (let i = 0; i < 1500; i++) { g.fillStyle = R() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.08)'; g.fillRect(R() * w, R() * h, 2 + R() * 5, 2 + R() * 3); }
  const v = g.createLinearGradient(0, h * 0.75, 0, h); v.addColorStop(0, 'rgba(40,30,20,0)'); v.addColorStop(1, 'rgba(40,30,20,0.3)');
  g.fillStyle = v; g.fillRect(0, h * 0.75, w, h * 0.25);
}

export const PRAIRIE: Picture = {
  id: 'green/prairie', w: 1024, h: 512, rough: 0.9, glow: 0.25,
  paint(g, w, h) {
    const R = seeded('prairie');
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#2f6fb0'); sky.addColorStop(0.55, '#86bde0'); sky.addColorStop(1, '#e4f0e0');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) {
      if (i % 2 === 0) continue;
      g.fillStyle = 'rgba(255,240,170,0.28)';
      const a = (i / 18) * Math.PI + Math.PI;
      g.beginPath(); g.moveTo(w * 0.5, h * 0.72); g.arc(w * 0.5, h * 0.72, w, a, a + Math.PI / 18); g.fill();
    }
    g.fillStyle = '#fbe38a'; g.beginPath(); g.arc(w * 0.5, h * 0.72, 130, 0, 7); g.fill();
    const hills = ['#9cc070', '#6fa356', '#43804c', '#2c6244'];
    hills.forEach((c, i) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (0.6 + i * 0.09) + Math.sin(x / (140 + i * 30) + i * 2) * 28);
      g.lineTo(w, h); g.fill();
    });
    for (let i = 0; i < 5; i++) {
      const x = 200 + i * 46, y = 120 + Math.abs(i - 2) * 16;
      g.strokeStyle = '#1c2232'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 14, y - 6); g.quadraticCurveTo(x - 5, y - 8, x, y + 2); g.quadraticCurveTo(x + 5, y - 8, x + 14, y - 6); g.stroke();
    }
    for (let i = 0; i < 160; i++) {
      const x = R() * w, top = h - 40 - R() * 110;
      g.strokeStyle = ['#8cc060', '#b4d680', '#5f9a48', '#d6e88a'][i % 4]; g.lineWidth = 3 + R() * 3;
      g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 10, (h + top) / 2, x + (R() - 0.5) * 40, top); g.stroke();
    }
    weather(g, w, h, R);
  },
};
