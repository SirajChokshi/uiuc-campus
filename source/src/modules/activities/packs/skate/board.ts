import { MEDAL_COLOR } from '../../missions/career.ts';
import { climb, fmt, MEDALS, rankOf, title, type Hint, type Ladder } from './rules.ts';
import { fresh, nameCaps } from '../../../skate/keys-skate/hints.ts';

const CSS = `
.skate-challenge,.skate-calls{pointer-events:none;font-variant-numeric:tabular-nums}
.skate-own{position:absolute;inset:0;pointer-events:none;color:#f4f6f9;font:500 clamp(11px,1.6vmin,17px)/1.3 system-ui,sans-serif;--bg:rgba(11,15,23,.82);--display:system-ui;--muted:#a3adbb;--shade:0 1px 4px #000c}
.skate-own .skate-challenge{position:absolute;left:2%;top:22%;width:22em}
.skate-own .skate-calls{position:absolute;inset:0}
.skate-challenge{margin-top:.4em;align-self:flex-start;width:min(20em,100%);box-sizing:border-box;padding:.5em 1.4em .7em 1.1em;background:linear-gradient(90deg,rgba(9,14,25,.9),rgba(9,14,25,.78) 85%,rgba(9,14,25,.4));box-shadow:inset .22em 0 0 var(--c);opacity:0}
.skate-head{display:flex;align-items:baseline;justify-content:space-between;gap:.8em}
.skate-head b{font:italic 800 2.4em/1.05 var(--display);transform-origin:0 70%;white-space:nowrap}
.skate-head b small{margin-left:.35em;font:700 .45em/1 var(--display);letter-spacing:.05em;text-transform:uppercase;color:#cfd6e0}
.skate-head span{font:700 1.1em/1.2 var(--display);letter-spacing:.04em;text-transform:uppercase;text-align:right;color:#d6dce5}
.skate-track{position:relative;height:.4em;margin:.45em 0 .5em;background:rgba(255,255,255,.16);overflow:hidden}
.skate-track i{position:absolute;inset:0;transform-origin:0 50%;transform:scaleX(0);background:var(--c)}
.skate-track i.live{background:rgba(255,255,255,.45)}
.skate-track i.tick{width:2px;transform:none;background:rgba(11,15,23,.9)}
.skate-medals{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;font:700 1.05em/1.15 var(--display);letter-spacing:.04em;text-transform:uppercase}
.skate-medals div{opacity:.75;transition:opacity .2s}
.skate-medals div em{display:block;font-style:normal;font-weight:600;color:#d6dce5}
.skate-medals div.got{opacity:1}
.skate-medals div.got em{color:inherit}
.skate-now{position:absolute;left:50%;top:var(--pad,2%);transform:translateX(-50%);padding:.45em 2.4em .6em;text-align:center;width:max-content;max-width:42vw;box-sizing:content-box;opacity:0;background:linear-gradient(90deg,transparent,rgba(9,14,25,.84) 16%,rgba(9,14,25,.84) 84%,transparent);text-shadow:var(--shade)}
@media (max-aspect-ratio:4/3){.skate-now{top:60%;max-width:80vw;padding:.4em 1.2em}.skate-call{top:46%}}
.skate-now small{display:block;font:700 .95em/1.2 var(--display);letter-spacing:.1em;text-transform:uppercase;color:var(--c)}
.skate-now b{display:block;font:italic 800 1.9em/1.15 var(--display)}
.skate-now b:empty{display:none}
.skate-keys{display:flex;justify-content:center;flex-wrap:wrap;gap:.4em 1.3em;margin-top:.4em;font-weight:600;color:#e6eaf0}
.skate-now b:empty+.skate-keys{display:grid;grid-template-columns:auto auto;gap:.45em 1.6em}
.skate-keys.none{display:none!important}
.skate-keys>div{white-space:nowrap;display:flex;align-items:center;gap:.4em}
.skate-keys kbd{text-shadow:none}
.skate-own kbd{padding:0 .4em;border-radius:4px;background:#f4f6f9;color:#11151c;font:700 .86em/1.6 system-ui}
.skate-call{position:absolute;left:50%;top:24%;transform:translateX(-50%);padding:.4em 4em .6em;text-align:center;white-space:nowrap;opacity:0;background:linear-gradient(90deg,transparent,rgba(8,11,17,.62) 28%,rgba(8,11,17,.62) 72%,transparent);text-shadow:0 2px 10px rgba(0,0,0,.7),0 1px 2px #000}
.skate-call b{display:block;font:italic 800 3.6em/1.05 var(--display);text-transform:uppercase;letter-spacing:.02em;padding:0 .2em}
.skate-call span{display:block;margin-top:.3em;font-weight:600;font-size:1.2em;color:#f4f6f9}
.skate-call span:empty{display:none}
`;

const el = (cls: string, to: HTMLElement, tag = 'div') => { const e = document.createElement(tag); e.className = cls; to.append(e); return e; };
const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
const unit = (v: number) => Math.max(0, Math.min(1, v));

export class Board {
  private owned: HTMLElement[] = [];
  private panel: HTMLElement; private num: Text; private big: HTMLElement; private side: HTMLElement;
  private fill: HTMLElement; private live: HTMLElement; private marks: HTMLElement[];
  private now: HTMLElement; private who: HTMLElement; private ask: HTMLElement; private keys: HTMLElement; private keyed = '';
  private call: HTMLElement; private callBig: HTMLElement; private callSmall: HTMLElement;
  private ladder: Ladder; private best: number;
  private alpha = 0; private more = ''; private moreAt = -1; private shown = 0; private liveShown = 0; private score = 0; private extra = 0;
  private age = 9; private life = 0; private kick = 0; private asked = 9; private nowAlpha = 0; private rank = -1; private want = false;
  on = false;
  encore = 0;

  constructor(ui: HTMLElement, color: string, ladder: Ladder, best: number, unitName: string) {
    this.ladder = ladder; this.best = best;
    const hud = ui.querySelector<HTMLElement>('.gc-hud'), corner = hud?.querySelector<HTMLElement>('.gc-tl'), pins = hud?.querySelector<HTMLElement>('.gc-pins');
    let left = corner, over = pins;
    if (!hud || !left || !over) { left = over = el('skate-own', ui); ui.prepend(left); this.owned.push(left); }
    el('', over, 'style').textContent = CSS;
    const layer = el('skate-calls', over);
    this.owned.push(layer.previousElementSibling as HTMLElement, layer);
    layer.style.setProperty('--c', color);
    this.now = el('skate-now', layer); this.who = el('', this.now, 'small'); this.ask = el('', this.now, 'b'); this.keys = el('skate-keys none', this.now);
    this.call = el('skate-call', layer); this.callBig = el('', this.call, 'b'); this.callSmall = el('', this.call, 'span');

    this.panel = document.createElement('div');
    this.panel.className = 'skate-challenge';
    this.panel.style.setProperty('--c', color);
    if (left === corner && left.firstElementChild) left.firstElementChild.after(this.panel); else left.append(this.panel);
    this.owned.push(this.panel);
    const head = el('skate-head', this.panel);
    this.big = el('', head, 'b'); this.num = this.big.appendChild(document.createTextNode('0'));
    el('', this.big, 'small').textContent = unitName;
    this.side = el('', head, 'span');
    const track = el('skate-track', this.panel);
    this.live = el('live', track, 'i'); this.fill = el('', track, 'i');
    for (const k of [1, 2]) el('tick', track, 'i').style.left = `${(k / 3) * 100}%`;
    const row = el('skate-medals', this.panel);
    this.marks = ladder.map((t, i) => {
      const m = el('', row);
      m.style.color = MEDAL_COLOR[MEDALS[i]];
      m.textContent = title(MEDALS[i]);
      el('', m, 'em').textContent = fmt(t);
      return m;
    });
    this.set(0, 0);
  }

  set(score: number, extra: number) {
    if (score !== this.score) { this.kick = 1; this.num.data = fmt(score); }
    this.score = score; this.extra = extra;
    const r = rankOf(score, this.ladder);
    if (r !== this.rank) { this.rank = r; this.marks.forEach((m, i) => { m.classList.toggle('got', i < r); put(m.lastElementChild as HTMLElement, i < r ? '✓' : fmt(this.ladder[i])); }); }
    if (r === 3 && this.encore) {
      if (score !== this.moreAt) { this.moreAt = score; this.more = this.best > 0 && score > this.best ? 'New best!' : `Encore ${score - this.ladder[2]}/${this.encore}`; }
      put(this.side, this.more); return;
    }
    put(this.side, extra > 0 ? `+${fmt(extra)} on the line` : r < 3 ? `${fmt(this.ladder[r] - score)} to ${MEDALS[r]}` : this.best > score ? `Best ${fmt(this.best)}` : this.best && score > this.best ? 'New best!' : 'All medals won');
  }

  asking(who: string | null, text = '', hints: Hint[] = [], pad = false) {
    this.want = who !== null;
    if (who === null) return;
    if (this.ask.textContent !== text) { this.asked = 0; put(this.ask, text); }
    put(this.who, who);
    const key = `${pad}${fresh(hints).flat(2).join()}`;
    if (key === this.keyed) return;
    this.keyed = key;
    this.keys.replaceChildren();
    this.keys.classList.toggle('none', !hints.length);
    for (const [k, p, label] of hints) {
      const row = el('', this.keys);
      for (const n of pad ? p : k) {
        const cap = el('', row, 'kbd');
        cap.textContent = n;
        if (pad) { cap.className = 'gc-pad'; cap.dataset.b = n; }
      }
      row.append(label);
    }
    nameCaps(this.keys, hints, pad);
  }

  shout(text: string, sub = '', color = '#fff', secs = 1.4) {
    put(this.callBig, text); this.callBig.style.color = color; put(this.callSmall, sub);
    this.age = 0; this.life = secs;
  }

  tick(dt: number) {
    this.alpha = unit(this.alpha + (this.on ? 3 : -3) * dt);
    this.panel.style.opacity = this.alpha.toFixed(2);
    const k = 1 - Math.exp(-9 * dt);
    this.shown += (climb(this.score, this.ladder) - this.shown) * k;
    this.liveShown += (climb(this.score + this.extra, this.ladder) - this.liveShown) * k;
    this.fill.style.transform = `scaleX(${this.shown.toFixed(3)})`;
    this.live.style.transform = `scaleX(${this.liveShown.toFixed(3)})`;
    if (this.kick > 0) { this.kick = Math.max(0, this.kick - dt * 4); this.big.style.transform = `scale(${(1 + this.kick * 0.12).toFixed(3)})`; }

    this.nowAlpha = unit(this.nowAlpha + (this.want ? 4 : -4) * dt);
    this.asked += dt;
    this.now.style.opacity = this.nowAlpha.toFixed(2);
    const q = 1 - unit(this.asked / 0.3);
    this.ask.style.transform = this.keys.style.transform = `translateY(${(-q * q * 0.4).toFixed(2)}em)`;
    this.ask.style.opacity = this.keys.style.opacity = (1 - q * 0.8).toFixed(2);

    this.age += dt;
    this.call.style.opacity = (unit(this.age / 0.12) * unit((this.life - this.age) / 0.3)).toFixed(2);
    const e = 1 - unit(this.age / 0.25);
    this.call.style.transform = `translateX(-50%) scale(${(1 + e * e * 0.25).toFixed(3)})`;
  }
  remove() { for (const e of this.owned) e.remove(); }
}
