
import type { Apart, Baked, Held } from '../core/hillclimb/walkin-cross-host.ts';
import type { Ctx } from '../core/types.ts';

type Shade = { keepShadows?: boolean };

export interface DoorShell {
  readonly usable: boolean;
  readonly ids: readonly string[];
  readonly keys: readonly string[];
  readonly state: { collision: boolean; scenery: boolean; asked: boolean };
  also(keys: readonly string[]): void;
  collision(off: boolean | null): void;
  scenery(off: boolean | null, o?: Shade): void;
  release(playerInside?: boolean): void;
}
export interface Door {
  readonly shells: boolean;
  shell(ids: string | string[], o?: { keys?: string[] }): DoorShell;
  ground(x: number, z: number): boolean;
}

export interface World {
  door: Door;
  covers(x: number, z: number): boolean;
  known(id: string): boolean;
  baked?(): Baked | null;
}

class Hold implements Held {
  readonly shell: DoorShell;
  inside: boolean;
  private own = false; private over = false;
  private done: () => void;

  constructor(shell: DoorShell, inside: boolean, done: () => void) {
    this.shell = shell; this.inside = inside; this.done = done;
    shell.collision(inside);
  }

  get ids() { return this.shell.ids; }
  get keys() { return this.shell.keys; }
  get hidden() { return !!this.shell.state.scenery; }

  draw(hidden: boolean, o?: Shade) { if (this.over) return; this.own = true; this.shell.scenery(hidden, o); }
  also(keys: readonly string[]) { if (!this.over) this.shell.also(keys); }
  release() { if (!this.over && this.own) { this.own = false; this.shell.scenery(null); } }

  turn(inside: boolean) { this.inside = inside; this.shell.collision(inside); }

  end(inside: boolean) {
    if (this.over) return;
    this.over = true; this.inside = inside;
    this.shell.release(inside);
    this.done();
  }
}

export function apart(ctx: Ctx, W: World): Apart {
  const D = W.door, facts = () => W.baked?.() ?? null;
  let now: Hold | null = null;
  return {
    swap: ctx.config.params.get('walkin') === 'swap',
    covers: (x, z) => W.covers(x, z),
    known: (id) => W.known(id),
    ground: (x, z) => { const p = ctx.services.player?.position; return D.ground(p?.x ?? x, p?.z ?? z); },
    ready: () => !!D.shells,
    facts,
    hold(ids, inside, spec) {
      if (now) now.end(now.inside);
      if (!D.shells) return null;
      const keys = spec ? facts()?.keys(spec) : undefined;
      const s = D.shell(ids, keys?.length ? { keys: [...keys] } : undefined);
      if (!s?.usable) return null;
      const h = (now = new Hold(s, inside, () => { if (now === h) now = null; }));
      return h;
    },
  };
}
