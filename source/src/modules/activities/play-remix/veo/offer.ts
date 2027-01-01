import { allowedVariants, variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import { kit } from '../../plan.ts';
import type { BikeKind, Group, PlaceAsk, Spot } from './api.ts';
import type { Campus, Stop } from './ground.ts';

export interface Offer {
  kind: BikeKind; spot: Spot;
  booked?: number;
}
export const BOOKED = 10;

const MIX: [Group, Group][][] = [
  [['plain', 'quirk'], ['plain', 'stray'], ['quirk', 'stray']],
  [['plain', 'stray'], ['quirk', 'plain'], ['plain', 'quirk']],
  [['quirk', 'plain'], ['plain', 'stray'], ['quirk', 'quirk']],
  [['plain', 'quirk'], ['quirk', 'stray'], ['plain', 'stray']],
  [['quirk', 'stray'], ['plain', 'quirk'], ['plain', 'stray']],
];
export const mixFor = (n: number, leg: number): [Group, Group] => MIX[Math.max(0, n) % MIX.length][leg % 3];

export interface Ask {
  c: Campus; from: Stop; leg: number; groups: [Group, Group]; kinds: readonly BikeKind[]; plain: BikeKind;
  used: Set<string>;
  toward: XZ[];
  hubs?: number[];
  rng: () => number;
  incoming?: Path;
  forced?: BikeKind;
}

export function pair(a: Ask): Offer[] {
  const ok = (k: BikeKind) => variantAllowed('veo-shift', k.id, `${k.title} ${k.blurb}`);
  if (a.kinds.some((k) => !ok(k)) || (a.forced && !ok(a.forced))) a = { ...a, kinds: allowedVariants('veo-shift', a.kinds, (k) => k.id, (k) => `${k.title} ${k.blurb}`), forced: a.forced && ok(a.forced) ? a.forced : undefined };
  const { c, from, rng } = a, out: Offer[] = [];
  const groups = a.groups;
  const slots: { g: Group; force?: BikeKind }[] = a.forced
    ? (a.forced.stuck ? [{ g: 'plain' }, { g: a.forced.group, force: a.forced }] : [{ g: a.forced.group, force: a.forced }, { g: a.forced.group === 'plain' ? 'quirk' : 'plain' }])
    : groups.map((g) => ({ g }));

  slots.forEach(({ g, force }, i) => {
    const [near, far] = i ? (g === 'stray' ? [16, 52] : [20, 48]) : [a.leg ? 14 : 8, a.leg ? 26 : 18];
    const toward = a.toward[i % Math.max(1, a.toward.length)];
    const ok = (p: XZ) => {
      const d = dist(p, from.at);
      return d >= near && d <= far && out.every((o) => dist(o.spot.at, p) > 10) && !(a.incoming && a.incoming.project(p, Math.max(0, a.incoming.length - 80)).d < 3.5) && c.clear(p) && c.walkable(from.at, p);
    };
    const ask: PlaceAsk = { ground: c, from: from.at, place: from.name, setting: from.setting, near, far, leg: a.leg, forced: !!force, rng, ok, usual: () => c.usual(from.at, near, far, ok, rng, toward) };
    const bag = force ? [force] : a.kinds.filter((k) => k.group === g && !a.used.has(k.id) && (i > 0 || !k.stuck))
      .map((k) => ({ k, w: k.weight?.(ask) ?? 1 })).filter((q) => q.w > 0)
      .map(({ k, w }) => ({ k, r: -Math.log(1 - rng() * 0.999) / w })).sort((p, q) => p.r - q.r).map((q) => q.k);
    for (const kind of bag.slice(0, 6)) {
      const spot = kind.place ? kind.place(ask) : ask.usual();
      if (spot && (force || ok(spot.at))) { a.used.add(kind.id); out.push({ kind, spot }); return; }
    }
    if (i && out[0]?.kind === a.plain) {
      const spot = a.hubs && a.hubs.length > 1 ? ask.usual() : null;
      if (spot) out.push({ kind: a.plain, spot, booked: a.hubs![1] });
      return;
    }
    const spot = ask.usual() ?? fallback(c, from.at, near, out);
    out.push({ kind: a.plain, spot });
  });
  const k = out.findIndex((o) => o.kind === a.plain);
  if (!a.forced && out.length === 2 && k >= 0 && out[1 - k].kind !== a.plain && a.hubs && a.hubs.length > 1 && rng() < 0.6) out[k].booked = a.hubs[k];
  return out;
}

function fallback(c: Campus, from: XZ, r: number, out: Offer[]): Spot {
  const yaw = out.length ? kit.yawTo(out[0].spot.at, from) : 0, at = c.sites.nearby(from, r, r + 10, yaw);
  return { at, yaw: kit.yawTo(from, at) };
}
