import { makeRng } from '../../../core/load.ts';

type G = CanvasRenderingContext2D;
const SERIF = 'Georgia, "Times New Roman", serif', SANS = 'Helvetica, Arial, sans-serif';
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive, sans-serif';
const CRAYON = ['#d0503c', '#e8a030', '#4a9a5a', '#3a78c0', '#9a5ab0', '#e87aa0'];

export const ART = {
  verse: [360, 240], banner: [120, 280], notices: [360, 240], hymns: [180, 240], dawn: [360, 240],
  star: [240, 280], pattern: [360, 240], welcome: [360, 240],
  drawings: [360, 240],
  chart: [360, 240], badge: [240, 280],
} satisfies Record<string, [number, number]>;
export type Art = keyof typeof ART;

const VERSES: [string, string, string][] = [
  ['Be still, and know', 'that I am God', 'Psalm 46:10'],
  ['Love one another', 'as I have loved you', 'John 13:34'],
  ['The Lord is my shepherd;', 'I shall not want', 'Psalm 23:1'],
  ['Let your light', 'so shine before others', 'Matthew 5:16'],
];
const CLOTH = ['#7a2630', '#2c4a3a', '#4e3266', '#26406a'];

function pen(g: G, w: number, h: number) {
  g.lineCap = 'round'; g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  const P = {
    fill(c: string | CanvasGradient, x = -2, y = -2, a = w + 4, b = h + 4) { g.fillStyle = c; g.fillRect(x, y, a, b); },
    say(t: string, x: number, y: number, size: number, c: string, max = w - 30, font = SERIF, weight = 'bold', align: CanvasTextAlign = 'center') {
      g.font = `${weight} ${size}px ${font}`;
      const m = g.measureText(t).width;
      if (m > max) g.font = `${weight} ${Math.floor((size * max) / m)}px ${font}`;
      g.fillStyle = c; g.textAlign = align; g.fillText(t, x, y);
    },
    line(c: string, lw: number, ...p: number[]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); },
    poly(c: string, ...p: number[]) { g.fillStyle = c; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); },
    dot(c: string, x: number, y: number, r: number, ry = r) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2); g.fill(); },
    arc(c: string, lw: number, x: number, y: number, r: number, a = 0, b = Math.PI * 2) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); },
    fade(a: string, b: string, y0 = 0, y1 = h) { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, a); q.addColorStop(1, b); return q; },
    frame(c: string, m: number, lw = 3) { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(m, m, w - 2 * m, h - 2 * m); },
    cross(c: string, x: number, y: number, s: number) { P.fill(c, x - s * 0.07, y - s * 0.5, s * 0.14, s); P.fill(c, x - s * 0.3, y - s * 0.27, s * 0.6, s * 0.14); },
    star(c: string, x: number, y: number, r: number, n = 5, k = 0.45) {
      g.fillStyle = c; g.beginPath();
      for (let i = 0; i < n * 2; i++) { const q = i % 2 ? r * k : r, t = -Math.PI / 2 + (i * Math.PI) / n; g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q); }
      g.fill();
    },
    hill(c: string, y: number, a: number, ph: number) {
      g.fillStyle = c; g.beginPath(); g.moveTo(-2, h + 2);
      for (let x = -2; x <= w + 10; x += 12) g.lineTo(x, y + Math.sin(x / 60 + ph) * a + Math.sin(x / 23 + ph * 2) * a * 0.2);
      g.lineTo(w + 10, h + 2); g.fill();
    },
  };
  return P;
}

function scribble(P: ReturnType<typeof pen>, R: () => number, x: number, y: number, w: number, h: number, k: number) {
  P.fill('#fbf8f0', x, y, w, h);
  const c = CRAYON[k % 6], d = CRAYON[(k + 2) % 6], cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h) / 2;
  P.dot('#f0b830', x + w * 0.8, y + h * 0.22, s * 0.2);
  switch (k % 4) {
    case 0: P.fill(c, cx - s * 0.45, cy, s * 0.8, s * 0.6); P.poly(d, cx - s * 0.6, cy, cx - s * 0.05, cy - s * 0.5, cx + s * 0.5, cy); P.fill('#7a5a3a', cx - s * 0.15, cy + s * 0.25, s * 0.2, s * 0.35); break;
    case 1: P.line('#4a9a5a', 4, cx, y + h - 6, cx, cy); for (let i = 0; i < 6; i++) P.dot(c, cx + Math.cos(i * 1.05) * s * 0.28, cy + Math.sin(i * 1.05) * s * 0.28, s * 0.2); P.dot('#f0b830', cx, cy, s * 0.18); break;
    case 2: for (let i = 0; i < 4; i++) P.arc(CRAYON[i], 5, cx, y + h * 0.8, s * (0.9 - i * 0.17), Math.PI, 0); break;
    default: P.arc(c, 3, cx, cy - s * 0.35, s * 0.22); P.line(c, 3, cx, cy - s * 0.13, cx, cy + s * 0.35); P.line(c, 3, cx - s * 0.35, cy + s * 0.05, cx + s * 0.35, cy + s * 0.05); P.line(c, 3, cx - s * 0.25, cy + s * 0.7, cx, cy + s * 0.35, cx + s * 0.25, cy + s * 0.7);
  }
  P.line('#6aa85a', 4, x + 5, y + h - 6, x + w - 5, y + h - 6 - R() * 4);
}

export function paint(g: G, a: Art, v: number, tag: string) {
  const [w, h] = ART[a], P = pen(g, w, h), R = makeRng(9, `${a}${v}${tag}`), cx = w / 2, gold = '#d8b468';
  switch (a) {
    case 'verse': {
      const [l1, l2, ref] = VERSES[v % VERSES.length], ink = CLOTH[v % 4];
      P.fill('#f1e8d2'); P.frame('#b8944a', 12); P.frame('#b8944a', 19, 1);
      if (tag === 'plain') { P.dot('#c89a40', cx, 62, 16); for (let i = 0; i < 12; i++) { const t = i * 0.5236; P.line('#c89a40', 3, cx + Math.cos(t) * 22, 62 + Math.sin(t) * 22, cx + Math.cos(t) * 32, 62 + Math.sin(t) * 32); } }
      else P.cross(ink, cx, 64, 62);
      P.say(l1, cx, 136, 30, '#3a2a20', w - 60, SERIF, 'italic bold'); P.say(l2, cx, 172, 30, '#3a2a20', w - 60, SERIF, 'italic bold');
      P.say(ref, cx, 206, 18, ink, w - 80, SERIF, '');
      return;
    }
    case 'banner': {
      const bg = CLOTH[v % 4];
      P.fill(bg); P.fill(gold, 10, 0, 4, h); P.fill(gold, w - 14, 0, 4, h); P.fill(gold, 0, h - 26, w, 8); P.fill(gold, 0, 12, w, 5);
      if (tag === 'plain' || v % 3 === 2) {
        P.dot('#f4efe2', cx, 130, 13, 26); P.dot('#f4efe2', cx, 100, 11);
        for (const s of [-1, 1]) P.poly('#f4efe2', cx + s * 8, 118, cx + s * 40, 84, cx + s * 36, 124, cx + s * 10, 146);
        P.poly('#f4efe2', cx - 8, 150, cx + 8, 150, cx + 16, 178, cx - 16, 178);
        P.line(gold, 3, cx - 24, 206, cx + 24, 196);
      } else { P.cross(gold, cx, 135, 140); }
      return;
    }
    case 'hymns':
      P.fill('#4a3020'); P.frame(gold, 8, 2); P.say('HYMNS', cx, 46, 28, gold);
      ['384', '108', '526', '219'].forEach((n, i) => { P.fill('#1e1612', 26, 62 + i * 42, w - 52, 36); P.say(n, cx, 91 + i * 42, 30, '#f4f0e4'); });
      return;
    case 'dawn': {
      P.fill(P.fade('#7a9cc0', '#f2d4a0', 0, 160));
      P.dot('rgba(255,236,180,0.45)', 230 - (v % 2) * 110, 118, 52); P.dot('#fbe8b0', 230 - (v % 2) * 110, 118, 28);
      P.hill('#9aa0a8', 140, 12, v); P.hill('#7a8c70', 166, 10, v + 2); P.hill('#5a7448', 198, 8, v + 4);
      const tx = v % 2 ? 270 : 90;
      P.fill('#4a3626', tx - 4, 150, 8, 50); P.dot('#46603a', tx, 140, 30, 26); P.dot('#56743e', tx - 8, 132, 18, 14);
      return;
    }
    case 'notices': {
      const heads: Record<string, [string, string[]]> = {
        church: ['Church Family', ['Potluck', 'Choir', 'Prayer list', 'Food drive']], jewish: ['Community', ['Shabbat', 'Hebrew', 'Volunteers', 'Dinner']],
        muslim: ['Community News', ["Jumu'ah", 'Halaqa', 'Zakat', 'Youth']], faith: ['Gatherings', ['Service day', 'Music', 'Shared meal', 'Circle']],
        safety: ['Training Schedule', ['Roster', 'Range', 'First aid', 'Notices']],
        fire: ['Drill Schedule', ['Ladders', 'Hose', 'Search', 'Roster']],
        garden: ['In the Garden', ['Seeds', 'Soil', 'Compost', 'Harvest']],
      };
      const [head, list] = heads[tag] ?? ['Notices', ['Schedule', 'Sign up', 'Updates', 'Contacts']];
      P.fill('#a8845a');
      for (let i = 0; i < 260; i++) P.fill(R() < 0.5 ? '#94724c' : '#b8946a', R() * w, R() * h, 3, 3);
      P.fill(tag === 'church' ? CLOTH[v % 4] : '#2c4460', 40, 12, w - 80, 44); P.say(head, cx, 44, 28, '#f6eedc', w - 100, tag === 'church' ? SERIF : SANS);
      list.forEach((t, i) => {
        const x = 18 + i * 83, y = 72 + (i % 2) * 14;
        P.fill(['#f8f4ea', '#f4e4a8', '#d4e4f0', '#f0d4d0'][(i + v) % 4], x, y, 74, 120);
        P.say(t, x + 37, y + 28, 15, '#33302c', 64, SANS);
        for (let j = 0; j < 6; j++) P.fill('#8a847a', x + 10, y + 44 + j * 11, 30 + R() * 24, 3);
        P.dot('#c03a30', x + 37, y + 8, 4);
      });
      return;
    }
    case 'star': {
      P.fill('#f1ece0'); P.frame('#23407a', 10, 6);
      for (const s of [1, -1]) P.line('#23407a', 9, cx, 120 - s * 70, cx + 60, 120 + s * 35, cx - 60, 120 + s * 35, cx, 120 - s * 70);
      P.say('Shalom', cx, 240, 34, '#23407a');
      return;
    }
    case 'pattern':
      P.fill('#1f5a52'); P.frame(gold, 10, 5);
      for (let i = 0; i < 3; i++) { const x = 80 + i * 100; P.star(gold, x, 120, 46, 8, 0.76); P.star('#1f5a52', x, 120, 32, 8, 0.76); P.dot('#e6d3a0', x, 120, 12); }
      return;
    case 'welcome': {
      const [l1, l2] = tag === 'jewish' ? ['Welcome', 'Shabbat shalom'] : tag === 'muslim' ? ['Assalamu alaikum', 'Peace be upon you'] : ['All are welcome', 'Gather in peace'];
      P.fill(tag === 'muslim' ? '#1f4a44' : tag === 'jewish' ? '#23407a' : '#5a4a3a'); P.frame(gold, 12);
      P.say(l1, cx, 112, 40, '#f2e6c8', w - 70); P.line(gold, 2, 110, 134, 250, 134); P.say(l2, cx, 176, 26, gold, w - 80, SERIF, 'italic');
      return;
    }
    case 'drawings': {
      P.fill(['#5d8ab0', '#c87a5c', '#78a070', '#9a80b0'][v % 4]);
      for (let i = 0; i < 18; i++) P.dot('#f4e8c0', 10 + i * 20, 6, 8), P.dot('#f4e8c0', 10 + i * 20, h - 6, 8);
      P.say('God Loves Us', cx, 50, 32, '#fffaf0', w - 40, HAND);
      for (let i = 0; i < 6; i++) scribble(P, R, 24 + (i % 3) * 108, 66 + Math.floor(i / 3) * 80, 96, 72, i + v);
      return;
    }
    case 'chart': {
      const C: Record<string, [string, string[]]> = {
        safety: ['Response Priorities', ['Assess the scene', 'Call for backup', 'Protect the public', 'Report clearly']],
        fire: ['Size-Up', ['Life safety first', 'Read the smoke', 'Secure water supply', 'Vent and search']],
        care: ['Hand Hygiene', ['Wet hands', 'Apply soap', 'Scrub 20 seconds', 'Rinse and dry']],
        vet: ['Wildlife Care', ['Observe quietly', 'Keep your distance', 'Call a rehabilitator', 'Protect habitat']],
        garden: ['Growing Season', ['March: start seeds', 'May: plant out', 'July: weed and water', 'September: harvest']],
        works: ['Safety First', ['Wear your gear', 'Check equipment', 'Keep exits clear', 'Report hazards']],
        community: ['Our Programs', ['Monday: tutoring', 'Wednesday: workshop', 'Friday: open house', 'Saturday: volunteers']],
      };
      const [head, list] = C[tag] ?? ['Working Together', ['Listen first', 'Share the goal', 'Ask for feedback', 'Follow through']];
      const ink = tag === 'fire' ? '#8a2a22' : tag === 'garden' ? '#3a6a34' : tag === 'care' || tag === 'vet' ? '#2a6a78' : tag === 'safety' ? '#1e2e50' : '#34465a';
      P.fill('#f4f2ec'); P.fill(ink, 0, 0, w, 62); P.say(head, 22, 42, 28, '#ffffff', w - 44, SANS, 'bold', 'left');
      list.forEach((t, i) => { P.dot(ink, 40, 92 + i * 40, 14); P.say(String(i + 1), 40, 98 + i * 40, 17, '#ffffff', 20, SANS); P.say(t, 66, 100 + i * 40, 22, '#2a2e34', w - 86, SANS, '', 'left'); });
      return;
    }
    case 'badge':
      P.fill('#1e2e50'); P.frame(gold, 10, 4);
      P.poly(gold, cx - 60, 50, cx + 60, 50, cx + 60, 130, cx, 200, cx - 60, 130); P.star('#1e2e50', cx, 115, 44, 7, 0.55);
      P.say('Serve & Protect', cx, 244, 24, '#e8e4d8', w - 40, SANS);
      return;
    default: { const never: never = a; return never; }
  }
}
