import './attach.css';
import type { AppHost, Attachment, Message } from '../phone-os/api.ts';
import { card } from './attach-cards.ts';
import { artOf, photoOf } from './attach-media.ts';
import { describe, read } from './attach-model.ts';
import type { Msg } from './shared.ts';

export function attachment(x: Msg, app: AppHost, a: Attachment, m: Message): HTMLElement {
  try { return card(x, app, read(a), m); } catch (e) {
    console.warn('[phone] attachment', e);
    const el = document.createElement('div');
    el.className = 'pm-attach pma pma-other pma-bare';
    el.textContent = 'Attachment unavailable';
    return el;
  }
}

export function attachmentState(x: Msg, a: Attachment): string {
  try {
    const c = read(a), { phone } = x.os;
    if (c.kind === 'photo') return `${!!photoOf(phone.photos, c.photo)}:${!!artOf(x, c.art)}`;
    if (c.kind === 'place') return phone.appearance;
    if (c.kind === 'link') return String(!!phone.app(c.app));
  } catch {   }
  return '';
}

export function summary(a: Attachment): string {
  return describe(a);
}
