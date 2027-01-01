import type { XZ } from '../../../../core/data.ts';
import { decideGender, pickModel } from '../../../characters/api.ts';
import { castRole, namedGender } from '../persona.ts';
import { kit, type Plan } from '../../plan.ts';
import { spotKey, type Scene } from './scene.ts';
import { addVenue, ageOf, errandGender, errandLook, errandModels, errandRole, inWorld, type ErrandWho, type Survey } from './venues.ts';

const ID = 'errands-mail';
const MAIL_BIKE = { color: '#27466e', driver: 'none', label: 'Mail bike' } as const;

export function mailVenue(at: XZ, who: ErrandWho = {}) {
  addVenue({
    id: ID, at, daytime: true,
    host: { name: 'Odalys', seed: 51, gender: who.gender ?? who.sex, role: errandRole(who, 'mail clerk'), age: who.age ?? (who.role === 'young' ? 'young' : 'grown'), pose: 'idle', hail: 'Parcels are piling up. Can you ride a bike?' },
    furnish(sc, g, post) {
      const cart: { at: XZ; yaw: number } = (sc.data.cart ??= { at: g.beside(post.at, 1.4, post.yaw + 1.57), yaw: post.yaw + 1.57 });
      sc.data.fixed = 'cart';
      sc.prop('cart', 'mailcart', cart.at, cart.yaw, (p) => p.mailCart());
      const ride: { at: XZ; yaw: number } = (sc.data.ride ??= { at: g.beside(post.at, 3.5, post.yaw - 1.2), yaw: post.yaw - 1.57 });
      sc.ride('ride', 'bike', ride.at, ride.yaw, { ...MAIL_BIKE });
    },
  });
}

export function helperSpot(g: Survey, spot: XZ, post: XZ) {
  const on = g.onWay(spot), at = g.beside(on, 3, kit.yawTo(on, post) + 1.57), y = kit.yawTo(at, post);
  return { at, cart: g.beside(at, 1.6, y + 1.57), yaw: y + 1.57 };
}

export interface MailStop extends ErrandWho { at: XZ; name?: string; seed?: number;   place?: string; anim?: 'talk' | 'phone' | 'idle'; helper?: boolean; cart?: boolean }

export function mailLayout(plan: Plan | null, post: XZ, stops: MailStop[] = []) {
  const pts = stops.map((s) => s.at);
  return inWorld(plan, ID, {
    layout: stops.map((s) => `${s.name ?? ''}@${spotKey(s.at)}`).join(';') || 'classic',
    area: pts.length ? { path: [post, ...pts], r: 40 } : { at: post, r: 250 },
    stage(sc: Scene, g) {
      const spots: Record<string, ReturnType<typeof helperSpot>> = (sc.data.spots ??= {});
      for (const s of stops) {
        if (!s.name) continue;
        const q = s.helper ? (spots[spotKey(s.at)] ??= helperSpot(g, s.at, post)) : undefined;
        const at = q?.at ?? g.onWay(s.at);
        const seed = s.seed ?? 1, age = ageOf(s), role = castRole({ role: errandRole(s, s.helper ? 'helper' : 'recipient'), name: s.name, places: s.helper ? undefined : [s.place], keepsName: true });
        const gender = decideGender({ gender: namedGender(s.name) ?? errandGender(s, s.name, seed), sex: s.sex, role, name: s.name, seed });
        const look = errandLook(sc.ctx, sc, { name: s.name, seed, gender, role }, pickModel(errandModels(sc.ctx, sc, age), gender, seed), age);
        sc.person({ id: `who:${s.name}`, name: s.name, at, yaw: kit.yawTo(at, post), look, anim: s.anim ?? 'phone', named: true, slack: 6 });
        if (q && s.cart) sc.later(`mailcart@${spotKey(q.cart)}`, 'mailcart', q.cart, q.yaw, (p) => p.mailCart());
      }
      sc.sweep();
    },
  });
}

export function laidSpot(sc: Scene | undefined, spot: XZ) { return sc?.data.spots?.[spotKey(spot)] as ReturnType<typeof helperSpot> | undefined; }
