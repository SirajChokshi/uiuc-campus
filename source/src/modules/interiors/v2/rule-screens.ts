import type { Item } from '../furnish.ts';
import { clamp } from '../geom.ts';
import { rgb, shade, type Mesher } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import type { Pass } from './pass.ts';

export const CURTAIN = 'privacy_curtain';
export const CARE_SCREEN = 'care_screen';
const BESIDE = 3.5;

const OFFICE_PANEL = /cubicle[_ ]?(partition|panel|wall|divider)|office[_ ]?(partition|divider|screen)|desk[_ ]?(partition|divider|screen)/i;
const CARE_ROOM = /exam[_ ]room|examination room|treatment (room|area|bay|suite)|patient (room|bay|ward)|operating (room|theat)|operatory|procedure room|infirmary|first aid|sick (room|bay)|triage|recovery (room|bay|ward|area)|infusion (suite|room|bay|center)|dialysis|nurse'?s?'? (office|room|station)|nurses?_station|health (office|room)|clinical skills|massage|\bspa\b|counsel+ing|therapy (room|office|gym)|physical therapy|imaging (room|suite)|\bmri\b|x-ray|radiolog/i;
const CARE_BED = /exam_table|hospital_bed|massage_table|dental_chair|treatment_table|gurney|stretcher/;
const SOFT = /massage|\bspa\b|salon|facial|esthetic|waxing|beauty|counsel/i;
const CLINICAL = [0x8fb0b8, 0xa3b59a, 0x9aa8c4, 0xc2b49c], CALM = [0xd8cbb4, 0xb8a48c, 0xa8b09a];

const low = (s: unknown) => String(s ?? '').toLowerCase();
const textOf = (r: PRoom) => low(`${r.src.kind ?? ''} ${r.src.name ?? ''} ${r.src.use ?? ''}`);

export function isOfficePartition(it: Item): boolean {
  if (it.src === CARE_SCREEN) return true;
  if (OFFICE_PANEL.test(it.model ?? '') || OFFICE_PANEL.test(it.src ?? '')) return true;
  return it.kind === 'partition' && !it.model && !(it as Item & { fix?: string }).fix;
}
export const isCareBed = (it: Item) => CARE_BED.test(it.kind) || CARE_BED.test(it.model ?? '') || CARE_BED.test(it.src ?? '');
export function isCareRoom(r: PRoom): boolean {
  if (r.kind === 'clinic') return true;
  if (/corridor|hall|stairs|elevator|restroom|storage|mechanical|bedroom|living|apartment|dorm/.test(r.kind)) return false;
  const text = textOf(r);
  if (/office/.test(r.kind)) return /nurse|infirmary|first aid|health (office|room)|counsel+ing office|therapy office/.test(text);
  return CARE_ROOM.test(text);
}

export function rescreen(rooms: PRoom[], items: Item[], seed = 0): Item[] {
  let beds: Map<number, Item[]> | undefined;
  let out: Item[] | undefined;
  items.forEach((it, i) => {
    if (!isOfficePartition(it)) return;
    const r = rooms[it.room];
    if (!r || r.src.home) return;
    if (!beds) {
      beds = new Map();
      for (const b of items) if (isCareBed(b)) { const l = beds.get(b.room); if (l) l.push(b); else beds.set(b.room, [b]); }
    }
    if (it.src !== CARE_SCREEN && !isCareRoom(r) && !beds.get(it.room)?.some((b) => Math.hypot(b.x - it.x, b.z - it.z) < BESIDE)) return;
    const turned = it.d > it.w, tones = SOFT.test(textOf(r)) || r.kind === 'salon' ? CALM : CLINICAL;
    out ??= items.slice();
    out[i] = { kind: 'custom', src: CURTAIN, x: it.x, z: it.z, y: 0, yaw: it.yaw + (turned ? Math.PI / 2 : 0), w: Math.max(it.w, it.d), h: clamp(r.h - 0.3, 1.9, 2.3), d: 0.1, solid: it.solid, tint: tones[seed % tones.length], room: it.room };
  });
  return out ?? items;
}

function sheet(M: Mesher, c: number, x0: number, x1: number, y0: number, y1: number, folds: number, deep: number, per: number) {
  const B = M.buf('fabric'), col = rgb(c), n = folds * per, w = x1 - x0;
  for (const s of [1, -1]) {
    const i0 = B.n;
    for (const [y, k] of [[y0, 0.86], [y1, 1]]) for (let i = 0; i <= n; i++) {
      const u = i / n, ph = u * folds * Math.PI * 2, wave = Math.cos(ph), slope = (-Math.sin(ph) * deep * folds * Math.PI * 2) / w, l = Math.hypot(slope, 1);
      M.vert(B, x0 + u * w, y, wave * deep + s * 0.004, (-s * slope) / l, 0, s / l, u * w, y, col, k * (0.84 + 0.16 * wave * s));
    }
    for (let i = 0; i < n; i++) {
      const p = i0 + i, q = p + n + 1;
      if (s > 0) B.idx.push(p, p + 1, q + 1, p, q + 1, q); else B.idx.push(p, q + 1, p + 1, p, q, q + 1);
    }
  }
}

const DRAWN = Symbol.for('interiors.privacyCurtains');
export function drawCurtain(M: Mesher, it: Item, ceiling: number, lowDetail = false) {
  const held = M as Mesher & { [DRAWN]?: Set<Item> }, done = (held[DRAWN] ??= new Set());
  if (done.has(it)) return;
  done.add(it);
  const hw = it.w / 2, top = it.h, rail = 0xd8dadc, c = it.tint || CLINICAL[0];
  M.place(it.x, 0, it.z, it.yaw);
  M.box('metal', rail, 0, top, 0, it.w + 0.06, 0.04, 0.04);
  const hangers = Math.max(2, Math.round(it.w / 1.5) + 1);
  if (ceiling > top + 0.05) for (let i = 0; i < hangers; i++) M.box('metal', rail, -hw + 0.1 + (i * (it.w - 0.2)) / (hangers - 1), top + 0.04, 0, 0.02, ceiling - top - 0.04, 0.02, 'tb');
  const per = lowDetail ? 2 : 4, folds = Math.max(3, Math.round(it.w / (lowDetail ? 0.4 : 0.22)));
  const hem = 0.25, neck = top - 0.3, a = -hw + 0.03, b = hw - 0.03;
  sheet(M, shade(c, 0.88), a, b, hem, hem + 0.08, folds, 0.045, per);
  sheet(M, c, a, b, hem + 0.08, neck, folds, 0.045, per);
  sheet(M, 0xdcdcd6, a, b, neck, top - 0.01, folds, 0.045, per);
}

export const pass: Pass = {
  everywhere: true,
  furnish(f, laid) {
    let seed = 0;
    for (const ch of f.b.id) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
    const items = rescreen(f.plan.rooms, laid.items, seed);
    return items === laid.items ? undefined : { ...laid, items };
  },
  draw(_f, st) {
    for (const it of st.plan.items) if (it.src === CURTAIN && it.kind === 'custom' && !it.model) drawCurtain(st.M, it, st.plan.rooms[it.room]?.h ?? it.h, st.low);
  },
};
