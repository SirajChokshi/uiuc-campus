
import type { Building, Entrance } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { roofAt, type Body } from '../gen/contain-shell.ts';
import { Grid, clamp, rArea, rectOf } from '../geom.ts';
import { clearHeight, entryFloor, groundFloor } from '../plan.ts';

type Fit = (L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, shell: Body[]) => void;

const HEADROOM = 2, LEAST = 2.1, AIM = 2.4;
const PITCH = 2.6, USUAL = 2.8, CLEAR = 2.5;
const GAIN = 0.2, MOST = 0.5;

const storeys = (b: Building) => b.levels || Math.max(0, ...(b.parts ?? []).map((p) => p?.levels || 0));

function roofsOver(f: InteriorFloor, shell: Body[]) {
  const rooms = f.rooms.filter((r) => r.kind !== 'void' && r.space?.ceilingShape !== 'open_air');
  if (!rooms.length) return [];
  const box = rectOf(rooms.flatMap((r) => r.polygon[0])), g = new Grid(box, Math.max(0.5, Math.sqrt(rArea(box) / 1500)), 0);
  const seen = new Uint8Array(g.n), ys: number[] = [];
  for (const r of rooms) g.fill(r.polygon, (k) => { if (!seen[k]) { seen[k] = 1; ys.push(roofAt(shell, g.cx(k), g.cz(k))); } });
  return ys.sort((p, q) => p - q);
}
const share = (ys: number[], y: number) => ys.filter((v) => v >= y).length / ys.length;

function spare(F: InteriorFloor[], from: number, to: number, least: number) {
  let s = 0;
  for (let i = from; i < to; i++) s += Math.max(0, F[i + 1].y - F[i].y - least);
  return s;
}

function dropFor(F: InteriorFloor[], from: number, i: number, most: number, shell: Body[]) {
  const reach = Math.min(most, spare(F, from, i, PITCH)), y = F[i].y;
  if (reach < 0.05) return null;
  const ys = roofsOver(F[i], shell);
  if (!ys.length) return null;
  const now = share(ys, y + HEADROOM), best = share(ys, y - reach + LEAST);
  if (best < MOST || best - now < GAIN) return null;
  const roof = ys[Math.min(ys.length - 1, Math.floor(ys.length * (1 - best + 0.05)))];
  return { least: Math.min(reach, y + LEAST - roof), aim: Math.min(reach, y + AIM - roof) };
}

function closeUp(L: InteriorLayout, from: number, to: number, drop: number, generated: boolean) {
  const F = L.floors, least = spare(F, from, to, USUAL) >= drop ? USUAL : PITCH, k = drop / spare(F, from, to, least);
  const clear = F.map((_, i) => clearHeight(L, i, generated)), pitch = F.map((f, i) => (F[i + 1]?.y ?? f.y) - f.y);
  let at = F[from].y;
  for (let i = from; i < to; i++) {
    const p = pitch[i] - Math.max(0, pitch[i] - least) * k;
    F[i + 1].y = at += p;
    F[i].height = Math.max(CLEAR, Math.min(clear[i], p - clamp(p - CLEAR, 0.1, 0.3)));
  }
  for (let i = to + 1; i < F.length; i++) F[i].y -= drop;
}

export function fitKeepingStoreys(fit: Fit, L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, shell: Body[]) {
  const F = L.floors, g = F.length ? groundFloor(L) : undefined, gi = g ? F.indexOf(g) : -1, shown = storeys(b);
  const run = () => fit(L, b, ents, generated, shell);
  if (!shell.length || !g || g.basement || g.level < 0 || F.length - gi < 2) return run();
  let from = gi;
  if (!generated) for (const e of ents) from = Math.max(from, F.indexOf(entryFloor(L, ents, e, b.entrances)));
  const most = clamp(g.y + 0.4, 0.8, 1.6);
  const drops = new Map<number, { least: number; aim: number }>();
  for (let i = from + 1; i < F.length && i - gi < shown; i++) {
    if (shell.every((m) => m.eave >= F[i].y + HEADROOM)) continue;
    const d = dropFor(F, from, i, most, shell);
    if (d) drops.set(i, d);
  }
  if (!drops.size) return run();
  const trial = (i = 0, d = 0) => {
    const T = structuredClone(L);
    if (d) closeUp(T, from, i, d, generated);
    fit(T, b, ents, generated, shell);
    return T;
  };
  const plain = trial(), lost = plain.floors.length;
  if (lost === F.length || !drops.has(lost)) return run();
  const up = [...drops].filter(([j]) => j >= lost), i = up[up.length - 1][0], room = spare(F, from, i, PITCH);
  const least = Math.min(room, Math.max(...up.map(([, d]) => d.least))), aim = Math.min(room, Math.max(...up.map(([, d]) => d.aim)));
  const pressed = (T: InteriorLayout) => {
    let n = 0;
    for (let j = from; j < lost - 1; j++) {
      const fair = Math.max(CLEAR, Math.min(clearHeight(plain, j, generated), T.floors[j + 1].y - T.floors[j].y - 0.3));
      if (clearHeight(T, j, generated) < fair - 0.3) n++;
    }
    return n;
  };
  let pick = 0, fewest = Infinity;
  for (const d of aim - least > 0.05 ? [aim, least] : [aim]) {
    const T = trial(i, d);
    if (T.floors.length <= lost) continue;
    const n = pressed(T);
    if (n < fewest) { pick = d; fewest = n; }
    if (!n) break;
  }
  if (pick) closeUp(L, from, i, pick, generated);
  run();
}

const SAVED = new Set(['osm:way/245375043', 'osm:way/597408617']);
export const savedStorey = (id: string) => SAVED.has(id);
