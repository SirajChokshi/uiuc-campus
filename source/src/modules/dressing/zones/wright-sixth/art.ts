import { seeded, type Picture } from '../../kit.ts';

const sans = (px: number, w = 700) => `${w} ${px}px "Helvetica Neue", Arial, sans-serif`;

export const waymap: Picture = {
  id: 'wright-sixth/waymap', w: 512, h: 768, glow: 0.35, rough: 0.35,
  paint(g, w, h) {
    g.fillStyle = '#18263f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e0541c'; g.fillRect(0, 0, w, 14);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillStyle = '#f4efe6'; g.font = sans(50, 800); g.fillText('CAMPUSTOWN', 28, 78);
    g.fillStyle = '#f08a4b'; g.font = sans(22, 600); g.fillText('University District  ·  Champaign', 30, 110);

    const X = 28, Y = 132, MW = w - 56, MH = 380;
    g.fillStyle = '#d9d2c3'; g.fillRect(X, Y, MW, MH);
    g.save(); g.beginPath(); g.rect(X, Y, MW, MH); g.clip();
    g.fillStyle = '#a9bf8e'; g.fillRect(X + 300, Y, 200, MH); g.fillRect(X + 175, Y + 240, 125, 150); g.fillRect(X + 175, Y, 125, 60);
    g.strokeStyle = '#7fa8c0'; g.lineWidth = 7; g.beginPath(); g.moveTo(X, Y + 112); g.bezierCurveTo(X + 150, Y + 90, X + 260, Y + 95, X + MW, Y + 70); g.stroke();
    const R = seeded('waymap');
    const cols = [40, 175, 300], rows = [50, 150, 245, 330];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
      const x0 = (i ? cols[i - 1] : -40) + 14, x1 = (i < 3 ? cols[i] : MW + 40) - 14, y0 = (j ? rows[j - 1] : -30) + 14, y1 = (j < 4 ? rows[j] : MH + 30) - 14;
      for (let n = 0; n < 6; n++) { g.fillStyle = i >= 2 ? '#c9a58c' : '#b9b1a3'; g.fillRect(X + x0 + R() * (x1 - x0 - 34), Y + y0 + R() * (y1 - y0 - 24), 22 + R() * 22, 16 + R() * 14); }
    }
    g.strokeStyle = '#fbf9f4'; g.lineWidth = 15;
    for (const c of cols) { g.beginPath(); g.moveTo(X + c, Y); g.lineTo(X + c, Y + MH); g.stroke(); }
    for (const r of rows) { g.beginPath(); g.moveTo(X, Y + r); g.lineTo(X + (r === 150 ? MW : 300), Y + r); g.stroke(); }
    g.strokeStyle = '#d8a070'; g.lineWidth = 9; g.beginPath(); g.moveTo(X + 300, Y + 245); g.lineTo(X + 300, Y + 330); g.stroke();
    g.fillStyle = '#59606b'; g.font = sans(12, 700); g.textAlign = 'center'; g.textBaseline = 'middle';
    ['Healey St', 'Green St', 'John St', 'Daniel St'].forEach((t, i) => g.fillText(t, X + 108, Y + rows[i] + 1));
    ['Fifth St', 'Sixth St', 'Wright St'].forEach((t, i) => { g.save(); g.translate(X + cols[i], Y + 197); g.rotate(-Math.PI / 2); g.fillText(t, 0, 1); g.restore(); });
    g.fillStyle = '#3f5a30'; g.font = sans(17, 700); g.fillText('Main Quad', X + 382, Y + 290); g.fillText('Engineering', X + 382, Y + 40);
    g.fillStyle = '#e0541c'; g.beginPath(); g.arc(X + 175, Y + 245, 11, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#18263f'; g.font = sans(26, 800); g.fillText('N', X + MW - 24, Y + 32); g.beginPath(); g.moveTo(X + MW - 24, Y + 4); g.lineTo(X + MW - 32, Y + 16); g.lineTo(X + MW - 16, Y + 16); g.fill();
    g.restore();

    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const rowsT: [string, string, string][] = [['Main Quad', '4 min', '→'], ['Illini Union', '5 min', '→'], ['Illini Union Bookstore', '3 min', '↘'], ['Green Street shops', '2 min', '↑'], ['Alma Mater', '3 min', '↗']];
    rowsT.forEach(([t, m, a], i) => {
      const y = 560 + i * 42;
      g.fillStyle = '#f08a4b'; g.font = sans(28, 800); g.fillText(a, 32, y);
      g.fillStyle = '#f4efe6'; g.font = sans(26, 600); g.fillText(t, 76, y);
      g.textAlign = 'right'; g.fillStyle = '#aab6c9'; g.font = sans(22, 500); g.fillText(m, w - 30, y); g.textAlign = 'left';
    });
  },
};
