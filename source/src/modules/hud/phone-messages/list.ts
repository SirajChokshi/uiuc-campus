import './list.css';
import type { AppHost, Contact, KeyHint, Page, PageSpec, Thread } from '../phone-os/api.ts';
import { anim } from '../phone-os/motion.ts';
import { face, REPLY, typingDots } from './list-avatar.ts';
import { arrange, awaiting, coalesce, firstFocus, lastOf, preview, reachable, remover, shortName, signature, spoken, stamp, type Now, type Preview } from './list-model.ts';
import { visited, type Msg } from './shared.ts';

const COMPOSE = { path: 'M11 4H6.5A2.5 2.5 0 004 6.5v11A2.5 2.5 0 006.5 20h11a2.5 2.5 0 002.5-2.5V13M18.4 3.6a1.9 1.9 0 012.7 2.7L12 15.4l-3.6.9.9-3.6z' };

export function listPage(x: Msg, app: AppHost): PageSpec {
  const { phone, ui, still } = x.os, M = x.store, drop = remover(M);
  let off = () => {}, page: Page | undefined, shown = false, editing = false, drawn = '', tick = 2, hour = phone.hour();
  const cells = new Map<string, { sig: string; el: HTMLElement }>();
  const pins = ui.div('pml-pins'), rows = ui.div('pml-rows');
  const hints: KeyHint[] = [], canMore = !!drop || !!phone.app('contacts');

  const now = (): Now => ({ hour: phone.hour(), played: phone.played, scale: x.os.ctx.services.env?.timeScale });
  const when = (t: Thread, n: Now) => (t.typing && !t.messages.length ? '' : stamp(lastOf(t), n, phone.fmt.clock));
  const open = (id: string) => { app.push(x.thread(app, id)); };
  const info = (id: string) => { visited.set(app, id); if (x.info) x.info(app, id); else phone.open('contacts', { contact: id }); };
  const threadOf = (el: HTMLElement | null) => { const id = el?.dataset.thread; return id ? M.thread(id) : undefined; };

  const remove = (t: Thread) => app.confirm({
    title: `Delete conversation with ${t.contact.name}?`, text: 'These messages will be gone for good.', action: 'Delete', destructive: true,
    run() { drop?.(t.contact.id); phone.dismiss(`msg:${t.contact.id}`); page?.refresh(); },
  });
  const options = (t: Thread) => {
    const id = t.contact.id;
    app.sheet({
      title: t.contact.name, className: 'pml-sheet',
      build: (p) => [
        ui.section(null,
          t.unread ? ui.row({ title: 'Mark as Read', glyph: 'message-fill', chevron: false, run: () => { M.markRead(id); phone.dismiss(`msg:${id}`); p.close(); } }) : null,
          phone.app('contacts') ? ui.row({ title: t.contact.members?.length ? 'Group Info' : 'Contact Info', glyph: 'person-fill', color: 'gray', chevron: false, run: () => info(id) }) : null),
        drop ? ui.section(null, ui.row({ title: 'Delete Conversation', glyph: 'trash', color: 'red', tone: 'destructive', run: () => { p.close(); remove(t); } })) : null,
      ],
    });
  };
  const compose = () => app.sheet({
    title: 'New Message', className: 'pml-sheet',
    build: () => {
      const list = reachable(M.contacts).slice().sort((a, b) => a.name.localeCompare(b.name));
      return list.length ? ui.section({ title: 'To' }, list.map((c: Contact) => ui.row({
        key: c.id, title: c.name, subtitle: c.about, lead: face(ui, M, { contact: c, messages: [] }, 36), chevron: false, run: () => open(c.id),
      }))) : ui.empty({ glyph: 'people', title: 'No One to Text Yet', text: 'People you meet around campus show up here.' });
    },
  });

  const words = (p: Preview) => ui.div('pml-text',
    p.who ? `${p.who}: ` : null,
    p.glyph ? ui.glyph(p.glyph, 'pml-kind') : null,
    p.text);

  const row = (t: Thread, at: string) => {
    const p = preview(t, M, phone.fmt.money), wait = awaiting(t), id = t.contact.id;
    const text = words(p);
    if (wait) text.prepend(ui.el('span', 'pml-wait', ui.glyph(REPLY), 'Reply'));
    const el = ui.div(`pml-row${t.unread ? ' pml-unread' : ''}`,
      ui.div('pml-gutter', editing ? ui.div('pml-minus', ui.glyph('minus')) : t.unread ? ui.el('i', 'pml-dot') : null),
      face(ui, M, t, 46),
      ui.div('pml-main',
        ui.div('pml-head', ui.div('pml-name', t.contact.name), ui.div('pml-time', at), editing ? null : ui.glyph('chevron', 'pml-chev')),
        ui.div('pml-body', t.typing ? typingDots(ui, still) : text)));
    el.dataset.thread = id;
    return ui.tap(el, () => (editing ? remove(t) : open(id)), { key: id, label: spoken(t, p, at) });
  };

  const pin = (t: Thread, at: string) => {
    const p = preview(t, M, phone.fmt.money), wait = awaiting(t), id = t.contact.id;
    const bubble = t.typing ? ui.div('pml-pop pml-pop-dots', typingDots(ui, still))
      : t.unread && p.text ? ui.div('pml-pop', ui.div('pml-pop-text', p.glyph ? ui.glyph(p.glyph, 'pml-kind') : null, p.text)) : null;
    const el = ui.div(`pml-pin${t.unread ? ' pml-unread' : ''}`,
      ui.div('pml-pin-face', face(ui, M, t, 82), bubble, wait && !t.typing ? ui.div('pml-pin-wait', ui.glyph(REPLY)) : null),
      ui.div('pml-pin-name', t.unread ? ui.el('i', 'pml-dot') : null, ui.el('span', '', shortName(t.contact))));
    el.dataset.thread = id;
    return ui.tap(el, () => open(id), { key: id, label: spoken(t, p, at) });
  };

  const empty = () => {
    const can = reachable(M.contacts).length > 0;
    const art = ui.div('pml-empty-art',
      ui.div('pml-ghost pml-ghost-a', ui.el('i'), ui.el('i')),
      ui.div('pml-ghost pml-ghost-b', ui.el('i')));
    return ui.div('pml-empty', art,
      ui.div('pml-empty-title', 'No Messages'),
      ui.div('pml-empty-text', can ? 'Say hi to someone, or get out on campus. People will text when something’s up.' : 'Get out on campus. Friends and strangers will text when something’s up.'),
      can ? ui.button({ label: 'New Message', kind: 'tinted', size: 'medium', key: 'compose', run: compose })
        : phone.app('activities') ? ui.button({ label: 'Find Something to Do', kind: 'tinted', size: 'medium', key: 'find', run: () => phone.open('activities') }) : null);
  };

  const read = () => {
    const threads = M.threads, n = now(), { pinned, rest } = arrange(threads, M.contacts);
    const can = reachable(M.contacts).length > 0;
    const sigs = new Map<string, [string, string]>();
    for (const t of [...pinned, ...rest]) { const at = when(t, n); sigs.set(t.contact.id, [at, signature(t, at, M)]); }
    const sig = `${editing}${can}|${pinned.map((t) => t.contact.id + sigs.get(t.contact.id)![1]).join('|')}#${rest.map((t) => t.contact.id + sigs.get(t.contact.id)![1]).join('|')}`;
    return { threads, pinned, rest, can, sigs, sig };
  };
  let view = read();

  const fill = (box: HTMLElement, list: Thread[], kind: string, make: (t: Thread, at: string) => HTMLElement, seen: Set<string>) => {
    const before = new Map<HTMLElement, number>();
    if (!still && box === rows && box.isConnected) for (const e of box.children as HTMLCollectionOf<HTMLElement>) before.set(e, e.offsetTop);
    const moved: [HTMLElement, number | undefined][] = [];
    const els = list.map((t) => {
      const id = t.contact.id, [at, s] = view.sigs.get(id)!, sig = `${kind}${editing}${s}`, old = cells.get(id);
      seen.add(id);
      if (old?.sig === sig) { moved.push([old.el, before.get(old.el)]); return old.el; }
      const el = make(t, at);
      cells.set(id, { sig, el });
      moved.push([el, old ? before.get(old.el) : undefined]);
      return el;
    });
    box.replaceChildren(...els);
    return moved;
  };

  const batch = coalesce(() => { if (page?.visible && read().sig !== drawn) page.refresh(); });

  return {
    title: 'Messages', style: 'bleed', className: 'pml', hints,
    onShow(p) {
      page = p;
      off(); off = M.onChange(() => batch.poke());
      if (!shown) {
        shown = true;
        const want = typeof app.params.thread === 'string' && cells.has(app.params.thread) ? app.params.thread : firstFocus(M.threads);
        const el = want && cells.get(want)?.el;
        if (el) p.focus(el);
      }
      const left = visited.get(app), back = left && cells.get(left)?.el;
      visited.delete(app);
      if (back && back !== p.focused) p.focus(back);
    },
    onHide() { off(); off = () => {}; batch.cancel(); },
    onClose() { batch.stop(); cells.clear(); },
    onBack(p) { if (editing) { editing = false; p.refresh(); return true; } },
    frame(dt) {
      if ((tick -= dt) > 0) return;
      tick = 2;
      const h = phone.hour();
      if (Math.abs(h - hour) > 1) batch.poke();
      hour = h;
    },
    control(c, e, p) {
      if (c === 'alt') {
        const t = canMore ? threadOf(p.focused) : undefined;
        if (t && !e.repeat && !editing) options(t);
        return !!t;
      }
      if (c === 'alt2' && view.can && !editing) { if (!e.repeat) compose(); return true; }
      if (!c && e.code === 'Delete' && drop) {
        const t = threadOf(p.focused);
        if (t && !e.repeat) remove(t);
        return !!t;
      }
    },
    actions(p) {
      const out: HTMLElement[] = [];
      if (drop && view.rest.length) out.push(ui.tap(ui.div(`pml-edit${editing ? ' on' : ''}`, editing ? 'Done' : 'Edit'), () => { editing = !editing; p.refresh(); }, { key: 'edit' }));
      if (view.can && !editing) out.push(ui.tap(ui.div('pml-compose', ui.glyph(COMPOSE)), compose, { key: 'new', label: 'New Message' }));
      return out;
    },
    build(p) {
      view = read();
      if (!view.rest.length && editing) { editing = false; view = read(); }
      drawn = view.sig;
      p.el.classList.toggle('pml-editing', editing);
      const any = view.pinned.length + view.rest.length > 0;
      hints.length = 0;
      if (editing) hints.push({ keys: 'Enter', label: 'Delete' }, { keys: '⌫', label: 'Done' });
      else {
        hints.push({ keys: 'Enter', label: any ? 'Open' : 'Select' });
        if (any && canMore) hints.push({ keys: 'E', pad: ['X'], label: 'More' });
        if (view.can && any) hints.push({ keys: 'R', pad: ['Y'], label: 'New' });
        hints.push({ keys: '⌫', label: 'Back' });
      }
      if (!any) { cells.clear(); pins.replaceChildren(); rows.replaceChildren(); return empty(); }

      const seen = new Set<string>(), live = rows.isConnected;
      fill(pins, view.pinned, 'p', pin, seen);
      pins.classList.toggle('pml-talk', !!pins.querySelector('.pml-pop'));
      const moved = fill(rows, view.rest, 'r', row, seen);
      for (const id of cells.keys()) if (!seen.has(id)) cells.delete(id);
      if (live && !still && p.visible) queueMicrotask(() => {
        for (const [el, was] of moved) {
          if (was === undefined) anim(el, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], 280);
          else if (Math.abs(was - el.offsetTop) > 1) anim(el, [{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: 'none' }], 320);
        }
      });
      return [view.pinned.length ? pins : null, rows];
    },
  };
}
