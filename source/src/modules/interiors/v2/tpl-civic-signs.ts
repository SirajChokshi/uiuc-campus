type G = CanvasRenderingContext2D;
export type Sign = 'postage' | 'stamps' | 'routes' | 'serving' | 'directory' | 'watch' | 'map' | 'smoke' | 'seal' | 'flag' | 'flag2' | 'mirror' | 'cell' | 'cams' | 'roster' | 'cases' | 'stretch' | 'cover' | 'plan' | 'loans' | 'taxes';

export const SIGNS: Record<Sign, [number, number]> = {
  postage: [280, 210], stamps: [180, 240], routes: [280, 190], serving: [240, 170], directory: [180, 240], watch: [180, 240], map: [280, 200], smoke: [180, 240],
  seal: [220, 220], flag: [100, 200], flag2: [100, 200], mirror: [270, 150], cell: [180, 120], cams: [280, 180], roster: [270, 200], cases: [280, 190],
  stretch: [280, 200], cover: [180, 240], plan: [180, 240], loans: [180, 240], taxes: [180, 240],
};

function text(g: G, s: string, x: number, y: number, size: number, c: string, bold = true) {
  g.fillStyle = c; g.font = `${bold ? 'bold ' : ''}${size}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
}
const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
function head(g: G, w: number, h: number, title: string, c: string, bg = '#f7f5ef') { fill(g, bg, -2, -2, w + 4, h + 4); fill(g, c, -2, -2, w + 4, 38); text(g, title, w / 2, 19, 18, '#fff'); }
function list(g: G, w: number, rows: [string, string][], c: string, step = 32) {
  rows.forEach(([a, b], i) => {
    const y = 58 + i * step;
    g.textBaseline = 'middle'; g.font = '16px sans-serif'; g.fillStyle = '#333'; g.textAlign = 'left'; g.fillText(a, 14, y);
    g.font = 'bold 16px sans-serif'; g.fillStyle = c; g.textAlign = 'right'; g.fillText(b, w - 14, y);
    fill(g, '#d8d8d4', 10, y + step / 2, w - 20, 1);
  });
}
function star(g: G, x: number, y: number, r: number, c: string) {
  g.fillStyle = c; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); }
  g.fill();
}

export function drawSign(g: G, w: number, h: number, k: Sign) {
  switch (k) {
    case 'postage':
      head(g, w, h, 'POSTAGE', '#33477a');
      list(g, w, [['Letter', '$0.78'], ['Postcard', '$0.61'], ['Large envelope', '$1.63'], ['Priority flat rate', '$11.95'], ['Passport photo', '$15.00']], '#b03a3a', 32);
      break;
    case 'stamps':
      fill(g, '#33477a', -2, -2, w + 4, h + 4);
      fill(g, '#f4f0e6', 30, 24, 120, 140); fill(g, '#c8643c', 40, 34, 100, 120);
      disc(g, '#f2c860', 90, 84, 26); fill(g, '#5a7a4a', 40, 118, 100, 36);
      text(g, '78¢', 118, 50, 16, '#fff'); text(g, 'NEW STAMPS', w / 2, 190, 20, '#fff'); text(g, 'Available today', w / 2, 216, 15, '#dfe4f0', false);
      break;
    case 'routes':
      head(g, w, h, 'DISPATCH TIMES', '#33477a');
      list(g, w, [['Route 12', '8:15'], ['Route 14', '8:30'], ['Express', '10:00'], ['Outgoing truck', '17:30']], '#33477a', 34);
      break;
    case 'serving':
      fill(g, '#141414', -2, -2, w + 4, h + 4);
      text(g, 'NOW SERVING', w / 2, 32, 22, '#e8e8e8'); text(g, 'A 042', w / 2, 90, 60, '#f0a030'); text(g, 'Window 2', w / 2, 144, 20, '#e8e8e8', false);
      break;
    case 'directory':
      fill(g, '#24364a', -2, -2, w + 4, h + 4);
      text(g, 'DIRECTORY', w / 2, 26, 20, '#e0c070'); fill(g, '#e0c070', 20, 44, w - 40, 2);
      ['Clerk', 'Permits', 'Finance', 'Planning', 'Council'].forEach((s, i) => { text(g, `${101 + i * 50}   ${s}`, w / 2, 70 + i * 34, 17, '#f4f0e6', false); });
      break;
    case 'watch':
      head(g, w, h, 'NEIGHBORHOOD', '#2c3e5c');
      disc(g, '#2c3e5c', 90, 110, 52); star(g, 90, 112, 40, '#d8b450');
      text(g, 'WATCH', w / 2, 188, 26, '#2c3e5c'); text(g, 'Report suspicious activity', w / 2, 218, 13, '#444', false);
      break;
    case 'smoke':
      head(g, w, h, 'FIRE SAFETY', '#8a2e28');
      disc(g, '#d8d8d4', 90, 108, 50); disc(g, '#f4f4f0', 90, 108, 36); disc(g, '#c03030', 90, 108, 9);
      text(g, 'Test your', w / 2, 186, 20, '#333'); text(g, 'smoke alarms', w / 2, 212, 20, '#8a2e28');
      break;
    case 'map':
      fill(g, '#e6e2d2', -2, -2, w + 4, h + 4);
      fill(g, '#b8d0a0', 30, 110, 60, 50); fill(g, '#b8d0a0', 190, 20, 60, 40); fill(g, '#d8c8b0', 120, 70, 60, 60);
      g.strokeStyle = '#8ab0d0'; g.lineWidth = 10; g.beginPath(); g.moveTo(0, 60); g.bezierCurveTo(90, 20, 160, 200, 280, 150); g.stroke();
      for (let x = 20; x < w; x += 34) fill(g, '#fff', x, 0, 3, h);
      for (let y = 16; y < h; y += 30) fill(g, '#fff', 0, y, w, 3);
      fill(g, '#e8b850', 0, 104, w, 6); fill(g, '#e8b850', 154, 0, 6, h);
      for (const [x, y] of [[70, 50], [140, 120], [210, 90], [110, 170]]) disc(g, '#c03030', x, y, 6);
      break;
    case 'seal':
      fill(g, '#5a3c28', -2, -2, w + 4, h + 4);
      disc(g, '#c8a450', 110, 110, 104); disc(g, '#24364a', 110, 110, 92); disc(g, '#c8a450', 110, 110, 64); disc(g, '#e8dcc0', 110, 110, 58);
      fill(g, '#6a8a5a', 62, 128, 96, 14); disc(g, '#d89040', 110, 96, 20);
      for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; star(g, 110 + Math.cos(a) * 78, 110 + Math.sin(a) * 78, 8, '#e0c070'); }
      break;
    case 'flag':
      for (let i = 0; i < 13; i++) fill(g, i % 2 ? '#f4f4f0' : '#b02a34', (i * w) / 13 - 1, -2, w / 13 + 2, h + 4);
      fill(g, '#2c3a6a', 46, -2, 60, 84);
      for (let i = 0; i < 20; i++) disc(g, '#fff', 54 + (i % 4) * 12, 10 + Math.floor(i / 4) * 15, 2.5);
      break;
    case 'flag2':
      fill(g, '#f4f4f0', -2, -2, w + 4, h + 4);
      disc(g, '#8a6a40', 50, 100, 26); disc(g, '#c8a450', 50, 100, 14); fill(g, '#2c3a6a', 22, 140, 56, 8);
      break;
    case 'mirror': {
      const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#3a4248'); l.addColorStop(0.45, '#6a747c'); l.addColorStop(0.55, '#4a545c'); l.addColorStop(1, '#2a3036');
      g.fillStyle = l; g.fillRect(-2, -2, w + 4, h + 4);
      fill(g, 'rgba(255,255,255,0.25)', 40, 14, 70, 8); fill(g, 'rgba(255,255,255,0.2)', 160, 14, 70, 8);
      break;
    }
    case 'cell':
      fill(g, '#24364a', -2, -2, w + 4, h + 4); text(g, 'HOLDING', w / 2, 40, 30, '#fff'); text(g, 'Authorized staff only', w / 2, 86, 16, '#dfe4f0', false);
      break;
    case 'cams':
      fill(g, '#0c0e10', -2, -2, w + 4, h + 4);
      for (let i = 0; i < 6; i++) {
        const x = 6 + (i % 3) * 91, y = 6 + Math.floor(i / 3) * 87;
        fill(g, ['#5a6a74', '#6a7064', '#4e5a66'][i % 3], x, y, 86, 81);
        fill(g, '#3a3e42', x, y + 46, 86, 35); fill(g, '#8a8478', x + 8 + (i % 2) * 40, y + 18, 30, 30); fill(g, '#c8c8c0', x + 30, y + 60, 22, 3);
        disc(g, '#e03030', x + 8, y + 8, 3);
      }
      break;
    case 'roster':
      head(g, w, h, 'ASSIGNMENTS', '#2c3e5c', '#fbfbf8');
      list(g, w, [['Reyes', 'District 1'], ['Brooks', 'District 2'], ['Nguyen', 'District 3'], ['Walsh', 'Traffic']], '#2c3e5c', 38);
      break;
    case 'cases':
      fill(g, '#b08a5c', -2, -2, w + 4, h + 4);
      g.strokeStyle = '#b02020'; g.lineWidth = 2; g.beginPath(); g.moveTo(50, 50); g.lineTo(140, 100); g.lineTo(230, 50); g.moveTo(140, 100); g.lineTo(80, 150); g.lineTo(210, 150); g.stroke();
      for (const [x, y] of [[50, 50], [140, 100], [230, 50], [80, 150], [210, 150]]) { fill(g, '#f6f4ee', x - 22, y - 26, 44, 52); fill(g, '#8a98a4', x - 16, y - 20, 32, 26); fill(g, '#999', x - 16, y + 12, 32, 3); disc(g, '#c02020', x, y - 24, 4); }
      break;
    case 'stretch':
      head(g, w, h, 'DAILY EXERCISES', '#3f5f86');
      g.lineCap = 'round'; g.lineWidth = 7;
      for (let i = 0; i < 6; i++) {
        const x = 50 + (i % 3) * 90, y = 78 + Math.floor(i / 3) * 78;
        fill(g, '#e2eaf2', x - 40, y - 36, 80, 72);
        disc(g, '#3f5f86', x, y - 22, 7);
        g.strokeStyle = '#3f5f86'; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x, y + 6);
        const a = [[-18, -26], [-20, -8], [-16, 4]][i % 3];
        g.moveTo(x + a[0], y + a[1]); g.lineTo(x, y - 10); g.lineTo(x - a[0], y + (i > 2 ? 4 : a[1]));
        g.moveTo(x - 12 - (i % 2) * 8, y + 28); g.lineTo(x, y + 6); g.lineTo(x + 10, y + (i % 2 ? 14 : 28)); g.stroke();
      }
      break;
    case 'cover':
      head(g, w, h, 'PROTECT WHAT', '#8e3b34');
      text(g, 'MATTERS', w / 2, 58, 24, '#8e3b34');
      g.fillStyle = '#8e3b34'; g.beginPath(); g.moveTo(90, 80); g.lineTo(140, 122); g.lineTo(40, 122); g.fill();
      fill(g, '#d8c4a8', 52, 122, 76, 56); fill(g, '#8e3b34', 80, 142, 20, 36);
      text(g, 'Home · Auto · Life', w / 2, 208, 17, '#444', false);
      break;
    case 'plan':
      head(g, w, h, 'PLAN AHEAD', '#3e5c4c');
      for (let i = 0; i < 5; i++) fill(g, i === 4 ? '#c8a040' : '#3e5c4c', 28 + i * 26, 160 - i * 20, 20, 24 + i * 20);
      text(g, 'Retirement planning', w / 2, 212, 16, '#444', false);
      break;
    case 'loans':
      head(g, w, h, 'PERSONAL LOANS', '#3a5274');
      disc(g, '#3a5274', 90, 112, 54); text(g, '$', 90, 114, 70, '#fff');
      text(g, 'Apply today', w / 2, 200, 20, '#3a5274');
      break;
    case 'taxes':
      head(g, w, h, 'TAX SEASON', '#5a4a3c');
      fill(g, '#fff', 44, 56, 92, 120); fill(g, '#5a4a3c', 54, 68, 72, 10);
      for (let i = 0; i < 6; i++) fill(g, '#aaa', 54, 92 + i * 13, i % 2 ? 50 : 72, 5);
      text(g, 'Book your appointment', w / 2, 206, 14, '#444', false);
      break;
    default: { const never: never = k; return never; }
  }
}
