import type { V3 } from '../../../../core/physics.ts';
import type { PropBand, PropMaterial, PropProfile, PropTendency } from '../../../propphys/api.ts';

type Stuff = PropMaterial | 'cardboard' | 'cloth';
type Go = 'tip' | 'roll' | 'slide' | 'fold' | 'tear';

interface Kind {
  id: string; words: RegExp;
  family: string; stuff: Stuff; go: Go;
  dense: number; least: number; most: number;
  debris?: [string, number];
  cap?: number;
}

const K = (id: string, words: string, family: string, stuff: Stuff, go: Go, dense: number, least: number, most: number, more: Partial<Kind> = {}): Kind =>
  ({ id, words: new RegExp(`(^| )(${words})s?( |$)`), family, stuff, go, dense, least, most, ...more });

const KINDS: Kind[] = [
  K('cone', 'cone|pylon|triangle', 'cone', 'rubber', 'tip', 45, 1.5, 8),
  K('hydrant', 'hydrant', 'hydrant', 'metal', 'tear', 600, 80, 110),
  K('toolbox', 'tool ?box|toolkit|tool ?kit', 'item', 'metal', 'roll', 200, 4, 14),
  K('newsbox', 'news ?box|news ?rack|mailbox|post ?box', 'newsbox', 'metal', 'roll', 120, 20, 60, { debris: ['paper', 0.5] }),
  K('tank', 'fish ?tank|aquarium|tank', 'item', 'glass', 'slide', 110, 15, 60),
  K('tv', 'tv|television|screen|monitor', 'item', 'plastic', 'tip', 22, 8, 30),
  K('dishes', 'dish|dishes|plate|vase|jar|glass|bottle', 'item', 'glass', 'roll', 50, 1, 15),
  K('shelf', 'book ?shelf|book ?case|shelf|shelves|dresser|wardrobe|cabinet|drawer|drawers|chest of drawers|locker|fridge', 'rack', 'wood', 'tip', 55, 15, 60),
  K('chest', 'chest|trunk|strongbox', 'crate', 'wood', 'slide', 90, 10, 50),
  K('pallet', 'pallet', 'crate', 'wood', 'slide', 35, 15, 70),
  K('keg', 'keg|barrel|drum|oil ?drum|cask', 'crate', 'metal', 'roll', 150, 15, 55),
  K('cart', 'cart|mail ?cart|trolley|dolly|wagon|wheelbarrow|barrow|stroller', 'rack', 'metal', 'slide', 30, 10, 40),
  K('bin', 'bin|trash|trash ?can|garbage|waste|litter|recycling', 'bin', 'plastic', 'tip', 45, 6, 25, { debris: ['litter', 0.5] }),
  K('bags', 'trash ?bag|trashbag|garbage ?bag|sandbag|sack', 'bags', 'cloth', 'slide', 60, 5, 20),
  K('luggage', 'suitcase|luggage|baggage', 'bags', 'plastic', 'tip', 35, 6, 22),
  K('bag', 'bag|duffel|duffle|backpack|satchel|pack|gold ?pack|tote|lunch|lunchbox|cushion|pillow|mascot|rider|plush', 'bags', 'cloth', 'slide', 50, 1, 12),
  K('food', 'cake|pizza|muffin|cupcake|food|tray|pie|donut|doughnut|sandwich|burger|snack|meal|bread|loaf|catering', 'box', 'cardboard', 'roll', 18, 1, 12),
  K('cup', 'cup|mug|drink|coffee|soda|can|jug', 'item', 'plastic', 'tip', 150, 1, 4),
  K('books', 'book|textbook|paper|papers|notes|binder|folder|newspaper|flyer|cards|postcard|magazine|tube', 'item', 'cardboard', 'slide', 120, 1, 10, { debris: ['paper', 0.3] }),
  K('cooler', 'cooler|ice ?chest|bucket|pail|basket|hamper|tub', 'item', 'plastic', 'roll', 80, 2, 18),
  K('brass', 'tuba|trumpet|trombone|saxophone|sousaphone|horn|instrument|trophy|award', 'item', 'metal', 'tip', 12, 3, 25),
  K('guitar', 'guitar|violin|cello|ukulele|banjo|keyboard|amp|amplifier|speaker', 'item', 'wood', 'tip', 30, 2, 20),
  K('chair', 'chair|stool|seat|armchair', 'chair', 'wood', 'tip', 25, 4, 18),
  K('sofa', 'sofa|couch|loveseat|mattress|futon', 'bench', 'cloth', 'slide', 30, 20, 60),
  K('bench', 'bench', 'bench', 'wood', 'slide', 40, 15, 50),
  K('picnic', 'picnic table|picnic', 'table', 'wood', 'slide', 35, 30, 70, { cap: 1 }),
  K('table', 'table|desk|stall|counter|workbench', 'table', 'wood', 'roll', 14, 8, 35, { cap: 1.1 }),
  K('lectern', 'lectern|podium|control|console', 'rack', 'wood', 'tip', 35, 10, 35),
  K('stand', 'tripod|easel|stand|mic|microphone|camera|lamp|lantern|coat ?rack|rack', 'rack', 'metal', 'tip', 20, 2, 20),
  K('barrier', 'barrier|barricade|sawhorse|trestle|hurdle|fence|railing', 'barrier', 'metal', 'tip', 25, 8, 30),
  K('board', 'sign|board|a ?frame|chalkboard|whiteboard|scoreboard|cutout|poster|placard|notice|display|menu', 'board', 'wood', 'tip', 30, 3, 25),
  K('banner', 'banner|flag|pennant|flag ?pole|pole|post|stake|umbrella|parasol', 'post', 'wood', 'fold', 8, 2, 25),
  K('grill', 'grill|barbecue|bbq|smoker', 'grill', 'metal', 'roll', 40, 10, 35),
  K('pot', 'pot|planter|flowerpot|plant', 'planter', 'plastic', 'roll', 120, 4, 40, { debris: ['soil', 0.5] }),
  K('bike', 'bike|bicycle|scooter|skateboard', 'item', 'metal', 'tip', 25, 3, 20),
  K('crate', 'crate', 'crate', 'wood', 'roll', 22, 4, 30),
  K('box', 'box|boxes|carton|parcel|package|packages|cardboard|gift|present|delivery|order|cargo|load|supplies|supply', 'box', 'cardboard', 'roll', 25, 1, 25, { debris: ['cardboard', 0.3] }),
];

const NEVER = /(^| )(marker|beacon|pointer|arrow|chevron|icon|halo|aura|glow|ring|decal|chalk|paint|rug|mat|carpet|blanket|hole|mound|puddle|ball|basketball|football|soccerball|volleyball|baseball|frisbee|disc|balloon|balloons|car|truck|van|bus|trailer|vehicle|tree|statue|monument|shrine|building|wall|ramp|stage|platform|arch|archway|goal|goalpost|goalposts|hoop|net|skip|dumpster|tent|canopy|gazebo|marquee|carried)s?( |$)/;

const FOLDED: Record<Stuff, PropMaterial> = { metal: 'metal', wood: 'wood', plastic: 'plastic', rubber: 'rubber', stone: 'stone', glass: 'glass', cardboard: 'wood', cloth: 'rubber' };
const GRIP: Record<Stuff, [number, number]> = { metal: [0.6, 0.15], wood: [0.7, 0.15], plastic: [0.6, 0.3], rubber: [0.9, 0.4], stone: [0.8, 0.05], glass: [0.5, 0.1], cardboard: [0.75, 0.05], cloth: [0.9, 0.02] };

export const WIDEST = 4, TALLEST = 4.5, FULLEST = 14;
const RIDEABLE = 30, PUNCHABLE = 45;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const tenth = (v: number) => Math.round(v * 10) / 10;

export const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

export interface Heft {
  profile: PropProfile;
  size: V3;
  punchable: boolean;
}

const band = (outcome: PropBand['outcome'], speed: number): PropBand => ({ outcome, speed: tenth(speed), energy: Math.round(700 * speed * speed) });

export function heftOf(what: string, size: V3, tethered = false): Heft | null {
  const said = words(what);
  if (NEVER.test(said)) return null;
  const k = KINDS.find((o) => o.words.test(said));
  const box = { x: Math.max(0.15, size.x), y: Math.max(0.15, Math.min(size.y, k?.cap ?? Infinity)), z: Math.max(0.15, size.z) };
  const wide = Math.max(size.x, size.z), thin = Math.min(size.x, size.z), bulk = box.x * box.y * box.z;
  const trim = k?.cap && wide > WIDEST && wide <= WIDEST + 1 ? WIDEST / wide : 1;
  if (trim < 1) { box.x *= trim; box.z *= trim; }
  if (wide * trim > WIDEST + 1e-6 || box.y > TALLEST || bulk > FULLEST) return null;
  if (size.y < 0.06 && wide > 0.8) return null;

  const kind = k ?? K('other', '', 'item', 'plastic', box.y > thin * 1.2 ? 'tip' : 'roll', 25, 1, 50);
  const mass = tenth(clamp(kind.dense * bulk, kind.least, kind.most));
  const squat = box.y < thin * 0.6;
  const start = clamp(0.3 + mass / 60, 0.3, 1.5);
  let go = kind.go;
  if (squat && (go === 'roll' || go === 'tip')) go = 'slide';

  const fixed = go === 'fold' || go === 'tear';
  let bands: PropBand[], outcome: PropTendency;
  switch (go) {
    case 'tip': bands = [band('shove', start), band('tip', start + 0.9)]; outcome = 'tip'; break;
    case 'roll': bands = [band('shove', start), band('tip', start + 2)]; outcome = 'auto'; break;
    case 'slide': bands = tethered ? [band('shove', start)] : [band('shove', start), band('tip', 12)]; outcome = 'shove'; break;
    case 'fold': bands = [band('topple', 0.8)]; outcome = 'bend'; break;
    case 'tear': bands = [band('snap', 5.5)]; outcome = 'snap'; break;
    default: { const never: never = go; return never; }
  }
  const [style, amount] = kind.debris ?? ['none', 0];
  const [friction, restitution] = GRIP[kind.stuff];
  const fx: Record<string, unknown> = { profile: `real_${kind.id}`, stuff: kind.stuff, debris: style, amount, bands, effective: mass };
  if (go === 'tear') fx.water = 'gush';
  const profile: PropProfile & { id: string; stuff: Stuff; debris: { style: string; amount: number }; anchor: string } = {
    id: `real_${kind.id}`, family: kind.family, fixing: fixed ? 'fixed' : 'loose', mass, material: FOLDED[kind.stuff], stuff: kind.stuff,
    anchor: go === 'tear' ? 'plumbed' : fixed ? 'embedded' : kind.id === 'cart' ? 'wheeled' : 'free',
    outcome, threshold: fixed ? bands[0].energy : 0, bands, friction: tethered ? 1 : friction, restitution: tethered ? 0.02 : restitution,
    bikes: go !== 'tear' && mass <= RIDEABLE, debris: { style, amount }, fx,
  };
  if (!fixed) profile.minSpeed = bands[0].speed;
  if (go === 'fold') profile.snapAt = Infinity;
  if (go === 'tear') profile.gush = true;
  return { profile: Object.freeze(profile), size: box, punchable: go !== 'tear' && mass <= PUNCHABLE };
}
