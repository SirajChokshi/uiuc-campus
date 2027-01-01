import type { AppIcon, Glyph } from '../../phone-os/api.ts';

const f = (n: number) => String(Math.round(n * 100) / 100);
const pt = (c: number, r: number, a: number) => `${f(c + r * Math.cos(a))} ${f(c + r * Math.sin(a))}`;

export function cog(c: number, teeth: number, outer: number, inner: number, tip = 0.2, root = 0.3): string {
  const step = (Math.PI * 2) / teeth;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    d += `${i ? 'L' : 'M'}${pt(c, inner, a - step * root)}L${pt(c, outer, a - step * tip)}L${pt(c, outer, a + step * tip)}L${pt(c, inner, a + step * root)}`;
  }
  return `${d}Z`;
}
const disc = (c: number, r: number, ccw = false) => `M${f(c + r)} ${c}A${r} ${r} 0 1 ${ccw ? 0 : 1} ${f(c - r)} ${c}A${r} ${r} 0 1 ${ccw ? 0 : 1} ${f(c + r)} ${c}Z`;

const fill = (path: string): Glyph => ({ path, fill: true });
const line = (path: string): Glyph => ({ path });

const SPEAKER = 'M3 9.6C3 8.9 3.5 8.4 4.2 8.4h2.9l4.3-3.9c.7-.6 1.8-.1 1.8.8v13.4c0 .9-1.1 1.4-1.8.8l-4.3-3.9H4.2C3.5 15.6 3 15.1 3 14.4z';

export const G = {
  gear: fill(cog(12, 8, 10.6, 8.2, 0.2, 0.32) + disc(12, 3.6, true)),
  contrast: fill('M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2.2a7.8 7.8 0 0 0 0 15.6z'),
  moon: fill('M20.6 14.9A8.6 8.6 0 0 1 9.3 3.5a.8.8 0 0 0-1-1A9.6 9.6 0 1 0 21.6 16a.8.8 0 0 0-1-1.1z'),
  speaker: fill(SPEAKER),
  speakerLow: { body: fill(SPEAKER), waves: line('M16.4 9.2a4 4 0 0 1 0 5.6') },
  speakerHigh: { body: fill(SPEAKER), waves: line('M16 9.4a3.8 3.8 0 0 1 0 5.2M18.9 6.6a7.8 7.8 0 0 1 0 10.8') },
  muted: { body: fill(SPEAKER), waves: line('M16.5 9.5l5 5m0-5l-5 5') },
  wall: fill('M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm2.5 3.6a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zM5 17.6c0 .8.6 1.4 1.4 1.4h11.2c.8 0 1.4-.6 1.4-1.4v-1.4l-3.6-3.8a1.2 1.2 0 0 0-1.7 0l-3.5 3.6-1.6-1.5a1.2 1.2 0 0 0-1.6 0L5 16.4z'),
  pad: fill('M7.6 6h8.8c2.6 0 4.3 1.7 4.9 4.4l1.1 5c.5 2.3-.9 3.9-2.6 3.9-1.2 0-2-.6-2.8-1.6L15.6 16H8.4L7 17.7c-.8 1-1.6 1.6-2.8 1.6-1.7 0-3.1-1.6-2.6-3.9l1.1-5C3.3 7.7 5 6 7.6 6zm-.6 3v1.6H5.4v1.6H7v1.6h1.6v-1.6h1.6v-1.6H8.6V9zm9.6.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zm-2 2.4a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'),
  info: fill('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.3a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8zm-1.6 4.2h2.4c.3 0 .5.2.5.5v4.8h.9v1.7H10v-1.7h1.2v-3.6h-.8z'),
  person: fill('M12 4.6a4.3 4.3 0 1 1 0 8.6 4.3 4.3 0 0 1 0-8.6zM3 25v-2.5c0-4.4 4-7.4 9-7.4s9 3 9 7.4V25z'),
  bell: fill('M12 2.5c.8 0 1.4.6 1.5 1.3A6 6 0 0 1 18 9.6v3.6l1.7 2.4c.5.7 0 1.6-.8 1.6H5.1c-.8 0-1.3-.9-.8-1.6L6 13.2V9.6a6 6 0 0 1 4.5-5.8c.1-.7.7-1.3 1.5-1.3zM9.4 18.8h5.2a2.6 2.6 0 0 1-5.2 0z'),
  device: fill('M8.5 2h7A3 3 0 0 1 18.5 5v14a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3zm1.5 2.2a.8.8 0 0 0 0 1.6h4a.8.8 0 0 0 0-1.6z'),
  check: line('M5.5 12.5l4.3 4.3L18.5 7.5'),
  keyboard: line('M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm2 4h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8'),
};

function iconArt() {
  const spokes = [0, 1, 2].map((i) => { const a = (i * 2 * Math.PI) / 3 - Math.PI / 2; return `M${pt(30, 5, a)}L${pt(30, 15, a)}`; }).join('');
  return '<circle cx="30" cy="30.8" r="25.5" fill="#fff" opacity="0.35"/><circle cx="30" cy="30" r="25.5" fill="#34353a"/>'
    + `<path d="${cog(30, 28, 23.6, 20.6, 0.2, 0.32)}${disc(30, 17.4, true)}" fill="#e4e5ea"/>`
    + `<path d="${disc(30, 15)}${disc(30, 12.4, true)}" fill="#a9aab1"/>`
    + `<path d="${spokes}" stroke="#e4e5ea" stroke-width="3.6" stroke-linecap="round"/>`
    + '<circle cx="30" cy="30" r="6" fill="#e4e5ea"/><circle cx="30" cy="30" r="2.6" fill="#34353a"/>';
}

export const ICON: AppIcon = { bg: ['#b4b5bb', '#74757c'], svg: iconArt() };
