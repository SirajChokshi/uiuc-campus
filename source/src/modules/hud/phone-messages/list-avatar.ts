import './list.css';
import type { Contact, Kit, Messages, Thread } from '../phone-os/api.ts';
import { faces, isGroup } from './list-model.ts';

const SPOTS: Record<number, [number, number, number][]> = {
  1: [[0.5, 0.5, 0.66]],
  2: [[0.37, 0.38, 0.52], [0.65, 0.65, 0.46]],
  3: [[0.4, 0.34, 0.46], [0.69, 0.6, 0.38], [0.36, 0.72, 0.3]],
};

export const REPLY = { path: 'M9.5 5L3.5 11l6 6M4 11h9.5a6.5 6.5 0 016.5 6.5V19' };

export function face(ui: Kit, book: Pick<Messages, 'get'>, t: Pick<Thread, 'contact' | 'messages'>, size: number): HTMLElement {
  const c: Contact = t.contact;
  if (!isGroup(c) || c.glyph || c.emoji) return ui.avatar({ name: c.name, color: c.color, glyph: c.glyph, emoji: c.emoji, gender: c.gender, size });
  const who = faces(t, book), spots = SPOTS[who.length];
  const box = ui.div('pml-group');
  box.style.width = box.style.height = `${size}px`;
  who.forEach((m, i) => {
    const [x, y, d] = spots[i], s = Math.round(size * d);
    const a = ui.avatar({ name: m.name, color: m.color, glyph: m.glyph, emoji: m.emoji, gender: m.gender, size: s });
    a.style.left = `${Math.round(size * x - s / 2)}px`;
    a.style.top = `${Math.round(size * y - s / 2)}px`;
    a.style.zIndex = String(3 - i);
    box.append(a);
  });
  return box;
}

export function typingDots(ui: Kit, still: boolean): HTMLElement {
  const dots = [0, 1, 2].map((i) => {
    const d = ui.el('i');
    if (!still) d.style.animationDelay = `${-((performance.now() - i * 180 + 1200) % 1200)}ms`;
    return d;
  });
  return ui.div(`pml-typing${still ? ' pml-still' : ''}`, ...dots);
}
