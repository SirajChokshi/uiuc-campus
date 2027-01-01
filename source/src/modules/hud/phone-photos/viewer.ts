import type { AppHost, Control, Page, PageSpec } from '../phone-os/api.ts';
import { anim } from '../phone-os/motion.ts';
import { FullView } from './full.ts';
import { infoPanel } from './info.ts';
import { dayLabel, ordered, placeOf, shared, Walk, type Scope } from './model.ts';
import { G, hintOf, setTool, tool, type Env } from './shared.ts';
import { shareSheet } from './share.ts';
import { Stage, Strip } from './stage.ts';

export function viewerPage(env: Env, app: AppHost, scope: Scope, id: string): PageSpec {
  const { ui, phone } = app, lib = phone.photos;
  const walk = new Walk(lib, ordered(lib.list, scope, Date.now()).map((p) => p.id), id);
  let page: Page, full: FullView | null = null, info = false, infoFor = '', inBar = false, off = () => {};

  const stage = new Stage(ui, env.images, walk, {
    moved: () => paint(),
    tap: () => { if (info) showInfo(false); else expand(); },
    flick: (d) => { if (d > 0) showInfo(true); else if (info) showInfo(false); else app.back(); },
  });
  const strip = new Strip(ui, env.images, walk, (i) => go(i));
  const title = ui.div('photos-cap-title'), sub = ui.div('photos-cap-sub');
  const back = tool(ui, 'chevron-left', 'Back', () => { phone.sound('back'); page.close(); }, 'back', 'photos-round');
  const grow = tool(ui, 'expand', 'Full screen', () => expand(), 'grow', 'photos-round');
  const share = tool(ui, G.share, 'Send', () => { const p = walk.photo; if (p) app.sheet(shareSheet(env, app, p)); }, 'share');
  const fav = tool(ui, 'heart', 'Favorite', () => favorite(), 'fav');
  const about = tool(ui, 'info', 'Info', () => showInfo(!info), 'info');
  const del = tool(ui, G.trash, 'Delete', () => remove(), 'del');
  const tools = [share, fav, about, del];
  const panel = ui.div('photos-info');
  panel.setAttribute('data-scroll', '');
  panel.hidden = true;
  const prev = tool(ui, 'chevron-left', 'Previous photo', () => go(walk.index - 1), 'prev', 'photos-arrow l');
  const next = tool(ui, 'chevron', 'Next photo', () => go(walk.index + 1), 'next', 'photos-arrow r');
  const root = ui.div('photos-view',
    ui.div('photos-view-top', back, ui.div('photos-cap', title, sub), grow),
    ui.div('photos-view-mid', stage.el, prev, next),
    strip.el, panel,
    ui.div('photos-bar', share, ui.div('photos-bar-mid', fav, about), del));

  function paint() {
    const p = walk.photo;
    if (!p) return;
    env.last = p.id;
    title.textContent = placeOf(p);
    sub.textContent = `${dayLabel(p.taken, Date.now())} · ${phone.fmt.clock(p.hour)}`;
    setTool(ui, fav, p.favorite ? 'heart-fill' : 'heart', p.favorite ? 'Unfavorite' : 'Favorite', p.favorite);
    setTool(ui, about, info ? G.infoFill : 'info', 'Info', info);
    prev.hidden = !walk.at(-1); next.hidden = !walk.at(1);
    root.classList.toggle('one', walk.length < 2);
    stage.paint(); strip.paint();
    if (info && infoFor !== p.id) fillInfo();
    full?.paint();
  }

  function fillInfo() {
    const p = walk.photo!, key = panel.contains(page.focused) ? page.focused!.dataset.key : '';
    infoFor = p.id;
    panel.replaceChildren(...infoPanel(env, app, p));
    if (key) { const to = panel.querySelector<HTMLElement>(`[data-key="${key}"]`) ?? panel.querySelector<HTMLElement>('[data-tap]'); if (to) page.focus(to); }
  }

  function go(i: number) {
    const d = i - walk.index;
    if (!d) return;
    if (!walk.go(i)) { stage.bump(d); return; }
    phone.sound('move');
    paint();
  }

  function favorite() {
    const p = walk.photo;
    if (!p) return;
    lib.favorite(p.id, !p.favorite);
    phone.sound('toggle'); phone.haptic(0.25);
    paint();
    if (full) full.pop(); else anim(fav.firstElementChild!, [{ transform: 'scale(0.6)' }, { transform: 'scale(1.3)' }, { transform: 'none' }], 320);
  }

  function remove() {
    const p = walk.photo;
    if (!p) return;
    app.confirm({
      title: 'Delete this photo?', destructive: true, action: 'Delete Photo',
      text: shared(phone.messages, p.id) ? 'It will be removed from your library and from Messages.' : 'This can’t be undone.',
      run: () => { void lib.remove(p.id).then(sync); },
    });
  }

  function sync() {
    if (!page) return;
    const was = walk.id;
    if (!walk.prune()) { full?.close(true); env.last = ''; if (page.visible) page.close(); return; }
    paint();
    if (walk.id !== was && stage.current) anim(stage.current, [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], 280);
  }

  function showInfo(on: boolean, keys = false) {
    if (on === info) return;
    info = on;
    root.classList.toggle('info', on);
    panel.hidden = !on;
    if (on) {
      fillInfo(); panel.scrollTop = 0;
      anim(panel, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], 320);
      anim(stage.el, [{ transform: 'translateY(60px) scale(1.15)' }, { transform: 'none' }], 320);
      if (keys) { const to = panel.querySelector<HTMLElement>('[data-key="info:go"]') ?? panel.querySelector<HTMLElement>('[data-tap]'); if (to) { inBar = false; page.focus(to); } }
    } else {
      infoFor = ''; panel.replaceChildren(); inBar = false;
      anim(stage.el, [{ transform: 'translateY(-60px) scale(0.85)' }, { transform: 'none' }], 320);
    }
    paint();
  }

  function expand() {
    if (full || !walk.photo) return;
    const host = page.el.closest<HTMLElement>('.gc-screen') ?? app.ctx.ui;
    inBar = false; root.classList.remove('bar');
    full = new FullView(env, app, walk, host, () => (stage.el.isConnected ? stage.el.getBoundingClientRect() : null), () => { full = null; paint(); }, favorite);
  }

  function enterBar(on: boolean) {
    inBar = on; root.classList.toggle('bar', on);
    if (on) { page.focus(fav); phone.sound('move'); }
  }

  function control(c: Control | null, code: string, repeat: boolean): boolean {
    if (full) { if (!c) return false; full.control(c, repeat, favorite); return true; }
    if (!c) { if (code === 'Delete' && !repeat) { remove(); return true; } return false; }
    const f = page.focused, inPanel = info && !!f && panel.contains(f);
    if (inBar && (!f || !tools.includes(f as HTMLDivElement))) enterBar(false);
    switch (c) {
      case 'left': case 'right': {
        const d = c === 'left' ? -1 : 1;
        if (inBar) { const to = tools[tools.indexOf(f as HTMLDivElement) + d]; if (to) { page.focus(to); phone.sound('move'); } }
        else go(walk.index + d);
        return true;
      }
      case 'prev': case 'next': go(walk.index + (c === 'prev' ? -1 : 1)); return true;
      case 'up':
        if (inBar) { enterBar(false); if (info) { const to = [...panel.querySelectorAll<HTMLElement>('[data-tap]')].pop(); if (to) page.focus(to); } }
        else if (!info) showInfo(true, true);
        else if (inPanel && panel.querySelector('[data-tap]') !== f) return false;
        else showInfo(false);
        return true;
      case 'down':
        if (inBar) return true;
        if (info && !inPanel) { const to = panel.querySelector<HTMLElement>('[data-tap]'); if (to) { page.focus(to); return true; } }
        if (inPanel && [...panel.querySelectorAll('[data-tap]')].pop() !== f) return false;
        enterBar(true);
        return true;
      case 'select':
        if (repeat) return true;
        if (inBar || inPanel) return false;
        phone.sound('tap'); expand();
        return true;
      case 'alt': if (!repeat) favorite(); return true;
      case 'alt2': if (!repeat) { phone.sound('tap'); showInfo(!info, true); } return true;
      case 'zoomIn': if (!repeat) expand(); return true;
      case 'zoomOut': if (!repeat) page.close(); return true;
      case 'back': return false;
      default: { const never: never = c; return never; }
    }
  }

  return {
    style: 'full', className: 'photos-viewer', focus: 'none',
    hints: [hintOf('←→', ['D-pad'], 'Browse'), hintOf('Enter', ['A'], 'Full screen'), hintOf('E', ['X'], 'Favorite'), hintOf('R', ['Y'], 'Info'), hintOf('↓', ['D-pad'], 'More'), hintOf('⌫', ['B'], 'Back')],
    build(p) { page = p; paint(); return root; },
    onShow() {
      off(); off = lib.onChange(() => queueMicrotask(sync));
      sync();
    },
    onHide() { off(); off = () => {}; full?.close(true); },
    onClose() { full?.close(true); strip.end(); },
    frame: (dt) => full?.frame(dt),
    control: (c, e) => control(c, e.code, e.repeat),
    onBack() {
      if (full) { full.back(); return true; }
      if (inBar) { enterBar(false); return true; }
      if (info) { showInfo(false); return true; }
    },
  };
}
