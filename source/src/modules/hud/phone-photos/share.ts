import type { AppHost, PageSpec, Photo } from '../phone-os/api.ts';
import { anim } from '../phone-os/motion.ts';
import { download } from './images.ts';
import { dayLabel, placeOf, recipients, send, sizeOf, type Recipient } from './model.ts';
import { G, type Env } from './shared.ts';

export async function saveOut(env: Env, p: Photo, say: (text: string, ok: boolean) => void) {
  const ok = await download(env.images, p);
  env.os.phone.sound(ok ? 'success' : 'error');
  say(ok ? 'Saved to computer' : 'Couldn’t save this photo', ok);
}

export function shareSheet(env: Env, app: AppHost, photo: Photo): PageSpec {
  const { ui, phone } = app, m = phone.messages, first = recipients(m, photo.id);
  const row = (r: Recipient, refresh: () => void) => {
    const c = r.contact;
    const trail = ui.div(`photos-send${r.sent ? ' sent' : ''}`, r.sent ? ui.glyph('check') : null, r.sent ? 'Sent' : 'Send');
    return ui.row({
      key: `to:${c.id}`, title: c.name, subtitle: r.sent ? 'Open in Messages' : c.about || (c.members?.length ? `${c.members.length + 1} people` : undefined),
      lead: ui.avatar({ name: c.name, color: c.color, glyph: c.glyph ?? (c.members?.length ? 'people' : undefined), emoji: c.emoji, gender: c.gender, size: 38 }),
      trail,
      run: () => {
        if (r.sent) { phone.open('messages', { thread: c.id }); return; }
        if (!phone.photos.get(photo.id)) { app.toast('Photo no longer available', 'photo'); return; }
        send(m, c.id, photo.id);
        phone.haptic(0.25);
        refresh();
        const done = app.top.el.querySelector(`[data-key="${CSS.escape(`to:${c.id}`)}"] .photos-send`);
        if (done) anim(done, [{ transform: 'scale(0.8)' }, { transform: 'none' }], 300, 'cubic-bezier(0.3, 1.5, 0.5, 1)');
      },
    });
  };
  return {
    title: 'Share', className: 'photos-share',
    build(p) {
      const sent = new Set(recipients(m, photo.id).filter((r) => r.sent).map((r) => r.contact.id));
      const all = first.map((r) => ({ ...r, sent: sent.has(r.contact.id) })), again = () => p.refresh();
      const recent = all.filter((r) => r.recent), rest = all.filter((r) => !r.recent);
      return [
        ui.div('photos-share-head', ui.div('photos-share-pic', env.images.img(photo.id, 'thumb')),
          ui.div('photos-share-text', ui.text(placeOf(photo), 'headline'), ui.text(`${dayLabel(photo.taken, Date.now())} · ${phone.fmt.clock(photo.hour)} · ${sizeOf(photo)}`, 'footnote', 'secondary'))),
        ui.section(null, ui.row({ key: 'save', title: 'Save to computer', glyph: G.save, color: 'blue', chevron: false,
          run: () => { p.close(); void saveOut(env, photo, (t, ok) => app.toast(t, ok ? 'check' : 'warning')); } })),
        recent.length ? ui.section({ title: 'Send in Messages' }, recent.map((r) => row(r, again))) : null,
        rest.length ? ui.section({ title: recent.length ? 'More contacts' : 'Send in Messages' }, rest.map((r) => row(r, again))) : null,
        all.length ? null : ui.section({ title: 'Send in Messages', footer: 'Once someone texts you, you can send them photos here.' }),
      ];
    },
  };
}
