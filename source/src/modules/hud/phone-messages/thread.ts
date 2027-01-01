import './thread.css';
import { clicks } from '../dom.ts';
import type { AppHost, Contact, Control, KeyHint, Message, Page, PageSpec, Thread } from '../phone-os/api.ts';
import { nearest, type Focus } from '../phone-os/focus.ts';
import { div, el } from '../phone-os/kit.ts';
import { safe, viewing } from '../phone-os/os.ts';
import { attachment, attachmentState } from './attach.ts';
import { face as groupFace } from './list-avatar.ts';
import { composer } from './replies.ts';
import { visited, type Msg } from './shared.ts';
import { face, reaction, tail, typingDots } from './thread-art.ts';
import { elapsed, endOf, follows, freshOffer, layout, leads, offerKey, offerSig, people, receipt, shortName, spring, stranger, tapback, typist, type Row } from './thread-model.ts';

const readAt = new WeakMap<Message, number>();
const POP = spring(20, 0.26), GLIDE = spring(16, 0.08), BOUNCE = spring(20, 0.36);
const look = (c: Contact) => `${c.id}|${c.name}|${c.about ?? ''}|${c.color ?? ''}|${c.emoji ?? ''}|${c.gender ?? ''}|${JSON.stringify(c.glyph ?? '')}|${(c.members ?? []).join(',')}`;

interface Item { el: HTMLElement; col: HTMLElement; part: HTMLElement; stamp?: HTMLElement; stampKey: string; name?: HTMLElement; side?: HTMLElement; whoKey: string; react?: HTMLElement; reactKey: string; fit: boolean; bubble?: HTMLElement; media?: HTMLElement; mediaKey: string }

export function threadPage(x: Msg, app: AppHost, id: string): PageSpec {
  const { os } = x, { phone, ui } = os, M = x.store;
  let off = () => {}, queued = false, held: { f: HTMLElement | null; inFoot: boolean } | undefined, shown = false, closed = false;
  let page: Page | undefined, foot: HTMLElement | null = null;

  const list = div('pmt-list'), back = div('pmt-back'), count = div('pmt-count'), who = div('pmt-who');
  const head = div('pmt-head', back, who);
  const status = div('pmt-receipt'), statusWord = el('b'), statusTime = el('span');
  const typing = div('pmt-row pmt-in pmt-typingrow'), typingCol = div('pmt-col', div('pmt-part', typingDots()));
  const jumpN = div('pmt-jump-n'), jump = div('pmt-jump', ui.glyph('chevron-down'), jumpN);
  const items = new Map<number, Item>();
  const unread = new Set<number>();
  let card: HTMLElement | undefined, cardKey = '', headKey = '', typingKey = '', statusKey = '';
  let newest = -1, offer = '', wantFocus = false, cursor: number | null = null, heading = 0;
  let pinned = true, lastTop = 0, kept: number | null = null, eased = 0, unseen = 0, glide: Animation | undefined, glideBy = 0, glideAt = 0, goal: number | null = null;
  let watch: ResizeObserver | undefined;

  status.append(statusWord, statusTime);
  typing.append(typingCol); typing.setAttribute('aria-label', 'Typing');
  list.setAttribute('role', 'log');

  const contact = (c: string): Contact => M.get(c) ?? stranger(c);
  const thread = (): Thread => M.thread(id) ?? { contact: contact(id), messages: [], unread: 0, typing: false, replies: [] };
  const members = (c: Contact) => (c.members ?? []).map(contact);
  const portrait = (t: Thread, size: number) => (t.contact.members?.length ? groupFace(ui, M, t, size) : face(ui, t.contact, size));
  const linkable = () => { const a = phone.app('contacts'); return !!a && !!M.thread(id) && (!a.available || safe(() => a.available!(), false)); };
  const openContact = (c = id) => {
    if (!linkable()) return;
    if (x.info) x.info(app, c, id); else phone.open('contacts', { contact: c });
  };
  const hints: KeyHint[] = [];
  let hinted = '';
  const hint = () => {
    const f = page?.focused, away = !!f?.isConnected && !foot?.contains(f);
    hints.length = 0;
    if (offer && !away) hints.push({ keys: 'Enter', label: 'Reply' });
    else if (away) hints.push({ keys: 'Enter', label: 'Select' });
    if (linkable()) hints.push({ keys: 'E', pad: ['X'], label: 'Info' });
    hints.push({ keys: '⌫', label: 'Back' });
    const k = hints.map((q) => q.label).join();
    if (k !== hinted && page?.visible) { hinted = k; page.setHints?.([...hints]); }
  };
  const moving = () => !os.still && shown && !!page?.visible;

  const play = (e: Element, frames: Keyframe[], ms: number, delay = 0) =>
    moving() && e.animate ? e.animate(frames, { duration: ms, delay, easing: 'linear', fill: 'backwards' }) : undefined;
  const popIn = (e: HTMLElement, mine: boolean, delay = 0) => {
    e.style.transformOrigin = mine ? '100% 100%' : '0% 100%';
    play(e, POP.map((v, i) => ({ transform: `translateY(${((1 - v) * (mine ? 26 : 10)).toFixed(2)}px) scale(${(0.6 + 0.4 * v).toFixed(4)})`, opacity: Math.min(1, i / 4) })), 460, delay);
  };
  const fadeIn = (e: HTMLElement, delay = 0) => play(e, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 260, delay);
  const gliding = () => {
    if (!glide || glide.playState !== 'running') return 0;
    const k = Math.min(1, (performance.now() - glideAt) / 420);
    return glideBy * (1 - GLIDE[Math.round(k * (GLIDE.length - 1))]);
  };

  const press = (e: HTMLElement, label: string, run: () => void) => {
    e.setAttribute('role', 'button'); e.setAttribute('aria-label', label);
    e.addEventListener('mousedown', (ev) => ev.preventDefault());
    e.addEventListener('click', (ev) => { ev.stopPropagation(); run(); clicks.after(); });
  };
  back.append(ui.glyph('chevron-left'), count);
  press(back, 'Back', () => { phone.sound('back'); app.back(); });
  press(jump, 'Latest messages', () => { phone.sound('tap'); toEnd(true); });
  jump.hidden = true;

  function paintHead(t: Thread) {
    const c = t.contact, ms = members(c), link = linkable(), key = `${look(c)}#${ms.map(look).join('#')}#${link}`;
    const n = Math.max(0, M.unread - t.unread);
    const badge = n > 99 ? '99+' : n ? String(n) : '';
    if (count.textContent !== badge) count.textContent = badge;
    count.hidden = !n;
    if (key === headKey) return;
    headKey = key;
    const name = div('pmt-who-name', el('span', '', c.name), link ? ui.glyph('chevron') : null);
    const inner = div('pmt-who-in', portrait(t, 50), name);
    if (link) ui.tap(inner, () => openContact(), { key: 'pmt:contact', label: `${c.name}, contact info` });
    const had = !!page?.focused && who.contains(page.focused);
    who.replaceChildren(inner);
    if (had) { if (link) page!.focus(inner); else blur(); }
    page?.setTitle(c.name);
  }

  function emptyCard(t: Thread) {
    const c = t.contact, ms = members(c), link = linkable(), can = t.replies.length > 0;
    const key = `${headKey}#${can}`;
    if (card && key === cardKey) return card;
    cardKey = key;
    const names = ms.map((m) => m.name);
    const shownNames = names.map((n) => shortName(n, names));
    const rows = ms.slice(0, 4).map((m) => {
      const r = div('pmt-card-row', face(ui, m, 28), el('span', '', m.name), link ? ui.glyph('chevron') : null);
      return link ? ui.tap(r, () => openContact(m.id), { key: `pmt:m:${m.id}` }) : r;
    });
    if (link) rows.push(ui.tap(div('pmt-card-row pmt-card-info', ui.glyph('info'), el('span', '', ms.length ? 'Group Info' : 'View Contact')), () => openContact(), { key: 'pmt:info' }));
    card = div('pmt-card',
      div('pmt-card-face', portrait(t, ms.length ? 76 : 88)),
      div('pmt-card-name', c.name),
      c.about ? div('pmt-card-about', c.about) : ms.length ? div('pmt-card-about', ms.length > 4 ? people(shownNames) : `${ms.length + 1} people`) : null,
      rows.length ? div('pmt-card-box', ...rows) : null,
      div('pmt-card-note', div('pmt-card-kind', 'No messages yet'), can ? div('', 'Choose a message below to start chatting.') : null),
    );
    return card;
  }

  function make(r: Row): Item {
    const m = r.m, col = div('pmt-col'), e = div(`pmt-row ${m.mine ? 'pmt-out' : 'pmt-in'}`, col);
    e.dataset.msg = String(m.id);
    let part = div('pmt-part'), bubble: HTMLElement | undefined, media: HTMLElement | undefined;
    const mediaKey = m.attach ? attachmentState(x, m.attach) : '';
    if (m.attach) {
      const body = safe<HTMLElement | null>(() => attachment(x, app, m.attach!, m), null);
      if (body) { part = media = div('pmt-part pmt-media', body); part.dataset.type = m.attach.type; col.append(part); }
    }
    if (m.text) {
      bubble = r.big ? div(`pmt-jumbo pmt-jumbo-${r.big}`, m.text.trim()) : div('pmt-bubble', tail(), el('span', 'pmt-text', m.text));
      part = div('pmt-part', bubble);
      if (media && !leads(m.attach!)) { part.classList.add('pmt-mid'); col.prepend(part); } else col.append(part);
    }
    return { el: e, col, part, bubble, media, mediaKey, stampKey: '', whoKey: '', reactKey: '', fit: !bubble || !!r.big };
  }

  function redraw(it: Item, m: Message) {
    if (!it.media || !m.attach) return;
    const k = attachmentState(x, m.attach);
    if (k === it.mediaKey) return;
    it.mediaKey = k;
    const body = safe<HTMLElement | null>(() => attachment(x, app, m.attach!, m), null);
    if (body && it.media.firstElementChild) it.media.firstElementChild.replaceWith(body);
  }

  function dress(it: Item, r: Row, group: boolean, names: readonly string[], fresh: boolean) {
    const m = r.m, cl = it.el.classList;
    cl.toggle('pmt-first', r.first); cl.toggle('pmt-last', r.last);
    if (r.stamp) {
      const k = `${r.stamp.day}|${r.stamp.hour}`;
      it.stamp ??= div('pmt-stamp');
      if (k !== it.stampKey) { it.stampKey = k; it.stamp.replaceChildren(el('b', '', r.stamp.day), ` ${phone.fmt.clock(r.stamp.hour)}`); }
    } else if (it.stamp) { it.stamp.remove(); it.stamp = undefined; it.stampKey = ''; }

    const named = group && !m.mine;
    cl.toggle('pmt-led', named);
    if (named) {
      const c = contact(r.who), k = `${look(c)}#${shortName(c.name, names)}`;
      if (k !== it.whoKey) {
        it.whoKey = k;
        it.name?.remove(); it.side?.remove();
        it.name = div('pmt-name', shortName(c.name, names)); it.side = div('pmt-side', face(ui, c, 28));
        if (r.who !== id && M.get(r.who)) press(it.side, c.name, () => { if (linkable()) { phone.sound('tap'); openContact(r.who); } });
        it.col.prepend(it.name); it.el.prepend(it.side);
      }
    } else if (it.name) { it.name.remove(); it.side?.remove(); it.name = it.side = undefined; it.whoKey = ''; }

    const rk = m.reaction ?? '';
    if (rk !== it.reactKey) {
      it.reactKey = rk; it.react?.remove(); it.react = undefined;
      cl.toggle('pmt-reacted', !!rk);
      if (rk) {
        it.react = reaction(tapback(rk), rk, !m.mine);
        it.part.append(it.react);
        if (!fresh) play(it.react, BOUNCE.map((v, i) => ({ transform: `scale(${Math.max(0, v).toFixed(3)}) rotate(${((1 - v) * (m.mine ? 25 : -25)).toFixed(1)}deg)`, opacity: Math.min(1, i / 3) })), 480);
      }
    }
  }

  function fit() {
    if (!list.isConnected || !list.clientWidth) return;
    const todo = [...items.values()].filter((i) => !i.fit && i.bubble);
    if (!todo.length) return;
    const range = document.createRange(), sizes: [HTMLElement, number][] = [];
    for (const i of todo) {
      i.fit = true;
      const b = i.bubble!, w = b.offsetWidth;
      if (b.offsetHeight < 48 || !w) continue;
      range.selectNodeContents(b.lastElementChild!);
      const k = b.getBoundingClientRect().width / w || 1;
      let lo = Infinity, hi = -Infinity;
      for (const q of range.getClientRects()) if (q.width) { lo = Math.min(lo, q.left); hi = Math.max(hi, q.right); }
      const want = Math.ceil((hi - lo) / k) + 26;
      if (want > 60 && want < w - 2) sizes.push([b, want]);
    }
    for (const [b, w] of sizes) b.style.width = `${w}px`;
  }

  function sync() {
    const t = thread(), now = { hour: phone.hour(), at: phone.played }, by = typist(t, M), L = layout(t, now, by);
    const b = page!.body, live = moving();
    paintHead(t);

    let anchor: HTMLElement | undefined, was = 0;
    if (live || (!pinned && page!.visible)) {
      const top = b.scrollTop, bottom = top + b.clientHeight;
      for (const r of L.rows) {
        const e = items.get(r.m.id)?.el;
        if (!e) continue;
        if (pinned ? e.offsetTop < bottom : !anchor && e.offsetTop + e.offsetHeight > top) anchor = e;
      }
      if (anchor) was = anchor.offsetTop - top;
    }

    const names = L.group ? [...new Set([...(t.contact.members ?? []), ...L.rows.map((r) => r.who).filter(Boolean)])].map((c) => contact(c).name) : [];
    const order: HTMLElement[] = [], keep = new Set<number>(), born: [Item, Row][] = [];
    const first = newest < 0;
    if (!L.rows.length && by === null) order.push(emptyCard(t)); else card = undefined;
    list.classList.toggle('pmt-empty', !!card);
    list.classList.toggle('pmt-group', L.group);

    for (const r of L.rows) {
      const m = r.m;
      keep.add(m.id);
      let it = items.get(m.id);
      const fresh = !it;
      if (!it) { items.set(m.id, (it = make(r))); if (!first && m.id > newest) born.push([it, r]); } else redraw(it, m);
      if (m.mine) { if (!m.read) unread.add(m.id); else if (unread.delete(m.id) && elapsed(m, now) < 0.25) readAt.set(m, now.hour); }
      dress(it, r, L.group, names, fresh);
      if (it.stamp) order.push(it.stamp);
      order.push(it.el);
      if (r === L.receipt) {
        const [word, time] = receipt(m, phone.fmt.clock, readAt.get(m)), k = `${m.id}|${word}|${time}`;
        if (k !== statusKey) {
          statusKey = k; statusWord.textContent = word; statusTime.textContent = time ? ` ${time}` : '';
          if (live) fadeIn(status, fresh ? 180 : 0);
        }
        order.push(status);
      }
    }
    newest = Math.max(newest, 0, L.rows[L.rows.length - 1]?.m.id ?? 0);

    const started = by !== null && !typing.parentNode;
    if (by !== null) {
      const led = L.group && by !== id, c = contact(by), k = led ? look(c) : '';
      typing.classList.toggle('pmt-first', !L.typingJoins); typing.classList.add('pmt-last'); typing.classList.toggle('pmt-led', led);
      if (k !== typingKey) { typingKey = k; typing.querySelector('.pmt-side')?.remove(); if (led) typing.prepend(div('pmt-side', face(ui, c, 28))); }
      order.push(typing);
    }

    for (const k of items.keys()) if (!keep.has(k)) items.delete(k);
    const want = new Set<Element>(order);
    for (const e of [...list.children]) if (!want.has(e)) e.remove();
    order.forEach((e, i) => { if (list.children[i] !== e) list.insertBefore(e, list.children[i] ?? null); });
    fit();

    if (born.some(([, r]) => r.m.mine)) { pinned = true; goal = null; }
    if (!pinned) unseen += born.length;
    if (pinned) { if (goal === null) toEnd(false); }
    else if (anchor?.isConnected) { const d = anchor.offsetTop - b.scrollTop - was; if (d) { b.scrollTop += d; kept = b.scrollTop; if (goal !== null) { goal += d; eased += d; } } mark(); }
    paintJump();

    if (live) {
      born.slice(-6).forEach(([it, r], i) => {
        const delay = i * 70;
        for (const p of it.col.querySelectorAll<HTMLElement>('.pmt-part')) popIn(p, r.m.mine, delay);
        if (it.name) fadeIn(it.name, delay);
        if (it.side) fadeIn(it.side, delay);
        if (it.stamp) fadeIn(it.stamp, delay);
      });
      if (started) popIn(typingCol, false);
      if (pinned && anchor?.isConnected) slide(was - (anchor.offsetTop - b.scrollTop));
    }

    const k = offerKey(t);
    if (freshOffer(offer, k) && !(M.idle(id) && reading())) wantFocus = true;
    if (!k) wantFocus = false;
    offer = k;
    hint();
  }

  function slide(d: number) {
    if (Math.abs(d) < 1) return;
    const by = Math.max(-400, Math.min(400, d + gliding()));
    glide?.cancel();
    glideBy = by; glideAt = performance.now();
    glide = play(list, GLIDE.map((v) => ({ transform: `translateY(${(by * (1 - v)).toFixed(2)}px)` })), 420);
  }

  const end = () => { const b = page!.body; return endOf(list.offsetTop, list.offsetHeight, b.clientHeight, parseFloat(getComputedStyle(b).paddingBottom)); };
  const mark = () => { lastTop = page!.body.scrollTop; };
  function toEnd(smooth: boolean) {
    const b = page!.body, from = b.scrollTop;
    pinned = true; unseen = 0; goal = null; cursor = null;
    b.scrollTop = end(); mark();
    if (smooth && moving()) slide(Math.min(b.scrollTop - from, b.clientHeight * 0.6));
    paintJump();
  }
  function paintJump() {
    const far = !pinned && !!page && end() - page.body.scrollTop > 120;
    if (jump.hidden === far) jump.hidden = !far;
    const s = unseen ? String(unseen) : '';
    if (jumpN.textContent !== s) jumpN.textContent = s;
    jumpN.hidden = !unseen;
  }
  function scrolled() {
    const b = page!.body;
    if (!b.clientHeight || !page!.visible) return;
    if (goal === null) { pinned = follows(pinned, lastTop, b.scrollTop, end()); if (pinned) unseen = 0; }
    mark();
    paintJump();
  }
  function scrollTo(y: number) {
    const b = page!.body, to = Math.max(0, Math.min(end(), y));
    pinned = end() - to < 28;
    if (pinned) unseen = 0;
    if (os.still || Math.abs(to - b.scrollTop) < 2) { goal = null; b.scrollTop = to; mark(); }
    else { if (goal === null) eased = b.scrollTop; goal = to; }
    paintJump();
  }
  function ease(dt: number) {
    if (goal === null) return;
    const b = page!.body, to = pinned ? end() : Math.max(0, Math.min(end(), goal));
    eased += (to - eased) * (1 - Math.exp(-Math.max(dt, 1 / 120) * 18));
    if (Math.abs(to - eased) < 1) { eased = to; goal = null; }
    b.scrollTop = eased; mark();
    paintJump();
  }

  const nav = () => (page as (Page & { nav?: Focus }) | undefined)?.nav;
  const taps = (root: Element | null) => (root ? [...root.querySelectorAll<HTMLElement>('[data-tap]')].filter((e) => !e.closest('[hidden]') && e.getClientRects().length > 0) : []);
  const usable = (all: HTMLElement[]) => { const ok = all.filter((e) => !e.classList.contains('ph-off')); return ok.length ? ok : all; };
  function blur() { const n = nav(); if (n?.set) n.set(null); else page?.focused?.classList.remove('ph-focus'); }
  const focused = () => { const f = page?.focused; return f && f.isConnected && page!.el.contains(f) && f.classList.contains('ph-focus') ? f : null; };
  function aim(e: HTMLElement | null | undefined) {
    if (!e) return blur();
    const n = nav();
    if (n?.set) n.set(e, false); else page!.focus(e);
  }
  function firstReply(): HTMLElement | undefined {
    const all = taps(foot);
    if (!all.length) return;
    const auto = all.find((e) => e.hasAttribute('data-autofocus'));
    if (auto) return auto;
    const rs = thread().replies, ok = usable(all);
    return ok.find((e) => rs.some((r) => e.getAttribute('data-key') === r.id))
      ?? ok.find((e) => rs.some((r) => r.text && e.textContent?.includes(r.text)))
      ?? ok[0];
  }
  function reading() { const f = focused(); return !pinned || (!!f && !foot?.contains(f)); }
  function settle(before: HTMLElement | null, inFoot: boolean) {
    if (!page?.visible) return;
    if (wantFocus) {
      const r = firstReply();
      if (r) { wantFocus = false; aim(r); return; }
    }
    if (!before) { if (focused() && !focused()!.hasAttribute('data-autofocus')) blur(); return; }
    if (before.isConnected && page.el.contains(before)) return;
    const now = focused();
    if (inFoot) aim(offer ? (now && foot?.contains(now) ? now : firstReply()) : null);
    else if (!now || !list.contains(now)) aim(offer ? firstReply() : null);
  }

  function hold() {
    if (held || !page?.visible) return;
    const f = focused();
    held = { f, inFoot: !!f && !!foot?.contains(f) };
    queueMicrotask(release);
  }
  function release() {
    const was = held; held = undefined;
    if (!was || !page || closed || !page.visible) return;
    if (pinned && goal === null) toEnd(false);
    else if (kept !== null) { page.body.scrollTop = kept; mark(); }
    kept = null;
    settle(was.f, was.inFoot);
    hint();
  }
  function refresh() {
    queued = false;
    if (!page || closed || !page.visible) return;
    page.refresh();
    release();
  }
  const soon = () => { if (!queued) { queued = true; queueMicrotask(refresh); } };

  function steer(dir: -1 | 1): boolean {
    const b = page!.body, f = focused(), inFoot = taps(foot), top = goal ?? b.scrollTop, view = b.clientHeight, step = Math.round(view * 0.4);
    const move = (e: HTMLElement) => { aim(e); cursor = null; phone.sound('move'); };
    const pass = (to: number, from: number) => { blur(); cursor = from; scrollTo(to); };
    const v = b.getBoundingClientRect(), k = v.height / (b.offsetHeight || 1) || 1, shift = b.scrollTop - gliding();
    const hist = taps(list).map((e) => { const r = e.getBoundingClientRect(); return { e, a: (r.top - v.top) / k + shift, z: (r.bottom - v.top) / k + shift }; }).sort((p, q) => p.a - q.a);
    const header = taps(who)[0];
    const reach = (h: (typeof hist)[number]) => {
      move(h.e);
      if (h.a < top + 12) scrollTo(h.a - 16); else if (h.z > top + view - 12) scrollTo(h.z - view + 16);
    };
    const home = () => { if (!pinned) toEnd(true); const r = firstReply(); if (r) move(r); else { blur(); cursor = null; } };

    if (f && foot?.contains(f)) {
      const rest = inFoot.filter((e) => e !== f);
      if (nearest(f.getBoundingClientRect(), rest.map((e) => e.getBoundingClientRect()), dir < 0 ? 'up' : 'down') >= 0) return false;
      if (dir > 0) return true;
      cursor = null;
    }
    if (f && who.contains(f)) { if (dir < 0) return true; cursor = -1; }
    const at = f && list.contains(f) ? hist.findIndex((h) => h.e === f) : -1;
    const turned = at < 0 && cursor !== null && cursor >= 0 && heading !== dir;
    const here = at >= 0 ? hist[at].a : turned || cursor === null ? (dir < 0 ? (pinned && !turned ? Infinity : top + view) : top - 2) : cursor;
    heading = dir;
    if (dir < 0) {
      const h = at >= 0 ? hist[at - 1] : hist.findLast((q) => q.a < here - 1);
      if (h && h.z > top - step * 0.6) reach(h);
      else if (top > 2) pass(!h && top < step * 1.3 ? 0 : top - step, Math.min(here, top - step + view * 0.6));
      else if (h) reach(h);
      else if (header) move(header);
      return true;
    }
    const h = at >= 0 ? hist[at + 1] : hist.find((q) => (turned ? q.z > top + 20 : q.a > here + 1));
    if (h && h.a < top + view + step * 0.6) reach(h);
    else if (end() - top > (h ? 4 : step * 1.3)) pass(top + step, Math.max(here, top + step + view * 0.4));
    else home();
    return true;
  }

  function mount(p: Page) {
    page = p;
    p.el.insertBefore(head, p.body);
    p.body.append(list);
    p.body.after(div('pmt-dock', jump));
    foot = p.el.querySelector<HTMLElement>(':scope > .ph-footer');
    p.el.classList.toggle('pmt-still', os.still);
    p.body.addEventListener('scroll', scrolled, { passive: true });
    const free = () => { goal = null; cursor = null; };
    p.body.addEventListener('wheel', free, { passive: true });
    p.body.addEventListener('touchstart', free, { passive: true });
    if (typeof ResizeObserver === 'function') {
      watch = new ResizeObserver(() => { if (!p.visible) return; fit(); if (pinned && goal === null) toEnd(false); else paintJump(); });
      watch.observe(p.body); watch.observe(list);
      if (foot) watch.observe(foot);
    }
  }

  return {
    title: contact(id).name, large: false, style: 'plain', focus: 'none', className: 'pm-thread', hints,
    onShow() {
      viewing.thread = id; visited.set(app, id); M.markRead(id); phone.dismiss(`msg:${id}`);
      off(); off = M.onChange((c) => { if (c === id || M.thread(id)?.contact.members?.includes(c)) soon(); else paintHead(thread()); });
      fit();
      if (pinned) toEnd(false);
      else if (kept !== null) { page!.body.scrollTop = kept; mark(); }
      kept = null; held = undefined;
      shown = true;
      const f = focused();
      if (offer && (wantFocus || !f)) { wantFocus = false; aim(firstReply()); }
      else if (!f) aim(taps(foot).find((e) => e.hasAttribute('data-autofocus')));
      hint();
    },
    onHide() { off(); off = () => {}; shown = false; goal = null; glide?.cancel(); if (viewing.thread === id) viewing.thread = null; },
    onClose() { closed = true; off(); watch?.disconnect(); },
    frame(dt) { if (goal !== null) ease(dt); },
    live: () => `${offerSig(thread())}|${linkable()}|${phone.appearance}`,
    build(p) { if (!page) mount(p); hold(); sync(); return null; },
    footer: (p) => { const t = M.thread(id); return t ? composer(x, app, t, p) : null; },
    control(c: Control | null, e, p) {
      if (c === 'up' || c === 'down') { const r = steer(c === 'up' ? -1 : 1); hint(); return r; }
      if (c === 'select' && !focused()) { if (!e.repeat && offer) aim(firstReply()); return true; }
      if ((c === 'left' || c === 'right') && !focused()) return true;
      if (c === 'alt' && linkable()) { if (!e.repeat) { phone.sound('tap'); openContact(); } return true; }
      if (c === 'zoomIn' || c === 'zoomOut') {
        const f = focused();
        if (f && list.contains(f)) blur();
        cursor = null;
        scrollTo((goal ?? p.body.scrollTop) + (c === 'zoomIn' ? -0.8 : 0.8) * p.body.clientHeight);
        return true;
      }
      return false;
    },
  };
}
