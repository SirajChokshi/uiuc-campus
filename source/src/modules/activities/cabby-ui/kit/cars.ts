import { css, luma, mix, n1, rgbOf, svg, uid, type RGB } from './art.ts';

export type CarKind = 'hatchback' | 'sedan' | 'suv' | 'van' | 'pickup' | 'sports';

interface Body {
  top: string;
  x0: number; x1: number; sill: number; roof: number; belt: number;
  axles: [number, number]; r: number;
  glass: string;
  pillars: number[];
  seams: string;
  handles: [number, number][];
  mirror: [number, number];
  head: string; tail: string;
  line: string;
  trim?: string;
  under?: string;
  over?: (deep: string) => string;
  spokes?: number;
  clad?: boolean;
}

const GROUND = 91;

const BODIES: Record<CarKind, Body> = {
  sedan: {
    top: 'M15 79C11 78 10 72 11 66L12 57C12.5 52 15 49.5 21 49L44 47C56 39 66 31 80 28.5C94 26.5 112 26.5 126 28.5C138 30.5 150 39 162 46C182 47.5 204 49 216 52.5C224 55 228 60 229 68L229 75C229 79 226 81 221 81',
    x0: 11, x1: 229, sill: 81, roof: 27, belt: 47, axles: [56, 186], r: 16,
    glass: 'M58 47.5C68 40 76 34 87 32.3C100 30.8 113 31 124 32.6C134 34.5 144 41 153 47.5Z',
    pillars: [104], seams: 'M104 48V79M150 48C156 54 160 62 160 79M66 49C70 54 74 58 76 64',
    handles: [[112, 54], [82, 54]], mirror: [146, 46],
    head: 'M206 54.5C214 54.5 222 56.5 226 61L214 61C210 60.5 207 57.5 206 54.5Z', tail: 'M12 54H27C26 58 22 60 17 60H11Z',
    line: 'M26 52.5C80 51 150 51 204 55',
    trim: 'M208 71H232V77H214C210 77 208 75 208 71ZM8 73H34L30 84H8ZM70 78H170V84H70Z',
  },
  hatchback: {
    top: 'M30 80C26 79 25 73 26 66L27 52C27.5 47 30 43 34 38L40 30C43 26.5 47 25 54 25L112 25C122 25 128 27 135 32L156 47C176 49 196 51.5 206 56C213 59.5 216 65 216 71L216 76C216 80 213 82 208 82',
    x0: 26, x1: 216, sill: 82, roof: 25, belt: 48, axles: [60, 180], r: 16,
    glass: 'M44 48C43 46 44 43 46 40L50 34C52 31 55 30 60 30L112 30C120 30 125 32 131 36.5L148 48.5Z',
    pillars: [100, 62], seams: 'M100 49V80M146 49C152 56 156 64 157 80M66 49C70 54 76 58 80 64',
    handles: [[108, 55], [78, 55]], mirror: [141, 47],
    head: 'M195 56C203 56 210 59 214 63.5L203 63.5C199 63 196 60 195 56Z', tail: 'M27 47H37C38 52 36 58 32 59H26Z',
    line: 'M40 53C90 52 150 52 193 56',
    trim: 'M198 72H220V78H203C200 78 198 76 198 72ZM22 74H40L38 85H22ZM74 79H166V85H74Z',
    over: (d) => `<path d="M37 28.5C38 25.5 42 24 48 24.5L52 26L42 30Z" fill="${d}"/>`,
  },
  suv: {
    top: 'M17 77C13 76 12 71 13 64L14 46C14.5 42 16 40 18 37L26 22C28 18.5 31 17 37 17L128 17C136 17 141 19 146 24L166 42C186 43 206 44.5 216 47.5C223 50 227 55 227 62L227 73C227 77 224 79 219 79',
    x0: 13, x1: 227, sill: 79, roof: 17, belt: 43, axles: [56, 186], r: 18,
    glass: 'M28 42C27 40 28 38 29 36L34 26C35.5 23 38 22 42 22L128 22C134 22 138 24 142 28L158 43Z',
    pillars: [108, 66], seams: 'M108 44V76M156 44C161 52 163 62 163 76M70 44C72 52 76 58 78 62',
    handles: [[116, 50], [80, 50]], mirror: [151, 41],
    head: 'M208 50H224C226 52 227 54 227 57H214C210 57 208 54 208 50Z', tail: 'M14 45H26C26 50 23 54 19 54H13Z',
    line: 'M30 48.5C90 48 150 48 206 50',
    trim: 'M8 70H232V84H8ZM214 64H232V72H216Z',
    clad: true, spokes: 6,
    under: '<path d="M44 17V13.5H124V17" fill="none" stroke="#555a63" stroke-width="2.4" stroke-linejoin="round"/>',
  },
  van: {
    top: 'M16 80C12 79 11 74 12 68L13 40C13.5 30 16 22 20 18C23 15 27 14 34 14L136 14C146 14 153 17 160 23L188 45C204 47 216 50 222 55C227 59 229 65 229 71L229 77C229 81 226 83 221 83',
    x0: 12, x1: 229, sill: 83, roof: 14, belt: 45, axles: [54, 190], r: 16,
    glass: 'M24 44C22 44 21 42 21 40L22 27C22.5 22 25 20 30 20L136 20C144 20 149 22.5 155 27.5L178 46Z',
    pillars: [136, 84, 50], seams: 'M136 46V81M176 47C174 52 171 58 170 62M86 46V81',
    handles: [[144, 53], [124, 53]], mirror: [170, 44],
    head: 'M210 54C218 54.5 224 58 227 63H216C212 62 210 58 210 54Z', tail: 'M12 44H19V62H12Z',
    line: 'M24 50C80 50 150 51 208 54',
    trim: 'M212 72H232V79H216C213 79 212 76 212 72ZM8 75H34L32 86H8ZM70 80H174V86H70ZM24 51H84V53H24Z',
  },
  pickup: {
    top: 'M12 76C10 75 9 71 9 66L10 45C10 43 11 42 14 42L86 42L90 22C91 18.5 93.5 17 98 17L140 17C146 17 150 19 154 24L170 42C190 42.5 210 43.5 221 45.5C227 47 230 51 230 57L230 73C230 77 227 79 222 79',
    x0: 9, x1: 230, sill: 79, roof: 17, belt: 42, axles: [52, 192], r: 18,
    glass: 'M96 42C94.5 42 94 41 94.3 39.5L97 26C97.6 23.3 99 22 102 22L140 22C144 22 147 23.5 150 27L163 42.5Z',
    pillars: [126], seams: 'M126 43V76M162 43C167 52 169 62 169 76M93 43V76M87 42V78',
    handles: [[133, 49], [101, 49]], mirror: [157, 40],
    head: 'M214 49H229C230 51 230 54 230 58H217C215 58 214 56 214 54Z', tail: 'M9 47H16V62H9Z',
    line: 'M18 48C80 48 150 48 212 49',
    trim: 'M8 41H87V45H8ZM6 69H28V82H6ZM216 68H234V82H218ZM72 76H172V82H72Z',
    clad: true, spokes: 6,
    over: () => '<rect x="226" y="59" width="5" height="9" rx="1.5" fill="#2a2c31"/><rect x="8" y="70" width="16" height="7" rx="2" fill="#9aa0a8"/><rect x="218" y="70" width="13" height="7" rx="2" fill="#9aa0a8"/>',
  },
  sports: {
    top: 'M14 80C10 79 9 74 10 68L11 58C11 54 13 52 18 51.5C36 50 52 47 66 42C80 37 92 35 106 35C120 35 130 37 140 42L162 52C186 54 208 58 220 63C228 66.5 231 71 231 76L231 80C231 82.5 229 84 225 84',
    x0: 10, x1: 231, sill: 84, roof: 35, belt: 52, axles: [56, 188], r: 16.5,
    glass: 'M80 51C88 45 96 40.5 107 40C119 39.6 128 41.5 137 45.5L152 52.5Z',
    pillars: [100], seams: 'M100 52C98 62 98 72 100 81M150 53C158 60 164 70 165 81',
    handles: [[108, 58]], mirror: [146, 51],
    head: 'M206 61C214 62 222 65 227 69L216 68.5C212 67.5 208 64.5 206 61Z', tail: 'M11 57H32C30 60 24 61.5 18 61.5H10Z',
    line: 'M30 56C80 55 150 56 204 61',
    trim: 'M80 63C85 61 91 61 93 62L90 72C87 73 84 72 83 70ZM212 75H234V81H216C213 81 212 78 212 75ZM8 75H36L34 87H8ZM72 81H172V87H72Z',
    spokes: 5,
    under: '<path d="M20 53L19 48H24L26 53Z" fill="#3a3d44"/><path d="M10 46.5Q22 45.5 32 47.5Q32 50 29 50H11Q9 49 10 46.5Z" fill="#3a3d44"/>',
  },
};

const ALIASES: [RegExp, CarKind][] = [
  [/hatch|compact|rally|wagon/, 'hatchback'],
  [/suv|crossover|jeep|xl|4x4/, 'suv'],
  [/van|bus|ambulance|minivan|shuttle/, 'van'],
  [/pickup|truck|ute/, 'pickup'],
  [/sport|coupe|super|racer|premier|muscle|convertible/, 'sports'],
];

export function carKind(kind: string): CarKind {
  const k = String(kind ?? '').toLowerCase().trim();
  if (Object.hasOwn(BODIES, k)) return k as CarKind;
  return ALIASES.find(([re]) => re.test(k))?.[1] ?? 'sedan';
}

const W: RGB = [255, 255, 255], K: RGB = [8, 10, 14];

function outline(b: Body) {
  const y = GROUND - b.r, a = b.r + 3.2, dy = b.sill - y, dx = Math.sqrt(a * a - dy * dy);
  let d = b.top;
  for (const x of [b.axles[1], b.axles[0]]) d += `L${n1(x + dx)} ${b.sill}A${a} ${a} 0 1 0 ${n1(x - dx)} ${b.sill}`;
  return `${d}Z`;
}

function wheel(x: number, r: number, spokes: number, id: string) {
  const y = GROUND - r, rim = r * 0.66;
  let s = '';
  for (let i = 0; i < spokes; i++) {
    const t = (i / spokes) * Math.PI * 2 - Math.PI / 2, c = Math.cos(t), n = Math.sin(t), w = spokes > 5 ? 0.9 : 1.3;
    const p = (l: number, o: number) => `${n1(x + c * l - n * o)} ${n1(y + n * l + c * o)}`;
    s += `M${p(2, w * 1.3)}L${p(rim, w * 0.8)}L${p(rim, -w * 0.8)}L${p(2, -w * 1.3)}Z`;
  }
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="#17181b" stroke="#3b3e45" stroke-width="1"/>`
    + `<circle cx="${x}" cy="${y}" r="${n1(r - 2.2)}" fill="none" stroke="#2c2e33" stroke-width="1.4"/>`
    + `<circle cx="${x}" cy="${y}" r="${n1(rim)}" fill="#3a3d44"/>`
    + `<path d="M${n1(x + rim * 0.55)} ${n1(y - rim * 0.6)}A${n1(rim * 0.8)} ${n1(rim * 0.8)} 0 0 1 ${n1(x + rim * 0.75)} ${n1(y + rim * 0.3)}" fill="none" stroke="#c8402f" stroke-width="2.6" stroke-linecap="round"/>`
    + `<path d="${s}" fill="url(#${id}r)"/>`
    + `<circle cx="${x}" cy="${y}" r="${n1(rim)}" fill="none" stroke="url(#${id}r)" stroke-width="1.8"/>`
    + `<circle cx="${x}" cy="${y}" r="3" fill="#d5d9df"/><circle cx="${x}" cy="${y}" r="1.3" fill="#4a4e56"/>`;
}

export function carMarkup(kind: string, paint: string, id = uid('car')): string {
  const b = BODIES[carKind(kind)];
  let c = rgbOf(paint, [140, 146, 154]);
  const L = luma(c);
  if (L < 0.16) c = mix(c, [70, 74, 84], 0.35);
  const base = css(c), hi = css(mix(c, W, L > 0.75 ? 0.6 : 0.38)), lo = css(mix(c, K, L > 0.75 ? 0.3 : 0.42)), deep = css(mix(c, K, 0.6));
  const edge = L > 0.6 ? 'rgba(20,24,32,.34)' : L < 0.3 ? 'rgba(170,178,192,.3)' : 'rgba(20,24,32,.28)';
  const seam = L < 0.25 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.28)';
  const d = outline(b), span = b.sill - b.roof, at = (y: number) => (Math.min(1, Math.max(0, (y - b.roof) / span))).toFixed(3);
  const mid = (b.x0 + b.x1) / 2, half = (b.x1 - b.x0) / 2, y = GROUND - b.r;
  const stops = (s: [string | number, string, number?][]) => s.map(([o, col, a]) => `<stop offset="${o}" stop-color="${col}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('');
  const [mx, my] = b.mirror;
  return `<defs>`
    + `<linearGradient id="${id}b" gradientUnits="userSpaceOnUse" x1="0" y1="${b.roof}" x2="0" y2="${b.sill}">${stops([[0, hi], [at(b.belt - 2), base], [at(b.belt + 3), hi], [at(b.belt + 10), base], [at(b.sill - 12), css(mix(c, K, 0.14))], [1, lo]])}</linearGradient>`
    + `<linearGradient id="${id}s" gradientUnits="userSpaceOnUse" x1="${b.x0}" y1="0" x2="${b.x1}" y2="0">${stops([[0, '#000', 0.28], [0.12, '#000', 0], [0.55, '#fff', 0.08], [0.9, '#000', 0], [1, '#000', 0.22]])}</linearGradient>`
    + `<linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" y1="${b.roof + 4}" x2="0" y2="${b.belt + 2}">${stops([[0, '#5d6f86'], [0.45, '#2c3646'], [1, '#1a2029']])}</linearGradient>`
    + `<linearGradient id="${id}r" gradientUnits="userSpaceOnUse" x1="0" y1="${y - b.r * 0.7}" x2="0" y2="${y + b.r * 0.7}">${stops([[0, '#f1f3f6'], [0.55, '#b4bac3'], [1, '#7d838d']])}</linearGradient>`
    + `<radialGradient id="${id}f">${stops([[0, '#000', 0.5], [0.6, '#000', 0.28], [1, '#000', 0]])}</radialGradient>`
    + `<clipPath id="${id}c"><path d="${d}"/></clipPath><clipPath id="${id}w"><path d="${b.glass}"/></clipPath>`
    + `</defs>`
    + `<ellipse cx="${mid}" cy="${GROUND}" rx="${half + 10}" ry="6.5" fill="url(#${id}f)"/>`
    + (b.under ?? '')
    + `<rect x="${b.axles[0]}" y="${y - 8}" width="${b.axles[1] - b.axles[0]}" height="${b.sill - y + 8}" fill="#121316"/>`
    + b.axles.map((x) => `<path d="M${x - b.r - 4} ${b.sill}V${y}A${b.r + 4} ${b.r + 4} 0 0 1 ${x + b.r + 4} ${y}V${b.sill}Z" fill="#121316"/>`).join('')
    + `<path d="${d}" fill="url(#${id}b)"/>`
    + `<g clip-path="url(#${id}c)">`
    + `<rect x="0" y="0" width="240" height="100" fill="url(#${id}s)"/>`
    + `<path d="${b.line}" fill="none" stroke="#fff" stroke-opacity="${L > 0.75 ? 0.9 : 0.4}" stroke-width="1.6" stroke-linecap="round"/>`
    + `<path d="${b.seams}" fill="none" stroke="${seam}" stroke-width="1.2"/>`
    + (b.trim ? `<path d="${b.trim}" fill="#1d1f24" fill-opacity=".82"/>` : '')
    + (b.clad ? b.axles.map((x) => `<circle cx="${x}" cy="${y}" r="${b.r + 5}" fill="none" stroke="#24262b" stroke-width="5"/>`).join('') : '')
    + `<path d="${b.head}" fill="#eef5ff" stroke="#8b97a8" stroke-width="1"/>`
    + `<path d="${b.tail}" fill="#e0262c" stroke="#8e1016" stroke-width="1"/>`
    + `</g>`
    + `<path d="${d}" fill="none" stroke="${edge}" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<path d="${b.glass}" fill="url(#${id}g)" stroke="#15181e" stroke-width="2" stroke-linejoin="round"/>`
    + `<g clip-path="url(#${id}w)">`
    + `<path d="M${b.mirror[0] - 70} ${b.belt + 4}l22 -34h16l-22 34zM${b.mirror[0] - 44} ${b.belt + 4}l22 -34h6l-22 34zM${b.mirror[0] - 112} ${b.belt + 4}l22 -34h12l-22 34z" fill="#fff" fill-opacity=".13"/>`
    + b.pillars.map((x) => `<rect x="${x - 2.5}" y="0" width="5" height="100" fill="#15181e"/>`).join('')
    + `</g>`
    + b.handles.map(([x, hy]) => `<rect x="${x}" y="${hy}" width="9" height="2.6" rx="1.3" fill="${L < 0.25 ? 'rgba(255,255,255,.35)' : deep}"/>`).join('')
    + `<path d="M${mx - 6} ${my + 2}C${mx - 6} ${my - 3} ${mx - 2} ${my - 4.5} ${mx + 2} ${my - 4}C${mx + 5} ${my - 3.5} ${mx + 6} ${my} ${mx + 5} ${my + 2.5}Z" fill="${base}" stroke="${deep}" stroke-width="1.1"/>`
    + (b.over?.(deep) ?? '')
    + b.axles.map((x) => wheel(x, b.r, b.spokes ?? 5, id)).join('');
}

export function carArt(kind: string, paint: string, width = 96): SVGSVGElement {
  const s = svg('0 0 240 100', carMarkup(kind, paint), 'cb-car');
  s.style.width = `${width}px`;
  return s;
}
