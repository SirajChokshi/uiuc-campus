const CSS = `
.gc-trays{position:absolute;left:50%;top:13%;translate:-50% 0;font:500 clamp(11px,1.3vmin + 4.5px,28px)/1.3 system-ui,sans-serif;padding:.5em 1.3em .6em;min-width:18em;white-space:nowrap;text-align:center;border-radius:.35em;background:rgba(11,15,23,.78);color:#f4f6f9;pointer-events:none;--k:#5fc98a}
.gc-trays b{display:block;font:800 1.3em/1.15 var(--display,system-ui),sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--k)}
.gc-trays span{display:block;font-weight:600;min-height:1.3em}
.gc-trays p{display:flex;justify-content:center;gap:.25em;margin:.45em 0 .35em}
.gc-trays p i{width:1.5em;height:.5em;border-radius:.12em;background:#cfd5dc;box-shadow:inset 0 -.14em 0 #e8641c}
.gc-trays p i.off{background:rgba(255,255,255,.14);box-shadow:none}
.gc-trays u{display:block;height:.3em;margin-top:.4em;background:var(--k);transform-origin:left;transform:scaleX(var(--f,0))}
.gc-trays.warn{--k:#ff6b5e;box-shadow:0 0 0 .15em #ff6b5e}
.gc-trays.edge{--k:#f7bb45}
.gc-trays.go{--k:#6fd3ff}
.gc-open .gc-trays{visibility:hidden}
`;
export type Tone = '' | 'warn' | 'edge' | 'go';

export class TrayHud {
  private e?: HTMLElement; private title?: HTMLElement; private sub?: HTMLElement; private row?: HTMLElement;
  private was = '';
  constructor(ui: HTMLElement | undefined, most: number) {
    if (typeof document === 'undefined' || !ui) return;
    if (!ui.querySelector('#gc-trays-css')) { const s = document.createElement('style'); s.id = 'gc-trays-css'; s.textContent = CSS; ui.append(s); }
    const e = (this.e = document.createElement('div'));
    e.className = 'gc-trays';
    this.row = document.createElement('p');
    for (let i = 0; i < most; i++) this.row.append(document.createElement('i'));
    e.append((this.title = document.createElement('b')), this.row, (this.sub = document.createElement('span')), document.createElement('u'));
    (ui.querySelector('.gc-hud') ?? ui).append(e);
  }
  show(tone: Tone, title: string, sub: string, trays: number, lean: number, fill: number) {
    const e = this.e;
    if (!e) return;
    const key = `${tone}|${title}|${sub}|${trays}`;
    if (key !== this.was) {
      this.was = key; e.className = `gc-trays ${tone}`; this.title!.textContent = title; this.sub!.textContent = sub;
      [...this.row!.children].forEach((c, i) => { c.className = i < trays ? '' : 'off'; });
    }
    this.row!.style.transform = `translateX(${(lean * 1.2).toFixed(2)}em) rotate(${(lean * 6).toFixed(1)}deg)`;
    e.style.setProperty('--f', Math.max(0, Math.min(1, fill)).toFixed(2));
  }
  remove() { this.e?.remove(); this.e = undefined; }
}
