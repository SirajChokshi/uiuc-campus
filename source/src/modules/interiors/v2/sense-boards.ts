import { overdrawn } from './claimed.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { about, notOnlyChildren } from './sense-rooms.ts';
import { senseOf } from './sense-type.ts';

const TV = 'furn_home_tv_wall';
const OFFICE_SCREEN = /^furn_(hd_var_)?acad_wall_display/;
const LEISURE = new Set<string>(['bar', 'restaurant', 'cafe', 'dining', 'dining_room', 'game_room', 'lounge', 'living', 'salon', 'worship', 'fitness', 'gym', 'shop']);
const CHILDREN = /elementary|primary school|nursery|pre-?school|pre-?k\b|kindergarten|child development|child ?care|day ?care|early (childhood|learning)|montessori|head start/;
const GROWN = /high school|adult|faculty|seminar|graduate|practicum/;

const idOf = (it: Item) => it.model?.split(/[|^]/)[0] ?? '';
const young = new WeakMap<Floor['L'], boolean>();
function youngSchool(f: Floor) {
  let y = young.get(f.L);
  if (y === undefined) {
    const name = `${f.b?.name ?? ''} ${f.L.name ?? ''}`.toLowerCase();
    y = !GROWN.test(name) && (CHILDREN.test(name) || (senseOf(f).type === 'school' && f.L.floors.some((q) => q.rooms.some((r) => CHILDREN.test(about(r))))));
    young.set(f.L, y);
  }
  return y;
}

export function forChildren(f: Floor, r: PRoom) {
  if (r.kind !== 'classroom' || r.src.space) return false;
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined, room = `${about(r.src)} ${(t?.name ?? '').toLowerCase()} ${(t?.subcategory ?? '').toLowerCase()}`;
  if (GROWN.test(room) || notOnlyChildren(about(r.src))) return false;
  return CHILDREN.test(room) || (!t && youngSchool(f));
}

export function fixScreens(f: Floor, laid: Laid): Laid {
  if (f.L.provenance?.status === 'verified') return laid;
  let changed = false;
  const items = laid.items.map((it) => {
    if (it.kind !== 'wall_tv' || !OFFICE_SCREEN.test(idOf(it))) return it;
    const r = f.plan.rooms[it.room];
    if (!r || !LEISURE.has(r.kind) || /meeting|conference|seminar|training|class/.test(about(r.src))) return it;
    const m = f.exact(TV, 'wall_tv');
    if (!m) return it;
    const [w, h, d] = m.def.size;
    changed = true;
    return { ...it, src: TV, model: m.key, w, h, d, y: it.y + (it.h - h) / 2, parts: m.def.parts };
  });
  return changed ? { items, npcs: laid.npcs } : laid;
}

type G = CanvasRenderingContext2D;
const HAND = '"Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive, sans-serif';

function lesson(g: G, w: number, h: number, n: number, chalk: boolean) {
  const [ink, red, green, gold] = chalk ? ['#eef0e6', '#f0a0a0', '#b8e0a8', '#f2dc8a'] : ['#24408e', '#c23a32', '#2e8a4a', '#e0a020'];
  g.fillStyle = chalk ? '#2f4038' : '#f4f5f2'; g.fillRect(-2, -2, w + 4, h + 4);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.lineCap = 'round'; g.lineJoin = 'round';
  const say = (s: string, x: number, y: number, size: number, c = ink) => { g.fillStyle = c; g.font = `bold ${size}px ${HAND}`; g.fillText(s, x, y); };
  const line = (c: string, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const ring = (c: string, x: number, y: number, r: number) => { g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); };
  const sun = (x: number, y: number) => { ring(gold, x, y, 26); for (let i = 0; i < 10; i++) { const a = i * 0.628; line(gold, x + Math.cos(a) * 36, y + Math.sin(a) * 36, x + Math.cos(a) * 52, y + Math.sin(a) * 52); } };
  if (n === 0) {
    say('Good morning!', 28, 58, 40, red);
    say('Today: reading, math, recess', 28, 112, 26);
    say('Word of the day: kind', 28, 162, 28, green);
    say('Be a good friend', 28, 208, 26);
    sun(w - 110, 90);
    line(green, w - 210, 214, w - 150, 180, w - 90, 210, w - 30, 186);
  } else if (n === 1) {
    say('Math time', 28, 58, 40, red);
    ['2 + 3 = 5', '4 + 4 = 8', '9 - 3 = ?'].forEach((s, i) => say(s, 36, 112 + i * 48, 34));
    for (let i = 0; i < 5; i++) ring(i < 2 ? red : green, 330 + i * 62, 90, 22);
    for (let i = 0; i < 5; i++) say(String(i + 1), 320 + i * 62, 160, 32, gold);
    say('Count with me!', 340, 212, 28, green);
  } else {
    say('A  B  C  D  E  F  G', 28, 62, 44, red);
    say('cat   dog   sun   tree', 28, 122, 32);
    say('The cat sat on the mat.', 28, 180, 30, green);
    line(gold, 28, 204, 400, 204);
    line(ink, 540, 214, 540, 140, 600, 96, 660, 140, 660, 214, 540, 214);
    line(red, 590, 214, 590, 170, 614, 170, 614, 214);
  }
}

export function drawLessons(f: Floor, stage: Stage) {
  if (f.L.provenance?.status === 'verified') return;
  const { M, atlas } = stage;
  for (const it of f.plan.items) {
    if (it.kind !== 'whiteboard' && it.kind !== 'chalkboard') continue;
    const id = idOf(it);
    if (it.model && !/^furn_(hd_var_)?acad_(white|chalk)board/.test(id)) continue;
    const r = f.plan.rooms[it.room];
    if (!r || !forChildren(f, r)) continue;
    const chalk = it.kind === 'chalkboard', n = r.i % 3, k = stage.low ? 0.6 : 1;
    const uv = atlas.add(`sense|lesson|${n}|${chalk}`, Math.round(720 * k), Math.round(240 * k), (g, w, h) => { g.scale(w / 720, h / 240); lesson(g, 720, 240, n, chalk); });
    const front = it.d / 2;
    M.place(it.x, it.y, it.z, it.yaw); overdrawn.add(it);
    M.box(chalk ? 'wood' : 'metal', chalk ? 0x8a6440 : 0xb4b8bc, 0, 0, 0, it.w + 0.02, it.h + 0.02, it.d + 0.01);
    const w = it.w - 0.08, h = it.h - 0.08;
    M.quad('sign', 0xffffff, [w / 2, 0.04, -front - 0.01], [-w, 0, 0], [0, h, 0], uv);
  }
  M.place();
}
