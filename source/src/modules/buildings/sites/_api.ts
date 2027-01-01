import type { XZ } from '../../../core/data.ts';
import type { Kit, SignSpot } from '../build.ts';
import type { P3 } from '../mesh.ts';
import type { Shop } from '../fittings.ts';
import type { City, Detail, Door, Ids, Mass, Model } from '../model.ts';
import type { CastLight } from '../realism/mf-site-lights.ts';
import type { Style } from '../style.ts';

export type { XZ };
export type { CastLight };
export { SURF, at, edgeAB, pt2, shade, mixc, type MeshBuf, type P3, type Surf } from '../mesh.ts';
export { MODE, ROOM, TRIM, cloneStyle, material, parseColor, type Style, type Win, type Zone } from '../style.ts';
export type { City, Detail, Door, Ids, Mass, Model, Wall } from '../model.ts';
export type { Edge } from '../poly.ts';

export type Reg = (d: Detail, st: Style) => Ids;

export interface StyleAt {
  model: Model; mass: Mass; index: number;
    side?: string;
}

export interface MassSite extends Shop {
  model: Model; mass: Mass; detail: Detail; index: number; doors: Door[];
    top: number;
    close: boolean;
  kit: Kit; signs: SignSpot[];
    groundY(x: number, z: number): number;
  castLight(p: P3, light?: CastLight): void;
}

export interface Site {
  id: string;
  keepCorrections?: boolean;
  noPosters?: boolean;
  style?(st: Style, at: StyleAt): void;
  arrange?(city: City, model: Model, reg: Reg): void;
  draw?(k: MassSite): void | Generator<unknown, void, unknown>;
  collide?(k: MassSite): void;
}

export { owned } from './_owned.ts';
export { cladPanels, type CladOptions } from '../realism/fvl/save-tex/finish.ts';
