import { intrudes, type Vacancy } from '../../core/vacancy.ts';
import { Sheltered } from './terrainfix/water/indoors.ts';

interface Foot { x: number; y: number; z: number }
interface Body extends Foot { sx: number; sy: number; sz: number; yaw: number }

export const treeOut = (V: Vacancy, t: Foot & { height: number }) => !!V.now && V.holds(t.x, t.y, t.z, t.height);
export const bushOut = (V: Vacancy, p: Foot & { yaw: number }, w: number, h: number, d: number) => !!V.now && (V.now instanceof Sheltered ? V.now.takes(p, w, h, d) : intrudes(V.now, p.x, p.y, p.z, w, Math.max(0.3, h), d, p.yaw));
export const plantOut = (V: Vacancy, p: Body) => bushOut(V, p, p.sx, p.sy, p.sz);
export const planted = <P extends Body>(V: Vacancy, list: P[]) => (V.now ? list.filter((p) => !plantOut(V, p)) : list);
