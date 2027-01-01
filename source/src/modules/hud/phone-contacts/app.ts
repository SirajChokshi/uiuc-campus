import { bodyGender } from '../../activities/phone-offers/people.ts';
import type { Gender } from '../../characters/api.ts';
import type { AppHost, AppIcon, Child, Contact, Glyph, KeyHint, Message, Page, PageSpec, PhoneApp, Thread } from '../phone-os/api.ts';
import { safe, type OS } from '../phone-os/os.ts';
import { face, REPLY } from '../phone-messages/list-avatar.ts';
import { links } from '../phone-messages/shared.ts';
import { awaiting, coalesce, isGroup, lastOf, member, preview, stamp } from '../phone-messages/list-model.ts';
import { entries, entry, grouped, groupsWith, jump, myCard, nameParts, portrait, sentCount, shared, wins, type Entry, type Place, type SharedPhoto } from './book.ts';

const ICON: AppIcon = {
  bg: ['#f4f4f6', '#d9d9de'],
  svg: '<defs><linearGradient id="ct-i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9acb8"/><stop offset="1" stop-color="#858894"/></linearGradient>'
    + '<clipPath id="ct-c"><circle cx="26.5" cy="30" r="17"/></clipPath></defs>'
    + '<rect x="51" width="9" height="15" fill="#ff9f0a"/><rect x="51" y="15" width="9" height="15" fill="#34c759"/><rect x="51" y="30" width="9" height="15" fill="#0a84ff"/><rect x="51" y="45" width="9" height="15" fill="#bf5af2"/>'
    + '<rect x="50" width="1.2" height="60" fill="rgba(0,0,0,.12)"/>'
    + '<circle cx="26.5" cy="30" r="17" fill="url(#ct-i)"/><g clip-path="url(#ct-c)" fill="#fff"><circle cx="26.5" cy="25" r="6.4"/><ellipse cx="26.5" cy="43.5" rx="12.5" ry="9.5"/></g>',
};

type Art = (g: CanvasRenderingContext2D, w: number, h: number) => void;
const ME = 'You';

export function contactsApp(os: OS): PhoneApp {
  const { phone, ui, ctx } = os, M = phone.messages;
  const arts = () => (M as { arts?: Map<string, Art> }).arts;
  const has = { photo: (id: string) => !!phone.photos?.get(id), art: (n: string) => typeof arts()?.get === 'function' && arts()!.has(n) };
  const when = (m: Message | undefined) => stamp(m, { hour: phone.hour(), played: phone.played, scale: ctx.services.env?.timeScale }, phone.fmt.clock);
  const text = (id: string) => { phone.open('messages', { thread: id }); };
  const guests = new WeakMap<AppHost, { from?: string; open(id: string): void }>();
  const far = (p: Place) => { const me = phone.me(); return phone.fmt.dist(Math.hypot(p.at[0] - me[0], p.at[1] - me[1])); };

  const watch = (sig: () => string) => {
    let page: Page | undefined, drawn = '', off = () => {};
    const batch = coalesce(() => { if (page?.visible && sig() !== drawn) page.refresh(); });
    return {
      mark() { drawn = sig(); },
      on: {
        onShow(p: Page) {
          page = p; off();
          const a = M.onChange(() => batch.poke()), b = phone.photos?.onChange(() => batch.poke());
          off = () => { a(); b?.(); };
        },
        onHide() { off(); off = () => {}; batch.cancel(); },
        onClose() { batch.stop(); },
      },
    };
  };
  const brief = (t: Thread | undefined) => (t ? `${lastOf(t)?.id ?? ''}:${t.messages.length}:${t.unread > 0 ? 1 : 0}:${awaiting(t) ? 1 : 0}` : '');
  const look = (c: Contact) => `${c.id}:${c.name}:${c.about ?? ''}:${c.color ?? ''}:${c.emoji ?? ''}:${c.gender ?? ''}`;

  const picture = (id: string, size: 'thumb' | 'full', cls: string) => {
    const img = ui.el('img', cls);
    img.alt = ''; img.draggable = false;
    void phone.photos.url(id, size).then((u) => { if (u) img.src = u; }, () => {});
    return img;
  };
  const shot = (s: SharedPhoto, w: number, h: number, size: 'thumb' | 'full') => {
    if (s.photo) return picture(s.photo, size, 'ct-img');
    const c = ui.el('canvas', 'ct-img');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (g) safe(() => arts()?.get(s.art!)?.(g, w, h), undefined);
    return c;
  };

  const myGender = () => bodyGender(ctx.services.player?.character, ctx.services.characters) ?? undefined;
  const mySelfie = () => portrait(phone.photos?.list ?? [], myGender(), phone.load<Record<string, Gender>>('selfies', {}));
  const myFace = (size: number) => {
    const gender = myGender();
    const a = ui.avatar({ name: ME, glyph: 'person-fill', color: 'gray', size, gender });
    a.classList.add('ct-me-face');
    const p = mySelfie();
    if (p) a.append(picture(p.id, 'thumb', 'ct-img'));
    return a;
  };
  const faceOf = (e: Entry, size: number) => face(ui, M, { contact: e.contact, messages: e.thread?.messages ?? [] }, size);

  const facts = () => {
    const f = ctx.state.flags ?? {}, n = (k: string) => Number(f[`hud.${k}`]) || 0, A = ctx.services.activities;
    return myCard({
      money: ctx.state.money ?? 0, played: phone.played, won: wins(f, A?.list ?? []), visited: n('visited'), walked: n('walked'), driven: n('driven'), earned: n('earned'),
      contacts: entries(M).length, sent: sentCount(M.threads), photos: phone.photos?.list.length ?? 0, rep: safe(() => A?.reputation, undefined),
    }, phone.fmt);
  };

  const tile = (g: Glyph, label: string, run: () => void, o: { key: string; autofocus?: boolean; dot?: boolean }) =>
    ui.tap(ui.div('ct-tile', ui.div('ct-tile-icon', ui.glyph(g), o.dot ? ui.el('i', 'ct-tile-dot') : null), ui.div('ct-tile-label', label)), run, { key: o.key, autofocus: o.autofocus, label });

  const head = (page: Page, avatar: HTMLElement, name: string, about: string | undefined, tiles: Child[]) => {
    const h = ui.div('ct-head', ui.div('ct-head-face', avatar), ui.div(`ct-name${name.length > 24 ? ' ct-long' : ''}`, name), about ? ui.div('ct-about', about) : null, tiles.length ? ui.div('ct-tiles', ...tiles) : null);
    const c = avatar.style.getPropertyValue('--c');
    if (c) page.el.style.setProperty('--ct-c', c);
    return h;
  };
  const block = (title: string, ...kids: Child[]) => ui.div('ct-block', ui.div('ct-block-title', title), ...kids);
  const titled = (name: () => string) => ({
    onShow(p: Page) {
      if (p.state.bound) return;
      p.state.bound = true;
      p.setTitle(name());
      p.body.addEventListener('scroll', () => p.el.classList.toggle('ct-past', p.body.scrollTop > 150), { passive: true });
    },
  });

  const placeSheet = (app: AppHost, p: Place, by?: string): PageSpec => ({
    title: p.name, className: 'ct-sheet',
    build: () => [
      ui.map({ pins: [{ at: p.at, color: 'red' }], height: 190 }),
      ui.div('ct-place-meta', [p.detail, `${far(p)} away`, by].filter(Boolean).join(' · ')),
      ui.section(null,
        ui.row({ title: 'Directions', glyph: 'nav-fill', color: 'blue', chevron: false, autofocus: true, run: () => app.leave(() => phone.route(p.at, p.name)) }),
        ui.row({ title: 'Show on Map', glyph: 'map', color: 'green', chevron: false, run: () => phone.showMap(p.at, p.name) })),
    ],
  });

  const viewer = (e: Entry, list: SharedPhoto[], start: number): PageSpec => {
    let i = start;
    const go = (p: Page, d: number) => { const k = Math.max(0, Math.min(list.length - 1, i + d)); if (k !== i) { i = k; phone.sound('toggle'); p.refresh(); } return true; };
    return {
      title: 'Photos', className: 'ct-viewer',
      hints: list.length > 1 ? [{ keys: '←→', label: 'Browse' }, { keys: '⌫', label: 'Back' }] : [{ keys: '⌫', label: 'Back' }],
      control(c, _e, p) {
        if (c === 'left' || c === 'prev') return go(p, -1);
        if (c === 'right' || c === 'next') return go(p, 1);
      },
      build(p) {
        const s = list[i], who = s.m.mine ? ME : (s.m.by ? member(M, s.m.by) : e.contact).name;
        p.setTitle(list.length > 1 ? `${i + 1} of ${list.length}` : 'Photo');
        return [
          ui.div('ct-big', shot(s, 640, 480, 'full')),
          s.caption ? ui.div('ct-caption', s.caption) : null,
          ui.div('ct-byline', `${who} · ${when(s.m)}`),
          list.length > 1 ? ui.div('ct-pager',
            ui.iconButton('chevron-left', 'Previous photo', () => go(p, -1), { key: 'prev', disabled: i === 0 }),
            ui.iconButton('chevron', 'Next photo', () => go(p, 1), { key: 'next', disabled: i === list.length - 1, autofocus: true })) : null,
        ];
      },
    };
  };

  const personRow = (c: Contact, t: Thread | undefined, run?: () => void) =>
    ui.row({ key: `who:${c.id}`, title: c.name, subtitle: c.about, lead: face(ui, M, { contact: c, messages: t?.messages ?? [] }, 36), run });

  function card(app: AppHost, id: string, up?: string, first = false): PageSpec {
    const guest = guests.get(app);
    const talk = () => { if (!guest) text(id); else if (first && guest.from === id) app.back(); else guest.open(id); };
    const row = (c: Contact, t?: Thread, link = true) => personRow(c, t, link ? () => { if (c.id === up) app.back(); else app.push(card(app, c.id, id)); } : undefined);
    const w = watch(() => { const e = entry(M, id); return e ? `${look(e.contact)}|${brief(e.thread)}|${phone.photos?.list.length ?? 0}` : ''; });
    const top = titled(() => M.get(id)?.name ?? entry(M, id)?.contact.name ?? '');
    return {
      ...w.on, onShow(p) { w.on.onShow(p); top.onShow(p); },
      style: 'grouped', className: 'ct-card',
      build(page) {
        w.mark();
        const e = entry(M, id);
        if (!e) return ui.empty({ glyph: 'person', title: 'Contact Unavailable', text: 'This person isn’t in your contacts anymore.' });
        const { contact: c, thread: t } = e, m = t && lastOf(t), group = isGroup(c);
        const { places, photos } = shared(t?.messages ?? [], has);
        const near = places[0]?.place;
        const about = c.about || (group ? `${c.members!.length + 1} people` : undefined);
        const out: Child[] = [head(page, faceOf(e, 104), c.name, about, [
          tile('message-fill', 'message', talk, { key: 'message', autofocus: true, dot: !!t?.unread }),
          near ? tile('nav-fill', 'directions', () => app.leave(() => phone.route(near.at, near.name)), { key: 'go' }) : null,
          near ? tile('map', 'map', () => phone.showMap(near.at, near.name), { key: 'map' }) : null,
        ].filter(Boolean))];

        if (t && m) {
          const p = preview(t, M, phone.fmt.money), wait = awaiting(t);
          const label = wait ? 'waiting for your reply' : t.unread ? (t.unread > 1 ? `${t.unread} unread messages` : 'new message') : `last message · ${when(m)}`;
          out.push(ui.section(null, ui.tap(ui.div('ct-field',
            ui.div(`ct-label${wait ? ' ct-accent' : ''}`, wait ? ui.glyph(REPLY) : null, label),
            ui.div('ct-value ct-clamp', p.who ? `${p.who}: ` : m.mine ? 'You: ' : '', p.glyph ? ui.glyph(p.glyph, 'ct-kind') : null, p.text)), talk, { key: 'last' })));
        } else {
          out.push(ui.section(null, ui.div('ct-field', ui.div('ct-label', 'messages'), ui.div('ct-value ct-quiet', 'No messages yet. Say hi.'))));
        }

        if (group) {
          const known = new Set(entries(M).map((k) => k.contact.id));
          out.push(block('People', ui.section(null, c.members!.map((k) => row(member(M, k), undefined, known.has(k))))));
        }
        if (photos.length) {
          const few = photos.slice(0, 6);
          out.push(block('Photos', ui.div(`ct-photos${few.length === 1 ? ' ct-one' : few.length === 2 || few.length === 4 ? ' ct-two' : ''}`, ...few.map((s, i) => {
            const more = i === 5 ? photos.length - 6 : 0;
            return ui.tap(ui.div('ct-photo', shot(s, 320, 240, 'thumb'), more > 0 ? ui.div('ct-more', `+${more}`) : null), () => app.sheet(viewer(e, photos, i)), { key: s.key, label: s.caption || 'Photo' });
          }))));
        }
        if (places.length) {
          out.push(block('Places', ui.section(null, places.slice(0, 6).map(({ place, m: q }) => ui.row({
            key: `at:${place.name}`, title: place.name, subtitle: place.detail || (q.mine ? 'Shared by you' : when(q)), value: far(place),
            lead: ui.div('ct-pin', ui.glyph('pin')),
            run: () => app.sheet(placeSheet(app, place)),
          })))));
        }
        const groups = group ? [] : groupsWith(M.threads, id);
        if (groups.length) out.push(block('Groups in Common', ui.section(null, groups.map((g) => row({ ...g.contact, about: g.contact.about || `${g.contact.members!.length + 1} people` }, g)))));
        return out;
      },
    };
  }

  function mine(app: AppHost): PageSpec {
    const w = watch(() => JSON.stringify(facts()) + (mySelfie()?.id ?? '') + (myGender() ?? ''));
    const top = titled(() => ME);
    return {
      ...w.on, onShow(p) { w.on.onShow(p); top.onShow(p); },
      style: 'grouped', className: 'ct-card',
      build(page) {
        w.mark();
        const { stats, more, rep } = facts(), H = ctx.services.homes, home = safe(() => H?.current ?? H?.last ?? null, null);
        const here = phone.placeName();
        const link = (id: string, g: Glyph, label: string) => (phone.app(id) ? tile(g, label, () => phone.open(id), { key: id }) : null);
        return [
          head(page, myFace(104), ME, rep ? `${rep.title} · Level ${rep.level}` : 'Urbana-Champaign', [link('messages', 'message-fill', 'messages'), link('photos', 'photo', 'photos'), link('stats', 'chart', 'stats')].filter(Boolean)),
          ui.div('ct-stats', ...stats.map((s) => ui.div('ct-stat', ui.div('ct-stat-label', ui.glyph(s.glyph), s.label), ui.div('ct-stat-value', s.value)))),
          rep ? ui.section(null, ui.div('ct-field',
            ui.div('ct-label', 'campus rep'),
            ui.div('ct-rep', ui.div('ct-value', rep.title), ui.div('ct-rep-left', rep.left ? `${rep.left} to level ${rep.level + 1}` : 'Top level')),
            ui.progress(rep.share))) : null,
          ui.section(null,
            home ? ui.tap(ui.div('ct-field', ui.div('ct-label', 'home'), ui.div('ct-value ct-accent', home.address || home.name)), () => {
              if (home.spawn?.at) app.sheet(placeSheet(app, { type: 'place', at: home.spawn.at, name: home.name, detail: home.address !== home.name ? home.address : undefined }));
              else phone.open('homes');
            }, { key: 'home' }) : null,
            here ? ui.div('ct-field', ui.div('ct-label', 'current location'), ui.div('ct-value', here)) : null),
          ui.section(null, more.map(([k, v]) => ui.row({ title: k, value: v }))),
        ];
      },
    };
  }

  function root(app: AppHost): PageSpec {
    const want = app.params.contact;
    if (typeof want === 'string' && entry(M, want)) app.push(card(app, want));
    const w = watch(() => entries(M).map((e) => `${look(e.contact)}${e.thread?.unread ? '!' : ''}`).join('|') + (mySelfie()?.id ?? '') + (myGender() ?? ''));
    let firsts: HTMLElement[] = [], many = false, shown = false, rail: HTMLElement | undefined;
    const hints: KeyHint[] = [];

    return {
      ...w.on,
      onShow(p) {
        w.on.onShow(p);
        if (shown) return;
        shown = true;
        const el = typeof want === 'string' ? [...p.body.querySelectorAll<HTMLElement>('[data-key]')].find((e) => e.dataset.key === `c:${want}`) : undefined;
        if (el) p.focus(el);
      },
      title: 'Contacts', style: 'bleed', className: 'ct-list',
      hints,
      control(c, e, p) {
        const f = p.focused;
        if (c === 'alt') {
          const id = f?.dataset.contact;
          if (!id) return false;
          if (!e.repeat) text(id);
          return true;
        }
        if ((c === 'prev' || c === 'next') && many) {
          const sec = f?.closest<HTMLElement>('[data-sec]'), i = sec ? Number(sec.dataset.sec) : -1;
          const k = c === 'prev' && i === 0 ? -1 : jump(firsts.length, i, c === 'next' ? 1 : -1);
          const to = k < 0 ? p.body.querySelector<HTMLElement>('.ct-me') : firsts[k];
          if (to && to !== f) {
            p.body.scrollTop = k < 0 ? 0 : topIn(p.body, to.parentElement);
            p.focus(to); phone.sound('toggle');
          }
          return true;
        }
      },
      build(p) {
        w.mark();
        const list = entries(M), secs = grouped(list), lettered = !!secs[0]?.letter;
        p.body.dataset.inset = lettered ? '26' : '0';
        many = secs.length > 1;
        rail?.remove(); rail = undefined;
        hints.length = 0;
        hints.push({ keys: 'Enter', label: 'Open' });
        if (list.length) hints.push({ keys: 'E', pad: ['X'], label: 'Message' });
        if (many) hints.push({ keys: ['Q', 'C'], pad: ['LB', 'RB'], label: 'A–Z' });
        hints.push({ keys: '⌫', label: 'Back' });
        const me = ui.tap(ui.div('ct-me', myFace(58), ui.div('ct-me-main', ui.div('ct-me-name', ME), ui.div('ct-me-sub', 'My Card'))), () => app.push(mine(app)), { key: 'me' });
        firsts = [];
        if (!list.length) return [me, ui.div('ct-empty',
          ui.div('ct-empty-art', ui.div('ct-empty-side', ui.glyph('person-fill')), ui.div('ct-empty-mid', ui.glyph('person-fill')), ui.div('ct-empty-side', ui.glyph('person-fill'))),
          ui.div('ct-empty-title', 'No Contacts Yet'),
          ui.div('ct-empty-text', 'People you text with around campus will show up here.'))];

        const body = secs.map((s, i) => {
          const rows = s.entries.map((e) => {
            const c = e.contact, [bold, rest] = nameParts(c);
            const r = ui.tap(ui.div('ct-row', faceOf(e, 38),
              ui.div('ct-row-main', ui.div('ct-row-text', ui.div('ct-row-name', ui.el('b', '', bold), rest), c.about ? ui.div('ct-row-about', c.about) : null),
                e.thread?.unread ? ui.el('i', 'ct-dot') : null)), () => app.push(card(app, c.id)), { key: `c:${c.id}`, label: c.name });
            r.dataset.contact = c.id;
            return r;
          });
          firsts.push(rows[0]);
          const sec = ui.div('ct-sec', s.letter ? ui.div('ct-letter', s.letter) : null, ...rows);
          sec.dataset.sec = String(i);
          return sec;
        });
        if (lettered && secs.length > 3) {
          rail = ui.div('ct-index', ...secs.map((s, i) => {
            const l = ui.div('', s.letter);
            l.addEventListener('click', (ev) => { ev.stopPropagation(); p.body.scrollTop = topIn(p.body, body[i]); });
            return l;
          }));
          rail.setAttribute('aria-hidden', 'true');
          p.el.append(rail);
        }
        return [me, ui.div(`ct-book${lettered ? '' : ' ct-flat'}${rail ? ' ct-indexed' : ''}`, ...body), ui.div('ct-count', `${list.length} ${list.length === 1 ? 'Contact' : 'Contacts'}`)];
      },
    };
  }

  links.set(os, (app, id, from, open) => {
    if (!entry(M, id)) return false;
    guests.set(app, { from, open });
    app.push(card(app, id, undefined, true));
    return true;
  });

  return { id: 'contacts', name: 'Contacts', icon: ICON, order: 25, tint: 'blue', root };
}

function topIn(box: HTMLElement, el: HTMLElement | null) {
  if (!el) return 0;
  const b = box.getBoundingClientRect(), k = b.height / (box.offsetHeight || 1) || 1;
  return box.scrollTop + (el.getBoundingClientRect().top - b.top) / k - (parseFloat(getComputedStyle(box).paddingTop) || 0);
}
