import './list.css';
import type { WidgetSpec } from '../phone-os/api.ts';
import { face, REPLY } from './list-avatar.ts';
import { awaiting, featured, lastOf, preview, shortName, signature, stamp } from './list-model.ts';
import type { Msg } from './shared.ts';

export function messagesWidget(x: Msg): WidgetSpec {
  const { phone, ui, ctx } = x.os, M = x.store;
  let shown = '';

  const read = () => {
    const f = featured(M.threads);
    if (!f) return undefined;
    const t = { ...f, typing: false };
    return { t, at: stamp(lastOf(t), { hour: phone.hour(), played: phone.played, scale: ctx.services.env?.timeScale }, phone.fmt.clock) };
  };

  const spec: WidgetSpec = {
    size: 'small', order: 25,
    params: () => (shown && M.thread(shown)?.messages.length ? { thread: shown } : undefined),
    live() { const r = read(); return r ? `${r.t.contact.id}|${signature(r.t, r.at, M)}` : ''; },
    build() {
      const r = read();
      if (!r) {
        shown = '';
        return (ui.div('pmw pmw-none', ui.div('pmw-mark', ui.glyph('message-fill')),
          ui.div('', ui.div('pmw-name', 'No Messages'), ui.div('pmw-text', 'Texts from campus show up here.'))));
      }
      const { t, at } = r, p = preview(t, M, phone.fmt.money), m = lastOf(t)!;
      shown = t.contact.id;
      return (ui.div('pmw',
        ui.div('pmw-top', ui.div('pmw-face', face(ui, M, t, 32), t.unread ? ui.el('i', 'pml-dot') : null),
          awaiting(t) ? ui.div('pmw-reply', ui.glyph(REPLY), 'Reply') : ui.div('pmw-time', at)),
        ui.div('pmw-main',
          ui.div('pmw-name', t.contact.name.length > 13 ? shortName(t.contact) : t.contact.name),
          ui.div(`pmw-bubble${m.mine && !m.reaction ? ' pmw-mine' : ''}`,
            ui.div('pmw-text', p.who && !m.mine ? `${p.who}: ` : null, p.glyph ? ui.glyph(p.glyph, 'pml-kind') : null, p.text)))));
    },
  };

  return spec;
}
