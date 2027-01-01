import { makeRng } from '../../../core/load.ts';

type G = CanvasRenderingContext2D;
const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const dot = (g: G, c: string, x: number, y: number, rx: number, ry = rx) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
const line = (g: G, c: string, lw: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const say = (g: G, t: string, x: number, y: number, size: number, c: string, font = 'Helvetica, Arial, sans-serif') => {
  g.fillStyle = c; g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y);
};
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export const PAINTS = {
  keys: [240, 180, (g: G, tone: number) => {
    fill(g, '#b89a70', 0, 0, 240, 180); fill(g, css(tone), 0, 0, 240, 30); say(g, 'KEYS', 120, 16, 20, '#f4efe2');
    const R = makeRng(3, 'keys'), tags = ['#c8402e', '#2e6aa8', '#e0b030', '#3e8a50', '#f0f0ea'];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) {
      const x = 24 + i * 32, y = 46 + j * 46;
      dot(g, '#3a3a3a', x, y, 3);
      if (R() < 0.2) continue;
      g.strokeStyle = '#8a8a88'; g.lineWidth = 2; g.beginPath(); g.arc(x, y + 7, 6, 0, 7); g.stroke();
      line(g, '#d0b060', 4, x - 3, y + 13, x - 5, y + 32); dot(g, '#d0b060', x - 3, y + 15, 4);
      fill(g, tags[Math.floor(R() * 5)], x + 2, y + 13, 10, 16);
    }
  }],
  brochures: [240, 180, (g: G, tone: number) => {
    fill(g, '#d8d4cc', 0, 0, 240, 180);
    const hues = [css(tone), '#c8643a', '#3a6a9a', '#5a8a4a', '#b8902a', '#7a4a7a'];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
      const x = 12 + i * 56, y = 10 + j * 86, c = hues[(i + j * 3) % 6];
      fill(g, '#f8f6f0', x, y, 48, 74); fill(g, c, x, y, 48, 34); dot(g, 'rgba(255,255,255,0.6)', x + 24, y + 18, 10);
      for (let k = 0; k < 3; k++) fill(g, '#a0a09a', x + 6, y + 42 + k * 8, 36 - k * 6, 3);
      fill(g, 'rgba(60,70,80,0.45)', x - 3, y + 58, 54, 18);
    }
  }],
  xray: [240, 160, (g: G) => {
    fill(g, '#dfe6ea', 0, 0, 240, 160);
    for (let i = 0; i < 2; i++) {
      const x = 10 + i * 114;
      fill(g, '#1c2228', x, 12, 106, 136);
      for (let k = 0; k < 5; k++) {
        const tx = x + 14 + k * 19;
        fill(g, '#c8d0d4', tx - 7, 44, 14, 22); line(g, '#8a949a', 5, tx - 3, 44, tx - 3, 26); line(g, '#8a949a', 5, tx + 3, 44, tx + 4, 28);
        fill(g, '#c8d0d4', tx - 7, 92, 14, 22); line(g, '#8a949a', 5, tx - 3, 114, tx - 3, 132); line(g, '#8a949a', 5, tx + 3, 114, tx + 4, 130);
      }
    }
  }],
  pets: [240, 160, (g: G, tone: number) => {
    fill(g, '#a8845a', 0, 0, 240, 160); fill(g, css(tone), 50, 6, 140, 24); say(g, 'OUR PATIENTS', 120, 19, 15, '#fff');
    const fur = ['#8a5a30', '#2a2624', '#d8b080', '#9a9a98', '#e8e4dc', '#c87a3a'], back = ['#8ab0c8', '#a8c090', '#d8c0a0', '#b8a8c8'];
    for (let i = 0; i < 8; i++) {
      const x = 12 + (i % 4) * 56, y = 38 + Math.floor(i / 4) * 60, c = fur[i % 6];
      fill(g, '#f8f6f0', x, y, 48, 54); fill(g, back[i % 4], x + 4, y + 4, 40, 38);
      dot(g, c, x + 24, y + 26, 11, 10);
      if (i % 2) { dot(g, c, x + 13, y + 24, 4, 9); dot(g, c, x + 35, y + 24, 4, 9); }
      else for (const s of [-1, 1]) { g.fillStyle = c; g.beginPath(); g.moveTo(x + 24 + s * 11, y + 24); g.lineTo(x + 24 + s * 10, y + 11); g.lineTo(x + 24 + s * 3, y + 18); g.fill(); }
      dot(g, '#111', x + 20, y + 25, 1.8); dot(g, '#111', x + 28, y + 25, 1.8); dot(g, '#111', x + 24, y + 30, 2.4);
    }
  }],
  flag: [240, 130, (g: G) => {
    for (let i = 0; i < 13; i++) fill(g, i % 2 ? '#f2efe8' : '#a82a32', -2, i * 10, 244, 10.5);
    fill(g, '#2a3864', -2, -2, 100, 72);
    for (let j = 0; j < 9; j++) for (let i = 0; i < (j % 2 ? 5 : 6); i++) dot(g, '#f4f2ec', 9 + i * 16 + (j % 2) * 8, 7 + j * 7, 1.8);
  }],
  diploma: [240, 170, (g: G, tone: number) => {
    fill(g, '#e6dfcf', -2, -2, 244, 174); fill(g, '#f8f3e4', 16, 14, 208, 142);
    g.strokeStyle = '#b09050'; g.lineWidth = 2.5; g.strokeRect(24, 22, 192, 126);
    say(g, 'Certificate', 120, 54, 26, css(tone), 'Georgia, serif');
    for (let i = 0; i < 3; i++) fill(g, '#a8a090', 60 + i * 10, 78 + i * 12, 120 - i * 20, 3);
    dot(g, '#c09a40', 176, 124, 12); line(g, '#3a3a50', 1.8, 52, 126, 64, 118, 72, 128, 84, 119, 92, 127, 110, 123);
  }],
  bike: [300, 200, (g: G, tone: number) => {
    fill(g, '#f2eee4', -2, -2, 304, 204); fill(g, css(tone), -2, -2, 304, 34); say(g, 'BIKE SERVICE', 150, 17, 20, '#fff');
    const ink = '#2a2c30', red = '#c8402e';
    for (const x of [48, 132]) {
      g.strokeStyle = ink; g.lineWidth = 6; g.beginPath(); g.arc(x, 130, 32, 0, 7); g.stroke();
      for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 6; line(g, '#9a9c9e', 1.2, x - Math.cos(a) * 29, 130 - Math.sin(a) * 29, x + Math.cos(a) * 29, 130 + Math.sin(a) * 29); }
      dot(g, ink, x, 130, 4);
    }
    line(g, red, 6, 48, 130, 84, 132, 72, 88, 48, 130); line(g, red, 6, 72, 90, 118, 86, 84, 132); line(g, red, 6, 116, 78, 132, 130);
    line(g, ink, 4, 72, 88, 69, 76); line(g, ink, 7, 60, 75, 78, 75); line(g, ink, 4, 116, 78, 114, 68, 128, 68, 132, 78);
    dot(g, ink, 84, 132, 8); dot(g, '#b0b0b0', 84, 132, 4);
    ['Tune-up', 'Flat fix', 'Brakes', 'Gears', 'Overhaul'].forEach((t, i) => {
      const y = 60 + i * 27;
      g.fillStyle = ink; g.font = 'bold 15px Helvetica, Arial, sans-serif'; g.textAlign = 'left'; g.fillText(t, 180, y);
      g.fillStyle = css(tone); g.textAlign = 'right'; g.fillText(['$80', '$15', '$20', '$25', '$200'][i], 290, y);
      fill(g, '#d4d0c6', 180, y + 12, 110, 1.5);
    });
  }],
  pasture: [300, 200, (g: G) => {
    fill(g, '#a8c8dc', -2, -2, 304, 110); dot(g, '#eef2f2', 70, 34, 36, 10); dot(g, '#eef2f2', 96, 28, 22, 10); dot(g, '#eef2f2', 230, 44, 30, 8);
    dot(g, '#7a9a5a', 80, 112, 160, 26); dot(g, '#86a462', 250, 112, 140, 22); fill(g, '#7c9c52', -2, 108, 304, 96);
    fill(g, '#b8b8b0', 232, 52, 22, 62); dot(g, '#8a8e90', 243, 52, 11, 10);
    g.fillStyle = '#9a3a2c'; g.beginPath(); g.moveTo(170, 114); g.lineTo(170, 78); g.lineTo(198, 58); g.lineTo(226, 78); g.lineTo(226, 114); g.fill();
    line(g, '#5a4a44', 5, 167, 80, 198, 57, 229, 80); fill(g, '#efe8dc', 188, 90, 20, 24); line(g, '#9a3a2c', 2, 189, 91, 207, 113); line(g, '#9a3a2c', 2, 207, 91, 189, 113);
    for (let x = 6; x < 300; x += 32) fill(g, '#8a6a48', x, 116, 4, 20);
    fill(g, '#a08058', -2, 120, 304, 3); fill(g, '#a08058', -2, 128, 304, 3);
    const cow = (x: number, y: number, s: number, c: string, spot: string) => {
      for (const l of [-20, -12, 12, 20]) fill(g, c, x + l * s - 3 * s, y, 6 * s, 24 * s);
      dot(g, c, x, y, 28 * s, 15 * s); dot(g, spot, x - 10 * s, y - 3 * s, 9 * s, 8 * s); dot(g, spot, x + 12 * s, y + 4 * s, 7 * s, 6 * s);
      dot(g, c, x + 32 * s, y - 6 * s, 11 * s, 9 * s); dot(g, '#d8a8a0', x + 40 * s, y - 2 * s, 6 * s, 5 * s); dot(g, c, x + 26 * s, y - 14 * s, 6 * s, 3 * s);
    };
    cow(70, 158, 1, '#f0ece4', '#26262a'); cow(200, 150, 0.75, '#7a4a2c', '#e8dcc8');
  }],
  breaker: [240, 180, (g: G, tone: number) => {
    fill(g, '#c8ccd0', -2, -2, 244, 184); fill(g, css(tone), -2, -2, 244, 30); say(g, 'PANEL SCHEDULE', 120, 15, 17, '#fff');
    fill(g, '#3a3e44', 84, 40, 72, 130); fill(g, '#c8402e', 108, 44, 24, 14);
    for (let j = 0; j < 7; j++) for (const s of [0, 1]) {
      const y = 64 + j * 15;
      fill(g, '#1a1c20', s ? 122 : 90, y, 28, 11); fill(g, (j + s) % 4 ? '#e0e0dc' : '#e0a020', s ? 128 : 106, y + 3, 6, 5);
      fill(g, '#f6f4ee', s ? 166 : 12, y - 1, 62, 12); fill(g, '#7a7e84', s ? 172 : 18, y + 4, 30 + ((j * 7 + s * 5) % 18), 3);
    }
  }],
  wash: [240, 180, (g: G, tone: number) => {
    fill(g, '#eef4f8', -2, -2, 244, 184); fill(g, css(tone), -2, -2, 244, 36); say(g, 'WASH MENU', 120, 18, 22, '#fff');
    ['BASIC', 'PLUS', 'ULTIMATE'].forEach((t, i) => {
      const x = 12 + i * 74, c = ['#3a7ab0', '#2e8a6a', '#c8862a'][i];
      fill(g, '#fff', x, 48, 68, 120); fill(g, c, x, 48, 68, 24); say(g, t, x + 34, 61, 11, '#fff'); say(g, ['$10', '$16', '$24'][i], x + 34, 94, 24, c);
      for (let k = 0; k < 3 + i; k++) fill(g, '#a8b4bc', x + 12, 118 + k * 9, 44, 4);
    });
  }],
  files: [128, 96, (g: G, tone: number) => {
    fill(g, '#e8e4da', -2, -2, 132, 100); fill(g, css(tone), -2, -2, 132, 26); fill(g, css(tone), -2, 84, 132, 6);
    fill(g, '#3a3a3a', 48, 36, 32, 9); fill(g, '#ffffff', 30, 54, 68, 24);
    for (let i = 0; i < 3; i++) fill(g, '#8a8a88', 36, 59 + i * 6, 50 - i * 10, 2);
  }],
} satisfies Record<string, [number, number, (g: G, tone: number) => void]>;
export type Paint = keyof typeof PAINTS;
