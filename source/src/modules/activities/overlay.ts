export class Overlay {
  private countdown: HTMLElement;
  private finder: HTMLElement;
  private label: HTMLElement;
  private white: HTMLElement;
  private go = 0;
  private state = '';

  constructor(parent: HTMLElement) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    parent.prepend(root);
    const el = (css: string, to: HTMLElement = root) => { const e = document.createElement('div'); e.style.cssText = `position:absolute;pointer-events:none;${css}`; to.append(e); return e; };
    this.countdown = el('left:0;right:0;top:40%;text-align:center;color:#fff;font:900 italic 15vmin/1 system-ui,sans-serif;text-shadow:0 4px 0 #e84a27,0 6px 28px #000c;opacity:0');
    this.finder = el('inset:20vh 26vw;opacity:0;transition:opacity .25s;color:#fff;filter:drop-shadow(0 0 2px #000c)');
    for (const [v, h] of [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']]) el(`${v}:0;${h}:0;width:32px;height:32px;border-${v}:3px solid;border-${h}:3px solid`, this.finder);
    this.label = el('left:50%;top:-12px;transform:translateX(-50%);white-space:nowrap;max-width:80%;overflow:hidden;text-overflow:ellipsis;padding:4px 12px;border-radius:99px;background:#0c101acc;font:600 12px/16px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase', this.finder);
    this.white = el('inset:0;background:#fff;opacity:0');
  }

  count(text: string, k: number) {
    const e = this.countdown;
    e.textContent = text || 'GO!';
    e.style.opacity = '1';
    e.style.transform = `scale(${1 + Math.max(0, k - 0.75) * 2})`;
    this.go = text ? 0 : 1;
  }
  tick(dt: number) {
    if (this.go <= 0) return;
    this.go = Math.max(0, this.go - dt * 1.2);
    this.countdown.style.opacity = String(this.go);
    this.countdown.style.transform = `scale(${1.5 - this.go * 0.5})`;
  }
  hide() { this.go = 0; this.countdown.style.opacity = '0'; }

  viewfinder(on: boolean, locked: boolean, name: string) {
    const t = !on ? '' : locked ? `● In frame · ${name}` : `Aim at ${name}`;
    if (t === this.state) return;
    this.state = t;
    this.finder.style.opacity = on ? '1' : '0';
    if (!on) return;
    this.finder.style.color = locked ? '#6dffae' : '#fff';
    this.label.textContent = t;
  }
  flash() { this.white.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' }); }
}
