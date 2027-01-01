import './pauserun.css';
import type { App } from '../app.ts';
import { h, row, say, text, type Nav } from '../dom.ts';
import { companyEl } from '../casey-objective/line.ts';
import { pausedRun, type RunChoice } from './run.ts';

const asking = new WeakMap<HTMLElement, RunChoice>();

export function offerRun(app: App, menu: HTMLElement, nav: Nav, open: (page: string) => void) {
  const run = pausedRun(app.ctx.services, app.goal.target ? app.goal.shown(app.settings.metric) : '', (why) => app.toast(why));
  if (!run) return;
  const card = h('div', 'gc-run', text('div', 'gc-eyebrow', 'In progress'), text('div', 'gc-run-title', run.title),
    run.text ? text('p', '', say(run.text)) : null, companyEl(run, app.ctx.services.activities?.active), run.facts ? text('div', 'gc-run-facts', say(run.facts)) : null);
  if (app.goal.color) card.style.setProperty('--c', app.goal.color);
  menu.classList.add('gc-running');
  nav.el.before(card);
  for (const c of run.choices) {
    const el = row(c.label, c.blocked);
    el.classList.add('gc-run-row');
    nav.add(el, () => { asking.set(menu, c); open(c.ask); }, { disabled: !!c.blocked });
  }
}

export function confirmRun(app: App, menu: HTMLElement, body: HTMLElement, list: () => Nav, back: () => void) {
  const c = asking.get(menu);
  if (!c) return false;
  asking.delete(menu);
  body.append(text('p', 'gc-lead', c.warn));
  const n = list();
  n.add(row('Keep going'), back);
  n.add(row(c.yes), () => { app.closeAll(); c.run(); });
  return true;
}
