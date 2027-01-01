import type { Stage } from '../looks/stage.ts';
import type { UV } from '../mesher.ts';

export const SHOWS = { game: 0, workout: 1, welcome: 2, notices: 3, agenda: 4, crayons: 5, hymns: 6, film: 7 } as const;
export type Show = keyof typeof SHOWS;

type G = CanvasRenderingContext2D;
const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const say = (g: G, s: string, x: number, y: number, size: number, c: string, font = 'Arial, sans-serif', max = 400) => { g.fillStyle = c; g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, max); };
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

function paint(g: G, w: number, h: number, what: number) {
  const all = (c: string) => fill(g, c, -2, -2, w + 4, h + 4);
  switch (what) {
    case SHOWS.game: {
      fill(g, '#3a3e4a', -2, -2, w + 4, h * 0.3);
      for (let i = 0; i < 160; i++) fill(g, ['#c8a080', '#e07a40', '#5070a0', '#d8d8d0'][i % 4], (i * 37) % w, (i * 13) % (h * 0.26), 4, 4);
      for (let i = 0; i < 8; i++) fill(g, i % 2 ? '#3c8a40' : '#448f46', i * (w / 8) - 1, h * 0.28, w / 8 + 2, h);
      for (let i = 1; i < 8; i++) { g.strokeStyle = '#e8f0e8'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2 + (i - 4) * 34, h * 0.28); g.lineTo(w / 2 + (i - 4) * 52, h); g.stroke(); }
      for (let i = 0; i < 12; i++) { const x = w * (i < 6 ? 0.42 : 0.56) + ((i * 17) % 20) - 10, y = h * (0.4 + (i % 6) * 0.075); fill(g, i < 6 ? '#f07a30' : '#f4f4f4', x, y, 9, 14); disc(g, i < 6 ? '#1c2c50' : '#a02020', x + 4, y - 3, 5); }
      fill(g, '#10141c', w * 0.2, h * 0.86, w * 0.6, h * 0.1); say(g, 'HOME 21   GUEST 17', w / 2, h * 0.915, 14, '#fff');
      break;
    }
    case SHOWS.workout: {
      all('#14181e');
      say(g, 'INTERVAL', w * 0.3, h * 0.16, 20, '#f08a40'); say(g, '0:45', w * 0.3, h * 0.45, 64, '#fff'); say(g, 'ROUND 3 / 8', w * 0.3, h * 0.72, 18, '#a8b0b8');
      for (let i = 0; i < 5; i++) { fill(g, ['#e04a3a', '#f08a40', '#e8c040', '#60b060', '#4a90c8'][i], w * 0.62, h * (0.14 + i * 0.15), w * (0.32 - i * 0.04), h * 0.1); }
      fill(g, '#f08a40', 0, h * 0.94, w * 0.6, h * 0.06);
      break;
    }
    case SHOWS.welcome: case SHOWS.hymns: {
      const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, what === SHOWS.hymns ? '#3a2c48' : '#24404a'); q.addColorStop(1, what === SHOWS.hymns ? '#8a5a50' : '#6a8a78');
      g.fillStyle = q; g.fillRect(-2, -2, w + 4, h + 4);
      say(g, 'Welcome', w / 2, h * 0.42, 52, '#fbf4e4', 'Georgia, serif');
      fill(g, '#e8c890', w * 0.35, h * 0.6, w * 0.3, 3);
      say(g, what === SHOWS.hymns ? 'Fellowship after worship' : 'We are glad you are here', w / 2, h * 0.74, 20, '#f0e8d8', 'Georgia, serif', w * 0.8);
      break;
    }
    case SHOWS.film: {
      const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#2c4a6a'); q.addColorStop(0.7, '#e8b888'); g.fillStyle = q; g.fillRect(-2, -2, w + 4, h + 4);
      disc(g, '#fff0d0', w * 0.65, h * 0.55, h * 0.1);
      for (let k = 0; k < 2; k++) { g.fillStyle = k ? '#1e2430' : '#5a6478'; g.beginPath(); g.moveTo(-2, h); for (let x = 0; x <= w + 16; x += 16) g.lineTo(x, h * (0.65 + k * 0.12) + Math.sin(x * 0.03 + k * 2) * 12); g.lineTo(w, h); g.fill(); }
      break;
    }
    case SHOWS.notices: case SHOWS.agenda: {
      all('#f4f4f0');
      const hand = '"Comic Sans MS", "Segoe Print", cursive';
      say(g, what === SHOWS.notices ? 'This Week' : 'Today', w * 0.25, h * 0.14, 24, '#b03030', hand);
      (what === SHOWS.notices ? ['Mon  Craft club', 'Wed  Potluck', 'Fri  Game night', 'Sat  Book swap'] : ['Welcome', 'Updates', 'Questions', 'Next steps']).forEach((s, i) => say(g, s, w * 0.25, h * (0.34 + i * 0.16), 17, '#28408a', hand, w * 0.42));
      g.strokeStyle = '#2a7a4a'; g.lineWidth = 3;
      for (let i = 0; i < 3; i++) { g.strokeRect(w * (0.55 + (i % 2) * 0.22), h * (0.15 + i * 0.25), w * 0.16, h * 0.16); if (i < 2) { g.beginPath(); g.moveTo(w * (0.63 + (i % 2) * 0.22), h * (0.31 + i * 0.25)); g.lineTo(w * (0.63 + ((i + 1) % 2) * 0.22), h * (0.4 + i * 0.25)); g.stroke(); } }
      for (let i = 0; i < 4; i++) fill(g, ['#f4d860', '#f0a0b0', '#a0d0f0', '#f4d860'][i], w * (0.86 + (i % 2) * 0.05), h * (0.1 + i * 0.2), 18, 18);
      break;
    }
    case SHOWS.crayons: {
      all('#b08a60');
      for (let i = 0; i < 8; i++) {
        const x = 10 + (i % 4) * (w / 4), y = 10 + Math.floor(i / 4) * (h / 2) + (i % 2) * 6, a = w / 4 - 18, b = h / 2 - 26;
        fill(g, i % 3 ? '#fbfaf4' : '#f8ecd0', x, y, a, b);
        disc(g, '#f0c030', x + a * 0.8, y + b * 0.22, 9);
        fill(g, '#58a048', x + 3, y + b * 0.8, a - 6, b * 0.16);
        if (i % 3 === 0) { fill(g, '#d85a48', x + a * 0.2, y + b * 0.45, a * 0.4, b * 0.36); g.fillStyle = '#6a4a8a'; g.beginPath(); g.moveTo(x + a * 0.15, y + b * 0.46); g.lineTo(x + a * 0.4, y + b * 0.2); g.lineTo(x + a * 0.65, y + b * 0.46); g.fill(); }
        else if (i % 3 === 1) ['#e04a3a', '#f0a030', '#50a0d0'].forEach((c, k) => { g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.arc(x + a / 2, y + b * 0.8, a * 0.4 - k * 6, Math.PI, 0); g.stroke(); });
        else for (let k = 0; k < 3; k++) { fill(g, '#3a8a3a', x + a * (0.25 + k * 0.25), y + b * 0.5, 3, b * 0.3); disc(g, ['#e060a0', '#9060d0', '#f08030'][k], x + a * (0.25 + k * 0.25), y + b * 0.5, 8); }
      }
      break;
    }
  }
}

export function drawSign(S: Stage, w: number, h: number, d: number, what: number) {
  const { M } = S, board = what === SHOWS.notices || what === SHOWS.agenda || what === SHOWS.crayons, e = board ? 0.04 : 0.025;
  M.box(what === SHOWS.crayons ? 'wood' : board ? 'metal' : 'paint', what === SHOWS.crayons ? 0x6a4428 : board ? 0xa8acb0 : 0x18181a, 0, 0, 0, w, h, d);
  const uv: UV | undefined = S.atlas?.add(`leisure-tpl|show${what}`, 320, 180, (g, a, b) => paint(g, a, b, what));
  M.quad('sign', 0xffffff, [w / 2 - e, e, -d / 2 - 0.004], [-(w - e * 2), 0, 0], [0, h - e * 2, 0], uv);
  if (board && what !== SHOWS.crayons) M.box('metal', 0xa8acb0, 0, -0.02, -d / 2 - 0.03, w * 0.8, 0.02, 0.07);
}
