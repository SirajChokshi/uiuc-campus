import type { Floor, Room, XZ } from '../../core/data.ts';
import { centered, dominantYaw, obb, toLocal2, toWorld2, type Frame2 } from './fit.ts';
import { FACE_YAW, isSolid, rectOf, usePoint, walkable, type Act, type Face, type Item, type Plan, type Surface, type Wall, type Win, type Zone } from './plan.ts';

interface Kind { kind: string; w: number; d: number; h: number; act?: Act; solid?: boolean; y?: number }
const KINDS: [RegExp, Kind][] = [
  [/night|bedside|end_table|side_table/, { kind: 'nightstand', w: 0.45, d: 0.4, h: 0.58 }],
  [/twin|bunk|loft|single_bed/, { kind: 'twin', w: 2.05, d: 1.0, h: 0.9, act: 'sleep' }],
  [/bed/, { kind: 'bed', w: 1.45, d: 2.05, h: 0.6, act: 'sleep' }],
  [/wardrobe|closet|armoire/, { kind: 'wardrobe', w: 1.1, d: 0.6, h: 2.0, act: 'wardrobe' }],
  [/dresser|drawers|chest/, { kind: 'dresser', w: 1.0, d: 0.5, h: 0.85 }],
  [/micro|mini_?fridge/, { kind: 'microfridge', w: 0.6, d: 0.6, h: 1.3, act: 'fridge' }],
  [/fridge|refrigerator/, { kind: 'fridge', w: 0.78, d: 0.72, h: 1.85, act: 'fridge' }],
  [/tv|television|media/, { kind: 'tvstand', w: 1.6, d: 0.45, h: 0.55, act: 'tv' }],
  [/kitchen|counter|cabinet|range|stove/, { kind: 'kitchen', w: 2.4, d: 0.64, h: 0.92, act: 'cook' }],
  [/island/, { kind: 'island', w: 1.8, d: 0.8, h: 0.95, act: 'coffee' }],
  [/desk/, { kind: 'desk', w: 1.2, d: 0.62, h: 0.75, act: 'desk' }],
  [/armchair|lounge_chair/, { kind: 'armchair', w: 0.8, d: 0.8, h: 0.85 }],
  [/stool/, { kind: 'stool', w: 0.4, d: 0.4, h: 0.7, solid: false }],
  [/chair/, { kind: 'chair', w: 0.5, d: 0.5, h: 0.9, solid: false }],
  [/sectional/, { kind: 'sectional', w: 2.5, d: 0.95, h: 0.82, act: 'sit' }],
  [/sofa|couch|futon/, { kind: 'sofa', w: 2.1, d: 0.92, h: 0.85, act: 'sit' }],
  [/coffee/, { kind: 'coffee', w: 1.1, d: 0.58, h: 0.44 }],
  [/table/, { kind: 'dining', w: 1.2, d: 0.8, h: 0.76 }],
  [/speaker|stereo|radio|record/, { kind: 'speaker', w: 0.9, d: 0.4, h: 0.7, act: 'music' }],
  [/shelf|bookcase/, { kind: 'bookshelf', w: 1.0, d: 0.35, h: 1.9 }],
  [/tub/, { kind: 'tub', w: 1.6, d: 0.78, h: 0.55, act: 'shower' }],
  [/shower/, { kind: 'showerbox', w: 1.2, d: 1.0, h: 2.1, act: 'shower' }],
  [/toilet/, { kind: 'toilet', w: 0.45, d: 0.7, h: 0.8 }],
  [/vanity|sink/, { kind: 'vanity', w: 0.7, d: 0.5, h: 0.85 }],
  [/washer|dryer|laundry/, { kind: 'washer', w: 0.65, d: 0.65, h: 1.8 }],
  [/lamp/, { kind: 'floorlamp', w: 0.4, d: 0.4, h: 1.6 }],
  [/plant/, { kind: 'plant', w: 0.55, d: 0.55, h: 1.5, act: 'plant' }],
  [/rug|carpet/, { kind: 'rug', w: 2.4, d: 1.8, h: 0.01 }],
  [/radiator/, { kind: 'radiator', w: 1.1, d: 0.2, h: 0.65 }],
  [/mirror/, { kind: 'mirror', w: 0.6, d: 0.04, h: 1.0, y: 0.9 }],
];

const surfaceOf = (m: string | undefined, kind: string, def: Surface): Surface => {
  const s = (m ?? '').toLowerCase();
  if (/carpet/.test(s)) return 'carpet';
  if (/tile|ceramic|stone/.test(s)) return 'tile';
  if (/vinyl|lino|vct/.test(s)) return 'vinyl';
  if (/wood|plank|laminate|oak/.test(s)) return 'plank';
  return /bath|rest/.test(kind) ? 'tile' : def;
};
const snap = (a: number): Face => (['n', 'w', 's', 'e'] as Face[])[((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4];

function joined(gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...gaps].sort((m, n) => m[0] - n[0])) {
    const last = out[out.length - 1];
    if (last && a < last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function authoredPlan(base: Plan, floor: Floor, rooms: Room[], spawn?: XZ): { plan: Plan; f: Frame2 } | null {
  const furn = rooms.flatMap((r) => (Array.isArray(r.furniture) ? r.furniture : []));
  if (furn.length < 4) return null;
  const all = rooms.flatMap((r) => r.polygon[0]);
  let f = obb([all], dominantYaw(rooms[0].polygon[0]));
  const opens = (floor.openings ?? []).filter((o) => Array.isArray(o.at));
  const onEdge = (g: Frame2, p: XZ) => { const [u, v] = toLocal2(g, p[0], p[1]); return u > -0.5 && v > -0.5 && u < g.w + 0.5 && v < g.d + 0.5; };
  const edgeDist = (g: Frame2, p: XZ) => { const [u, v] = toLocal2(g, p[0], p[1]); return Math.min(Math.abs(u), Math.abs(v), Math.abs(u - g.w), Math.abs(v - g.d)); };
  const doors = opens.filter((o) => o.kind !== 'window' && onEdge(f, o.at));
  const entry = doors.filter((o) => edgeDist(f, o.at) < 0.5).sort((a, b) => (a.kind === 'exit' ? -1 : 0) - (b.kind === 'exit' ? -1 : 0))[0];
  if (entry) {
    const c = toWorld2(f, f.w / 2, f.d / 2);
    const opts = [0, 1, 2, 3].map((k) => centered(c[0], c[1], f.yaw + (k * Math.PI) / 2, k % 2 ? f.d : f.w, k % 2 ? f.w : f.d));
    f = opts.reduce((a, g) => (Math.abs(toLocal2(g, ...entry.at)[1] - g.d) < Math.abs(toLocal2(a, ...entry.at)[1] - a.d) ? g : a));
  }
  if (f.w < 2.5 || f.d < 2.5 || f.w > 30 || f.d > 30) return null;
  const h = Math.min(3.4, Math.max(2.5, (floor.height || 3) - 0.2));
  const zones: Zone[] = rooms.map((r) => {
    const pts = r.polygon[0].map((p) => toLocal2(f, ...p));
    const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);
    return { x0: Math.min(...us), x1: Math.max(...us), z0: Math.min(...vs), z1: Math.max(...vs), floor: surfaceOf(r.floorMaterial, r.kind ?? '', base.zones[0].floor), name: r.name ?? r.kind };
  });
  const kinds = [...new Set(zones.map((z) => z.floor))];
  for (const z of zones) if (kinds.indexOf(z.floor) > 2) z.floor = kinds[0];

  const walls: Wall[] = [];
  const inner = doors.filter((o) => o !== entry).map((o) => ({ p: toLocal2(f, ...o.at), w: Math.max(0.95, o.width || 0.9) }));
  const addWall = (horiz: boolean, c: number, a: number, b: number) => {
    if (c < 0.3 || c > (horiz ? f.d : f.w) - 0.3) return;
    if (walls.some((w) => (horiz ? Math.abs(w.z0 - c) < 0.3 && w.z0 === w.z1 && w.x0 < b - 0.1 && w.x1 > a + 0.1 : Math.abs(w.x0 - c) < 0.3 && w.x0 === w.x1 && w.z0 < b - 0.1 && w.z1 > a + 0.1))) return;
    const gaps = joined(inner.filter((o) => Math.abs(o.p[horiz ? 1 : 0] - c) < 0.5 && o.p[horiz ? 0 : 1] > a && o.p[horiz ? 0 : 1] < b).map((o): [number, number] => [o.p[horiz ? 0 : 1] - o.w / 2, o.p[horiz ? 0 : 1] + o.w / 2]));
    if (!gaps.length && !inner.length) gaps.push([(a + b) / 2 - 0.5, (a + b) / 2 + 0.5]);
    walls.push(horiz ? { x0: a, x1: b, z0: c, z1: c, gaps } : { x0: c, x1: c, z0: a, z1: b, gaps });
  };
  for (const z of zones) { addWall(true, z.z0, z.x0, z.x1); addWall(true, z.z1, z.x0, z.x1); addWall(false, z.x0, z.z0, z.z1); addWall(false, z.x1, z.z0, z.z1); }

  const door = Math.min(f.w - 0.7, Math.max(0.7, entry ? toLocal2(f, ...entry.at)[0] : f.w / 2));
  const wins: Win[] = [];
  for (const o of opens) {
    if (o.kind !== 'window' || !onEdge(f, o.at) || edgeDist(f, o.at) > 0.6) continue;
    const [u, v] = toLocal2(f, ...o.at);
    const ds: [Face, number, number][] = [['n', Math.abs(v), u], ['s', Math.abs(v - f.d), u], ['w', Math.abs(u), v], ['e', Math.abs(u - f.w), v]];
    const [side, , at] = ds.sort((a, b) => a[1] - b[1])[0], len = side === 'n' || side === 's' ? f.w : f.d, w = Math.min(Math.max(o.width || 1.2, 0.6), len - 1);
    if (side === 's' && Math.abs(at - door) < w / 2 + 0.8) continue;
    const c = Math.min(len - w / 2 - 0.3, Math.max(w / 2 + 0.3, at));
    if (wins.some((q) => q.side === side && Math.abs(q.at - c) < (q.w + w) / 2 + 0.1)) continue;
    wins.push({ side, at: c, w, sill: 0.9, top: Math.min(h - 0.3, 2.3), kind: base.wins[0]?.kind ?? 'sash' });
  }
  if (!wins.length) wins.push({ side: 'n', at: f.w / 2, w: Math.min(1.6, f.w - 1), sill: 0.9, top: 2.2, kind: base.wins[0]?.kind ?? 'sash' });

  const items: Item[] = [], taken = new Set<Act>();
  for (const q of furn) {
    const k = KINDS.find(([re]) => re.test(String(q.kind).toLowerCase()))?.[1];
    if (!k || !Array.isArray(q.at)) continue;
    const [x, z] = toLocal2(f, q.at[0], q.at[1]);
    let face = snap((q.yaw ?? 0) - f.yaw);
    const sz = Array.isArray(q.size) && q.size.length === 3 && q.size.every((n) => n > 0.05) ? q.size : null;
    let w = sz ? sz[0] : k.w, d = sz ? sz[2] : k.d;
    const hh = sz && k.kind !== 'tvstand' ? Math.min(sz[1], h - 0.1) : k.h;
    if ((k.kind === 'twin' || k.kind === 'tub') && sz && d > w) { [w, d] = [d, w]; face = snap(FACE_YAW[face] + Math.PI / 2); }
    const it: Item = { kind: k.kind, x, z, face, w, d, h: k.kind === 'rug' ? 0.01 : hh, y: k.y, solid: k.solid };
    if (k.act && !taken.has(k.act)) { it.act = k.act; taken.add(k.act); }
    const r = rectOf(it);
    it.x += Math.max(0, 0.07 - r.x0) - Math.max(0, r.x1 - (f.w - 0.07)); it.z += Math.max(0, 0.07 - r.z0) - Math.max(0, r.z1 - (f.d - 0.07));
    items.push(it);
  }
  const lend = (act: Act, kinds: string[]) => { if (taken.has(act)) return; const it = items.find((i) => kinds.includes(i.kind) && !i.act); if (it) { it.act = act; taken.add(act); } };
  lend('wardrobe', ['dresser']); lend('music', ['dresser', 'bookshelf', 'nightstand']); lend('desk', ['dining']); lend('fridge', ['kitchen', 'dresser']);
  if (!(['sleep', 'wardrobe', 'desk', 'fridge'] as Act[]).every((a) => taken.has(a))) return null;
  if (!taken.has('tv') && !taken.has('music')) return null;

  const side = door > f.w / 2 ? -1 : 1;
  items.push({ kind: 'keyrack', x: door + side * 0.95, z: f.d - 0.08, face: 'n', w: 0.6, d: 0.12, h: 0.5, y: 1.2, v: 1, act: 'travel' });
  items.push({ kind: 'switch', x: door - side * 0.7, z: f.d - 0.03, face: 'n', w: 0.08, d: 0.02, h: 0.12, y: 1.15, act: 'lights' });
  const clear = items.filter((i) => { const r = rectOf(i); return !isSolid(i) || r.z1 < f.d - 1.3 || r.x1 < door - 0.5 || r.x0 > door + 0.5 || i.act; });
  const pal = { ...base.pal };
  const wc = rooms.find((r) => r.wallColor)?.wallColor; if (wc && /^#[0-9a-f]{6}$/i.test(wc)) pal.wall = wc;
  const plan: Plan = { ...base, w: f.w, d: f.d, h, pal, accent: [], zones, walls, wins, door, spawn: [door, f.d - 1.0], items: clear };
  let nav = walkable(plan);
  if (!nav.ok && spawn) { plan.spawn = toLocal2(f, ...spawn); nav = walkable(plan); }
  if (!nav.ok) return null;
  for (const it of plan.items) {
    if (!it.act || nav.nearest(...usePoint(it))[2] < 0.6) continue;
    const r = rectOf(it), [x, z] = nav.nearest(it.x, it.z);
    if (Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)) > 1) return null;
    it.use = [x, z];
  }
  return { plan, f };
}
