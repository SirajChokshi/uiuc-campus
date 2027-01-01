import type { ART } from '../phone-texts/types.ts';
import type { G, Look, P, Surface } from './paint.ts';
import { hash, shoot, surface } from './paint.ts';
import * as campus from './campus.ts';
import * as outdoors from './outdoors.ts';
import * as indoors from './indoors.ts';
import * as things from './things.ts';

export type ArtName = (typeof ART)[number];
export type Draw = (g: G, w: number, h: number) => void;
interface Scene { draw: (p: P) => void; look?: Look }

const night: Look = { warm: '#ff8a50', cool: '#3040a0', vignette: 0.55, grain: 0.1, bloom: 0.24 };

export const SCENES: Record<ArtName, Scene> = {
  quad: { draw: campus.quad, look: { tilt: -1 } },
  union: { draw: campus.union, look: { tilt: 1.2 } },
  library: { draw: campus.library, look: { tilt: -1.1, vignette: 0.5 } },
  stadium: { draw: campus.stadium, look: { tilt: 1.4 } },
  greenstreet: { draw: campus.greenstreet, look: { ...night, tilt: -1.6 } },
  party: { draw: indoors.party, look: { ...night, warm: '#ff4fa0', tilt: 2.4 } },
  pizza: { draw: things.pizza, look: { tilt: 4 } },
  coffee: { draw: things.coffee, look: { tilt: 2 } },
  couch: { draw: indoors.couch, look: { tilt: -1.5, crop: 1.08 } },
  bike: { draw: outdoors.bike, look: { tilt: 1.8, crop: 1.08 } },
  car: { draw: outdoors.car, look: { tilt: -1.3, crop: 1.05 } },
  skate: { draw: outdoors.skate, look: { tilt: -3 } },
  books: { draw: things.books, look: { tilt: 1.6 } },
  flyer: { draw: things.flyer, look: { tilt: -2.5, bloom: 0.1 } },
  sunset: { draw: outdoors.sunset, look: { tilt: 0.8, warm: '#ff9a40', cool: '#5a2a70', bloom: 0.22 } },
  rain: { draw: outdoors.rain, look: { tilt: -1.2, warm: '#a8c0d0', cool: '#203a60', vignette: 0.5 } },
  squirrel: { draw: outdoors.squirrel, look: { tilt: 1.5 } },
  trophy: { draw: things.trophy, look: { tilt: -1.8, vignette: 0.55, bloom: 0.22 } },
  map: { draw: things.map, look: { tilt: -3, bloom: 0.08, vignette: 0.35 } },
  boxes: { draw: indoors.boxes, look: { tilt: 1.8 } },
  band: { draw: campus.band, look: { tilt: -2 } },
  lostfound: { draw: indoors.lostfound, look: { tilt: -1.6 } },
};

export function paint(name: ArtName, g: G, w: number, h: number) {
  const s = SCENES[name];
  shoot(g, w, h, hash(name), s.look ?? {}, s.draw);
}

const KEEP_PX = 1_800_000, MAX_PX = 1_200_000;
const kept = new Map<string, Surface>();

export function drawArt(name: ArtName, g: G, w: number, h: number) {
  if (!(w >= 1 && h >= 1) || !Number.isFinite(w + h)) return;
  const t = g.getTransform?.(), z = t ? Math.max(1, Math.hypot(t.a, t.b)) : 1;
  const k = Math.min(z, Math.sqrt(MAX_PX / (w * h)));
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), key = `${name}:${W}x${H}`;
  let s = kept.get(key);
  if (s) kept.delete(key);
  else {
    const n = surface(W, H);
    if (!n) { paint(name, g, w, h); return; }
    paint(name, n.g, W, H);
    s = n;
    let px = W * H;
    for (const o of kept.values()) px += o.c.width * o.c.height;
    for (const [key0, o] of kept) { if (px <= KEEP_PX) break; px -= o.c.width * o.c.height; kept.delete(key0); }
  }
  kept.set(key, s);
  g.drawImage(s.c, 0, 0, w, h);
}

export function registerArt(m: { art(name: string, draw: Draw): void }) {
  for (const name of Object.keys(SCENES) as ArtName[]) m.art(name, (g, w, h) => drawArt(name, g, w, h));
}
