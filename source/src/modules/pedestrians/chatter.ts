import { pick, type Rng } from './util.ts';

export type Topic =
  | 'campus' | 'leisure' | 'home' | 'shop' | 'food' | 'night' | 'work' | 'sport'
  | 'morning' | 'late' | 'rush' | 'rain' | 'storm' | 'snow' | 'sunny' | 'phone' | 'bus' | 'busArrive'
  | 'greet' | 'staff' | 'bump' | 'horn' | 'dodge' | 'flee' | 'hit' | 'recover' | 'witness' | 'police' | 'crash' | 'wait' | 'jog' | 'lawn';

export const LINES: Record<Topic, string[]> = {
  campus: [
    'Did anyone else understand that lecture?', 'My lab report is due at midnight.', 'I think the curve is going to save me.',
    'Office hours were packed again.', 'I got lost looking for that classroom.', 'I left my charger in the library.',
    'Registration opens at seven tomorrow.', 'Our group project is just me again.', 'The midterm got pushed to Friday.',
    'I swear this walk gets longer every week.', 'Pretty sure I picked the wrong section.', 'Have you started studying for finals?',
  ],
  leisure: [
    'Perfect day to be out on the quad.', 'Want to grab a spot on the grass?', 'I could stay out here all afternoon.',
    'Someone is handing out free stuff over there.', 'Let\'s just sit for a bit.', 'This is my favorite part of campus.',
    'I keep meaning to join one of these clubs.',
  ],
  lawn: [
    'I was going to study out here, I swear.', 'I could stay on this grass all afternoon.', 'Five more minutes, then class.',
    'This is the best spot on the quad.', 'Best seat on campus and it\'s free.', 'Do we really have to go inside?',
  ],
  home: [
    'My roommate ate my leftovers again.', 'Rent went up again this year.', 'I need to do laundry tonight.',
    'Are we still on for dinner later?', 'The elevator in my building is broken.', 'I\'m heading back to my place.',
    'Did you lock the door?',
  ],
  shop: [
    'I just need to run one errand.', 'They were out of the one thing I came for.', 'I definitely spent too much in there.',
    'Is that place new?', 'Parking around here is impossible.', 'Let me check if they\'re still open.',
  ],
  food: [
    'I\'m starving. What are we getting?', 'The line was out the door earlier.', 'I need coffee before I do anything else.',
    'Want to split something?', 'That smells amazing.', 'We always end up eating here.', 'I heard the special is really good.',
  ],
  night: [
    'Where is everybody going tonight?', 'The line is moving pretty fast.', 'I love this song!', 'One more stop and then home.',
    'Text me when you get inside.', 'This place is packed tonight!', 'Did you bring your ID?', 'Best night of the semester.',
    'Who\'s getting food after this?',
  ],
  work: [
    'That meeting could have been an email.', 'I\'ve got a call in ten minutes.', 'Almost the weekend.',
    'Did you see the message from this morning?', 'Long day already.', 'I\'m grabbing lunch and heading back.',
  ],
  sport: [
    'One more lap and I\'m done.', 'My legs are going to hate me tomorrow.', 'Are you going to the game this weekend?',
    'We need one more for pickup.', 'Good workout today.', 'I-L-L!',
  ],
  morning: ['Too early for this.', 'Why did I sign up for an eight a.m.?', 'Morning! Sleep okay?', 'I hit snooze four times.'],
  late: ['It\'s so quiet out here.', 'I should really be asleep.', 'Almost home.', 'Is anything still open?'],
  rush: ['I\'m going to be late!', 'Ten minutes is not enough to cross campus.', 'Excuse me, coming through!', 'Which way is everyone going?'],
  rain: ['Of course I forgot my umbrella.', 'My shoes are soaked.', 'This rain came out of nowhere.', 'Let\'s get inside.'],
  storm: ['We should get indoors.', 'That thunder was close!', 'I hope the power stays on.'],
  snow: ['Watch out, it\'s icy.', 'I can\'t feel my fingers.', 'Think they\'ll cancel class?', 'Welcome to an Illinois winter.'],
  sunny: ['Finally some nice weather.', 'What a gorgeous day.', 'I forgot how nice it is out here.'],
  phone: [
    'Yeah, I\'m on my way.', 'No, I\'m walking there right now.', 'Can you hear me? Hold on.', 'Tell Mom I said hi.',
    'Wait, say that again?', 'I\'ll call you back in five.', 'Uh huh. Okay. Sounds good.',
  ],
  bus: ['Is this the right stop?', 'The bus should be here any minute.', 'I just missed the last one.', 'Hope there\'s a seat this time.'],
  busArrive: ['Oh, here it comes.', 'Finally!', 'That\'s mine.'],
  greet: ['Hey there!', 'Hi, how\'s it going?', 'Oh, hey!', 'Good to see you.', 'What\'s up?', 'Have a good one!'],
  staff: ['Hi, welcome in!', 'Let me know if you need anything.', 'Can I help you with something?', 'Hello there!'],
  bump: ['Hey, watch it!', 'Excuse you!', 'Whoa, careful!', 'Seriously?', 'Look where you\'re going.'],
  horn: ['Okay, okay, I\'m moving!', 'Relax!', 'We heard you!', 'Jeez, take it easy.'],
  dodge: ['Whoa!', 'Watch out!', 'Are you crazy?!', 'Slow down!', 'You almost hit me!'],
  flee: ['Run!', 'Help!', 'Somebody help!', 'Aah! What is happening?!', 'Run, get out of here!', 'Help, call the police!'],
  hit: ['Ow!', 'Oof!', 'Agh!', 'Hey! Ow!'],
  recover: ['Ugh... what was that?', 'I\'m okay... I think.', 'That really hurt.', 'Leave me alone!'],
  witness: ['Aah! Did you see that?!', 'Oh my god, help!', 'Is everyone okay?', 'Somebody call for help!'],
  police: ['What\'s with all the sirens?', 'Something\'s going on.', 'Let\'s stay out of the way.'],
  crash: ['Yikes, that was loud!', 'Is anybody hurt?', 'That\'s going to be expensive.'],
  wait: ['Come on, change already.', 'This light takes forever.'],
  jog: ['On your left!'],
};

export const REPLIES = ['Right?', 'I know!', 'No way.', 'Same here.', 'Ha, classic.', 'Totally.', 'Wait, really?', 'Ugh, tell me about it.', 'Fair enough.', 'Honestly, yeah.'];

const recent: string[] = [];
export const stale = (t: string) => recent.includes(t);
export function remember(t: string) {
  recent.push(t);
  if (recent.length > 24) recent.shift();
  return t;
}
export function line(r: Rng, topic: Topic | 'reply'): string {
  const list = topic === 'reply' ? REPLIES : LINES[topic];
  let t = pick(r, list);
  for (let i = 0; i < 4 && stale(t); i++) t = pick(r, list);
  return remember(t);
}
