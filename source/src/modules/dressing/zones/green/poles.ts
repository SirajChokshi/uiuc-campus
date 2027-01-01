import { solid, type Kit } from '../../kit.ts';
import { bareLamp } from '../../storefronts/bare-lamps.ts';
import { BANNER } from './art.ts';
import { COOL, FLOSS, GREENS, mound } from './plants.ts';
import { basket as planting, grows } from '../../../world/climb/street/flora.ts';
import { IRON, lights } from './shape.ts';
import type { Planner } from './place.ts';

const basketBody = solid(0x5a4430, { rough: 1 });
const liner = solid(0x3e3222, { rough: 1 });

function basket(k: Kit, y: number, bloom: number) {
  const x = 0.62;
  k.rod(IRON, [0, y + 0.85, 0], [x + 0.08, y + 0.85, 0], 0.022, 5);
  if (k.near) {
    k.tube(IRON, [[0.05, y + 0.5, 0], [0.2, y + 0.72, 0], [0.4, y + 0.85, 0]], 0.014, { seg: 4, caps: false });
    k.rod(IRON, [x, y + 0.85, 0], [x, y + 0.78, 0], 0.012, 4);
    for (const [o, q] of [[-0.26, 0.13], [0.26, 0.13], [0, -0.29]]) k.rod(IRON, [x, y + 0.78, 0], [x + o, y + 0.22, q], 0.008, 3);
  }
  k.lathe(basketBody, x, y, 0, [[0, 0], [0.2, 0.06], [0.3, 0.22]], 10);
  if (k.near) {
    k.lathe(liner, x, y, 0, [[0.302, 0.2], [0.305, 0.235], [0.29, 0.235]], 10);
    k.lathe(IRON, x, y, 0, [[0.252, 0.13], [0.262, 0.145]], 10);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
      k.tube(IRON, [[x + c * 0.02, y - 0.004, d * 0.02], [x + c * 0.205, y + 0.058, d * 0.205], [x + c * 0.305, y + 0.22, d * 0.305]], 0.005, { seg: 3, caps: false });
    }
  }
  if (grows(k)) { planting(k, x, y + 0.16, 0, 0.3, bloom); return; }
  if (!(k.near && k.model(FLOSS, x, y + 0.1, 0, x + y, 1.35))) mound(k, x, y + 0.26, 0, 0.36, 0.28, 0.36, GREENS[1], bloom);
  if (!k.near) return;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), l = 0.25 + k.vary() * 0.25;
    const flower = i % 2 === 1 && bloom !== COOL[0];
    k.spray(flower ? 'bloom' : 'leaf', flower ? bloom : i % 3 ? 0x5f9440 : 0x7aa84c, [x + c * 0.3, y + 0.22, d * 0.3], [c * 0.08, -l, d * 0.08], [-d, 0.3, c], 0.22, { soft: [c, 0.6, d], ao: [0.8, 1.05] });
  }
}

export function banner(k: Kit, y = 3.6) {
  for (const v of [y, y + 1.72]) k.rod(IRON, [0, v, 0], [1.0, v, 0], 0.022, 5);
  k.picture(BANNER, 0.56, y + 0.86, -0.012, 0.76, 1.66);
  k.picture(BANNER, 0.56, y + 0.86, 0.012, 0.76, 1.66, true);
}

const SPANS = [-494, -454, -426, -402, -372, -354, -316];

export function poles(p: Planner) {
  const s = p.s;
  if (p.low) return;
  const tags = new Map((s.ctx.data.props ?? []).filter((q) => q.kind === 'lamp' && q.at && s.inside(q.at[0], q.at[1])).map((q) => [q.id, q.tags ?? {}]));
  const lamps = s.props(-350, -309, 230, 'lamp')
    .filter((l) => l.x > -560 && l.x < -170 && Math.abs(l.z + 309) < 11 && !tags.get(l.id)?.signal_pole && Math.abs(Math.sin(l.yaw)) < 0.2)
    .sort((a, b) => a.x - b.x);
  lamps.forEach((l, i) => {
    if (bareLamp(s.ctx.data, l.x, l.z < -309 ? -1 : 1)) return;
    const twin = tags.get(l.id)?.fixtures === '2';
    p.free('pole', l.x, l.z, l.yaw, (k) => {
      const bloom = COOL[i % 3];
      basket(k, 2.45, bloom);
      if (!twin) k.at(0, 0, 0, Math.PI, () => basket(k, 2.45, bloom));
    }, { y: l.y, footing: 'overhead', minor: true });
  });
  const north = lamps.filter((l) => l.z < -309), south = lamps.filter((l) => l.z > -309), done = new Set<string>();
  for (const cx of SPANS) {
    const a = north.find((l) => Math.abs(l.x - cx) < 3);
    if (!a) continue;
    for (const dir of [-1, 1]) {
      const c = south.filter((l) => (l.x - a.x) * dir > -2 && Math.abs(l.x - a.x) < 22).sort((m, n) => Math.abs(m.x - a.x) - Math.abs(n.x - a.x))[0];
      if (!c || done.has(a.id + c.id)) continue;
      done.add(a.id + c.id);
      p.free('span', (a.x + c.x) / 2, (a.z + c.z) / 2, 0, (k, f) => {
        const y = Math.max(a.y, c.y) + 6.3;
        lights(k, f.toLocal([a.x, y, a.z]), f.toLocal([c.x, y, c.z]), 0.7, 0.95, 0.075);
      }, { footing: 'overhead' });
    }
  }
}
