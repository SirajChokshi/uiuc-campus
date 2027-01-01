import { pickOfGender, seedGender, type Gender } from '../../../characters/api.ts';
import { stream, tint } from './art.ts';

const SKIN = ['#f6d5bd', '#efc3a2', '#e3ad86', '#cf9468', '#b57850', '#94603f', '#74482f', '#5a3726'];
const HAIR_LIGHT = ['#2a211d', '#4a3022', '#6e4630', '#a8703f', '#d8b06a', '#b5532c', '#2a211d', '#4a3022'];
const HAIR_DARK = ['#1c1716', '#2a201c', '#3b2a21', '#1c1716', '#4d3326'];
const BACKS = ['#cfe3f7', '#f8dcc8', '#d6ecd9', '#e6dcf5', '#f7e8bf', '#f6d5de', '#cdeae8', '#dde2ea'];
const CLOTH = ['#3d5a80', '#d9644a', '#2f7d6d', '#e0a43a', '#6c5ba7', '#2e3440', '#c9506e', '#5b8c5a', '#b9c4d0', '#4f86c6', '#8a5a44'];

type Style = 'crop' | 'side' | 'quiff' | 'buzz' | 'curly' | 'afro' | 'bob' | 'long' | 'wave' | 'bun' | 'pony' | 'locs' | 'beanie';
const STYLES: [Style, Gender][] = [
  ['crop', 'male'], ['side', 'male'], ['quiff', 'male'], ['buzz', 'male'], ['curly', 'male'], ['afro', 'male'], ['locs', 'male'], ['beanie', 'male'], ['side', 'male'], ['curly', 'male'],
  ['bob', 'female'], ['long', 'female'], ['wave', 'female'], ['bun', 'female'], ['pony', 'female'], ['locs', 'female'], ['afro', 'female'], ['curly', 'female'], ['long', 'female'],
];

export function faceTraits(seed: number, gender: Gender) {
  const r = stream((Number.isFinite(seed) ? seed : 0) ^ 0x5bd1e995);
  const style = pickOfGender(STYLES, gender, r(), undefined, (s) => s[1])![0];
  return { style, gender, beard: gender === 'male' ? r() : 1 };
}

const path = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}"${extra}/>`;
const line = (d: string, c: string, w: number, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const dot = (x: number, y: number, r: number, fill: string, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${extra}/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${extra}/>`;
const curls = (pts: number[][], r: number, fill: string) => pts.map(([x, y, k = 1]) => dot(x, y, +(r * k).toFixed(1), fill)).join('');

const CAP = 'M31.5 46C29.5 30 37 20.5 50 20.5S70.5 30 68.5 46C67.5 41 66.5 37.5 64.5 35C58 36 46 35 40 32C37 34 34 38 31.5 46Z';
const PART = 'M31 50C28 30 36 19.5 50 19.5S72 30 69 50C67 42 65.5 36 62 33C57 31 53 29 51 26.5C47 32 40 35 36.5 36C34.5 39 32.5 44 31 50Z';

function back(s: Style, h: string, hd: string): string {
  switch (s) {
    case 'long': return path('M29 44C28 26 38 18.5 50 18.5S72 26 71 44C71 58 73 72 74 82C66 86 34 86 26 82C27 72 29 58 29 44Z', hd);
    case 'wave': return path('M29 44C27 26 38 18 50 18S73 26 71 44C74 52 70 58 75 65S74 78 78 84C66 90 34 90 22 84C26 78 21 72 25 65S26 52 29 44Z', hd);
    case 'bob': return path('M28.5 46C27 27 37 18.5 50 18.5S73 27 71.5 46L73 66C70 70 62 70 58 68H42C38 70 30 70 27 66Z', hd);
    case 'afro': return oval(50, 37, 28, 25, h) + curls([[26, 34], [74, 34], [32, 22], [68, 22], [42, 16], [58, 16], [27, 46], [73, 46]], 8, h) + line('M32 26C36 20 42 17 48 16.5', tint(h, '#ffffff', 0.14), 3);
    case 'bun': return dot(50, 15.5, 9.5, h) + line('M45 13C47 10.5 51 10 54 11.5', tint(h, '#ffffff', 0.18), 1.8);
    case 'pony': return path('M62 24C76 22 82 36 79 50C78 58 80 64 77 70C72 64 70 56 70 48C70 40 68 34 62 32Z', hd);
    case 'locs': return [30, 36, 42, 58, 64, 70].map((x, i) => line(`M${x} 36C${x + (x < 50 ? -3 : 3)} 52 ${x + (x < 50 ? -2 : 2)} 66 ${x + (x < 50 ? -4 : 4)} ${78 + (i % 2) * 5}`, hd, 7)).join('') + oval(50, 38, 22, 21, hd);
    case 'curly': return curls([[32, 36], [68, 36], [34, 28], [66, 28]], 8, hd);
    default: return '';
  }
}

function front(s: Style, h: string, hl: string, cloth: string): string {
  const shine = (d: string) => line(d, hl, 2, ' opacity=".7"');
  switch (s) {
    case 'crop': return path('M31.5 45C30 29 37 21 50 21S70 29 68.5 45C67.5 40 66.5 36.5 65 34.5C56 33 44 33 35 34.5C33.5 36.5 32.5 40 31.5 45Z', h) + shine('M40 26.5C45 24 52 23.5 57 24.5');
    case 'side': return path('M31.5 46C28.5 28 36 18.5 51 19C64 19.5 72 28 68.5 46C67.5 40 66.5 36 64 33.5C56 35.5 46 33 41 29.5C39 33 35 36 31.5 46Z', h) + shine('M45 24C51 22.5 58 24 62 27.5');
    case 'quiff': return path('M31.5 45C30 34 31 27 35 23C38 16 48 13.5 57 16C66 18.5 71 28 68.5 45C67.5 39 66 35 63.5 32.5C55 31 45 31 37 32.5C34 35 32.5 39 31.5 45Z', h) + shine('M40 23C45 19 52 18.5 58 20.5');
    case 'buzz': return path('M32.3 43C31.5 29 39 22.5 50 22.5S68.5 29 67.7 43C66.5 38 65 35 62.5 33C55 31 45 31 37.5 33C35 35 33.5 38 32.3 43Z', h, ' opacity=".88"');
    case 'curly': return path(CAP, h) + curls([[34, 33], [37, 26], [43, 22], [50, 20.5], [57, 22], [63, 26], [66, 33], [42, 30, 0.8], [50, 29, 0.85], [58, 30, 0.8]], 7, h) + curls([[42, 21], [54, 20], [62, 26]], 2.4, hl);
    case 'afro': return path('M32 42C31 28 39 22 50 22S69 28 68 42C66 36 63 32 58 31C53 30 47 30 42 31C37 32 34 36 32 42Z', h);
    case 'bob': return path('M30 56C27 30 36 19.5 50 19.5S73 30 70 56L67 60C67 50 67 42 65.5 35.5C58 37 44 37 35 35C33 42 33 50 33 60Z', h) + shine('M40 25.5C46 23 54 23 60 25.5');
    case 'long': return path('M27 82C28 64 27.5 42 31 32C35 23 42 19.5 50 19.5S65 23 69 32C72.5 42 72 64 73 82C70 84 66 84 64 82C66 70 68 44 63 35C58 32 54 30 51 27C47 33 41 36 37 37C32 46 34 70 36 82C34 84 30 84 27 82Z', h) + shine('M44 25C40 27 37 30 35.5 34') + shine('M56 25C60 26 63 29 65 33');
    case 'wave': return path('M30 68C26 60 31 54 29 46C27 30 37 19 51 19.5C65 20 73 30 71 46C69 54 74 60 70 68C66 64 68 58 66 52C65 44 66 38 62 34C54 36 45 33 40 29C38 34 35 38 34.5 44C33.5 52 36 60 30 68Z', h) + shine('M45 24.5C52 23 59 25 63 29');
    case 'bun': return path(PART, h) + shine('M44 25C40 27 37 30 35.5 34');
    case 'pony': return path('M31.5 47C29 30 37 20.5 50 20.5S71 30 68.5 47C67 40 65 35 61 32.5C54 31 46 31 39 32.5C35 35 33 40 31.5 47Z', h) + shine('M41 26C46 23.8 53 23.8 58 25.5') + dot(67, 28, 3, cloth);
    case 'locs': return path(CAP, h) + [36, 42, 48, 54, 60, 65].map((x, i) => line(`M${x} 23L${x + (x - 50) * 0.25} ${31 + (i % 2) * 3}`, h, 6.5)).join('') + line('M31 38C30 46 30 52 29.5 58M69 38C70 46 70 52 70.5 58', h, 6) + line('M44 24L43 29M56 24L57 29', hl, 1.6, ' opacity=".6"');
    case 'beanie': {
      const cd = tint(cloth, '#000000', 0.18);
      return path('M32 46C31.5 42 32 39 33 37H67C68 39 68.5 42 68 46C66.5 43 66 41 65 40H35C34 41 33.5 43 32 46Z', h)
        + path('M31 34C31 21 39 14.5 50 14.5S69 21 69 34Z', cloth)
        + `<rect x="29.5" y="28.5" width="41" height="9" rx="4.5" fill="${cd}"/>`
        + line('M36 31V35M41 31V35M46 31V35M51 31V35M56 31V35M61 31V35M65 31V35', '#000', 1.2, ' opacity=".12"');
    }
  }
}

function top(kind: number, c: string, sd: string): string {
  const cd = tint(c, '#000000', 0.2), body = path('M14 104C14 86 26 77 42 75H58C74 77 86 86 86 104Z', c);
  const shade = path('M62 76C76 79 86 88 86 104H66C68 94 67 84 62 76Z', '#000', ' opacity=".1"');
  switch (kind) {
    case 0: return body + shade + path('M41 75C43 82 57 82 59 75Z', sd) + line('M40.5 75.5C43 83.5 57 83.5 59.5 75.5', cd, 2.6);
    case 1: return path('M34 80C32 70 40 68 50 68S68 70 66 80Z', cd) + body + shade + path('M41 75C44 83 56 83 59 75Z', sd) + line('M38 76C42 85 58 85 62 76', cd, 4) + line('M46 83V93M54 83V93', '#f4f1ea', 1.6);
    case 2: return body + shade + path('M42 75L50 90L58 75Z', '#f4f1ea') + path('M42 75L50 90L44 104H36L38 84Z M58 75L50 90L56 104H64L62 84Z', cd);
    case 3: return body + shade + path('M43 75L50 84L57 75Z', sd) + path('M41 73.5L50 82L44 87L38 78Z M59 73.5L50 82L56 87L62 78Z', tint(c, '#ffffff', 0.35)) + line('M50 84V104', cd, 1.4);
    default: return body + shade + `<rect x="40" y="70" width="20" height="10" rx="5" fill="${cd}"/>`;
  }
}

export function faceMarkup(seed: number, gender: Gender = seedGender(Number.isFinite(seed) ? seed : 0)): string {
  const r = stream(Number.isFinite(seed) ? seed : 0);
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const si = Math.floor(r() * SKIN.length), skin = SKIN[si];
  const sd = tint(skin, '#5a2a14', 0.22), sdd = tint(skin, '#3a1a0c', 0.38);
  const { style, beard } = faceTraits(seed, gender);
  const grey = r() < 0.06;
  const hair = grey ? '#a9a6a2' : pick(si < 3 && style !== 'afro' && style !== 'locs' ? HAIR_LIGHT : HAIR_DARK);
  const hd = tint(hair, '#000000', 0.22), hl = tint(hair, '#ffffff', si < 3 ? 0.28 : 0.2);
  const bg = pick(BACKS), cloth = pick(CLOTH), hat = pick(CLOTH.slice(0, 8));
  const wear = Math.floor(r() * 5);
  const wide = (r() - 0.5) * 3, jaw = r() * 3;
  const f = (v: number) => +v.toFixed(1);
  const L = f(33 - wide / 2), R = f(67 + wide / 2);
  const faceD = `M${L} 44C${L} 31 40 24 50 24S${R} 31 ${R} 44C${R} ${f(56 + jaw)} ${f(60 + jaw)} 69 50 69S${L} ${f(56 + jaw)} ${L} 44Z`;
  const ink = '#2a1d18';
  const brow = grey ? '#7d7a76' : tint(hair, '#1c1410', 0.35);
  const glasses = r(), mouth = r(), extra = r(), eyes = r();

  let o = `<rect width="100" height="100" fill="${bg}"/>` + dot(78, 22, 30, '#fff', ' opacity=".28"') + '<g transform="translate(50 56) scale(1.1) translate(-50 -54)">';
  o += back(style, hair, hd);
  o += path('M43 60H57V78C54 82 46 82 43 78Z', sd) + path('M43 62H57V70C53 74 47 74 43 70Z', sdd, ' opacity=".55"');
  o += top(wear, cloth, sd);
  if (style === 'locs') o += line('M31 50C30 62 30 70 28 80M69 50C70 62 70 70 72 80', hair, 6.5);
  o += oval(L, 48, 3.6, 4.6, sd) + oval(R, 48, 3.6, 4.6, sd);
  o += path(faceD, skin);
  o += path(`M${R} 44C${R} ${f(56 + jaw)} ${f(60 + jaw)} 69 50 69C${f(58 + jaw / 2)} 64 ${f(R - 4)} 56 ${f(R - 3.5)} 40C${f(R - 2)} 36 ${R} 38 ${R} 44Z`, sd, ' opacity=".45"');

  const hasBeard = beard < 0.3;
  if (hasBeard) {
    const full = beard < 0.14;
    o += path(`M${L} 47C${f(L + 2)} 54 ${f(L + 5)} 56 40 56.5C45 55 55 55 60 56.5C${f(R - 5)} 56 ${f(R - 2)} 54 ${R} 47C${R} ${f(58 + jaw)} ${f(61 + jaw)} 71 50 71S${L} ${f(58 + jaw)} ${L} 47Z`, hair, full ? '' : ' opacity=".28"');
    if (full) o += oval(50, 59.5, 6.5, 3.6, skin);
  }
  o += oval(39.5, 54, 3.6, 2.4, '#e8705e', ` opacity="${si > 4 ? 0.16 : 0.2}"`) + oval(60.5, 54, 3.6, 2.4, '#e8705e', ` opacity="${si > 4 ? 0.16 : 0.2}"`);
  if (extra < 0.12 && si < 4) o += [[39, 52.5], [41.5, 54], [38.5, 55], [61, 52.5], [58.5, 54], [61.5, 55]].map(([x, y]) => dot(x, y, 0.7, sdd, ' opacity=".6"')).join('');

  if (eyes < 0.15) o += line('M40 47.5Q42.8 44.5 45.6 47.5M54.4 47.5Q57.2 44.5 60 47.5', ink, 2);
  else o += oval(42.8, 47, 2.1, 2.6, ink) + oval(57.2, 47, 2.1, 2.6, ink) + dot(43.5, 46.1, 0.75, '#fff') + dot(57.9, 46.1, 0.75, '#fff');
  const bw = gender === 'male' ? 2.3 : 1.8;
  o += line('M39.5 41.5Q42.8 39.6 46 41M54 41Q57.2 39.6 60.5 41.5', brow, bw);
  o += line('M50.3 48.5Q48.6 52.6 50.8 53', sdd, 1.7, ' opacity=".8"');

  const lip = si > 4 ? '#3a1712' : '#7a3328';
  if (mouth < 0.4) o += path('M44.5 57.5Q50 59 55.5 57.5Q54.5 63.5 50 63.5T44.5 57.5Z', lip) + path('M45.4 58.2Q50 59.4 54.6 58.2L54.2 59.8Q50 60.8 45.8 59.8Z', '#fff');
  else if (mouth < 0.85) o += line('M45 58Q50 62.5 55 58', lip, 2.1);
  else o += line('M46 59Q50.5 60.8 54.5 58', lip, 2.1);

  if (extra > 0.82 && gender === 'female') o += dot(f(L - 0.5), 53.5, 1.8, '#e8b84a') + dot(f(R + 0.5), 53.5, 1.8, '#e8b84a');
  o += front(style, hair, hl, hat);

  if (glasses < 0.22) {
    const g = glasses < 0.08 ? '#8a5a2b' : '#26262b';
    o += glasses < 0.12
      ? `<g fill="#fff" fill-opacity=".12" stroke="${g}" stroke-width="1.6"><circle cx="42.8" cy="47" r="5.4"/><circle cx="57.2" cy="47" r="5.4"/></g>`
      : `<g fill="#fff" fill-opacity=".12" stroke="${g}" stroke-width="1.8"><rect x="37" y="42.8" width="11.4" height="8.6" rx="3"/><rect x="51.6" y="42.8" width="11.4" height="8.6" rx="3"/></g>`;
    o += line(`M48.3 46.5Q50 45.5 51.7 46.5M37.4 46L${L} 45M62.6 46L${R} 45`, g, 1.5);
  }
  return `${o}</g>`;
}
