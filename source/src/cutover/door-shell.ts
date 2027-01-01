

type Any = any;

export interface ShellState {
  collision: boolean;
  scenery: boolean;
  asked: boolean;
}

export interface ShellOptions {
  keys?: string[];
}

export interface Shell {
  readonly usable: boolean;
  readonly ids: readonly string[];
  readonly keys: readonly string[];
  readonly state: ShellState;
  also(keys: readonly string[]): void;
  collision(off: boolean | null): void;
  scenery(off: boolean | null, o?: { keepShadows?: boolean }): void;
  set(playerInside: boolean, eyeInside: boolean): void;
  colliders(): Any[];
  release(playerInside?: boolean): void;
}

type How = boolean | { keepShadows?: boolean };

export interface ShellHost {
  buildings: { setHidden(id: string, on: boolean): unknown; isHidden?(id: string): boolean };
  signage?: { setHidden?(id: string, on: boolean): unknown } | null;
  collide: { hide(id: string, on?: boolean): void; isHidden(id: string): boolean; hosted?(id: string): Any[]; find(id: string): Any[] };
  engine(): { hide(key: string, on?: How): unknown; hiding?: { isHidden(key: string): boolean } | null } | null;
  keysOf(id: string): string[];
  on(event: 'interior:enter' | 'interior:exit', fn: (id: string) => void): void;
  settled?(): void;
}

interface One { id: string; asked: boolean;   skipped: boolean; shown: boolean; owner: Held }

class Held implements Shell {
  readonly usable = true;
  readonly ids: string[] = [];
  readonly keys: string[] = [];
  readonly extra: string[] = [];
  readonly ones: One[] = [];
  col: boolean | null = null;
  see: boolean | null = null;
  shade = false;
  done = false;
  private all: Shells;

  constructor(all: Shells) { this.all = all; }

  get state(): ShellState {
    const o = this.ones[0];
    return { collision: this.all.host.collide.isHidden(o.id), scenery: o.shown, asked: o.asked };
  }

  also(keys: readonly string[]) {
    if (this.done) return;
    for (const k of keys) if (!this.keys.includes(k)) { this.keys.push(k); this.extra.push(k); }
    this.all.apply(this);
  }
  collision(off: boolean | null) { if (this.done) return; this.col = off === null ? null : !!off; this.all.apply(this); }
  scenery(off: boolean | null, o?: { keepShadows?: boolean }) {
    if (this.done) return;
    const see = off === null ? null : !!off, shade = !!off && !!o?.keepShadows, again = shade !== this.shade;
    if (see === this.see && !again) return;
    this.see = see; this.shade = shade;
    this.all.apply(this, again);
  }
  set(playerInside: boolean, eyeInside: boolean) {
    if (this.done || (this.col === !!playerInside && this.see === !!eyeInside)) return;
    this.col = !!playerInside; this.see = !!eyeInside;
    if (!eyeInside) this.shade = false;
    this.all.apply(this);
  }
  colliders(): Any[] {
    const C = this.all.host.collide, out = new Set<Any>();
    for (const id of this.ids) for (const c of C.hosted ? C.hosted(id) : C.find(id)) out.add(c);
    return [...out];
  }
  release(playerInside?: boolean) {
    if (this.done) return;
    const lead = this.ones[0].asked;
    for (const o of this.ones) {
      if (playerInside !== undefined) o.asked = !!playerInside;
      else if (o.skipped) o.asked = lead;
    }
    this.col = this.see = null;
    const again = this.shade;
    this.shade = false;
    this.all.apply(this, again, true);
    this.done = true;
    this.all.drop(this);
  }
}

export class Shells {
  readonly host: ShellHost;
  private by = new Map<string, One>();
  private joined = false;
  private passing = false;
  private see: (id: string, on: boolean) => unknown = () => {};

  constructor(host: ShellHost) { this.host = host; }

  idsOf(id: string): readonly string[] { return this.by.get(id)?.owner.ids ?? []; }

  private join() {
    if (this.joined) return;
    this.joined = true;
    const { buildings: B, signage: G } = this.host, see = B.setHidden, front = G?.setHidden;
    this.see = (id, on) => see.call(B, id, on);
    B.setHidden = (id, on) => {
      const o = this.passing ? undefined : this.by.get(id);
      if (!o) return see.call(B, id, on);
      this.told(o, !!on);
      return undefined;
    };
    if (G && typeof front === 'function') G.setHidden = (id, on) => {
      const r = front.call(G, id, on), o = this.passing ? undefined : this.by.get(id);
      if (o) { this.host.collide.hide(id, o.owner.col ?? this.asked(o)); this.host.settled?.(); }
      return r;
    };
    const told = (id: string, on: boolean) => {
      const o = this.by.get(id);
      if (!o) return;
      this.told(o, on);
      queueMicrotask(() => { if (!o.owner.done) this.apply(o.owner); });
    };
    this.host.on('interior:enter', (id) => told(id, true));
    this.host.on('interior:exit', (id) => told(id, false));
  }

  private told(o: One, on: boolean) {
    const s = o.owner;
    o.asked = on; o.skipped = false;
    if (o === s.ones[0]) for (const q of s.ones) if (q !== o) q.skipped = on && !q.asked && q.shown;
    this.apply(s);
  }

  private asked(o: One) { return o.skipped ? o.owner.ones[0].asked : o.asked; }

  open(ids: string | string[], o: ShellOptions = {}): Shell {
    this.join();
    const list = [...new Set(typeof ids === 'string' ? [ids] : ids)], C = this.host.collide;
    let s: Held | undefined;
    for (const id of list) if ((s = this.by.get(id)?.owner)) break;
    s ??= new Held(this);
    for (const id of list) {
      if (this.by.has(id)) continue;
      const shown = this.host.buildings.isHidden?.(id) ?? C.isHidden(id);
      const q: One = { id, asked: shown || C.isHidden(id), skipped: false, shown, owner: s };
      s.ids.push(id); s.ones.push(q); this.by.set(id, q);
      for (const k of this.host.keysOf(id)) if (!s.keys.includes(k)) s.keys.push(k);
    }
    s.also(o.keys ?? []);
    return s;
  }

  apply(s: Held, again = false, last = false) {
    const C = this.host.collide, E = this.host.engine();
    const how = (on: boolean): How => (on && s.shade ? { keepShadows: true } : on);
    let moved = false;
    this.passing = true;
    try {
      for (const o of s.ones) {
        const a = this.asked(o), see = s.see ?? a, col = s.col ?? a;
        if (see !== o.shown) {
          o.shown = see; moved = true;
          this.see(o.id, see);
          if (see && s.shade && E) for (const k of this.host.keysOf(o.id)) E.hide(k, how(true));
        } else if (again && see && E) for (const k of this.host.keysOf(o.id)) E.hide(k, how(true));
        if (C.isHidden(o.id) !== col) moved = true;
        if (moved || last || s.col !== null) C.hide(o.id, col);
      }
      if (E) {
        const on = s.see ?? s.ones[0].asked;
        for (const k of s.extra) if (again || !E.hiding || E.hiding.isHidden(k) !== on) E.hide(k, how(on));
      }
    } finally { this.passing = false; }
    if (moved || last) this.host.settled?.();
  }

  drop(s: Held) { for (const o of s.ones) if (this.by.get(o.id) === o) this.by.delete(o.id); }
}
