export class MapAction {
  private start: (() => void) | null = null;
  private label: ChildNode | null = null;

  constructor(hint: Element | null) { this.label = hint?.lastChild ?? null; }

  offer(start: (() => void) | null, again = false) {
    this.start = start;
    if (this.label) this.label.textContent = !start ? 'Travel' : again ? 'Replay' : 'Start';
  }
  run() {
    if (!this.start) return false;
    this.start();
    return true;
  }
}
