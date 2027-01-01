import { seeded, type Picture } from '../../kit.ts';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function weather(g: G, w: number, h: number, R: () => number, metres: number) {
  g.globalCompositeOperation = 'saturation'; g.fillStyle = 'rgba(128,128,128,0.32)'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(120,105,90,0.16)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { g.fillStyle = R() < 0.5 ? 'rgba(30,20,15,0.07)' : 'rgba(255,250,235,0.07)'; g.fillRect(R() * w, R() * h, 2 + R() * 10, 1 + R() * 4); }
  const px = w / metres, course = Math.max(4, px * 0.077), len = px * 0.21;
  g.fillStyle = 'rgba(35,28,22,0.16)';
  for (let y = 0, r = 0; y < h; y += course, r++) {
    g.fillRect(0, y, w, 1.2);
    for (let x = (r % 2) * len / 2; x < w; x += len) {
      g.fillRect(x, y, 1, course);
      const v = R(); if (v < 0.12) { g.fillStyle = v < 0.06 ? 'rgba(30,20,10,0.12)' : 'rgba(255,240,220,0.10)'; g.fillRect(x, y, len, course); g.fillStyle = 'rgba(35,28,22,0.16)'; }
    }
  }
  for (let i = 0; i < 120; i++) {
    const x = R() * w, l = h * (0.1 + R() * 0.6), gr = g.createLinearGradient(0, 0, 0, l);
    gr.addColorStop(0, 'rgba(50,40,30,0.2)'); gr.addColorStop(1, 'rgba(50,40,30,0)');
    g.fillStyle = gr; g.fillRect(x, 0, 2 + R() * 12, l);
  }
  const foot = g.createLinearGradient(0, h * 0.7, 0, h);
  foot.addColorStop(0, 'rgba(60,45,30,0)'); foot.addColorStop(1, 'rgba(60,45,30,0.4)');
  g.fillStyle = foot; g.fillRect(0, h * 0.7, w, h * 0.3);
  g.fillStyle = 'rgba(175,160,140,0.55)';
  for (let i = 0; i < 260; i++) { const e = R() < 0.6 ? (R() < 0.5 ? R() * 14 : h - R() * 20) : R() * h; g.fillRect(R() * w, e, 2 + R() * 9, 1 + R() * 3); }
}

function flower(g: G, x: number, y: number, r: number, petals: number, a: string, b: string, turn: number, R: () => number) {
  g.save(); g.translate(x, y); g.rotate(turn);
  for (let ring = 0; ring < 3; ring++) {
    const q = r * (1 - ring * 0.27);
    for (let i = 0; i < petals; i++) {
      g.rotate(TAU / petals + (R() - 0.5) * 0.08);
      const L = q * (0.85 + R() * 0.25), gr = g.createLinearGradient(0, 0, 0, -L);
      gr.addColorStop(0, a); gr.addColorStop(1, ring ? b : a);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.38, -L * 0.4, L * 0.2, -L, 0, -L); g.bezierCurveTo(-L * 0.2, -L, -L * 0.38, -L * 0.4, 0, 0); g.fill();
      g.strokeStyle = 'rgba(40,20,30,0.5)'; g.lineWidth = 1.4; g.stroke();
      g.strokeStyle = 'rgba(255,240,220,0.28)'; g.beginPath(); g.moveTo(0, -L * 0.35); g.lineTo(0, -L * 0.85); g.stroke();
    }
    g.rotate(0.3);
  }
  g.fillStyle = '#6a4220'; g.beginPath(); g.arc(0, 0, r * 0.24, 0, TAU); g.fill();
  for (let i = 0; i < 40; i++) { const t = i * 2.4, q = Math.sqrt(i / 40) * r * 0.22; g.fillStyle = i % 3 ? '#d9a83a' : '#3e2412'; g.beginPath(); g.arc(Math.cos(t) * q, Math.sin(t) * q, Math.max(1, r * 0.035), 0, TAU); g.fill(); }
  g.restore();
}

function vine(g: G, x: number, y: number, h: number, sway: number, colors: string[], R: () => number) {
  const at = (t: number): [number, number] => [x + Math.sin(t * 5 + x) * sway * t, y - h * t];
  g.strokeStyle = '#2c4a32'; g.lineWidth = 4; g.beginPath(); g.moveTo(...at(0));
  for (let t = 0.05; t <= 1; t += 0.05) g.lineTo(...at(t));
  g.stroke();
  for (let t = 0.1, s = 1; t < 0.92; t += 0.075, s = -s) {
    const [px, py] = at(t), l = 28 + R() * 36;
    g.save(); g.translate(px, py); g.rotate(s * (0.6 + R() * 0.7));
    g.fillStyle = colors[Math.floor(R() * colors.length)]; g.strokeStyle = 'rgba(20,40,30,0.6)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.36, -l * 0.45, 0, -l); g.quadraticCurveTo(-l * 0.36, -l * 0.45, 0, 0); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(230,240,200,0.35)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l * 0.85); g.stroke();
    g.restore();
  }
  return at(1);
}

function dabs(g: G, w: number, h: number, R: () => number, colors: string[], n: number, y0 = 0, y1 = h) {
  g.lineCap = 'round'; g.globalAlpha = 0.22;
  for (let i = 0; i < n; i++) {
    const x = R() * w, y = y0 + R() * (y1 - y0), a = (R() - 0.5) * 0.9, l = 8 + R() * 26;
    g.strokeStyle = colors[i % colors.length]; g.lineWidth = 3 + R() * 7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 1;
}

export const muralGarden: Picture = {
  id: 'urbana-mural-garden', w: 1024, h: 400, rough: 0.9,
  paint(g, w, h) {
    const R = seeded('garden');
    const sky = g.createLinearGradient(0, 0, 0, h * 0.75); sky.addColorStop(0, '#5d8fa6'); sky.addColorStop(0.55, '#a9c3b8'); sky.addColorStop(1, '#e4eedc');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    dabs(g, w, h, R, ['#cfe0dc', '#4f7f96', '#eef4e4'], 500, 0, h * 0.7);
    g.save(); g.translate(w * 0.52, h * 0.56);
    for (let i = 0; i < 36; i++) { g.rotate(TAU / 36); g.fillStyle = i % 2 ? 'rgba(246,214,110,0.55)' : 'rgba(252,238,170,0.65)'; g.beginPath(); g.moveTo(-9, -80); g.lineTo(0, i % 2 ? -230 : -300); g.lineTo(9, -80); g.fill(); }
    const sun = g.createRadialGradient(-15, -20, 5, 0, 0, 82); sun.addColorStop(0, '#fff3b8'); sun.addColorStop(1, '#f0c84a');
    g.fillStyle = sun; g.beginPath(); g.arc(0, 0, 82, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(250,225,170,0.6)'; g.lineWidth = 3; for (const r of [96, 108]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
    g.restore();
    const hills = ['#7d9466', '#5b7c58', '#3f6449', '#2c4c3c'];
    hills.forEach((c, i) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (0.6 + i * 0.1) + Math.sin(x / 140 + i * 2) * 20);
      g.lineTo(w, h); g.fill(); dabs(g, w, h, R, ['#a4b07a', '#2a4436'], 140, h * (0.68 + i * 0.1), h);
    });
    g.strokeStyle = 'rgba(40,55,70,0.8)'; g.lineWidth = 2.5; g.lineCap = 'round';
    for (let i = 0; i < 11; i++) { const x = 230 + R() * 180 + (i % 2) * 420, y = 40 + R() * 70, s = 6 + R() * 9; g.beginPath(); g.moveTo(x - s, y); g.quadraticCurveTo(x - s / 2, y - s * 0.7, x, y); g.quadraticCurveTo(x + s / 2, y - s * 0.7, x + s, y); g.stroke(); }
    const pal = [['#9c3550', '#e0858e'], ['#5c4384', '#ab94c8'], ['#d8b02a', '#f8e68a'], ['#365f94', '#8fb2d0'], ['#c9bfae', '#fbf4e4']];
    for (let i = 0; i < 24; i++) { const [fx, fy] = vine(g, R() * w, h + 10, 110 + R() * 200, 15 + R() * 20, ['#537f50', '#7c9a58', '#3d6a52'], R); const [a, b] = pal[i % 5]; flower(g, fx, fy, 14 + R() * 12, 9, a, b, R() * 3, R); }
    for (let i = 0; i < 14; i++) {
      const x = 35 + i * 74 + R() * 25, [fx, fy] = vine(g, x, h + 10, 120 + R() * 190, 20 + R() * 20, ['#4c7f4a', '#86a85c', '#356a50', '#6a9a6a'], R);
      const [a, b] = pal[(i * 2) % 5]; flower(g, fx, fy, 26 + R() * 22, 11 + Math.floor(R() * 5), a, b, R() * 3, R);
    }
    weather(g, w, h, R, 11.6);
  },
};

function spray(id: string, pal: string[], ground: string, waves: boolean): Picture {
  return {
    id, w: 1024, h: 320, rough: 0.9,
    paint(g, w, h) {
      const R = seeded(id), c = () => pal[Math.floor(R() * pal.length)];
      g.fillStyle = ground; g.fillRect(0, 0, w, h);
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i = 0; i < 26; i++) {
        const x = R() * w, y = R() * h, r = 60 + R() * 120, gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, c()); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.45; g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      g.globalAlpha = 1;
      if (waves) {
        for (let b = 0; b < 9; b++) {
          const y0 = 30 + b * 34, ph = R() * 6, f = 70 + R() * 80, A = 25 + R() * 25, th = 18 + R() * 26, Y = (x: number) => y0 + Math.sin(x / f + ph) * A;
          const band = (dy: number) => { g.beginPath(); for (let x = -20; x <= w + 30; x += 10) g.lineTo(x, Y(x) + dy); for (let x = w + 30; x >= -20; x -= 10) g.lineTo(x, Y(x + 25) + th + dy); g.closePath(); };
          g.fillStyle = 'rgba(15,12,25,0.5)'; band(8); g.fill();
          g.fillStyle = pal[b % pal.length]; band(0); g.fill(); g.strokeStyle = 'rgba(20,18,35,0.75)'; g.lineWidth = 3; g.stroke();
          g.strokeStyle = 'rgba(255,245,220,0.4)'; g.lineWidth = 2.5; g.beginPath(); for (let x = -20; x <= w + 30; x += 10) g.lineTo(x, Y(x) + 6); g.stroke();
        }
        for (let i = 0; i < 16; i++) {
          const x = R() * w, y = 30 + R() * (h - 60), r = 10 + R() * 34;
          for (let q = 3; q > 0; q--) { g.fillStyle = pal[(i * 2 + q) % pal.length]; g.beginPath(); g.arc(x, y, (r * q) / 3, 0, TAU); g.fill(); g.strokeStyle = 'rgba(20,18,35,0.6)'; g.lineWidth = 2; g.stroke(); }
        }
      } else {
        for (let i = 0; i < 9; i++) {
          const cx = 60 + i * 115 + R() * 20, cy = 110 + R() * 100, f = pal[i % pal.length], f2 = pal[(i + 2) % pal.length], shards: [number, number][][] = [];
          for (let q = 0; q < 6; q++) {
            const a = (q / 6) * TAU + R() * 0.6, l = 40 + R() * 50, m = 14 + R() * 16, P = (t: number, o: number): [number, number] => [cx + Math.cos(a) * t - Math.sin(a) * o, cy + (Math.sin(a) * t + Math.cos(a) * o) * 0.9];
            shards.push([P(-10, -m), P(l * 0.6, -m * 1.1), P(l, 0), P(l * 0.55, m), P(-10, m * 0.6)]);
          }
          const poly = (s: [number, number][], d: number) => { g.beginPath(); s.forEach(([x, y]) => g.lineTo(x + d, y + d)); g.closePath(); };
          g.fillStyle = g.strokeStyle = '#1e1c2c'; g.lineWidth = 12; for (const s of shards) { poly(s, 9); g.fill(); g.stroke(); poly(s, 0); g.stroke(); }
          const gr = g.createLinearGradient(0, cy - 70, 0, cy + 70); gr.addColorStop(0, f); gr.addColorStop(1, f2);
          for (const s of shards) { g.fillStyle = gr; g.strokeStyle = '#1e1c2c'; g.lineWidth = 4; poly(s, 0); g.fill(); g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(s[0][0] * 0.7 + s[2][0] * 0.3, s[0][1] * 0.7 + s[2][1] * 0.3); g.lineTo(s[1][0] * 0.85 + s[4][0] * 0.15, s[1][1] * 0.85 + s[4][1] * 0.15); g.stroke(); }
          g.strokeStyle = f2; g.lineWidth = 3;
          for (let q = 0; q < 4; q++) { const x = cx + (R() - 0.5) * 80; g.beginPath(); g.moveTo(x, cy + 30); g.lineTo(x, cy + 60 + R() * 80); g.stroke(); }
        }
      }
      for (let i = 0; i < 30; i++) {
        let x = R() * w, y = R() * h; g.strokeStyle = c(); g.globalAlpha = 0.7; g.lineWidth = 2 + R() * 4; g.beginPath(); g.moveTo(x, y);
        for (let q = 0; q < 7; q++) { x += (R() - 0.3) * 30; y = y * 0.9 + R() * h * 0.1 + (R() - 0.5) * 40; g.lineTo(x, y); }
        g.stroke();
      }
      g.globalAlpha = 0.45;
      for (let i = 0; i < 900; i++) { g.fillStyle = c(); g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
      g.globalAlpha = 1;
      dabs(g, w, h, R, ['#d8cfc0', '#2a2630'], 300);
      weather(g, w, h, R, 12);
    },
  };
}
export const muralSpray = spray('urbana-mural-spray', ['#c9503f', '#3f7fae', '#e0c44a', '#4f9a80', '#a8578c', '#7a68c0'], '#5d7f94', false);
export const muralWaves = spray('urbana-mural-waves', ['#33477e', '#4f86c8', '#e4cf6a', '#6e4a88', '#3f8f88', '#b8483e'], '#2b2f4a', true);

function sprigs(g: G, w: number, h: number, R: () => number) {
  const pal = ['#7cb860', '#a8d27a', '#58a06a', '#c4e0a0'];
  for (let i = 0; i < 6; i++) {
    const up = 0.5 + ((i * 3) % 5) * 0.1, [fx, fy] = vine(g, 22 + i * 43 + (R() - 0.5) * 10, h + 6, h * up, 8 + R() * 8, pal, R);
    flower(g, fx, fy, 13 + R() * 5, 8, i % 2 ? '#c8c0e0' : '#b05a98', i % 2 ? '#ffffff' : '#f0a0cc', R() * 3, R);
  }
}
function emblem(g: G, x: number, y: number, r: number) {
  g.save(); g.translate(x, y); g.fillStyle = '#f3e6c8';
  g.fillRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.8);
  g.beginPath(); g.moveTo(-r * 0.4, -r * 0.3); g.lineTo(0, -r); g.lineTo(r * 0.4, -r * 0.3); g.fill();
  g.fillRect(-r * 0.8, r * 0.05, r * 0.42, r * 0.45); g.fillRect(r * 0.38, r * 0.05, r * 0.42, r * 0.45);
  g.fillStyle = '#23384a'; g.beginPath(); g.arc(0, 0, r * 0.17, 0, TAU); g.fill();
  g.fillRect(-r * 0.7, r * 0.18, r * 0.1, r * 0.2); g.fillRect(-r * 0.55, r * 0.18, r * 0.1, r * 0.2); g.fillRect(r * 0.45, r * 0.18, r * 0.1, r * 0.2); g.fillRect(r * 0.6, r * 0.18, r * 0.1, r * 0.2);
  g.strokeStyle = '#6cc0d0'; g.lineWidth = r * 0.1; g.lineCap = 'round';
  for (let i = 0; i < 2; i++) { g.beginPath(); for (let t = -1; t <= 1; t += 0.1) g.lineTo(t * r, r * (0.72 + i * 0.24) + Math.sin(t * 6) * r * 0.06); g.stroke(); }
  g.restore();
}
export const banner: Picture = {
  id: 'urbana-banner', w: 256, h: 560, rough: 0.8,
  paint(g, w, h) {
    const R = seeded('banner');
    g.fillStyle = '#23384a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#24563e'; g.fillRect(0, h * 0.6, w, h * 0.4);
    g.save(); g.beginPath(); g.rect(0, h * 0.6, w, h * 0.4); g.clip(); g.translate(0, h * 0.6); sprigs(g, w, h * 0.4, R); g.restore();
    g.fillStyle = '#6cc0d0'; g.fillRect(0, h * 0.6 - 8, w, 8); g.fillRect(0, 18, w, 6);
    emblem(g, w / 2, 120, 78);
    g.fillStyle = '#f3e6c8'; g.textAlign = 'center';
    g.font = '600 25px Georgia, serif'; g.fillText('DOWNTOWN', w / 2, 262, w - 30);
    g.font = '700 52px Georgia, serif'; g.fillText('URBANA', w / 2, 312, w - 24);
  },
};
