import type { AppIcon } from '../../../hud/phone-os/api.ts';

const C_ARC = 'M36.45 17.28A15 15 0 1 0 36.45 42.72';
const ARROW = 'M47.5 30 33.5 23.4l3.4 6.6-3.4 6.6z';

export const CABBY_ICON: AppIcon = {
  bg: ['#2c2d32', '#0a0a0c'], glyph: 'car', fg: '#a8e63a',
  svg: `<g fill="none" stroke-linecap="round" stroke-width="10">`
    + `<path d="${C_ARC}" stroke="#000" stroke-opacity=".5" transform="translate(0 1.8)"/>`
    + `<path d="${C_ARC}" stroke="#8ccb22"/>`
    + `<path d="${C_ARC}" stroke="#a8e63a" stroke-width="8.4" transform="translate(-.2 -.7)"/>`
    + `<path d="M33.06 13.00A17.6 17.6 0 0 0 11.96 23.98" stroke="#e2fab4" stroke-opacity=".75" stroke-width="1.8"/>`
    + `</g>`
    + `<g stroke-linejoin="round" stroke-width="2.8"><path d="${ARROW}" fill="#000" stroke="#000" opacity=".45" transform="translate(0 1.8)"/><path d="${ARROW}" fill="#fff" stroke="#fff"/></g>`,
};

const BOLT = 'M32.6 23.6 23.4 35.6h5.8l-1.8 8.6 9.4-12.6h-6z';

export const GIGS_ICON: AppIcon = {
  bg: ['#ffa04a', '#f04e16'], glyph: 'briefcase',
  svg: `<path d="M23 21v-4.2a4.3 4.3 0 0 1 4.3-4.3h5.4a4.3 4.3 0 0 1 4.3 4.3V21" fill="none" stroke="#fff3e6" stroke-width="4.4"/>`
    + `<rect x="10.5" y="21.6" width="39" height="28" rx="8" fill="#9c2a00" opacity=".28"/>`
    + `<rect x="10.5" y="19.8" width="39" height="28" rx="8" fill="#ffe6d2"/>`
    + `<path d="M10.5 27.8a8 8 0 0 1 8-8h23a8 8 0 0 1 8 8v10.6a8 8 0 0 1-8 8h-23a8 8 0 0 1-8-8z" fill="#fff"/>`
    + `<path d="${BOLT}" fill="#f2541b" stroke="#f2541b" stroke-width="2.2" stroke-linejoin="round"/>`,
};
