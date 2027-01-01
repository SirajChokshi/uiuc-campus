export class MenuKeys {
  private own = new Set<string>();

  take(code: string, repeat: boolean) {
    if (repeat) return this.own.has(code);
    this.own.add(code);
    return true;
  }
  lift(code: string) { this.own.delete(code); }
  clear() { this.own.clear(); }
}
