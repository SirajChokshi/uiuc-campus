import { personLook } from '../persona.ts';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Appearance } from '../../characters/api.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { CameraPose } from '../../player/api.ts';
import type { Perk } from '../goods.ts';
import type { ShopMenu } from '../menu.ts';
import type { Shop } from '../sites.ts';
import type { Economy } from '../store.ts';
import { closetOf, fit, keep, owned, RACKS, wears, wornNow, type Closet, type Outfit, type Rack } from './closet.ts';

const KINDS: [RegExp, Rack][] = [
  [/bicycle|\bbike|bikeshop|cycl(e|ing)/, 'cycle'],
  [/game ?day|fan ?store|fan apparel|college|spirit|illini/, 'fan'],
  [/thrift|vintage|second ?hand|twice is nice|goodwill/, 'thrift'],
  [/\bhats?\b|milliner/, 'hats'],
  [/(^|[^o])men'?s|menswear|tailor|suit/, 'tailored'],
  [/custom|print|ink\b|streetwear/, 'street'],
];
const GEAR: Partial<Record<Rack, Perk[]>> = { fan: ['fitness'], active: ['fitness', 'tips'], street: ['tips'], thrift: ['fitness', 'tips'], cycle: ['tips'] };
const GENERIC = new Set(['Running shoes', 'Insulated courier backpack']);
const UNSEEN = new Set(['care_fit', 'care_hat']);

export function rackFor(s: Pick<Shop, 'kind' | 'business'>): Rack | null {
  if (s.kind !== 'apparel' && s.kind !== 'sports') return null;
  const b = s.business, sub = String(b.subcategory ?? '').toLowerCase(), text = `${sub} ${b.name}`.toLowerCase().replace(/[_-]/g, ' ');
  if (/gift|souvenir|craft/.test(sub) && !/apparel|cloth/.test(sub)) return null;
  return KINDS.find(([re]) => re.test(text))?.[1] ?? (s.kind === 'sports' ? 'active' : 'boutique');
}

export function restock(ctx: Ctx, s: Shop, m: ShopMenu): ShopMenu {
  const rack = rackFor(s), closet = closetOf(ctx);
  if (!rack || !closet || !fit(ctx, closet, RACKS[rack][0])) return m;
  return { ...m, entries: m.entries.filter(({ item: i }) => !UNSEEN.has(i.id) && (!i.perk || !GENERIC.has(i.name) || !!GEAR[rack]?.includes(i.perk))) };
}

const SOLID = 2 | 32 | 8;
const FAR = 2.6, NEAR = 1.1;

export function mirror(ctx: Ctx, p: V3, yaw: number, height: number): { pose: CameraPose; face: number } | null {
  const room = (a: number) => {
    const [x, z] = yawForward(a);
    let r = FAR + 0.3;
    for (const h of [0.6, 1.2, 1.6]) {
      const hit = ctx.physics?.raycast({ x: p.x, y: p.y + h, z: p.z }, { x, y: 0, z }, r, SOLID);
      if (hit) r = Math.min(r, hit.dist);
    }
    return r - 0.3;
  };
  let best = { a: yaw, r: 0, score: -Infinity };
  for (let i = 0; i < 16; i++) {
    const turn = Math.ceil(i / 2) * (Math.PI / 8) * (i % 2 ? 1 : -1), a = wrapAngle(yaw + turn), r = room(a);
    const score = Math.min(r, FAR) - Math.abs(turn) * 0.25;
    if (r >= NEAR && score > best.score) best = { a, r: Math.min(r, FAR), score };
    if (i === 0 && r >= FAR) break;
  }
  if (best.r < NEAR) return null;
  const [dx, dz] = yawForward(best.a), r = best.r, mid = height * 0.52;
  const fov = Math.min(80, Math.max(45, (2 * Math.atan((height * 0.7) / r) * 180) / Math.PI));
  const aspect = ctx.camera?.aspect || 16 / 9, half = Math.tan((fov * Math.PI) / 360) * r * aspect;
  const side = aspect > 1.2 ? half * 0.45 : 0;
  return { face: best.a, pose: { from: { x: p.x + dx * r, y: p.y + height * 0.78, z: p.z + dz * r }, at: { x: p.x + dz * side, y: p.y + mid, z: p.z - dx * side }, fov } };
}

interface Session { closet: Closet; at: V3; trying: boolean; shot: boolean }
const sessions = new WeakMap<Ctx, Session>();

function show(ctx: Ctx, s: Session, a: Appearance | null) {
  if (!a && !s.trying) return;
  s.trying = !!a;
  ctx.services.player.character.setAppearance(a ? personLook(a, { role: a.role ?? 'player' }, ctx.services.characters) : wornNow(ctx, s.closet));
}

function leave(ctx: Ctx) {
  const s = sessions.get(ctx);
  if (!s) return;
  sessions.delete(ctx);
  show(ctx, s, null);
  const P = ctx.services.player;
  if (s.shot && P.cameraShotActive) P.cameraShot?.(null, { blend: 0.5 });
}

export function tendFitting(ctx: Ctx) {
  const s = sessions.get(ctx);
  if (!s) return;
  const P = ctx.services.player, q = P.position;
  if (P.dead || P.vehicle || Math.hypot(q.x - s.at.x, q.z - s.at.z) > 1.5) return leave(ctx);
  if (!ctx.input.blocked) leave(ctx);
}

export function fitting(ctx: Ctx, eco: Economy, shop: Shop, back: () => void): MenuItem[] {
  const rack = rackFor(shop), closet = closetOf(ctx);
  if (!rack || !closet || !fit(ctx, closet, RACKS[rack][0])) return [];
  const stock: Outfit[] = RACKS[rack], P = ctx.services.player, st = ctx.state;
  const has = (c: Outfit) => owned(ctx).includes(c);
  const on = (c: Outfit) => wears(wornNow(ctx, closet), c);
  const cloth = () => ctx.services.audio?.play('cloth', { volume: 1 });

  const enter = () => {
    leave(ctx);
    const s: Session = { closet, at: { x: P.position.x, y: P.position.y, z: P.position.z }, trying: false, shot: false };
    sessions.set(ctx, s);
    const view = P.mode === 'foot' && !P.cameraShotActive && P.cameraShot ? mirror(ctx, s.at, P.yaw, P.character.height || 1.72) : null;
    if (view) {
      s.shot = true;
      P.cameraShot!(view.pose, { blend: 0.5 });
      if (Math.abs(wrapAngle(view.face - P.yaw)) > 0.2) void P.perform?.('nod', 1, { face: view.face });
    }
    browse();
  };
  const live = () => sessions.get(ctx);

  const browse = () => {
    const s = live();
    if (!s) return back();
    show(ctx, s, null);
    eco.menu(`Fitting room ($${Math.floor(st.money)})`, [
      ...stock.map((c, i) => ({
        label: `${c.name} — ${on(c) ? 'wearing' : has(c) ? 'owned' : `$${c.price}`}`,
        detail: `${c.colors} · ${has(c) ? 'In your wardrobe' : st.money < c.price ? 'Try on · not enough money yet' : 'Try on'}`,
        run: () => tryOn(i),
      })),
      { label: 'Back', run: () => { leave(ctx); back(); } },
    ]);
  };

  const tryOn = (i: number) => {
    const s = live(), c = stock[i], a = fit(ctx, closet, c);
    if (!s || !a) return back();
    show(ctx, s, a); cloth();
    const mine = has(c), next = (i + 1) % stock.length;
    const take = () => {
      if (!has(c)) {
        if (!eco.pay(c.price, c.name)) { eco.cue('no_money'); eco.hud.toast('Not enough money', 2); return browse(); }
        keep(ctx, c);
        eco.bump('purchases');
        eco.cue('unlock_reward', 0.6);
        eco.hud.toast(`${c.name} is yours. Find it in your wardrobe at home.`, 3.5);
        ctx.events.emit('shop:purchase', { businessId: shop.business.id, item: `outfit_${c.id}`, price: c.price });
      }
      closet.wear(a);
      s.trying = false;
      browse();
      if (s.shot) void P.perform?.('hands_on_hips', 1.6);
    };
    eco.menu('Trying on', [
      on(c) ? { label: `Wearing ${c.name}`, detail: c.colors, disabled: true, run() {} }
        : mine ? { label: `Wear ${c.name}`, detail: c.colors, run: take }
        : { label: `Buy ${c.name} — $${c.price}`, detail: st.money < c.price ? `You have $${Math.floor(st.money)}` : `${c.colors} · Kept in your wardrobe`, disabled: st.money < c.price, run: take },
      { label: 'Try the next outfit', detail: `${stock[next].name} · ${stock[next].colors}`, run: () => tryOn(next) },
      { label: 'Back', run: browse },
    ]);
  };

  const from = Math.min(...stock.map((c) => c.price)), got = stock.filter(has).length;
  return [{ label: 'Try on outfits', detail: `${stock.length} outfits from $${from}${got ? ` · ${got} owned` : ' · Yours to keep in your wardrobe'}`, run: enter }];
}
