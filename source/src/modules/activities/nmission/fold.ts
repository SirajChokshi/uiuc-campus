export class Fold {
  private held?: { title: string; paid: number };
  private on = false;

  arrive(last: boolean, fn: () => void) {
    this.held = undefined; this.on = last;
    try { fn(); } finally { this.on = false; }
  }
  take(title: string, paid: number) {
    if (this.on) this.held = { title, paid };
    return this.on;
  }
  rows(rows: [string, string][], label: string, won: number) {
    const h = this.held;
    this.held = undefined;
    if (!h) { if (won) rows.push([label, `$${won}`]); return; }
    const rest = won - h.paid;
    if (rest > 0) rows.push([label, `$${rest}`]);
    rows.push([h.title, h.paid ? `$${h.paid}` : 'Done']);
  }
  drop() { this.held = undefined; }
}
