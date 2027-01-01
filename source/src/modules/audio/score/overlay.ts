import type { StationInfo } from '../api.ts';
import { clamp } from '../dsp.ts';

const COLORS: Record<string, string> = { lofi: '#c9a7ff', synth: '#ff6fb5', house: '#ff9a3c', jazz: '#f7c65a', folk: '#8fd67a', hiphop: '#ff6a5e', rock: '#6fb8ff' };
const LIFE = 3.2;

const CSS = `
.gcs-radio{position:absolute;left:50%;top:clamp(10px,2.6vmin,48px);transform:translateX(-50%);pointer-events:none;display:none;
 font:500 clamp(11px,calc(1.3vmin + 4.5px),28px)/1.3 "GC Sans","Segoe UI",system-ui,sans-serif;color:#f4f6f9;text-align:center;
 width:max-content;min-width:15em;max-width:min(26em,46vw);box-sizing:border-box;padding:.55em 1.4em .6em;border-radius:.3em;
 background:linear-gradient(180deg,rgba(11,15,23,.84),rgba(11,15,23,.7));box-shadow:0 .4em 1.4em rgba(0,0,0,.25);-webkit-font-smoothing:antialiased;user-select:none}
.gcs-radio.on{display:block}
.gcs-radio .top{display:flex;align-items:center;justify-content:center;gap:.5em;font:700 1em/1.2 "GC Display","Arial Narrow",system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--c)}
.gcs-radio .name{font:italic 700 1.75em/1.15 "GC Display","Arial Narrow",system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.05em}
.gcs-radio .song{color:#c9d0da;font-size:.95em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.gcs-radio .song:empty{display:none}
.gcs-radio .dial{display:flex;justify-content:center;gap:.3em;margin-top:.45em}
.gcs-radio .dial i{width:1.1em;height:.18em;border-radius:1px;background:rgba(255,255,255,.22)}
.gcs-radio .dial i.cur{background:var(--c);width:1.8em}
.gcs-radio .eq{display:inline-flex;align-items:flex-end;gap:.12em;height:.85em}
.gcs-radio .eq b{width:.16em;height:100%;background:currentColor;animation:gcs-eq .7s ease-in-out infinite alternate;transform-origin:bottom}
.gcs-radio .eq b:nth-child(2){animation-duration:.5s;animation-delay:-.2s}
.gcs-radio .eq b:nth-child(3){animation-duration:.8s;animation-delay:-.5s}
.gcs-radio.off .eq{display:none}
@keyframes gcs-eq{from{transform:scaleY(.3)}to{transform:scaleY(1)}}
@media (prefers-reduced-motion:reduce){.gcs-radio .eq b{animation:none;transform:scaleY(.7)}}
`;

const el = (cls: string, parent: HTMLElement, tag = 'div') => { const e = document.createElement(tag); if (cls) e.className = cls; parent.append(e); return e; };

export class RadioOverlay {
  private root: HTMLElement | null = null;
  private genre!: HTMLElement; private name!: HTMLElement; private song!: HTMLElement;
  private ticks: HTMLElement[] = [];
  private parent: HTMLElement | undefined;
  private stations: readonly StationInfo[];
  private age = LIFE;
  private life = LIFE;
  private title = '';
  private opacity = -1;
  private yielded = false;

  constructor(parent: HTMLElement | undefined, stations: readonly StationInfo[]) { this.parent = parent; this.stations = stations; }
  get visible() { return this.age < this.life; }

  private build() {
    if (!this.parent || typeof document === 'undefined') return null;
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    this.parent.prepend(host);
    el('', host, 'style').textContent = CSS;
    const root = (this.root = el('gcs-radio', host));
    root.setAttribute('role', 'status');
    const top = el('top', root), eq = el('eq', top, 'span');
    for (let i = 0; i < 3; i++) el('', eq, 'b');
    this.genre = el('', top, 'span');
    this.name = el('name', root); this.song = el('song', root);
    const dial = el('dial', root);
    for (let i = 0; i <= this.stations.length; i++) this.ticks.push(el('', dial, 'i'));
    return root;
  }

  show(st: StationInfo | null, title: string | null) {
    if (this.yielded || this.parent?.querySelector('.gc-radio')) return;
    const root = this.root ?? this.build();
    if (!root) return;
    const i = st ? this.stations.findIndex((s) => s.id === st.id) : this.stations.length;
    root.style.setProperty('--c', st ? COLORS[st.id] ?? '#f7bb45' : '#a3adbb');
    root.classList.toggle('off', !st);
    root.classList.add('on');
    this.place();
    this.genre.textContent = st ? st.genre : 'Radio';
    this.name.textContent = st ? st.name : 'Radio off';
    this.title = st ? title ?? '' : '';
    this.song.textContent = this.title;
    this.ticks.forEach((t, k) => t.classList.toggle('cur', k === i));
    this.age = 0.12; this.life = st ? LIFE : 1.8;
    this.paint();
  }

  private place() {
    const root = this.root!, obj = this.parent!.querySelector('.gc-obj');
    root.style.top = '';
    root.style.opacity = '0'; this.opacity = -1;
    const o = obj?.getBoundingClientRect();
    if (!o || !o.width) return;
    const r = root.getBoundingClientRect();
    if (o.right > r.left - 8 && o.bottom > r.top) root.style.top = `${Math.round(o.bottom + 12)}px`;
  }

  hide() { this.age = this.life; this.root?.classList.remove('on'); }

  update(dt: number, title: string | null, covered: boolean) {
    if (!this.root || this.age >= this.life) return;
    this.age += dt;
    if (covered || this.age >= this.life) { this.hide(); return; }
    if (title && title !== this.title && !this.root.classList.contains('off')) { this.title = title; this.song.textContent = title; }
    if (this.age > 0.6 && this.age - dt <= 0.6 && !this.root.classList.contains('off') && this.hudShows()) { this.yielded = true; this.hide(); return; }
    this.paint();
  }
  private hudShows() {
    const n = this.name.textContent ?? '';
    return !!n && !!this.parent!.querySelector('.gc-hud')?.textContent?.includes(n);
  }
  private paint() {
    const o = Math.round(clamp(Math.min(this.age / 0.25, (this.life - this.age) / 0.6)) * 50) / 50;
    if (o === this.opacity) return;
    this.opacity = o;
    this.root!.style.opacity = String(o);
    this.root!.style.transform = `translate(-50%,${((1 - o) * -0.5).toFixed(2)}em)`;
  }
}
