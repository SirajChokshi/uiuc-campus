import { remember, stale } from '../chatter.ts';
import type { Topic } from '../chatter.ts';
import { pick, type Rng } from '../util.ts';

export const BARKS = {
  sorry: ['Oh, sorry!', 'Oops, my bad.', 'Excuse me.', 'After you.', 'Pardon me.'],
  shoved: ['Hey! What was that for?', 'Do you mind?!', 'Watch where you\'re running!', 'What is your problem?'],
  confront: ['You want to try that again?', 'Got somewhere to be?', 'An apology would be nice.', 'Back off, seriously.'],
  shoveBack: ['How do you like it?', 'I said back off!', 'Not today!'],
  bowled: ['Owww, my knee!', 'Was that a truck or a person?', 'Walk, don\'t sprint!'],
  skated: ['Ow! Watch where you\'re skating!', 'Get that skateboard off the sidewalk!', 'My back! Learn to steer that thing!'],
  whizz: ['Whoa, slow down!', 'Easy there!', 'Nice hustle, but watch it.'],
  nearMiss: ['Learn to drive!', 'You nearly flattened me!', 'The road is over there!', 'Are you out of your mind?!', 'I saw the whole thing coming!'],
  bikeMiss: ['Easy on the pedals!', 'Ring a bell next time!', 'Sidewalks are for walking!'],
  shaken: ['That was way too close.', 'My heart is pounding.', 'I thought I was done for.'],
  film: ['I\'m getting this on video.', 'Nobody\'s going to believe this.', 'Wait, I have to film this.', 'This is going in the group chat.'],
  gawk: ['Ooh, that looked bad.', 'What just happened?', 'Is everybody all right?', 'That car is done for.'],
  help: ['Are you okay? Can you hear me?', 'Hang in there!', 'Do you need a hand?', 'Stay there, I\'ll get help.'],
  tendVictim: ['Are you hurt? Don\'t move too fast.', 'Hey, I\'ve got you.', 'Can you sit up?'],
  backOff: ['Whoa, whoa, whoa!', 'Let\'s give them some space.', 'I\'m not getting involved.', 'Break it up, you two!'],
  report: ['Hi, yes, there\'s a fight here!', 'I\'m calling this in right now.', 'Yes, I can describe them.', 'Can you send someone? Hurry!'],
  intervene: ['Hey! Leave them alone!', 'That\'s enough!', 'Knock it off, right now!', 'Pick on somebody else!'],
  standUp: ['You picked the wrong person.', 'That was a mistake.', 'Okay. Now I\'m mad.'],
  fight: ['Come on, then!', 'You asked for this!', 'Have it your way!'],
  backDown: ['Forget it, you\'re not worth it.', 'Get out of here. Go!', 'Next time, keep walking.'],
  beaten: ['All right, all right, I\'m out!'],
  spread: ['Why is everyone running?!', 'Just go, go!', 'What\'s going on? Move!', 'Something\'s happening! Run!'],
  uneasy: ['What are they running from?', 'Did something happen over there?'],
  spill: ['Whoa, are you okay?', 'Ouch! You all right?', 'That looked painful. Need a hand?'],
  missed: ['Aw, missed the bus.', 'Hey! Wait up! Ugh.'],
  stunt: ['Whoa, did you see that?!', 'Do that again!', 'Show-off!'],
  hornHi: ['Hey!', 'Woohoo!', 'Nice ride!', 'Love the enthusiasm!'],
  hornAgain: ['We get it, the horn works!', 'People are studying around here!', 'Enough with the horn!'],
  hornSide: ['Who are you honking at?', 'Was that for me?', 'Keep it moving!'],
  bell: ['Oh, go ahead!', 'Sorry, all yours.'],
  siren: ['Hear that siren?', 'Wonder where they\'re headed.', 'Hold on, let them through.', 'That\'s a lot of noise.'],
  chase: ['Is that a chase?!', 'Look at them go!', 'Whoa, the cops are after that car!'],
  wary: ['Do I know you from somewhere?', 'Isn\'t that the one they\'re looking for?', 'Uh... I should go.'],
  avoid: ['Stay away from me, please.', 'I don\'t want any trouble.', 'Nope. Not today.'],
  pointOut: ['Officer! Over here!', 'That\'s them! Right there!'],
  fleeWanted: ['It\'s them! Get away!', 'Clear out! Move!'],
  rainStart: ['Is that rain?', 'Of course. Right now.', 'We\'d better hurry!'],
  stormStart: ['That sky looks nasty.', 'Time to find some cover!'],
  shelter: ['I\'ll wait it out here.', 'Just until it eases up.'],
  thunder: ['Whoa, that was close!', 'Ah! Thunder!', 'Okay, inside. Now.'],
  cleared: ['Finally, it stopped.', 'Oh good, it\'s over.'],
  snowStart: ['Hey, it\'s snowing!', 'Snow! Here we go.'],
  snowPlay: ['Snowball fight!', 'Heads up!', 'Got you!'],
  slip: ['Whoa! Slippery!', 'Ice! Watch the ice!'],
  fog: ['I can barely see ten feet.', 'Spooky out here today.'],
  rushOut: ['Class is out!', 'Made it. Barely.', 'Same time Thursday?'],
  rushLate: ['I\'m so late!', 'Coming through, sorry!', 'Hold the door!'],
  meet: ['No way! Hey!', 'Long time no see!', 'Oh hey, look who it is!'],
  meetBack: ['How have you been?', 'I was just thinking about you!', 'What are you up to?'],
  refuse: ['Not talking to you.', 'Go away.', 'You\'ve done enough.'],
  hello: ['Good morning!', 'Morning! Coffee first.', 'Early start, huh?'],
  helloDay: ['Hey!', 'Nice day, huh?', 'See you around!'],
  helloNight: ['Evening!', 'Have a good night!'],
  handBack: ['Brought you a snack!', 'Here, saved you one.'],
  chant: ['I-L-L!', 'Hey, you! I-L-L!'],
  chantBack: ['That\'s the spirit!', 'Wooo! Yes!', 'Now we\'re talking!'],
  goodNews: ['I just aced my exam! High five?', 'Guess who got the internship! Up top!', 'I finished my project early! High five?'],
  glad: ['Thank you! This is my day!', 'Yes! Best moment of my week.', 'Have a great one!'],
  photoAsk: ['Excuse me, could you take our picture?', 'Sorry, would you mind snapping a photo of us?'],
  photoThanks: ['Perfect, thank you so much!', 'These are great. Thanks!'],
  noWorries: ['No worries, have a good one!', 'All good! Catch you later.'],
  bravo: ['Way to go!', 'Nice work!', 'Look at you go!', 'Well done!'],
  goOn: ['You\'ve got this!', 'Keep going!', 'Go, go, go!'],
  known: ['Hey, I\'ve heard about you around campus!', 'Is that you? Everyone\'s talking about you.', 'Good to see you! Big fan.'],
  again: ['You again! Hi.', 'Back already?', 'Oh, hello again.'],
  bye: ['Take care!', 'See you around!', 'Have a good one.', 'Later!', 'Enjoy your day!'],
};

export type Bark = keyof typeof BARKS;

export function fresh(r: Rng, list: readonly string[]) {
  let t = pick(r, list);
  for (let i = 0; i < 4 && stale(t); i++) t = pick(r, list);
  return remember(t);
}
export const bark = (r: Rng, b: Bark) => fresh(r, BARKS[b]);

export const EXCHANGES: Partial<Record<Topic, string[]>> = {
  campus: [
    'Guess who forgot there was a quiz today.|Please tell me it wasn\'t you.',
    'My professor put a meme on every slide.|And? Did it help?~',
    'I accidentally called the TA "Mom."|No. In front of everyone?~',
    'The reading was only eighty pages.|Only?!',
    'I think I\'m switching majors.|That\'s the third time this month.~',
    'Want to form a study group?|Only if we actually study this time.',
    'I got an extension on the essay!|How? Teach me your ways.',
    'Our lab partner never showed up again.|Classic. Just the two of us, then.',
  ],
  leisure: [
    'I signed up for five clubs in ten minutes.|When do you plan to sleep?~',
    'Is that free pizza I smell?|Lead the way.',
    'Race you across the grass.|Absolutely not. Okay, go!~',
    'We should do this every afternoon.|Deal. Bring snacks.',
  ],
  lawn: [
    'I opened my textbook and fell asleep on it.|That counts as studying.~',
    'Scoot over, you\'re in my sun.|This is my patch now.~',
    'Did a squirrel just steal your chip?|I\'m choosing not to talk about it.~',
  ],
  home: [
    'My roommate got a pet fish and named it after me.|Honestly? Accurate.~',
    'Who\'s doing the dishes this week?|Not it!',
    'I lost my key card again.|Check your other pocket.',
    'Movie night at my place?|I\'ll bring the popcorn.',
  ],
  food: [
    'I could eat an entire pizza by myself.|I\'ve seen you try.~',
    'Third coffee today. Is that bad?|I\'m on my fourth. You\'re fine.~',
    'You pick. No, not that.|Then why ask me?!',
    'Let\'s cook tonight instead.|Burnt toast it is.~',
  ],
  shop: [
    'I came for socks and left with a plant.|What\'s its name?~',
    'Tell me I don\'t need this.|You definitely need it.',
    'One quick stop, I promise.|You said that an hour ago.',
  ],
  night: [
    'I\'m only staying out till eleven.|Sure you are!~',
    'Your dance moves were legendary.|Never speak of them again.~',
    'Group photo! Everyone squeeze in!|Get my good side!',
    'Fries. Immediately.|You read my mind.',
  ],
  work: [
    'They scheduled a meeting about meetings.|Of course they did.~',
    'Is the coffee machine fixed yet?|Still out of order. I\'m devastated.',
    'Any plans this weekend?|Sleep. Glorious sleep.',
  ],
  sport: [
    'I pulled a muscle stretching.|That\'s a new record for you.~',
    'Bet you can\'t beat me to the corner.|Loser buys smoothies.',
    'Leg day was a mistake.|It\'s always a mistake.~',
  ],
  rush: ['Which building is your next class in?|The farthest one. Always.', 'My class let out early for once!|Enjoy your ten bonus seconds.~', 'Who scheduled these back to back?|Someone who never walks here.'],
  morning: ['I\'m wearing two different socks.|It\'s a bold look.~', 'Is it too early for a nap?|Breakfast first.'],
  late: ['Why are we still awake?|That\'s a question for tomorrow us.~', 'Did you finish the assignment?|Define "finish."'],
  rain: ['My umbrella just turned inside out.|Very fashionable.~', 'I can feel every puddle in my socks.|Thanks for sharing.'],
  snow: ['That\'s a terrible snowman.|Don\'t insult Gerald!~', 'I\'m wearing four layers and still cold.|Rookie numbers.'],
  sunny: ['Skipping the library today?|Just look at this sky.', 'Sunscreen? On me? Never.|You\'ll regret that.~'],
};

export function exchange(r: Rng, topic: Topic) {
  const list = EXCHANGES[topic];
  if (!list) return null;
  let e = pick(r, list);
  for (let i = 0; i < 3 && stale(e.split('|')[0]); i++) e = pick(r, list);
  const laugh = e.endsWith('~'), [text, reply] = (laugh ? e.slice(0, -1) : e).split('|');
  remember(text);
  return { text, reply, laugh };
}
