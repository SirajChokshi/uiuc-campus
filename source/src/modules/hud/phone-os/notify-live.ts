import type { LiveActivity } from './api.ts';
import { tap } from './focus.ts';
import { div, GLYPH_FOR, ico, iconOf, setText, tint } from './notify-view.ts';
import type { OS } from './os.ts';

export class LiveCard {
  readonly el: HTMLElement;
  private os: OS;
  private a: LiveActivity;
  private mark = div('nt-live-mark');
  private app = div('nt-live-app');
  private title = div('nt-live-title');
  private detail = div('nt-live-detail');
  private short = div('nt-live-short');
  private fill = div('nt-live-fill');
  private dot = div('nt-live-dot');
  private track = div('nt-live-track', div('nt-live-rail', this.fill), this.dot);
  private sig = '';

  constructor(os: OS, key: string, a: LiveActivity) {
    this.os = os; this.a = a;
    this.el = tap(div('ph-livecard', div('nt-live-row', this.mark, div('nt-live-main', this.app, this.title, this.detail), this.short), this.track),
      () => os.phone.open(this.a.app, this.a.params), { key: `l:${key}` });
    this.set(a);
  }

  set(a: LiveActivity) {
    this.a = a;
    const os = this.os, def = os.apps.get(a.app);
    const g = a.glyph ?? GLYPH_FOR[a.app] ?? def?.icon.glyph;
    const sig = `${a.app}|${a.color}|${typeof g === 'object' ? g.path : g}`;
    if (sig !== this.sig) {
      this.sig = sig;
      const c = a.color ?? (def?.tint && def.tint !== 'ink' ? def.tint : 'green');
      this.el.style.setProperty('--nt-c', c === 'ink' ? '#fff' : tint(os, c));
      this.mark.replaceChildren(g ? ico(os, g) : os.ui.appIcon(iconOf(os, a.app), 40));
      this.mark.classList.toggle('nt-bare', !g);
      this.dot.replaceChildren(ico(os, g ?? 'dot'));
    }
    setText(this.app, def?.name ?? ''); this.app.hidden = !def;
    setText(this.title, a.title);
    setText(this.detail, a.detail ?? ''); this.detail.hidden = !a.detail;
    setText(this.short, a.short ?? ''); this.short.hidden = !a.short;
    const has = typeof a.progress === 'number' && Number.isFinite(a.progress);
    this.track.hidden = !has;
    if (has) this.track.style.setProperty('--nt-v', String(Math.min(1, Math.max(0, a.progress!))));
  }
}
