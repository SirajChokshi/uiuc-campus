import { roleGender, type Gender } from '../../../characters/api.ts';
import type { Kind } from './rules.ts';
import { castGender, castNameFor, groupOf, groupRole } from '../persona.ts';

export interface Who { name: string; gender: Gender;   sex: Gender; role: 'young' | 'grown'; seed: number; what: string; nudge: string; thanks: string }
const w = (i: number, name: string, given: Gender | undefined, role: Who['role'], what: string, nudge: string, thanks: string): Who => {
  const seed = 700 + i * 31, gender = castGender({ role: 'recipient', name, gender: given, seed });
  return { name, gender, sex: gender, role, seed, what, nudge, thanks };
};

export const PEOPLE: Who[] = [
  w(0, 'Wren', 'female', 'grown', 'Emergency sweater', 'Lecture hall AC is arctic again. Hurry with my sweater!', 'My sweater! It’s summer out and an ice age in.'),
  w(1, 'Tomasz', undefined, 'young', 'Bulk cup noodles', 'I can smell those noodles from here. Probably.', 'Forty-eight cups. This is my whole personality now.'),
  w(2, 'Imani', undefined, 'grown', 'Singing cactus', 'Don’t jostle the cactus. It has opinions.', 'Bernard! You’re home. I mean, the specimen is home.'),
  w(3, 'Felix', undefined, 'grown', 'Giant foam finger', 'Bring the finger. My office hours need authority.', 'At last, a finger worthy of my recommendations.'),
  w(4, 'Sunita', undefined, 'young', 'Hammock for six', 'Six of us are lying on the ground, waiting.', 'Our hammock! Now we just need two very strong trees.'),
  w(5, 'Callum', undefined, 'young', 'Travel tuba', 'Is the tuba okay? Hum to it if it’s nervous.', 'Behold, the world’s most portable tuba. Ish.'),
  w(6, 'Bao', 'male', 'young', 'Robot elbows', 'My robot keeps trying to wave with its knees.', 'Elbows! Now it can finally do the macarena.'),
  w(7, 'Rosa', undefined, 'young', 'Mystery gourd', 'Whatever you do, don’t ask what’s in the gourd.', 'The gourd arrives! I also don’t know why I ordered it.'),
];

export const ROUNDS: Record<Kind, { title: string; goal: string; brief: string }> = {
  movers: { title: 'Mail on the move', goal: 'Catch your recipients on the move', brief: 'Half of today’s crowd won’t sit still. Catch them walking for a bonus, or meet them where they land.' },
  chain: { title: 'In strict order', goal: 'Deliver the numbered parcels in order', brief: 'Three parcels, numbered one to three. They go in order. Fit the rush parcel in wherever you can.' },
  feud: { title: 'Keep them apart', goal: 'Keep the feuding parcels apart', brief: 'Two of these parcels cannot share a bag. Ever. You’ll have to collect one after the other’s gone.' },
  bag: { title: 'Small bag, big mail', goal: 'Juggle the parcels in your small bag', brief: 'Your bag holds three slots. The big boxes take two. Choose what rides now and come back for the rest.' },
  signature: { title: 'Signature required', goal: 'Track down a signature', brief: 'One parcel needs a signature, and the signer has wandered off. You’ll have to track them down.' },
  mixed: { title: 'The full mailbag', goal: 'Sort out the full mailbag', brief: 'Today’s got a bit of everything. Plan your route like a professional. Or at least like me.' },
};

export const CHAINS = [
  { why: 'It’s a birthday surprise. Setup, then cake, then the birthday kid.', steps: [
    { what: 'Party streamers', thanks: 'Streamers up! Now the cake can come.' }, { what: 'Surprise cake', thanks: 'Cake’s in place. Send in the guest of honour!' }, { what: 'Party invitation', thanks: 'A party? For me? I suspected nothing. Mostly.' }] },
  { why: 'The robotics team builds in order. Don’t ask what happens otherwise.', steps: [
    { what: 'Robot chassis', thanks: 'Chassis secured. Wiring’s next!' }, { what: 'Robot wiring', thanks: 'Wired up. Now give it a brain.' }, { what: 'Robot brain', thanks: 'It lives! It wants a snack.' }] },
  { why: 'Opening night. Script first, costumes second, tickets last.', steps: [
    { what: 'Final script', thanks: 'The script! Costumes can go out now.' }, { what: 'Costume box', thanks: 'Costumes fit! Release the tickets.' }, { what: 'Opening tickets', thanks: 'Sold out before I even read them!' }] },
];

export const FEUDS = [
  { a: 'Giant magnet', b: 'Box of compasses', why: 'The magnet scrambles the compasses.', thanksA: 'My magnet! Hold on to your keys.', thanksB: 'Compasses, all pointing north. Bliss.' },
  { a: 'Dry ice', b: 'Hot soup flask', why: 'Dry ice and hot soup cancel each other out.', thanksA: 'Fog machine fuel! Theatre is saved.', thanksB: 'Still steaming. You’re a saint.' },
  { a: 'Alarm clock', b: 'Sleep study kit', why: 'That alarm clock goes off at random. The sleep kit hates it.', thanksA: 'It rang the whole way? Classic.', thanksB: 'Shh. Thank you. Shh.' },
  { a: 'Glitter cannon', b: 'White lab coats', why: 'Glitter near white coats is a war crime in the lab.', thanksA: 'The glitter cannon! Stand back.', thanksB: 'Spotless! Not one sparkle.' },
];

export const BULKY = [
  { what: 'Crate of textbooks', thanks: 'Oof. Knowledge is heavy.' },
  { what: 'Inflatable mascot', thanks: 'Our mascot! Now where’s the pump?' },
  { what: 'Dorm mini fridge', thanks: 'Cold snacks at last!' },
  { what: 'Telescope case', thanks: 'Tonight, Saturn. Tonight.' },
];

export const SIGNED = [
  { what: 'Sealed diploma', thanks: 'Signed! Ten years of study in one tube.' },
  { what: 'Golden trophy', thanks: 'Let me sign. With my fanciest pen.' },
  { what: 'Antique globe', thanks: 'Signed for. Some of these countries are gone.' },
  { what: 'Rare violin', thanks: 'I’ll sign. Then I’ll serenade you. Briefly.' },
];

export interface Helper { name: string; gender: Gender; sex: Gender }
const helper = (name: string, given?: Gender): Helper => { const gender = castGender({ role: 'helper', name, gender: given, seed: name }); return { name, gender, sex: gender }; };
export const HELPERS: Helper[] = [helper('Priya'), helper('Marcus'), helper('Lena'), helper('Dev'), helper('Jo', 'female'), helper('Omar')];
export const residentRole = (place?: string) => groupRole('recipient', groupOf(place, false));

export function resident<T extends { name: string; gender?: Gender; sex?: Gender }>(w: T, place?: string, seed: string | number = w.name) {
  const gender = castGender({ role: residentRole(place), name: w.name, gender: w.gender, seed }, { sex: w.sex });
  return { ...w, name: castNameFor(gender, seed, w.name), gender, sex: gender };
}

export function residentAt<T extends { name: string; gender: Gender }>(crew: T[], place?: string): T | undefined {
  const need = roleGender(residentRole(place)), i = need ? crew.findIndex((w) => w.gender === need) : 0;
  const w = crew.splice(Math.max(0, i), 1)[0];
  return w && resident(w, place);
}

export const RUSH = [{ what: 'Exam blue books', thanks: 'Just in time for the exam!' }, { what: 'Forgotten laptop', thanks: 'My laptop! My whole life is on there.' }, { what: 'Lab goggles', thanks: 'Goggles! Science may proceed.' }];

export const ROAM_WHY = ['heading to class', 'off to lunch', 'on the way to practice', 'going to the library'];
export const CAUGHT = ['You caught me mid-stride! Impressive.', 'Mail on the go! I love it.', 'How did you find me out here?'];
export const HUNCHES = ['{who}? They said {at} or {or}. I’d try {at}.', '{who} went to {at}. Or was it {or}? Try {at} first.'];
export const LEADS = ['{who}? They went toward {at}.', 'You just missed {who}. Try {at}.', '{who} said something about {at}.'];
export const MISSES = ['{who} was here. They left for {at}.', 'Wrong spot! {who} moved on to {at}.'];
export const fill = (t: string, who: string, at: string, or = '') => t.replaceAll('{who}', who).replaceAll('{at}', at).replaceAll('{or}', or);

export const stopWho = (w: Who, place: string) => {
  const r = resident(w, place, w.seed);
  return { name: r.name, seed: w.seed, gender: r.gender, role: residentRole(place), age: w.role, place: groupOf(place, false) ?? undefined };
};
export const stopHelper = (w: { name: string; gender?: Gender; sex?: Gender }) => ({
  name: w.name, gender: castGender({ role: 'helper', name: w.name, gender: w.gender, seed: w.name }, { sex: w.sex }), role: 'helper', age: 'young' as const, helper: true,
});
