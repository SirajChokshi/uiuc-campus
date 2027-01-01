import type { Byes } from './diners.ts';
import type { OrderKind } from '../gigs.ts';

export const DISPATCH = 'Dispatch';
export const BUDDY = 'Text from your study buddy';
export const RIVAL = 'Zip';

export const CALLS = [
  'New order! Stretch those calves.', 'Order up. Somebody on campus is fading fast.', 'Got a hungry one for you. Shoes tied?',
  'Fresh order. Today’s a good day to be a hero.', 'Ping! Your next fan is waiting on lunch.', 'Another one. The campus runs on takeout.',
  'You’re up. I believe in you. Mostly in your legs.',
];
export const SECOND_WIND = ['Bit of a trek. Grab the tokens on the way for a second wind!', 'Long way to the kitchen. Those tokens keep your legs fresh.', 'Warm-up tokens on your path. They top up your stamina!'];

export const BRIEFS: Partial<Record<OrderKind, string[]>> = {
  classic: ['Two orders, one bag. Keep them hot and keep moving.', 'Double duty. Hot food, happy people, big tips.'],
  rush: ['Rush order! One customer, zero patience. Fly!', 'Emergency lunch. Don’t ask why. Just run.', 'Rush job. The tip grows the faster you go.'],
  rounds: ['Three orders at once. Chain them for bigger tips.', 'Triple order! One, two, three, no dawdling.'],
  meetup: ['Your customer’s out walking. Chase down the moving marker.', 'This one won’t sit still. Go find them.'],
  catering: ['Catering for two offices. Careers depend on these trays.', 'Big trays, big tip. Try to arrive with dignity.'],
  crawl: ['Four stops, one block. Keep the streak alive!', 'Dinner crawl! Feed the whole street.'],
};
export const fragileBrief = (what: string) => `You’ve got ${what}. Jog it. Long sprints end in tears.`;

export const COUNTER = ['Order’s up!', 'Hot and ready!', 'All yours!', 'Careful, it’s fresh!', 'Go go go!', 'Handle with love!'];

export const STUNTS = {
  race: {
    title: 'Rival rush',
    brief: `${RIVAL} from DashHound Couriers wants your customer. Beat them there!`,
  },
  trail: {
    brief: 'The customer tipped in advance and dropped it. Grab the coins on the way!',
  },
  jog: {
    brief: 'Your customer is mid-jog and won’t stop. Run them down!',
  },
};
export type StuntKind = keyof typeof STUNTS;

export const RIVAL_LINES = {
  pass: ['Too slow, rookie!', 'See you at the door!', 'Smell you later!', 'Nice backpack. Kidding.'],
  passed: ['Hey! I was stretching!', 'Lucky!', 'My shoelace! Wait!', 'This means nothing!'],
  won: ['Fine. You win this round.', 'I demand a rematch.', 'I let you win. Obviously.'],
  lost: ['Better luck next time!', 'Zip never loses! Hardly ever.', 'Tell your dispatcher I said hi.'],
  taunt: ['Is that your top speed?', 'I’ve seen faster turtles!', 'Legs getting sleepy?'],
};
export const STUNT_DONE: Partial<Record<StuntKind, string[]>> = {
  trail: ['Every coin! Sticky, but every coin.', 'Full set! You’re a coin magnet.'],
};

export const PASSERS = {
  vault: ['Parkour delivery!', 'Did you see that?!', 'Ten out of ten!', 'Over the top! Nice!', 'Show-off! I love it.'],
  zoom: ['Whoa, speedy!', 'Somebody’s late!', 'Make way!', 'Run like the wind!', 'Is there free food?'],
  food: ['Smells amazing!', 'Is that for me? No?', 'Ooh, what’d you get?', 'Now I’m hungry.'],
  late: ['Cutting it close!', 'You can make it!', 'Go, go, go!'],
};

export const COURIER = {
  idle: ['Did you stop to admire a tree? Keep moving!', 'The food isn’t getting any fresher.', 'Hello? Your dot stopped moving.'],
  late: ['Your customer is composing a sad poem. Hurry!', 'Food’s cooling! Pick it up!', 'They’re staring out the window for you.'],
  knock: ['Oof. The order felt that.', 'Careful with the cargo!', 'That rattled the containers.'],
  trick: ['Style AND speed? Five stars.', 'Was that a trick with my lunch? Amazing.', 'Do that again! Wait, after delivery.'],
};

export const STREAKS = ['That’s a hot streak! Campus is talking.', 'Another happy customer. You’re on fire. Good fire.', 'Unstoppable! I’m putting you on a poster.'];
export const AGAIN = ['Take two. You’ve got this.', 'Fresh start. Same hungry people.', 'Back at it. Forget that ever happened.', 'Redemption run! Let’s go.'];
export const CAB_AGAIN = ['You’re back online. Let’s roll.', 'Second shift energy. Go get them.'];

export const CAB_CALLS = [
  'Car’s all yours. First rider is waiting.', 'Shift’s on! Go find some friendly strangers.', 'You’re online! Requests are pouring in. Go!',
  'Busy day on campus. Let’s move some people.', 'Cabby here. Drive like you have mints in the back.',
];
export const CAB_NEXT = ['Next fare’s up the road.', 'Ping! Another request nearby.', 'Got one more for you.', 'Don’t get comfy. Next rider!'];
export const CAB_LAST = ['Last fare of the shift. Finish strong!', 'One more and you’re golden.'];

export const TRICKS = { drift: 'Drift', near: 'Near miss', air: 'Air time', boost: 'Full boost', cut: 'Off-road shortcut', vault: 'Vault', hop: 'Hop', weave: 'Close weave' };
export type Trick = keyof typeof TRICKS;

export interface DashStory { start: string; mid: string; push: string; bye: Byes; fail: string }
const D = (start: string, mid: string, push: string, bye: Byes, fail: string): DashStory => ({ start, mid, push, bye, fail });

export const DASHES: DashStory[] = [
  D('Pop quiz in {to}! I saved you a seat. RUN!', 'They’re handing out the sheets face down.', 'The door is closing! Lean into it!',
    ['Early?! Who are you?', 'Slide in. Act casual.', 'You made it by one shoelace.'], 'Quiz started. I’ll take notes in crayon.'),
  D('We’re presenting in {to}. You have the slides!', 'I’m stalling with a fun fact about owls.', 'I’m out of owl facts! HURRY!',
    ['Slides up, crowd seated. Nailed the entrance.', 'Just in time. Click to slide one.', 'I did four owl facts for you.'], 'I presented from memory. It was mostly owls.'),
  D('Attendance day in {to}! They’re calling names!', 'They’re in the early letters. Move!', 'They’re almost at your name!',
    ['Present AND barely winded. Show-off.', '“Here!” Perfect timing.', 'That “here” came out as a wheeze. Counted.'], 'They marked you absent. I coughed your name. No luck.'),
  D('Guest speaker in {to}! Free donuts until it starts!', 'The glazed ones are disappearing.', 'ONE DONUT LEFT!',
    ['You got first pick. Heroic.', 'Snagged you a cruller.', 'Half a donut. I panicked.'], 'The donuts are gone. So is your seat.'),
  D('Exam review in {to}. They’re giving out hints!', 'Something about chapter six. Get over here!', 'This next hint is THE hint!',
    ['Front row. Every hint is ours.', 'You only missed the warm-up.', 'You caught the last hint. It was “study.”'], 'Review’s over. The hint was “be on time.”'),
  D('Lab partners get picked in {to} right now!', 'Everyone’s pairing up. I’m hiding behind a beaker.', 'Hurry! The kid who microwaves fish is circling!',
    ['Partners! And the good goggles!', 'Partner secured. Grab goggles.', 'We got the wobbly table. Still partners.'], 'Guess whose notes smell like fish now.'),
  D('Overslept again? {to}. Now. Go!', 'Your alarm clock called. It feels ignored.', 'No time to tie that shoe!',
    ['Record time. Frame those sneakers.', 'Made it. Your hair is incredible.', 'Awake-ish and present. Proud of you.'], 'Class started. Go back to bed, champ.'),
  D('Surprise extra credit in {to}! First come only!', 'People are jogging. JOGGING.', 'Sprint like there’s extra credit, because there is!',
    ['Extra credit AND bragging rights.', 'You qualify! Barely broke a sweat. Liar.', 'Last seat. Last point. Get in.'], 'Out of extra credit. Regular credit it is.'),
];
export const NOTES_BRIEF = ['I dropped my notes on your route. Grab them if you can!', 'My notes blew all over your route. Snag them!'];
export const CHASE_BRIEF = ['Some overachiever is racing you. Beat them to the door!', 'A classmate wants the last good seat. Beat them there!'];
export const NOTES_DONE = ['You got my notes! Study group is saved.', 'All my notes! You’re the best.'];
export const DASH_VAULT = ['Did you just vault that? People saw.', 'My friend says you jumped a thing. Iconic.', 'Parkour? To CLASS?'];
export const DASH_IDLE = ['Why did you stop?!', 'This is not the time to stretch!'];
export const DASH_AGAIN = ['Rewind! Same class, faster feet.', 'Déjà vu. Still late. Run!', 'Dream sequence over? Actually run now.'];

export const FAILS: Record<string, string[]> = {
  delivery: ['The order went cold. So did the customer', 'Too late. They ordered from someone else', 'Out of time! The fries have given up'],
  taxi: ['Out of time! Your fare took the bus', 'Too slow. Even the app gave up', 'Shift over. The fare walked, smugly'],
};
