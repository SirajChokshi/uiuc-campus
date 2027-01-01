import { say } from '../../dom.ts';
import { companyEl, fitWidget } from '../../casey-objective/line.ts';
import type { WidgetSpec } from '../../phone-os/api.ts';
import { isXZ, money, timer } from '../../util.ts';
import { cover, skyOf } from './art.ts';
import { about, runHeading, runKey, share, shelfOf, timed, titles, upNext, type Board } from './model.ts';
import { badge, bar, where, type World } from './view.ts';
import { openingHeading } from './opening-label.ts';

export function widget(w: World): WidgetSpec {
  let kept: Board | undefined, at = -1e9;
  const pick = (fresh = false) => {
    const t = performance.now();
    if (fresh || !kept || t - at > 5000) { kept = w.board(); at = t; }
    return upNext(kept);
  };
  const line = () => {
    const o = w.now();
    if (!o) return '';
    return [o.progress ? say(o.progress) : '', isXZ(o.target) ? w.goal(o.target) : '', timed(o) ? timer(o.timeLeft!) : ''].filter(Boolean).join(' · ');
  };
  return {
    size: 'wide', order: 5,
    live: () => {
      const o = w.now();
      if (o) return `${runKey(w.A)}|${o.text}|${o.company ?? ''}|${line()}`;
      const a = pick();
      return a ? `${a.id}|${where(w, a)}|${openingHeading()}` : '';
    },
    build: () => {
      const ui = w.ui, o = w.now(), a = o ? w.A?.active ?? undefined : pick(true);
      const shelf = a ? shelfOf(a.kind) : 'story', seed = a?.id ?? 'none', n = a && shelf === 'story' ? about(a).chapter?.n : undefined;
      let body;
      if (o) {
        const s = share(o.progress), l = line();
        body = [ui.div('activities-wtop', ui.el('i', 'activities-pulse'), `${runHeading(w.A)} · ${o.title}`), ui.div('activities-wtitle small', say(o.text || o.title)), companyEl(o, w.A?.active),
          s !== null ? bar(ui, s, 'light') : null, l ? ui.div('activities-wmeta', l) : null];
      } else if (a) {
        const t = titles(a);
        body = [ui.div('activities-wtop', a.kind === 'intro' ? openingHeading() : kept?.lead ? 'Next in the story' : 'Up next'), ui.div('activities-wtitle', t.title),
          ui.div('activities-wrow', badge(ui, a, 28, false), ui.div('activities-wmeta', [t.kind, a.reward > 0 ? money(a.reward) : '', where(w, a)].filter(Boolean).join(' · ')))];
      } else body = [ui.div('activities-wtop', 'Activities'), ui.div('activities-wtitle small', 'Explore campus and check back later')];
      const e = ui.div('activities-widget', cover(shelf, seed, n), ui.div('activities-wbody', ...body));
      if (o) fitWidget(e, e.lastElementChild as HTMLElement);
      const ground = skyOf(shelf, seed, n)[4];
      e.style.background = ground; e.style.setProperty('--g', ground);
      return e;
    },
  };
}
