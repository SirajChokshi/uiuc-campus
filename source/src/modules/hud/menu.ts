import { peacefulRows } from '../../core/peaceful-keys/block.ts';
import { theftBlocked } from '../../core/peaceful-theft/guard.ts';
import { shown } from './keys-text/words.ts';
import { inUnits } from './move-guide/units.ts';
import { guardKeys } from './ninput/hasty.ts';
import type { MenuItem, MenuOptions } from './api.ts';
import { bindHold } from './nstory/hold.ts';
import type { App, Screen } from './app.ts';
import { button, device, h, hint, icon, Nav, row, say, text } from './dom.ts';
import { stepsUp, upRow } from './ninput/up.ts';
import { extendMenu } from './menu-extras.ts';

const recent = new Map<string, { index: number; top: number }>();
let lastPick = -Infinity;

export function menuScreen(app: App, title: string, items: MenuItem[], opts?: MenuOptions): Screen {
  const id = String(title ?? '').replace(/\(\$[\d,.]*\)/, '');
  const nav = new Nav('gc-list', app.sound);
  const close = () => app.close(s), gone = bindHold(title, close);
  const list = peacefulRows((items ?? []).filter(Boolean), !!app.ctx.services?.activities?.active, id);
  for (const it of list) nav.add(row(say(inUnits(String(it.label ?? ''), app.settings.metric, false)), it.detail && say(inUnits(String(it.detail), app.settings.metric, false))), () => {
    if (theftBlocked(it)) return;
    lastPick = app.ctx.time;
    recent.set(id, { index: nav.index, top: nav.el.scrollTop });
    try { it.run?.(); } catch (e) { console.error('[hud] menu item', e); }
    close();
  }, { disabled: !!it.disabled });
  if (!list.length) nav.note(text('div', 'gc-empty', 'Nothing available here.'));
  const up = upRow(list), leave = () => { if (up < 0) close(); else nav.items[up].run?.(); };
  const x = button('gc-iconbtn', close, icon('close'));
  x.setAttribute('aria-label', 'Close');
  const panel = h('div', 'gc-menu gc-surface', h('div', 'gc-head', text('h2', '', title), x), nav.el, h('div', 'gc-foot', hint(['↑', '↓'], 'Select'), hint('Enter', 'Confirm'), up < 0 ? hint('Esc', 'Close') : hint('Esc', 'Close', ['B'], 'Back')));
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', shown(String(title ?? '')));
  const el = h('div', 'gc-screen gc-menu-wrap', panel);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  const s: Screen = { el, key: (c, r) => { if (c !== 'Backspace') return nav.key(c, r); if (!r) leave(); return true; },
    back: () => (device.pad && stepsUp(app.ctx.input.pad) ? leave() : close()), onShow: () => {
    const m = recent.get(id);
    if (app.ctx.time - lastPick > 1) recent.clear();
    else if (m && nav.items[m.index] && !nav.items[m.index].disabled) { nav.el.scrollTop = m.top; nav.select(m.index); lastPick = -Infinity; return; }
    lastPick = -Infinity;
    nav.first();
    s.onClose = gone;
  } };
  s.key = guardKeys(list, () => app.ctx.time, s.key!);
  if (opts) extendMenu(s, nav, panel, list, opts, () => { lastPick = app.ctx.time; close(); });
  return s;
}
