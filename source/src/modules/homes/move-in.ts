

interface Home { readonly here: unknown; readonly showing: boolean; prepare(): Promise<boolean> }

export class MoveIn<E extends Home> {
  private owed: E | null = null;
  private moved: (e: E) => boolean;
  private move: (e: E) => void;

  constructor(moved: (e: E) => boolean, move: (e: E) => void) { this.moved = moved; this.move = move; }

  ask(e: E) {
    if (this.owed === e) this.owed = null;
    return e.prepare().then((ok) => { if (ok && e.here && !this.moved(e)) this.move(e); else if (!ok) this.owe(e); },
      (err) => { console.error('[homes]', err); this.owe(e); });
  }

  follow(e: E) { if (this.owed === e && e.here && e.showing) void this.ask(e); }

  owe(e: E) { if (e.here && !this.moved(e)) this.owed = e; }

  forget(e: E) { if (this.owed === e) this.owed = null; }
}
