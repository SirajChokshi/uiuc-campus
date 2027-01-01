import type { Contact, Kit } from '../phone-os/api.ts';
import { div, el } from '../phone-os/kit.ts';
import type { Tapback } from './thread-model.ts';

const NS = 'http://www.w3.org/2000/svg';
function svg(cls: string, box: string, markup: string) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', box); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = markup;
  return s;
}

const TAIL = '<path d="M18 0V6C18 11.5 18.6 15.6 22.9 18.9C23.5 19.35 23.3 20 22.5 20C19.2 20 16.3 19.1 14.1 17.5C13.6 17.15 13 17.2 12.5 17.55C10.2 19.2 7.6 20 4.5 20H0V0Z"/>';
export const tail = () => svg('pmt-tail', '0 0 25 20', TAIL);

const THUMB = '<path d="M2.6 10.4h3.3v10.4H2.6a1.1 1.1 0 0 1-1.1-1.1v-8.2a1.1 1.1 0 0 1 1.1-1.1zM7.5 10.6l3.6-5.2c.7-1 1-2 1.1-3 .1-.8.7-1.2 1.5-1.1 1.5.2 2.4 1.6 2.2 3.4l-.5 3.9h4.3a2.3 2.3 0 0 1 2.2 2.9l-1.9 7.2a3 3 0 0 1-2.9 2.2h-5.4c-1.3 0-2.6-.4-3.6-1.1l-.6-.4z"/>';
const MARKS: Partial<Record<Tapback, string>> = {
  love: '<path d="M12 21.2C10.9 20.6 2 14.9 2 8.7 2 5.5 4.4 3.2 7.3 3.2c2 0 3.7 1.1 4.7 2.8 1-1.7 2.7-2.8 4.7-2.8 2.9 0 5.3 2.3 5.3 5.5 0 6.2-8.9 11.9-10 12.5z"/>',
  like: THUMB,
  dislike: `<g transform="matrix(1 0 0 -1 0 23)">${THUMB}</g>`,
  emphasize: '<path d="M6.2 3h3.9l-.8 12.2H7zM13.9 3h3.9L17 15.2h-2.3z"/><circle cx="8.15" cy="19.3" r="2.1"/><circle cx="15.85" cy="19.3" r="2.1"/>',
  question: '<path d="M12 16.2v-1.6c0-1.9 1-2.8 2.5-3.9 1.5-1.1 2.5-2.1 2.5-4C17 4.3 14.9 2.8 12.1 2.8 9.4 2.8 7.4 4.4 7.1 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="20.6" r="2.1"/>',
  laugh: '<text x="9.6" y="11.2" text-anchor="middle">HA</text><text x="14.4" y="21" text-anchor="middle">HA</text>',
};

export function reaction(kind: Tapback, text: string, mine: boolean) {
  const mark = MARKS[kind];
  const e = div(`pmt-react pmt-react-${kind}${mine ? ' pmt-react-mine' : ''}`, el('i', 'pmt-react-a'), el('i', 'pmt-react-b'),
    div('pmt-react-dot', mark ? svg('pmt-mark', '0 0 24 24', mark) : el('span', 'pmt-react-emoji', text)));
  e.setAttribute('role', 'img'); e.setAttribute('aria-label', `Reaction ${text}`);
  return e;
}

export const face = (ui: Kit, c: Contact, size: number) => ui.avatar({ name: c.name, color: c.color, glyph: c.glyph, emoji: c.emoji, gender: c.gender, size });

export const typingDots = () => div('pmt-bubble pmt-typing', el('i', 'pmt-puff-a'), el('i', 'pmt-puff-b'), el('b'), el('b'), el('b'));
