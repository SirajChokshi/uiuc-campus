import { seeded, type Picture } from '../../kit.ts';

type G = CanvasRenderingContext2D;
const SANS = '"Helvetica Neue", Arial, sans-serif';

function text(g: G, t: string, x: number, y: number, size: number, max: number, color: string, font = SANS, weight = '700') {
  g.font = `${weight} ${size}px ${font}`;
  const w = g.measureText(t).width;
  if (w > max) g.font = `${weight} ${Math.floor((size * max) / w)}px ${font}`;
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y);
}

function cloth(g: G, w: number, h: number) {
  for (let i = 0; i < 5; i++) {
    const y = (h * (i + 0.4)) / 5, gr = g.createLinearGradient(0, y, w, y + 60);
    gr.addColorStop(0, 'rgba(0,0,0,0.10)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0.08)');
    g.fillStyle = gr; g.fillRect(0, y, w, h / 5);
  }
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
}

const poly = (g: G, pts: number[][], fill: string) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); };

function blockI(g: G, x: number, y: number, s: number, fill: string, edge: string) {
  const P = [[-0.36, -0.5], [0.36, -0.5], [0.36, -0.28], [0.16, -0.28], [0.16, 0.28], [0.36, 0.28], [0.36, 0.5], [-0.36, 0.5], [-0.36, 0.28], [-0.16, 0.28], [-0.16, -0.28], [-0.36, -0.28]].map(([a, b]) => [x + a * s, y + b * s]);
  poly(g, P, fill); g.lineWidth = s * 0.05; g.strokeStyle = edge; g.stroke();
}

export const campusBanner: Picture = {
  id: 'university:banner-campus', w: 200, h: 480, rough: 0.85,
  paint(g, w, h) {
    g.fillStyle = '#13294b'; g.fillRect(0, 0, w, h);
    poly(g, [[0, h * 0.62], [w, h * 0.5], [w, h], [0, h]], '#e84a27');
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 6;
    for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 40, 0); g.lineTo(i * 40 + 260, 260); g.stroke(); }
    blockI(g, w / 2, 150, 150, '#ff5f05', '#ffffff');
    text(g, 'ILLINOIS', w / 2, 340, 40, 176, '#ffffff', SANS, '800');
    text(g, 'GRAINGER', w / 2, 392, 24, 160, '#13294b', SANS, '800');
    text(g, 'ENGINEERING', w / 2, 422, 24, 160, '#13294b', SANS, '800');
    cloth(g, w, h);
  },
};

export const townBanner: Picture = {
  id: 'university:banner-town', w: 200, h: 480, rough: 0.85,
  paint(g, w, h) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0f5f6e'); gr.addColorStop(1, '#173a5e');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2b53c'; g.beginPath(); g.arc(w / 2, 150, 66, 0, 7); g.fill();
    [['#cf5a36', 20, 120, 50], ['#8c3b52', 62, 150, 46], ['#e88a3a', 100, 105, 40], ['#6d4a8a', 134, 80, 48]].forEach(([c, x, t, bw]) => { g.fillStyle = c as string; g.fillRect(x as number, 250 - (t as number), bw as number, t as number); });
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = ['#7fd0c8', '#3fa7b5', '#ffffff'][i]; g.lineWidth = 12 - i * 3; g.beginPath();
      for (let x = 0; x <= w; x += 8) g.lineTo(x, 270 + i * 26 + Math.sin(x / 28 + i) * 9);
      g.stroke();
    }
    text(g, 'MIDTOWN', w / 2, 385, 40, 180, '#ffffff', SANS, '800');
    text(g, 'CHAMPAIGN', w / 2, 428, 24, 150, '#f2b53c');
    cloth(g, w, h);
  },
};

function cliff(g: G, x: number, base: number, w: number, h: number, t: string[], R: () => number) {
  const px = x + w * (0.35 + R() * 0.3), top = base - h, a = [x, base], b = [x + w, base], p = [px, top];
  const l = [x + w * (0.12 + R() * 0.12), top + h * (0.3 + R() * 0.2)], r = [x + w * (0.75 + R() * 0.15), top + h * (0.25 + R() * 0.25)];
  const m = [px + (R() - 0.5) * w * 0.2, top + h * 0.45], f1 = [x + w * 0.35, base], f2 = [x + w * 0.68, base];
  const knots = [[a, l, f1, 2], [l, m, f1, 0], [l, p, m, 2], [p, r, m, 0], [m, r, f2, 1], [m, f2, f1, 0], [r, b, f2, 1]] as [number[], number[], number[], number][];
  const hull = [a.map((v, i) => v + (i ? 0 : -w * 0.08)), l, p, r, [x + w * 1.08, base], [x, base + 60]];
  poly(g, hull, t[1]);
  for (const [u, v, q, c] of knots) {
    poly(g, [u, v, q], t[c]);
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.2; g.stroke();
    const cx = (u[0] + v[0] + q[0]) / 3, cy = (u[1] + v[1] + q[1]) / 3;
    for (let i = 0; i < 3; i++) {
      g.fillStyle = R() < 0.5 ? 'rgba(255,240,220,0.55)' : 'rgba(20,30,45,0.35)';
      g.beginPath(); g.ellipse(cx + (R() - 0.5) * 14, cy + (R() - 0.5) * 14, 3.2, 2.2, R() * 3, 0, 7); g.fill();
    }
  }
}

const ROCK = [['#4f6f93', '#3a567a', '#7f9bb5'], ['#8a94a0', '#636f80', '#c4c2b8'], ['#d39a56', '#a8683c', '#efc987'], ['#33615f', '#23474c', '#5c9384']];

function flower(g: G, x: number, y: number, r: number) {
  g.fillStyle = '#f2c230';
  for (let p = 0; p < 6; p++) { g.beginPath(); g.ellipse(x + Math.cos(p * 1.05) * r, y + Math.sin(p * 1.05) * r, r * 0.8, r * 0.45, p * 1.05, 0, 7); g.fill(); }
  g.fillStyle = '#7a3f26'; g.beginPath(); g.arc(x, y, r * 0.55, 0, 7); g.fill();
}
function pine(g: G, x: number, y: number, s: number, c: string) {
  for (let j = 0; j < 4; j++) {
    const ty = y - s * (1 - j * 0.2), by = ty + s * 0.42, hw = s * (0.14 + j * 0.05);
    poly(g, [[x, ty], [x + hw, by], [x, by - s * 0.05], [x - hw, by]], c);
    poly(g, [[x, ty], [x + hw, by], [x, by - s * 0.05]], 'rgba(0,0,0,0.18)');
  }
}

export const rockMural = (id: string, len: number, tall: number, windows: [u: number, y0: number, y1: number, w: number][]): Picture => ({
  id: `university:${id}`, w: 1024, h: Math.round((1024 * tall) / len), rough: 0.8, cutout: true,
  paint(g, W, H) {
    const R = seeded(id), f = H / 400, w = W / f, h = 400;
    g.save(); g.scale(f, f);
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#3d8489'); sky.addColorStop(1, '#b9d3bd');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 14; i++) { const x = R() * w, y = 40 + R() * 120; g.beginPath(); g.ellipse(x, y, 90 + R() * 90, 12, 0, 0, 7); g.fill(); }
    g.fillStyle = '#f2a27e'; g.beginPath(); g.arc(w * 0.62, 150, 120, 0, 7); g.fill();
    ROCK.forEach((t, layer) => { for (let x = -80; x < w; x += 150 + R() * 160 + layer * 40) cliff(g, x, h - 20 + layer * 15, 260 - layer * 30, 330 - layer * 60 - R() * 90, t, R); });
    for (let i = 0; i < w / 28; i++) pine(g, R() * w, h + 5, 60 + R() * 90, R() < 0.5 ? '#1d4f4c' : '#2f7462');
    g.strokeStyle = '#e9e2cf'; g.lineWidth = 4; g.setLineDash([14, 9]); g.beginPath();
    for (let x = 0; x <= w; x += 40) g.lineTo(x, 190 + Math.sin(x / 260) * 80 + Math.sin(x / 90) * 15);
    g.stroke(); g.setLineDash([]);
    for (let i = 0; i < w / 30; i++) flower(g, R() * w, h - 10 - R() * 55, 7 + R() * 7);
    g.restore();
    const m = W / len;
    for (const [u, y0, y1, ww] of windows) g.clearRect((u - ww / 2) * m, H - y1 * m, ww * m, (y1 - y0) * m);
  },
});

export const crestMural: Picture = {
  id: 'university:mural-crest', w: 1024, h: 400, rough: 0.8, cutout: true,
  paint(g, w, h) {
    const R = seeded('crest');
    g.fillStyle = '#f2a27e'; g.beginPath(); g.arc(w * 0.3, 150, 140, 0, 7); g.fill();
    g.fillStyle = '#f7c3a2'; g.beginPath(); g.arc(w * 0.3, 150, 100, 0, 7); g.fill();
    [[60, 380, 330, 0], [300, 360, 270, 1], [520, 330, 210, 0], [720, 280, 150, 2], [180, 300, 220, 2], [420, 260, 150, 3]].forEach(([x, cw, ch, t]) => cliff(g, x, h + 10, cw, ch, ROCK[t], R));
    for (let i = 0; i < 16; i++) pine(g, 80 + R() * 880, h + 8, 70 + R() * 70, i % 2 ? '#1d4f4c' : '#2f7462');
  },
};
