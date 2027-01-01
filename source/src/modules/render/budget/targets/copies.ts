import { T, type N } from '../../tsl.ts';
import { Group, type Store } from './store.ts';

const homes = new Map<N, Copies>();
let patched = false;

function patch() {
  if (patched) return;
  patched = true;
  let P = Object.getPrototypeOf(T.viewportTexture());
  while (P && !Object.hasOwn(P, 'getTextureForReference')) P = Object.getPrototypeOf(P);
  if (!P) return;
  const get = P.getTextureForReference;
  P.getTextureForReference = function (ref: N = null) {
    const t = get.call(this, ref);
    if (ref !== null) homes.get(ref)?.note(t, this.referenceNode ?? this);
    return t;
  };
}

export class Copies {
  readonly stats = { lent: 0 };
  readonly group = new Group();
  private store: Store;
  private copy: N = null;
  private on = true;

  constructor(store: Store, home: N, stored: boolean) {
    this.store = store;
    this.group.stored = stored;
    patch();
    homes.set(home, this);
  }

  note(t: N, node: N) {
    if (this.copy !== null || !t.isFramebufferTexture || t.isDepthTexture) return;
    this.copy = t; this.stats.lent = 1;
    if (node.generateMipmaps) {
      this.group.levels = (w, h) => Math.floor(Math.log2(Math.max(w, h, 1))) + 1;
      for (const m of this.group.members) this.store.stale.add(m);
    }
    t.addEventListener('dispose', () => { if (this.copy === t) { this.copy = null; this.stats.lent = 0; } });
    if (this.on) this.store.join(t, this.group);
  }

  set(on: boolean) {
    this.on = on;
    if (this.copy) this.store.join(this.copy, on ? this.group : null);
  }
}
