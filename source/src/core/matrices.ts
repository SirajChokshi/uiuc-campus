import * as THREE from 'three/webgpu';
import { watchMatrixFlags } from './hillclimb/frame/mat-stir.ts';

type Tracked = THREE.Object3D & { _memo?: Memo; _root?: boolean; _marker?: boolean; matrices?: MatrixTracking };
type WorldFn = (this: Tracked, parents?: boolean, children?: boolean, force?: boolean) => boolean;
type Quat = { _x: number; _y: number; _z: number; _w: number };

const proto = THREE.Object3D.prototype;
const plain = proto.updateMatrixWorld, plainWorld = proto.updateWorldMatrix as unknown as WorldFn;
let counter = 1, hooked = false;

const isSpecial = (o: THREE.Object3D) => o.updateMatrixWorld !== plain || o.matrixWorldAutoUpdate !== true || o.pivot != null;
const NONE: readonly Memo[] = [];

class Memo {
  o: Tracked;
  p: THREE.Vector3; q: Quat; s: THREE.Vector3;
  x = NaN; y = NaN; z = NaN; qx = NaN; qy = NaN; qz = NaN; qw = NaN; sx = NaN; sy = NaN; sz = NaN;
  rev = 0; seen = -1;
  parent: object | null = null;
  kids: readonly Memo[] = NONE;
  tree: Memo[] | null = null;
  stale = true;
  special = false;
  held: THREE.Matrix4 | null = null;
  under: Memo | null = null;
  naps = false;
  kept: THREE.Matrix4 | null = null;
  passed = -1;
  up: Memo | null = null;
  at = 0;
  live: readonly Memo[] = NONE;
  awake = true;
  synced = -1;
  fixed = false;
  constructor(o: Tracked) { this.o = o; this.p = o.position; this.q = o.quaternion as unknown as Quat; this.s = o.scale; }
}
const memo = (o: Tracked) => (o._memo ??= new Memo(o));

function moved(m: Memo) {
  const p = m.p, q = m.q, s = m.s;
  if (m.x === p.x && m.y === p.y && m.z === p.z && m.qy === q._y && m.qw === q._w && m.qx === q._x && m.qz === q._z && m.sx === s.x && m.sy === s.y && m.sz === s.z) return false;
  m.x = p.x; m.y = p.y; m.z = p.z; m.qx = q._x; m.qy = q._y; m.qz = q._z; m.qw = q._w; m.sx = s.x; m.sy = s.y; m.sz = s.z;
  return true;
}

function place(o: Tracked, m: Memo, parent: THREE.Object3D | null, rev: number) {
  if (m.naps && m.passed === m.rev) (m.kept ??= new THREE.Matrix4()).copy(o.matrixWorld);
  if (parent) o.matrixWorld.multiplyMatrices(parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix);
  o.matrixWorldNeedsUpdate = false;
  m.rev = ++counter; m.seen = rev; m.parent = parent;
}

function stir(m: Memo | null) {
  while (m !== null && !m.awake) {
    m.awake = true;
    const u = m.up;
    if (u === null) return;
    let L = u.live as Memo[];
    if (L === NONE) u.live = L = [];
    let i = L.length;
    L.push(m);
    while (i > 0 && L[i - 1].at > m.at) { L[i] = L[i - 1]; i--; }
    L[i] = m;
    m = u;
  }
}
export function wakeMatrix(o: THREE.Object3D) { const m = (o as Tracked)._memo; if (m !== undefined && !m.awake) stir(m); }

const fixed = new WeakSet<THREE.Object3D>();
export function asFixed<T extends THREE.Object3D>(o: T): T { fixed.add(o); return o; }
function refresh(o: Tracked, m: Memo, parent: THREE.Object3D | null, rev: number, force: boolean) {
  if (o.matrixAutoUpdate && moved(m)) o.updateMatrix();
  if (!force && !o.matrixWorldNeedsUpdate && m.seen === rev && m.parent === parent) return false;
  place(o, m, parent, rev);
  return true;
}


export function asMarker<T extends THREE.Object3D>(o: T): T {
  (o as T & Tracked)._marker = true;
  return o;
}

function fill(m: Memo) {
  const u = m.under!, w = m.held!, o = m.o;
  if (o.matrixAutoUpdate && moved(m)) o.updateMatrix();
  const late = u.passed !== u.rev;
  if (o.matrixWorldNeedsUpdate || late || m.seen !== u.rev || m.parent !== u.o) {
    w.multiplyMatrices(late ? u.kept! : u.o.matrixWorld, o.matrix);
    o.matrixWorldNeedsUpdate = false;
    m.rev = ++counter; m.seen = late ? -1 : u.rev; m.parent = u.o;
  }
  return w;
}
function readHeld(this: Tracked) { return fill(this._memo!); }
function writeHeld(this: Tracked, w: THREE.Matrix4) { wake(this._memo!); this.matrixWorld = w; }
const HELD: PropertyDescriptor = { configurable: true, enumerable: true, get: readHeld, set: writeHeld };

function nap(m: Memo, under: Memo, tree: Memo[]) {
  m.held = m.o.matrixWorld; m.under = under; m.tree = tree; m.stale = true;
  under.naps = true;
  Object.defineProperty(m.o, 'matrixWorld', HELD);
}
function wake(m: Memo) {
  const w = fill(m);
  m.under = m.held = null;
  Object.defineProperty(m.o, 'matrixWorld', { value: w, writable: true, configurable: true, enumerable: true });
}
function adopt(m: Memo) { const u = m.under!; m.o._marker = false; wake(m); touch(u); }
function wakeBelow(o: Tracked) {
  const m = o._memo;
  if (!m) return;
  if (m.held) wake(m);
  m.stale = true; m.kids = NONE; m.live = NONE; m.awake = true; m.up = null;
  for (const c of o.children) wakeBelow(c);
}
function unlink(m: Memo, tree: Memo[], scene: Tracked) {
  wakeBelow(m.o);
  for (let a = m.o.parent as Tracked | null; a && a !== scene; a = a.parent) {
    const k = a._memo;
    if (!k || k.tree !== tree || k.special) break;
    k.stale = true;
  }
}

function update(o: Tracked, parent: THREE.Object3D, rev: number, force: boolean) {
  if (isSpecial(o)) {
    o.updateMatrixWorld(true);
    forget(o);
    return;
  }
  const m = memo(o), ch = o.children;
  refresh(o, m, parent, rev, force);
  for (let i = 0, n = ch.length; i < n; i++) update(ch[i], o, m.rev, force);
}
function forget(o: Tracked) {
  const m = o._memo;
  if (m) { m.seen = -1; if (!m.awake) stir(m); }
  for (const c of o.children) forget(c);
}

function relink(m: Memo, tree: Memo[]) {
  const ch = m.o.children as Tracked[];
  let out: Memo[] | null = null, live: Memo[] | null = null;
  const was = m.kids;
  m.tree = tree; m.stale = false;
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i], k = memo(c);
    if (c._marker === true && c.children.length === 0 && !isSpecial(c)) {
      if (!k.held) nap(k, m, tree);
      continue;
    }
    k.special = isSpecial(c);
    if (k.special) wakeBelow(c);
    else if (k.stale || k.tree !== tree) relink(k, tree);
    out ??= [];
    if (k.up !== m) { k.up = m; k.awake = true; k.fixed = fixed.has(c); }
    k.at = out.length;
    out.push(k);
    if (k.awake) (live ??= []).push(k);
  }
  for (let i = 0; i < was.length; i++) { const k = was[i]; if (k.up === m && out?.[k.at] !== k) { k.up = null; k.awake = true; } }
  m.kids = out ?? NONE; m.live = live ?? NONE;
  if (live !== null || m.synced !== m.rev || (m.naps && m.passed !== m.rev)) stir(m);
}

function visit(from: Memo, force: boolean) {
  const rev = from.rev, parent = from.o, all = force || from.synced !== rev, list = (all ? from.kids : from.live) as Memo[];
  let kept = 0, changed = false;
  for (let i = 0, n = list.length; i < n; i++) {
    const m = list[i], o = m.o;
    let awake = true;
    if (m.special) { o.updateMatrixWorld(true); forget(o); }
    else {
      const auto = o.matrixAutoUpdate;
      if (auto && moved(m)) o.updateMatrix();
      if (force || o.matrixWorldNeedsUpdate || m.seen !== rev || m.parent !== parent) place(o, m, parent, rev);
      if (m.naps) m.passed = m.rev;
      if (m.kids.length !== 0 && (force || m.live.length !== 0 || m.synced !== m.rev)) visit(m, force);
      awake = (auto && !m.fixed) || m.live.length !== 0;
      if (awake !== m.awake) { m.awake = awake; changed = true; }
    }
    if (awake) { if (!all && kept !== i) list[kept] = m; kept++; }
  }
  from.synced = rev;
  if (kept === 0) from.live = NONE;
  else if (!all) { if (changed) list.length = kept; }
  else if (changed) from.live = list.filter((k) => k.awake);
}

function queryWorld(this: Tracked, parents?: boolean, children?: boolean, force = false): boolean {
  const m = this._memo;
  if (m?.held) adopt(m);
  if (!m || (!this._root && isSpecial(this))) {
    const r = plainWorld.call(this, parents, children, force);
    if (m) forget(this);
    return r;
  }
  const parent = this.parent as Tracked | null;
  if (parents === true && parent) (parent.updateWorldMatrix as unknown as WorldFn).call(parent, true, false);
  const pm = parent?._memo;
  const changed = refresh(this, m, parent, pm ? pm.rev : parent ? -2 : 0, force || (!!parent && !pm));
  if (changed && !m.awake && (m.kids.length !== 0 || m.naps)) stir(m);
  if (children === true) for (const c of this.children) (c.updateWorldMatrix as unknown as WorldFn).call(c, false, true, false);
  return changed;
}
function relinked(parent: Tracked, child: Tracked | undefined) {
  const m = parent._memo, c = child?._memo;
  if (c?.held && child!.parent !== c.under!.o) wake(c);
  if (m?.held) adopt(m); else if (m) touch(m);
}
function touch(m: Memo) { if (!m.stale && m.tree) { m.stale = true; m.tree.push(m); } }

export interface MatrixTracking {
  enabled: boolean;
}

export function trackMatrices(scene: THREE.Scene): MatrixTracking {
  if (!hooked) {
    hooked = true;
    proto.updateWorldMatrix = queryWorld as unknown as THREE.Object3D['updateWorldMatrix'];
    watchMatrixFlags(wakeMatrix);
    const links = proto as unknown as Record<string, (...a: THREE.Object3D[]) => THREE.Object3D>;
    for (const k of ['add', 'remove', 'attach']) {
      const was = links[k];
      links[k] = function (this: Tracked, a: Tracked) {
        if (arguments.length === 1) { const r = was.call(this, a); relinked(this, a); return r; }
        const r = was.apply(this, arguments as unknown as THREE.Object3D[]);
        for (let i = 0; i < arguments.length; i++) relinked(this, arguments[i]);
        return r;
      };
    }
  }
  const root = memo(scene), tree: Memo[] = [], control: MatrixTracking = { enabled: true };
  let resting = false;
  (scene as Tracked)._root = true;
  (scene as Tracked).matrices = control;
  scene.updateMatrixWorld = (force = false) => {
    refresh(scene, root, scene.parent, 0, force);
    if (!control.enabled) {
      if (!resting) { resting = true; wakeBelow(scene); tree.length = 0; }
      const ch = scene.children;
      for (let i = 0, n = ch.length; i < n; i++) update(ch[i], scene, root.rev, force);
      return;
    }
    resting = false;
    if (root.stale) relink(root, tree);
    for (let i = 0; i < tree.length; i++) {
      const m = tree[i];
      if (!m.stale || m.tree !== tree) continue;
      let top: Tracked = m.o, ok = true;
      while (top.parent && ok) { top = top.parent; ok = top === scene || (!!top._memo && top._memo.tree === tree && !top._memo.special); }
      if (ok && top === scene) relink(m, tree); else unlink(m, tree, scene);
    }
    tree.length = 0;
    if (root.naps) root.passed = root.rev;
    visit(root, force);
  };
  return control;
}
