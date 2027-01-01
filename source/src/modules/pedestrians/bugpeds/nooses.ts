import type { Agent } from '../agent.ts';
import type { WEdge, WNode } from '../network.ts';
import type { Sample } from '../util.ts';

const NEAR = 6;
const STUB = 14;

const other = (e: WEdge, n: WNode) => (e.a === n ? e.b : e.a);

function root(e: WEdge, n: WNode) {
  let len = 0;
  while (n.edges.length === 2) {
    e = n.edges[0] === e ? n.edges[1] : n.edges[0];
    if (e.cross || e.passage || e.bridge || (len += e.len) > STUB) return null;
    n = other(e, n);
  }
  return n.edges.length > 2 ? { n, len } : null;
}

function apart(a: WNode, b: WNode, skip: WEdge) {
  const best = new Map([[a, 0]]), open = [a];
  while (open.length) {
    const n = open.pop()!, gone = best.get(n)!;
    if (n === b) continue;
    for (const e of n.edges) {
      if (e === skip || e.cross || e.passage) continue;
      const m = other(e, n), d = gone + e.len;
      if (d > NEAR || d >= (best.get(m) ?? Infinity)) continue;
      best.set(m, d); open.push(m);
    }
  }
  return best.get(b) ?? Infinity;
}

export function untieNooses(edges: WEdge[]) {
  const gone = new Set<WEdge>();
  for (const e of edges) {
    if (e.kind !== 'link' || e.passage || e.bridge) continue;
    const p = root(e, e.a), q = p && root(e, e.b);
    if (!p || !q || p.len + q.len === 0) continue;
    if (apart(p.n, q.n, e) > NEAR) continue;
    gone.add(e);
    e.a.edges = e.a.edges.filter((c) => c !== e); e.b.edges = e.b.edges.filter((c) => c !== e);
  }
  if (!gone.size) return;
  const left = edges.filter((e) => !gone.has(e));
  edges.length = 0;
  for (const e of left) edges.push(e);
}

const FAR = 10, KEPT = 6;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const trails = new WeakMap<Agent, { e: WEdge[]; n: WNode[] }>();
const from = (e: WEdge, n: WNode, d: number) => e.line.sample(e.a === n ? Math.min(d, e.len) : Math.max(0, e.len - d), q);

export function trailWeight(a: Agent, c: WEdge, n: WNode) {
  const e = a.edge!;
  let t = trails.get(a);
  if (!t) trails.set(a, (t = { e: [], n: [] }));
  const k = t.e.length - 1;
  if (k < 0 || t.e[k] !== e || t.n[k] !== n) {
    if (k >= 0 && (t.e[k] === e || t.n[k] !== other(e, n))) t.e.length = t.n.length = 0;
    if (t.e.length === KEPT) { t.e.shift(); t.n.shift(); }
    t.e.push(e); t.n.push(n);
  }
  if (e.len >= FAR || t.e.length < 2 || n.edges.length < 3 || a.mind?.errand) return 1;
  const far = other(c, n);
  if (c.len < FAR) for (let i = 0; i < t.n.length - 1; i++) if (t.n[i] === far) return 0.02;
  let left = FAR, i = t.e.length - 1;
  while (i > 0 && t.e[i].len < left) left -= t.e[i--].len;
  let p = from(t.e[i], t.n[i], left);
  const bx = p.x - n.x, bz = p.z - n.z;
  let f = c, m = n;
  left = FAR;
  for (let hop = 0; hop < 4 && f.len < left && other(f, m).edges.length === 2; hop++) {
    left -= f.len; m = other(f, m); f = m.edges[0] === f ? m.edges[1] : m.edges[0];
  }
  p = from(f, m, left);
  const fx = p.x - n.x, fz = p.z - n.z, back = (bx * fx + bz * fz) / (Math.hypot(bx, bz) * Math.hypot(fx, fz) || 1);
  return back > 0.6 ? 0.05 : back > 0.3 ? 0.3 : 1;
}
