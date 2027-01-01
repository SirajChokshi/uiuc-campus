import type { Appearance } from '../../../characters/api.ts';
import { castLook } from '../persona.ts';

export type Deed = 'share' | 'guide' | 'vigil' | 'fork';
export const DEEDS: readonly Deed[] = ['share', 'guide', 'vigil', 'fork'];

export interface Night {
  id: string; name: string; intro: string;
    burn: number;
    gusts: [number, number];
    refill: number;
    ember: number;
    cost: number;
    dark: number;
    haste: number;
    flies: number; hue: string;
    likes: Deed;
    lawns: boolean;
}

export const NIGHTS: readonly Night[] = [
  { id: 'breezy', name: 'Breezy night', intro: 'Windy one tonight. The fireflies are wearing tiny scarves.', burn: 1, gusts: [10, 15], refill: 0.6, ember: 0.08, cost: 1, dark: 1, haste: 1, flies: 0xc4ff6a, hue: 'Green', likes: 'guide', lawns: false },
  { id: 'moonless', name: 'Moonless night', intro: 'No moon tonight. It called in sick. The dark is extra thirsty.', burn: 1.05, gusts: [18, 26], refill: 0.6, ember: 0.09, cost: 1, dark: 1.25, haste: 1, flies: 0x9dffc8, hue: 'Green', likes: 'fork', lawns: true },
  { id: 'swarm', name: 'Firefly swarm', intro: 'Firefly convention tonight! Embers everywhere. They catered.', burn: 1.15, gusts: [15, 22], refill: 0.5, ember: 0.12, cost: 1.1, dark: 1, haste: 1, flies: 0xe6ff5a, hue: 'Yellow', likes: 'share', lawns: true },
  { id: 'finals', name: 'Finals week', intro: 'Finals week. Half of campus is lost, the other half is crying into flashcards.', burn: 0.95, gusts: [16, 24], refill: 0.6, ember: 0.08, cost: 0.85, dark: 1, haste: 1, flies: 0xffe07a, hue: 'Gold', likes: 'vigil', lawns: false },
  { id: 'curfew', name: 'Late start', intro: 'We’re late! The great lantern gets grumpy after midnight. Keep moving.', burn: 1, gusts: [20, 28], refill: 0.6, ember: 0.08, cost: 1, dark: 0.85, haste: 1.6, flies: 0xffb3e6, hue: 'Pink', likes: 'fork', lawns: false },
];

export interface Stranger { name: string; look: Partial<Appearance>; ask: string; thanks: string; pass: string }
const castAll = <T extends { name: string; look: Partial<Appearance> }>(role: string, all: T[]): T[] => all.map((w) => ({ ...w, look: castLook(w.look, { role, name: w.name, seed: w.name }) }));

export const SHARERS: readonly Stranger[] = castAll<Stranger>('walker', [
  { name: 'Pip', look: { outfit: 'student' }, ask: 'My candle died and I can’t find my bike. Or my dignity.', thanks: 'Found the bike! Dignity’s a lost cause.', pass: 'It’s fine. I’ll echolocate.' },
  { name: 'Marisol', look: { outfit: 'casual' }, ask: 'Spare a spark? I’m walking my houseplant home.', thanks: 'Fern says thanks. Fern is shy.', pass: 'Fern will remember this.' },
  { name: 'Gus', look: { outfit: 'staff' }, ask: 'Light my lantern? I’ve been guarding a bush for an hour.', thanks: 'Oh. That’s a very nice bush.', pass: 'Back to guarding the bush, then.' },
  { name: 'Dev', look: { outfit: 'student' }, ask: 'A little flame? I dropped my only contact lens.', thanks: 'There it is! On my shoe. Gross, but found.', pass: 'I’ll just squint heroically.' },
  { name: 'Odile', look: { outfit: 'athlete' }, ask: 'My headlamp quit mid-jog. Got a light to spare?', thanks: 'You’re a lifesaver! A dim, cozy lifesaver.', pass: 'Night jogging by feel. Bold.' },
]);

export const STRAYS: readonly Stranger[] = castAll<Stranger>('lost walker', [
  { name: 'Barnaby', look: { outfit: 'casual' }, ask: 'I’m visiting for the weekend. Which way is… anything?', thanks: 'Civilization! I’m telling my mom about you.', pass: 'I’ll just live here now.' },
  { name: 'Tess', look: { outfit: 'student' }, ask: 'My phone’s at 0%. Walk me to the next lantern?', thanks: 'You were better than GPS. Fewer U-turns.', pass: 'Cool cool cool. I’ll follow the moon.' },
  { name: 'Rocco', look: { outfit: 'athlete' }, ask: 'Took a wrong turn at practice. In August. Help?', thanks: 'Finally! Is it still August?', pass: 'Another lap of the dark it is.' },
  { name: 'Mabel', look: { outfit: 'student' }, ask: 'I fell asleep on a bench. Lead me somewhere lit?', thanks: 'Best escort ever. Five stars.', pass: 'Back to the bench, I suppose.' },
  { name: 'Walt', look: { outfit: 'staff' }, ask: 'I’m the night tour guide. I’m lost. Please don’t tell.', thanks: 'And that concludes my tour. Your secret’s safe? Mine is?', pass: 'And on your left, more darkness.' },
]);

export interface Vigil { name: string; what: string; look: Partial<Appearance>; ask: string; thanks: string }
export const VIGILS: readonly Vigil[] = castAll<Vigil>('club host', [
  { name: 'Hollis', what: 'poetry lamp', look: { outfit: 'casual' }, ask: 'Our midnight poetry slam went dark. Light us up?', thanks: 'Ode to a stranger with a lantern. Stanza one!' },
  { name: 'Nell', what: 'study lamp', look: { outfit: 'student' }, ask: 'Outdoor study group. No light. We’re studying vibes.', thanks: 'I can see my notes! Oh no, I can see my notes.' },
  { name: 'Otto', what: 'chess lamp', look: { outfit: 'casual' }, ask: 'Night chess club. Someone moved a knight. We need light.', thanks: 'Aha! That wasn’t even a knight. That’s a crouton.' },
  { name: 'June', what: 'picnic lamp', look: { outfit: 'student' }, ask: 'Midnight picnic, zero visibility. I’ve eaten a napkin.', thanks: 'Sandwiches! Real, visible sandwiches!' },
  { name: 'Sol', what: 'stargazing lamp', look: { outfit: 'staff' }, ask: 'Stargazing club. Ironically, we can’t read the star chart.', thanks: 'That’s Orion! Or a very bright plane.' },
]);

export const FORK_LINES = ['Fireflies on the scenic way guard embers. The blue ones cut through the dark.', 'Two ways on. The blue shortcut is quick, but the dark drinks flame.'];
export const CLOSERS = ['Look at that glow. Campus owes you a thank-you card.', 'Every lantern lit. I’m framing this night.', 'Beautiful. Even the moths are applauding.'];
