import type { AssetEntry } from '../../core/assets.ts';
import type { Appearance, ModelInfo } from '../characters/api.ts';
import { makeLook } from '../characters/looks.ts';

export type Trade = 'police' | 'medical' | 'research' | 'office' | 'teach' | 'food' | 'retail' | 'library' | 'coach' | 'works' | 'fire' | 'plain';
type Dressed = Exclude<Trade, 'police' | 'coach'>;

interface Kit {
  fits: RegExp;
  share: number;
  shirts: string[];
  pants?: string;
}

const NEUTRAL = ['#c9d3de', '#e4e2dc', '#8a97a6', '#5d6d7e', '#b7a99a', '#7d8a7a', '#a3a7ad'];
const KITS: Record<Dressed, Kit> = {
  medical: { fits: /nurse|doctor|medic|scrub|physician|clinician|dentist|pharmacist|veterinar/, share: 0.75, shirts: ['#4f86a8', '#3f8f8a', '#6c7fb0', '#e8ecef'] },
  research: { fits: /research|scientist|lab_?coat|chemist/, share: 0.55, shirts: ['#e8eaec', '#dfe3e6', '#c9d3de'] },
  office: { fits: /office|business|receptionist|administrator|teller|banker|lawyer|professional/, share: 0.35, shirts: ['#e2e7ec', '#b9cde3', '#d9d2e6', '#e9e0d0', '#9fb0c4'] },
  teach: { fits: /professor|teacher|lecturer|instructor|faculty/, share: 0.8, shirts: NEUTRAL },
  food: { fits: /food|cook|chef|barista|server|bartender|baker/, share: 0.7, shirts: ['#2f3237', '#e6e6e3', '#7a3b32', '#3d5a4c'], pants: '#262a33' },
  retail: { fits: /clerk|cashier|shopkeeper|retail|sales/, share: 0.65, shirts: ['#3f5f8a', '#8a3f3a', '#4d6b52', '#5d6d7e'] },
  library: { fits: /librarian|grad_student/, share: 0.5, shirts: NEUTRAL },
  works: { fits: /(^|_)worker$|maintenance|mechanic|facilities|construction|grounds/, share: 0.6, shirts: ['#3a4250', '#4b5563', '#6b5d4d'] },
  fire: { fits: /fire_?fighter|fireman/, share: 0.6, shirts: ['#1f2a44', '#26324d'], pants: '#1a2133' },
  plain: { fits: /$^/, share: 0, shirts: NEUTRAL },
};
const GEAR = /^(worker|construction_worker|grounds_worker|road_worker)$|maintenance|mechanic|construction|grounds|hi_?vis|driver|pilot|surgeon|firefighter|custodian|janitor|security/;
const ODD = /costume|mascot|santa|zombie|swim|\bchild|\bkid\b/;
const COLD = /winter|cold|snow|autumn|fall|spring/;
const LOUD = /\b(fan|gameday|jersey|tailgate|shorts|tank|sundress|floral|cap|beanie|rain|raincoat|backpack|elderly|retired|senior|orange|illini|illinois|hoodie|lumberjack|cargo|skirt)\b/;
const SMART = /\b(sweater|cardigan|knit|button|oxford|blouse|blazer|chinos|trousers|polo|shirt|professional|business)\b/;

type Entry = Pick<AssetEntry, 'tags' | 'extra'>;
export type Wardrobe = Partial<Record<Trade | 'tints', string[]>> & {
  uniforms?: Partial<Record<Trade, string[]>>;
  families?: string[];
};

const grade = (e?: Entry) => (e?.extra && Number(e.extra.character_spec) >= 1 ? 1 : 0);

export function wardrobeOf(models: ModelInfo[] = [], entry: (id: string) => Entry | null | undefined = () => null): Wardrobe {
  const out: Wardrobe = {}, found: Partial<Record<Trade, { id: string; g: number }[]>> = {}, tints: string[] = [];
  const add = (t: Trade, id: string, e?: Entry) => (found[t] ??= []).push({ id, g: grade(e) });
  const kits: Partial<Record<Trade, string[]>> = {}, families: string[] = [];
  for (const m of models) {
    if (m.onCall) continue;
    if (m.uniforms) {
      families.push(m.id);
      for (const u of m.uniforms) {
        const job = u.toLowerCase();
        const t: Trade | undefined = /police|officer/.test(job) ? 'police' : (Object.keys(KITS) as Dressed[]).find((t) => KITS[t].fits.test(job) && (t !== 'works' || GEAR.test(job)));
        if (t && !(kits[t] ??= []).includes(u)) kits[t]!.push(u);
      }
      continue;
    }
    if (m.outfit === 'police' && !COLD.test(m.season)) { add('police', m.id, entry(m.id) ?? undefined); continue; }
    if (m.outfit === 'player' || m.outfit === 'police' || m.outfit === 'athlete' || COLD.test(m.season)) continue;
    const job = (m.occupation ?? '').toLowerCase(), about = `${m.id} ${m.name}`.toLowerCase(), e = entry(m.id) ?? undefined;
    if (ODD.test(`${job} ${about}`)) continue;
    const tags = (e?.tags ?? []).join(' ').toLowerCase(), words = `${job} ${tags} ${about}`.replace(/_/g, ' ');
    if (m.tintable) tints.push(m.id);
    const gear = GEAR.test(job) || /\bhi_?vis\b|hard_?hat/.test(tags);
    if (m.outfit === 'staff' || /business|office|grad_student/.test(`${job} ${about}`)) {
      for (const t of Object.keys(KITS) as Dressed[]) {
        if (t !== 'works' && t !== 'fire' && gear) continue;
        const fits = KITS[t].fits;
        if (t === 'works' ? fits.test(job) && gear : fits.test(job) || (m.outfit !== 'staff' && fits.test(about))) add(t, m.id, e);
      }
    }
    if (!gear && !m.backpack && !LOUD.test(words) && (m.outfit === 'casual' || (m.outfit === 'student' && /grad/.test(job)) || (m.outfit === 'staff' && (KITS.office.fits.test(job) || KITS.teach.fits.test(job))))) {
      if (m.outfit !== 'casual' || SMART.test(words) || !tags) add('plain', m.id, e);
    }
  }
  for (const t of Object.keys(found) as Trade[]) {
    const l = found[t]!, best = Math.max(...l.map((q) => q.g));
    out[t] = l.filter((q) => q.g === best).map((q) => q.id);
  }
  if (tints.length) out.tints = tints;
  if (!kits.library && kits.office) kits.library = kits.office;
  if (Object.keys(kits).length) out.uniforms = kits;
  if (families.length) out.families = families;
  return out;
}

export const tradeOfShop = (a: { type: string; trade?: string }): Trade | undefined => (a.type !== 'shop' ? undefined : a.trade === 'food' ? 'food' : a.trade === 'goods' ? 'retail' : a.trade === 'fitness' ? 'coach' : a.trade === 'care' ? 'plain' : undefined);

const at = <T>(l: readonly T[], r: number) => l[Math.floor(r * l.length) % l.length];
const ENOUGH = 3;

export function uniform(trade: Trade, seed: number, rnd: () => number, w: Wardrobe = {}): Appearance {
  const kit = w.uniforms?.[trade];
  if (kit?.length) return trade === 'police' ? { seed, outfit: 'police', backpack: false } : { seed, outfit: 'staff', occupation: kit[seed % kit.length], backpack: false };
  if (trade === 'police') return { seed, outfit: 'police', ...(w.police?.length && { model: at(w.police, rnd()) }), backpack: false };
  if (trade === 'coach') return { seed, outfit: 'athlete', backpack: false };
  const k = KITS[trade], own = trade === 'plain' ? [] : w[trade] ?? [], other = (w.plain ?? []).filter((id) => !own.includes(id));
  const r = rnd(), c = rnd(), v = rnd();
  const all = own.length + other.length, cover = all >= ENOUGH ? 1 : all * 0.3;
  if (r < cover) {
    const u = r / cover;
    const share = !own.length ? 0 : !other.length ? 1 : Math.min(0.95, k.share + 0.15 * (own.length - 1));
    const model = u < share ? at(own, c) : at(other, c);
    const dyed = w.tints?.includes(model) && v < 0.6 && (u >= share || trade === 'medical' || trade === 'office');
    return { seed, outfit: 'staff', model, ...(dyed && { shirt: at(k.shirts, v / 0.6) }), backpack: false };
  }
  if (w.families?.length) {
    const model = w.families[seed % w.families.length];
    return { seed, outfit: 'staff', model, ...(trade !== 'works' && { shirt: at(k.shirts, c), ...(k.pants && { pants: k.pants }) }), backpack: false };
  }
  if (trade === 'works') return { seed, outfit: 'staff', backpack: false };
  const skin = makeLook({ seed, outfit: 'staff' }, seed).skin;
  return { seed, outfit: 'staff', shirt: at(k.shirts, c), ...(k.pants && { pants: k.pants }), skin, backpack: false };
}
