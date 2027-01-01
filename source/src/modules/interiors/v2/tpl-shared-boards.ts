import { makeRng } from '../../../core/load.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import type { UV } from '../mesher.ts';

type Sketch = 'flow' | 'grid' | 'curve' | 'tree' | 'play' | 'plan' | 'mol' | 'list';
interface Topic { title: string; lines: string[]; side: string; notes: string[]; sketch: Sketch }

const TOPICS: Record<string, Topic> = {
  law: { title: 'Case brief', lines: ['Facts', 'Issue', 'Holding', 'Reasoning'], side: 'Moot court', notes: ['Standing', 'Precedent', 'Remedy'], sketch: 'tree' },
  farm: { title: 'Barn schedule', lines: ['Feed 6:00 am', 'Vet check Thu', 'Weigh calves', 'Order feed'], side: 'Chores', notes: ['Water', 'Bedding', 'Pens'], sketch: 'grid' },
  crops: { title: 'Field trials', lines: ['Plot A control', 'Plot B low N', 'Soil samples', 'Harvest wk 3'], side: 'Yield', notes: ['Rainfall', 'Emergence'], sketch: 'curve' },
  chem: { title: 'Synthesis', lines: ['2 eq. base', 'THF, 0 °C', 'Quench', 'Yield 78%'], side: 'Group meeting', notes: ['NMR', 'Column'], sketch: 'mol' },
  eng: { title: 'Design review', lines: ['Requirements', 'Prototype', 'Test plan', 'Demo Friday'], side: 'System', notes: ['Sensor', 'Controller', 'Output'], sketch: 'flow' },
  code: { title: 'Sprint plan', lines: ['Fix login bug', 'API v2', 'Code review', 'Ship Thursday'], side: 'Pipeline', notes: ['Build', 'Test', 'Deploy'], sketch: 'flow' },
  bio: { title: 'Lab meeting', lines: ['Journal club', 'Samples n = 24', 'Controls', 'Next steps'], side: 'Results', notes: ['p < 0.05', 'Replicate'], sketch: 'curve' },
  physics: { title: 'Group meeting', lines: ['F = ma', 'E = mc²', 'v = f·λ', 'Boundary cond.'], side: 'Model fit', notes: ['Data', 'Theory'], sketch: 'curve' },
  care: { title: 'Team huddle', lines: ['Staffing', 'Patient flow', 'Follow-ups', 'Training Wed'], side: 'This week', notes: ['Intake', 'Rounds', 'Review'], sketch: 'grid' },
  business: { title: 'Project kickoff', lines: ['Goals', 'Budget', 'Timeline', 'Owners'], side: 'Next steps', notes: ['Draft', 'Review', 'Launch'], sketch: 'flow' },
  letters: { title: 'Seminar', lines: ['Thesis?', 'Close reading', 'Context', 'Responses due'], side: 'Themes', notes: ['Memory', 'Place', 'Voice'], sketch: 'tree' },
  teach: { title: 'Lesson plan', lines: ['Warm-up', 'Group work', 'Share out', 'Exit ticket'], side: 'Goals', notes: ['Ask', 'Try', 'Reflect'], sketch: 'tree' },
  design: { title: 'Studio crit', lines: ['Site', 'Massing', 'Light', 'Materials'], side: 'Plan sketch', notes: ['Entry', 'Court'], sketch: 'plan' },
  sport: { title: 'Game plan', lines: ['Warm-up 3:00', 'Film 4:00', 'Lift Tue / Thu', 'Travel Friday'], side: 'Set play', notes: [], sketch: 'play' },
  plant: { title: 'Shift handover', lines: ['Boiler 2 online', 'Steam pressure', 'Turbine check', 'Lockout log'], side: 'Steam loop', notes: ['Boiler', 'Turbine', 'Condenser'], sketch: 'flow' },
  works: { title: 'Work orders', lines: ['Boiler check', 'Roof leak', 'Change filters', 'Safety talk'], side: 'Crew rota', notes: ['AM', 'PM', 'On call'], sketch: 'grid' },
  safety: { title: 'Shift briefing', lines: ['Roll call', 'Patrol zones', 'Training', 'Equipment'], side: 'Assignments', notes: ['North', 'South', 'East'], sketch: 'grid' },
  civic: { title: 'Agenda', lines: ['Call to order', 'Public comment', 'Budget update', 'Next meeting'], side: 'Action items', notes: ['Permits', 'Outreach', 'Minutes'], sketch: 'list' },
  campus: { title: 'Agenda', lines: ['Welcome', 'Updates', 'Open questions', 'Next steps'], side: 'To do', notes: ['Send notes', 'Book room', 'Follow up'], sketch: 'list' },
  study: { title: 'Study group', lines: ['Ch. 7 review', 'Practice exam', 'Midterm Tue', 'Office hours'], side: 'Key ideas', notes: ['Define', 'Compare', 'Apply'], sketch: 'tree' },
};

const WORDS: [RegExp, string][] = [
  [/\blaw\b|legal|attorney|court ?house|defender|justice/, 'law'],
  [/power plant|cogeneration|chiller|boiler|heating plant/, 'plant'],
  [/physical plant|facilities|maintenance|power plant|motor pool|waste/, 'works'],
  [/animal|dairy|beef|swine|poultry|livestock|equine|horse|cattle|veterinar|\bbarn|sheep/, 'farm'],
  [/crop|agronom|agricult|soybean|plant scien|\bfarm|horticult|mumford|turner hall|food science|bevier|aces\b|farm ?house/, 'crops'],
  [/child development|education|elementary|middle school|high school|academy/, 'teach'],
  [/chemi|noyes|roger adams/, 'chem'],
  [/comput|siebel|software|\bdata\b|coordinated science|informatic|information science|supercomput|digital/, 'code'],
  [/engineer|everitt|talbot|grainger|mechanical|electrical|civil|aerospace|materials|transportation|nanotech|technology|fabricat|nuclear/, 'eng'],
  [/biolog|burrill|morrill|genomic|beckman|natural (history|resources)|entomolog|medical sciences|life scien|psycholog|kinesiolog|huff hall/, 'bio'],
  [/physics|loomis|mathemat|\bmath|altgeld|astronom|observator|statist|geolog/, 'physics'],
  [/business|commerce|account|financ|econom|wohlers|bank|credit union/, 'business'],
  [/english|literat|language|lincoln hall|history|philosoph|humanit|davenport|studies|library|archives|press\b|journalism|gregory hall/, 'letters'],
  [/architect|temple buell|design|fine arts/, 'design'],
  [/city (hall|building)|county|municipal|township/, 'civic'],
];
const OF_STYLE: Record<string, string> = { lab: 'bio', office: 'business', care: 'care', works: 'works', dorm: 'study', flats: 'study', hotel: 'business' };
const OF_THEME: Record<string, string> = { sport: 'sport', design: 'design', safety: 'safety', trade: 'works', press: 'letters' };

export function topicOf(words: string, style: string, theme?: string, civic = false) {
  if (theme && OF_THEME[theme]) return OF_THEME[theme];
  const t = words.toLowerCase(), hit = WORDS.find(([re]) => re.test(t))?.[1];
  if (style === 'care' && !/medical sciences/.test(t)) return 'care';
  if (hit) return hit;
  if (civic) return 'civic';
  return OF_STYLE[style] ?? 'campus';
}

type G = CanvasRenderingContext2D;
const HAND = '"Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive, sans-serif';

function pen(g: G, R: () => number, weight: number) {
  return {
    line: (c: string, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = weight; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i] + (R() - 0.5) * 2, p[i + 1] + (R() - 0.5) * 2); g.stroke(); },
    ring: (c: string, x: number, y: number, r: number) => { g.strokeStyle = c; g.lineWidth = weight; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); },
    box: (c: string, x: number, y: number, w: number, h: number) => { g.strokeStyle = c; g.lineWidth = weight; g.strokeRect(x, y, w, h); },
  };
}

function sketch(g: G, T: Topic, R: () => number, [main, ink, red]: string[], say: (s: string, x: number, y: number, size: number, c: string, max: number) => void) {
  const { line, ring, box } = pen(g, R, 2.4), N = T.notes;
  switch (T.sketch) {
    case 'flow':
      N.forEach((n, i) => { const y = i * 40; box(main, 25, y, 100, 28); say(n, 35, y + 20, 15, ink, 82); if (i < N.length - 1) line(red, 75, y + 28, 75, y + 40); });
      return;
    case 'grid':
      for (let i = 0; i <= 3; i++) line(main, 0, 20 + i * 28, 150, 20 + i * 28);
      for (let i = 0; i <= 4; i++) line(main, 54 + i * 24, 20, 54 + i * 24, 104);
      N.forEach((n, i) => say(n, 2, 40 + i * 28, 14, ink, 48));
      for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) if (R() < 0.55) { const x = 60 + i * 24, y = 34 + j * 28; line(red, x, y, x + 5, y + 6, x + 12, y - 6); }
      return;
    case 'curve':
      line(ink, 8, 0, 8, 86, 150, 86);
      line(red, ...Array.from({ length: 12 }, (_, i) => [12 + i * 12, 80 - 68 / (1 + Math.exp(-(i - 5)))]).flat());
      for (let i = 1; i < 11; i += 2) ring(main, 12 + i * 12, 80 - 68 / (1 + Math.exp(-(i - 5))) + (R() - 0.5) * 14, 2.5);
      N.forEach((n, i) => say(n, 8 + i * 74, 108, 14, main, 70));
      return;
    case 'tree':
      ring(main, 75, 14, 12);
      g.textAlign = 'center';
      N.forEach((n, i) => { const x = i === 1 ? 75 : i ? 118 : 32, y = i === 1 ? 92 : 62; line(main, 75, 26, x, y); say(n, x, y + 17, 15, i % 2 ? red : ink, 64); });
      g.textAlign = 'left';
      return;
    case 'play':
      for (let i = 0; i < 5; i++) {
        const x = 27 + i * 24;
        ring(main, x, 80, 6);
        line(red, x - 2, 44, x + 8, 54); line(red, x + 8, 44, x - 2, 54);
      }
      ring(main, 75, 104, 6);
      line(main, 27, 74, 14, 24, 58, 8, 50, 4); line(main, 123, 74, 142, 30, 108, 20, 114, 14);
      return;
    case 'plan':
      box(ink, 10, 4, 130, 100); line(ink, 62, 4, 62, 60, 140, 60);
      N.forEach((n, i) => say(n, 18 + i * 62, 88 - i * 50, 14, red, 56));
      return;
    case 'mol':
      for (const cx of [32, 120]) line(ink, ...Array.from({ length: 7 }, (_, i) => [cx + Math.cos(i * 1.0472) * 22, 36 + Math.sin(i * 1.0472) * 22]).flat());
      line(red, 62, 36, 90, 36, 84, 31); ring(main, 120, 36, 12);
      N.forEach((n, i) => say(n, 12 + i * 76, 100, 15, main, 64));
      return;
    case 'list':
      N.forEach((n, i) => { const y = 22 + i * 34; box(main, 0, y - 13, 13, 13); if (!i) line(red, 2, y - 7, 6, y - 2, 15, y - 16); say(n, 24, y, 16, ink, 126); });
      return;
    default: { const never: never = T.sketch; return never; }
  }
}

function boardFace(st: Stage, topic: string, v: number): UV {
  const T = TOPICS[topic] ?? TOPICS.campus, k = st.low ? 0.7 : 1, alt = v % 2;
  return st.atlas.add(`tpl-shared|board|${topic}|${alt}`, Math.round(480 * k), Math.round(220 * k), (g, w, h) => {
    g.scale(w / 384, h / 176);
    const R = makeRng(11, `${topic}${alt}`), ink = '#23262c', main = alt ? '#1d6a44' : '#1f3f9a', red = '#b3262a';
    g.fillStyle = '#f3f4f1'; g.fillRect(-2, -2, 388, 180);
    g.fillStyle = 'rgba(110,120,140,0.07)';
    for (let i = 0; i < 5; i++) g.fillRect(R() * 300, R() * 160, 50 + R() * 70, 12);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.lineCap = 'round'; g.lineJoin = 'round';
    const say = (s: string, x: number, y: number, size: number, c: string, max: number) => { g.fillStyle = c; g.font = `bold ${size}px ${HAND}`; g.fillText(s, x + R() * 2, y + R() * 2, max); };
    const { line } = pen(g, R, 2.4), L = alt ? 182 : 14, X = alt ? 16 : 216;
    say(T.title, L, 32, 24, main, 186); line(main, L, 39, L + 140, 38);
    T.lines.forEach((l, i) => { say(`${i + 1}.`, L + 2, 70 + i * 28, 18, red, 22); say(l, L + 26, 70 + i * 28, 18, ink, 160); });
    say(T.side, X, 32, 19, red, 152);
    g.translate(X, 50);
    sketch(g, T, R, [main, ink, red], say);
  });
}

export function writeBoards(st: Stage, items: Item[], topic: string, v: number) {
  const M = st.M;
  for (const it of items) {
    if (it.kind !== 'whiteboard' || !/^furn_(hd_var_)?acad_whiteboard/.test(it.model?.split(/[|^]/)[0] ?? '')) continue;
    const rim = 0.035, w = it.w - 2 * rim, h = it.h - 2 * rim, z = -it.d / 2 - 0.005;
    M.place(it.x, it.y, it.z, it.yaw);
    M.box('metal', 0xb4b8bc, 0, -0.005, 0, it.w + 0.01, it.h + 0.01, it.d + 0.01);
    M.quad('sign', 0xffffff, [w / 2, rim, z - 0.005], [-w, 0, 0], [0, h, 0], boardFace(st, topic, v++));
    M.box('metal', 0xa8acb0, 0, -0.01, z - 0.03, it.w * 0.8, 0.02, 0.06);
    [0x1f3f9a, 0xb3262a, 0x23262c].forEach((c, i) => M.box('gloss', c, -0.3 + i * 0.17, 0.01, z - 0.035, 0.12, 0.018, 0.018));
  }
  M.place();
}
