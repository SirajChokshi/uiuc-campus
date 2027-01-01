

type Any = any;
type Step = string | number | { k: number } | { v: number };
type Val = { d: unknown } | { r: Step[] } | { gone: 1 };
export type Change =
  | { at: Step[]; set: string | number; v: Val }
  | { at: Step[]; len: number }
  | { at: Step[]; put: Val; v: Val }
  | { at: Step[]; del: Val }
  | { at: Step[]; add: Val }
  | { at: Step[]; idx: number[]; to: number[] };

const SKIP = new Set(['M.floor', 'M.pri', 'M.nHigh', 'M.low', 'M.high', 'M.ground', 'M.L.bandHit', 'M.L.flat.s', 'M.L.flat.d', 'M.L.flat.off', 'M.zones.list[].stalls', 'M.zones.list[].painted', 'M.zones.list[].box']);

const plain = (o: Any) => { const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; };
const isObj = (o: unknown): o is Any => !!o && typeof o === 'object';
const sum = (a: ArrayLike<number>) => { let h = 0; for (let i = 0; i < a.length; i++) h = (h * 31 + a[i]) % 1e15; return h; };

interface Node { up: Any; step: Step; kind: string; was: Any; copy?: ArrayLike<number> }

export class Snapshot {
  private nodes = new Map<Any, Node>();
  private root: Any;
  constructor(root: Any) {
    this.root = root;
    const queue: Any[] = [root];
    this.nodes.set(root, { up: null, step: '', kind: 'M', was: null });
    const see = (o: Any, up: Any, step: Step, kind: string) => { if (isObj(o) && !this.nodes.has(o)) { this.nodes.set(o, { up, step, kind, was: null }); queue.push(o); } };
    for (let q = 0; q < queue.length; q++) {
      const o = queue[q], n = this.nodes.get(o)!;
      if (ArrayBuffer.isView(o)) { n.was = sum(o as Any); n.copy = (o as Any).slice(); }
      else if (o instanceof Map) { n.was = [...o]; n.was.forEach(([k, v]: Any, i: number) => { see(k, o, { k: i }, n.kind + '<>'); see(v, o, { v: i }, n.kind + '<>'); }); }
      else if (o instanceof Set) { n.was = [...o]; n.was.forEach((v: Any, i: number) => see(v, o, { v: i }, n.kind + '{}')); }
      else if (Array.isArray(o)) { n.was = o.slice(); for (let i = 0; i < o.length; i++) see(o[i], o, i, n.kind + '[]'); }
      else {
        n.was = { ...o };
        for (const k of Object.keys(n.was)) { const kind = `${n.kind}.${k}`; if (!SKIP.has(kind)) see(n.was[k], o, k, kind); }
      }
    }
  }
  path(o: Any): Step[] {
    const out: Step[] = [];
    for (let n = this.nodes.get(o)!; n.up; n = this.nodes.get(n.up)!) out.push(n.step);
    return out.reverse();
  }
  private val(v: Any, where: string): Val {
    if (isObj(v) && this.nodes.has(v)) return { r: this.path(v) };
    if (typeof v === 'function') throw new Error(`wplan: planning set a function at ${where}`);
    if (isObj(v) && !ArrayBuffer.isView(v)) {
      if (!(Array.isArray(v) || v instanceof Map || v instanceof Set || plain(v))) throw new Error(`wplan: planning set a ${v.constructor?.name} at ${where}`);
      const inner = Array.isArray(v) ? v : v instanceof Map ? [...v].flat() : v instanceof Set ? [...v] : Object.values(v);
      for (const x of inner) if (isObj(x) && this.nodes.has(x)) throw new Error(`wplan: planning nested a held object at ${where}`); else if (isObj(x) || typeof x === 'function') this.val(x, where);
    }
    return { d: v };
  }
  changes(): Change[] {
    const out: Change[] = [];
    for (const [o, n] of this.nodes) {
      if (n.copy) {
        if (sum(o) === n.was) continue;
        const idx: number[] = [], to: number[] = [];
        for (let i = 0; i < o.length; i++) if (!Object.is(o[i], n.copy[i])) { idx.push(i); to.push(o[i]); }
        out.push({ at: this.path(o), idx, to });
      } else if (o instanceof Map) {
        const was = new Map<Any, Any>(n.was);
        for (const k of was.keys()) if (!o.has(k)) out.push({ at: this.path(o), del: this.val(k, n.kind) });
        for (const [k, v] of o) if (!was.has(k) || !Object.is(was.get(k), v)) {
          if (Array.isArray(v) && !this.nodes.has(v) && v.some((x) => isObj(x) && this.nodes.has(x))) out.push({ at: this.path(o), put: this.val(k, n.kind), v: { d: { $list: v.map((x) => this.val(x, n.kind)) } } });
          else out.push({ at: this.path(o), put: this.val(k, n.kind), v: this.val(v, n.kind) });
        }
      } else if (o instanceof Set) {
        const was = new Set(n.was);
        for (const v of was) if (!o.has(v)) out.push({ at: this.path(o), del: this.val(v, n.kind) });
        for (const v of o) if (!was.has(v)) out.push({ at: this.path(o), add: this.val(v, n.kind) });
      } else if (Array.isArray(o)) {
        for (let i = 0; i < o.length; i++) if (i >= n.was.length || !Object.is(o[i], n.was[i])) out.push({ at: this.path(o), set: i, v: this.val(o[i], n.kind) });
        if (o.length < n.was.length) out.push({ at: this.path(o), len: o.length });
      } else {
        for (const k of Object.keys(o)) if ((!(k in n.was) || !Object.is(o[k], n.was[k])) && !SKIP.has(`${n.kind}.${k}`)) out.push({ at: this.path(o), set: k, v: this.val(o[k], `${n.kind}.${k}`) });
        for (const k of Object.keys(n.was)) if (!(k in o) && !SKIP.has(`${n.kind}.${k}`)) out.push({ at: this.path(o), set: k, v: { gone: 1 } });
      }
    }
    return out;
  }
}

function find(root: Any, path: Step[]) {
  let o = root;
  for (const s of path) {
    o = typeof s !== 'object' ? o[s] : 'k' in s ? [...o.keys()][s.k] : [...o.values()][s.v];
    if (!isObj(o)) throw new Error('wplan: the model differs from the baked one');
  }
  return o;
}

export function prepare(root: Any, list: Change[]): () => void {
  const val = (v: Val): Any => {
    if ('r' in v) return find(root, v.r);
    if ('gone' in v) return undefined;
    const d = v.d as Any;
    return d && d.$list ? d.$list.map(val) : d;
  };
  const todo = list.map((c): (() => void) => {
    const o = find(root, c.at);
    if ('set' in c) { if ('gone' in c.v) return () => { delete o[c.set]; }; const v = val(c.v); return () => { o[c.set] = v; }; }
    if ('len' in c) return () => { o.length = c.len; };
    if ('put' in c) { const k = val(c.put), v = val(c.v); return () => o.set(k, v); }
    if ('del' in c) { const k = val(c.del); return () => o.delete(k); }
    if ('add' in c) { const v = val(c.add); return () => o.add(v); }
    return () => c.idx.forEach((i, n) => { o[i] = c.to[n]; });
  });
  return () => { for (const f of todo) f(); };
}
