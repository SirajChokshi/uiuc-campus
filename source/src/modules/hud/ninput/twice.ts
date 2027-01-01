export class SecondClick<T = unknown> {
  private first: T | null = null;
  private gone: (t: T) => boolean;
  constructor(gone: (t: T) => boolean) { this.gone = gone; }

  drops(detail: number) { return detail > 1 && this.first !== null && this.gone(this.first); }

  outside(detail: number) {
    if (detail <= 1) this.first = null;
    return this.drops(detail);
  }

  click(target: T | null, detail: number) {
    if (this.drops(detail)) return true;
    this.first = target;
    return false;
  }
}

export function guardDoubleClicks(root: HTMLElement) {
  const g = new SecondClick<Element>((t) => !t.isConnected || !!t.closest('[hidden]'));
  root.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest('button, .gc-row') ?? e.target : null;
    if (g.click(t, e.detail)) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  addEventListener('mousedown', (e) => {
    if (!(e.target instanceof Node && root.contains(e.target)) && g.outside(e.detail)) e.stopPropagation();
  }, true);
}
