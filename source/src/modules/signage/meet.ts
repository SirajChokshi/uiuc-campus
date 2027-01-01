import type { XZ } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import type { WayIn } from './api.ts';
import type { Fixtures } from './fixtures.ts';
import { exactBaysOf } from './storefronts/exact-bays.ts';
import { laterDoor } from './storefronts/pick-door.ts';
import type { Frontage } from './layout.ts';
import { clamp } from './util.ts';

const NEAR = 1;
const CLOSE = 0.4;

const words = (s: unknown) => (typeof s === 'string' ? s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’.]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && w !== 'the' && w !== 'and') : []);
export function sameName(a: unknown, b: unknown) {
  const A = words(a), B = words(b), [s, l] = A.length <= B.length ? [A, B] : [B, A];
  return s.join('') === l.join('') ? s.length > 0 : s.join('').length >= 4 && s.every((w) => l.includes(w));
}

export function doorSpan(f: Frontage, pw: number, at = f.door, width = f.doorWidth): [number, number] {
  const W = f.width, opens = String(f.detail.openings ?? '');
  const exact = f.side ? undefined : exactBaysOf(f.detail.exactBays, W);
  if (exact) return [exact.door[0], exact.door[1] - exact.door[0]];
  const w = width ?? (/D/.test(opens) || [...(f.style.extras ?? [])].some((e) => /double_door/.test(e)) ? (W > 3.2 ? 1.9 : 1.12) : /d/.test(opens) ? 1.12 : W > 11 || (W > 6 && ['grocery', 'hotel', 'gym', 'bank', 'venue'].includes(f.style.kind)) ? 1.9 : 1.12);
  const most = Math.max(pw, W - pw - w);
  let a = clamp(at - w / 2, pw, most);
  if (a - pw < 0.7) a = pw; else if (W - pw - (a + w) < 0.7) a = most;
  return [a, w];
}
const pierOf = (f: Frontage) => clamp(f.width * [0.045, 0.06, 0.035, 0.05, 0.04, 0.07][f.style.look ?? (f.style.seed >>> 11) % 6], 0.2, f.width > 10 ? 0.55 : 0.4);

const local = (f: Frontage, [x, z]: XZ): [number, number] => [(x - f.ox) * f.tx + (z - f.oz) * f.tz, (x - f.ox) * f.nx + (z - f.oz) * f.nz];
const faces = (f: Frontage, w: WayIn) => {
  const [u, d] = local(f, w.at), [x, z] = Number.isFinite(w.yaw) ? yawForward(w.yaw) : [f.nx, f.nz];
  return u >= 0 && u <= f.width && Math.abs(d) <= 5 && x * f.nx + z * f.nz >= 0.7 && (w.y === undefined || Math.abs(w.y - f.y) < 2.5);
};

export function heldDoor(f: Frontage, list?: Fixtures, described = true) {
  const c = f.ctl ?? {}, opens = String(f.detail.openings ?? '');
  if ((!f.side && f.detail.exactBays) || (described && c.laid) || c.wrap || c.entryW !== undefined || c.entrance || c.squat || f.style.scene === 'garage') return true;
  if (described && (/(^| )s/.test(opens) || (opens.match(/[dD]/g)?.length ?? 0) > 1)) return true;
  if (f.extras?.some((x) => !x.carrier && (x.ctl.mount === 'window' || x.ctl.mount === 'awning'))) return true;
  for (const p of list?.pins.get(f) ?? []) if (p.fx.portal || p.fx.partial || p.fx.type === 'entrance') return true;
  return !!list && [...list.uses(f, 0)].some((fx) => fx.kit?.type === 'storefront');
}

export function meetDoor(fronts: Frontage[], name: string, ways: WayIn[], list?: Fixtures): Frontage | undefined {
  const open = ways.filter((w) => Array.isArray(w.at) && Number.isFinite(w.at[0] + w.at[1]));
  const f = fronts.find((q) => !q.side && (q.mode === 'full' || q.mode === 'office') && q.door >= 0 && (sameName(name, q.business.name) || sameName(name, q.business.brand)) && open.some((w) => faces(q, w)));
  if (!f || f.doorWidth !== undefined) return;
  const here = open.filter((w) => faces(f, w)), pw = pierOf(f), [a, w0] = doorSpan(f, pw), close = here.some((w) => w.close), near = close ? CLOSE : NEAR;
  const held = heldDoor(f, list);
  if (held) {
    if (!close || f.ctl?.exact || heldDoor(f, list, false)) return;
    const pick = laterDoor(f, here.map((w) => local(f, w.at)[0]), a + w0 / 2, near);
    if (!pick) return;
    const [b] = doorSpan(f, pw, pick.u, w0);
    if (Math.abs(b + w0 / 2 - pick.u) > near) return;
    f.door = pick.u; f.doorWidth = w0; f.doorNth = pick.k;
    return f;
  }
  if (here.some((w) => Math.abs(local(f, w.at)[0] - (a + w0 / 2)) < near)) return;
  const to = here[0], u = local(f, to.at)[0], wide = to.width ?? 0;
  const w = wide > 0 && wide < 1.4 ? 1.12 : wide >= 1.75 && f.width > 3.2 ? 1.9 : w0;
  const [b] = doorSpan(f, pw, u, w), was = Math.abs(u - (a + w0 / 2)), left = Math.abs(b + w / 2 - u);
  if (left >= NEAR || (was < NEAR && left > was - 0.2)) return;
  f.door = u; f.doorWidth = w;
  return f;
}
