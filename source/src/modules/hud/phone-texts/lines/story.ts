import type { Contact } from '../../phone-os/api.ts';
import type { Answer, Book, Lines, Pitch } from '../types.ts';

export const JUNIE = 'story.junie', ARLO = 'story.arlo', BEA = 'story.bea', SAL = 'story.sal', CHIP = 'story.chip', CLUB = 'story.club';

export interface Turn { by: string; text: string | Lines }
export interface Chat extends Answer { by?: string; more?: readonly Turn[] }

export interface ChapterTexts {
  back: Answer;
  skip: Answer;
  again: Answer;
  resume: Answer;
  left: Lines;
  group: readonly Turn[];
  chat: Record<string, readonly Chat[]>;
}

const contacts: Contact[] = [
  { id: JUNIE, name: 'Junie', about: 'President of the Lost & Found Club', color: 'pink' },
  { id: ARLO, name: 'Arlo', about: 'Club treasurer. Has the receipt', color: 'green' },
  { id: BEA, name: 'Bea', about: 'Head of publicity. Theatre major', color: 'purple' },
  { id: SAL, name: 'Sal', about: 'Founded the club. Probably napping', color: 'orange' },
  { id: CHIP, name: 'Chip', about: 'Chief Handshake Officer, Networking Network', color: 'blue' },
  { id: CLUB, name: 'Lost & Found Club', about: 'Five members and one tuba', color: '#ff5fa2', glyph: 'search', members: [JUNIE, ARLO, BEA, SAL] },
];

const pitches: Record<string, Pitch> = {
  'story-1': {
    from: JUNIE,
    open: ['Hi!! You look EXTREMELY available. That’s a compliment!', 'Come find the pink car? His name is Gerald 🚗'],
    accept: [
      { say: 'i am weirdly available. omw', back: ['Yay!! I’m Junie, president of the Lost & Found Club', 'I’ll be the one waving with both arms'], react: '❤️' },
      { say: 'i need to meet a car named gerald', back: ['He’s SO excited. Well. He’s parked. But excitedly'] },
    ],
    ask: { say: 'wait how did you get my number', back: ['You dropped your orientation packet!', 'I found it. That’s literally our whole thing. Also I may have read it'] },
    later: { say: 'kinda busy rn, can gerald wait?', back: ['Totally!! Gerald has waited since 2009. He’s very patient'] },
    nudge: ['No pressure!! Just checking in', 'I waved at three strangers who looked like you. One waved back. Progress!'],
    won: [
      ['YOU’RE IN!! Member number five!!', 'Gerald’s making a new noise but I think it’s a happy one'],
      ['Same chaos, even better driving. Gerald’s honking in your honor'],
    ],
    lost: [
      ['Okay that was a practice run!!', 'Chip’s doing a victory lap in {his@story.chip} SUV. Want to ruin it?'],
      ['Deep breath! Gerald believes in you. I checked'],
      ['We’re calling that one a dress rehearsal. Bea’s idea'],
    ],
  },
  'story-2': {
    from: ARLO,
    open: ['Arlo here. I need help with inventory. Please bring two hands.', 'One will not suffice. I ran the numbers.'],
    accept: [
      { say: 'bringing both hands. omw', back: ['Excellent. I have logged your arrival as pending.'] },
      { say: 'is this a paid position', back: ['Define “paid.”', 'There is a stipend. It is modest. Please come anyway.'] },
    ],
    ask: { say: 'what needs two hands?', back: ['1. A guitar. 2. An umbrella (repeat offender).', '3. Sir Acorn, our papier-mâché mascot. He is fragile and I love him.'] },
    later: { say: 'can we push inventory to later?', back: ['Noted. I will carry it over to the next column.'] },
    nudge: ['Following up on my previous message.', 'Sir Acorn has been staring at me for some time. He has no eyelids.'],
    won: [
      ['Sir Acorn delivered. Glue: set. Morale: up 40%.', 'I am framing the receipt for the glue.'],
      ['Another clean delivery. I have nothing to audit. This is unsettling.'],
    ],
    lost: [
      ['That was an unplanned depreciation of Sir Acorn.', 'I have more glue. I always have more glue.'],
      ['Losses happen. I have a column for them now. It has your name on it.'],
      ['I have re-glued him so often he is mostly adhesive. Once more?'],
    ],
  },
  'story-3': {
    from: BEA,
    open: ['Darling! Chip invited us on a mystery outing 🎭', 'I said yes before reading it. I need backup. Bring charm.'],
    accept: [
      { say: 'charm’s in the wash. coming anyway', back: ['Perfect. Borrow mine. I have a surplus.'], react: '❤️' },
      { say: 'please say this is a spy thing', back: ['It’s a spy thing. In a pink hatchback. We work with what we have.'] },
    ],
    ask: { say: 'why is chip inviting us?', back: ['{He@story.chip} calls it a “synergy drive.”', '{His@story.chip} club has 200 members, darling. We’re going to steal their secrets. Politely.'] },
    later: { say: 'rain check? i’m not brunch-ready', back: ['*gasps* …Fine. The curtain will hold for you.'] },
    nudge: ['Darling, I’ve been acting casual on this corner for ages.', 'A man just asked if I was street theatre. I said yes.'],
    won: [
      ['Bravo!! A triumph of diplomacy.', 'I took four muffins for research. Do not tell Arlo. {He@story.arlo}’ll tax them.'],
      ['An encore performance! The muffins were somehow even better.'],
    ],
    lost: [
      ['A stumble in act one, darling. Every great show has one.', 'From the top?'],
      ['We’ll call that an understudy run. Nobody saw. Chip saw.'],
      ['I am choosing to view this as experimental theatre. Again?'],
    ],
  },
  'story-4': {
    from: SAL,
    open: ['hey. sal. founder. come by.', 'might be asleep.'],
    accept: [
      { say: 'omw. try to stay conscious', back: ['no promises.'] },
      { say: 'wait the founder is real??', back: ['common mistake. i’m mostly horizontal.'] },
    ],
    ask: { say: 'what do you need me for', back: ['club stuff is in boxes. twelve of them.', 'my roommate mo has a pickup. that’s where my plan ends.'] },
    later: { say: 'can’t right now, later?', back: ['respect. i’ll nap until then.'] },
    nudge: ['still here. still horizontal.', 'a squirrel sat on me. we have an understanding.'],
    won: [
      ['that was the most awake i’ve been all semester.', 'thanks. seriously. don’t tell anyone i said seriously.'],
      ['did it again. mo still doesn’t know what a knot is.'],
    ],
    lost: [
      ['rough. mo says sorry. mo says sorry a lot.', 'go again? i’ll be up. ish.'],
      ['the boxes are on a little adventure. we’ll find them. it’s the club.'],
      ['at this point the tailgate is winning. can’t let that happen.'],
    ],
  },
  'story-5': {
    from: JUNIE,
    open: ['TODAY’S THE DAY!! And everyone is somewhere else 🎉', 'Please come!! Gerald and I are ready. Mostly ready'],
    accept: [
      { say: 'on my way. nobody panic', back: ['Too late!! Panicking productively!'], react: '❤️' },
      { say: 'you lost the whole club??', back: ['It’s honestly our brand at this point. Hurry!!'] },
    ],
    ask: { say: 'who’s missing this time', back: ['Arlo, Sal, Bea… it’s easier to list who’s here', 'Me. And Chip?? Chip brought muffins. I’m choosing to trust it'] },
    later: { say: 'give me a few, i just woke up', back: ['Okay!! But the fair waits for no one. Except us. I asked nicely'] },
    nudge: ['Still here!! The fair’s being weirdly patient with us', 'Chip offered to “circle back” on my behalf. Please hurry'],
    won: [
      ['We actually did it. The club is SAVED 🥹', 'Thanks for stopping that day. Really.'],
      ['Reliving our big day never gets old. Kofi lost {his@world.kofi} umbrella again, obviously'],
    ],
    lost: [
      ['Okay!! Minor setback on the biggest day of our lives!!', 'I talked them into a do-over. Round two?'],
      ['Same plan, same optimism. I’ve got loads of optimism left'],
      ['Gerald’s warmed up. I’m warmed up. One more go?'],
    ],
  },
};

export const INTRODUCED: Partial<Pitch> = {
  open: ['Hi!! It’s Junie! Casey said you were coming 🎉', 'You look EXTREMELY available. Come find Gerald, the pink car!'],
  accept: [
    { say: 'casey hyped you up. omw', back: ['Casey!! Best orientation leader ever', 'I’ll be the one waving with both arms'], react: '❤️' },
    { say: 'i need to meet a car named gerald', back: ['He’s SO excited. Well. He’s parked. But excitedly'] },
  ],
  ask: { say: 'casey said you’re chaotic and broke?', back: ['Chaotic, yes. Broke is a strong word', 'We prefer “financially whimsical.” Don’t tell Arlo I said that'] },
};

export const EVE: Pitch = {
  from: JUNIE,
  open: ['Get some rest!! Come find me in the morning', 'It’s the big one! I ironed Gerald’s seat covers'],
  accept: [
    { say: 'see you at sunrise. coffee’s on you', back: ['Deal!! Arlo will hate it but deal!'], react: '❤️' },
    { say: 'first thing. save me a muffin', back: ['Chip says muffins are “allocated at dawn.” So maybe!'] },
  ],
  ask: { say: 'are you actually going to sleep', back: ['Absolutely!', 'Right after I recount the free pens. And name them'] },
  later: { say: 'staying out a bit. night junie', back: ['Night owl! Love that. Just don’t pull a Sal'] },
  nudge: ['Psst. Are you asleep?', 'I’m not. I’ve alphabetized the lost mittens'],
};

export const EVE_EXTRA = {
  back: { say: 'ok i’m rested enough. heading over', back: ['Yay!! See you bright and early!'] },
  skip: { say: 'forget sleep, i’ll be there at dawn', back: ['See you in the morning!!'] },
} satisfies Pick<ChapterTexts, 'back' | 'skip'>;

export const RECALL: Record<string, Record<string, readonly string[]>> = {
  'story-2': { joined: ['Addressed to the VP of Enthusiasm.', 'Before you ask: there is no food.', 'You asked what the club does. Today is the answer.'] },
  'story-3': { fund: ['Also, tires over balloons? I forgive you. Eventually.', 'My balloon arch is on order, darling. You have exquisite taste.'] },
  'story-4': { chip: ['heard you helped chip for free. nice.', 'heard you made chip say please. legendary.'] },
};

export const EXTRA: Record<string, ChapterTexts> = {
  'story-1': {
    back: { say: 'actually i’m free now. still there?', back: ['YES!! He’s been practicing his parking'] },
    skip: { say: 'say less. i’m basically already there' },
    again: { say: 'run it back. that table’s ours' },
    left: ['You vanished mid-adventure!! Everything ok?', 'I saved your spot. With my whole body'],
    resume: { say: 'sorry, got pulled away. i’m back' },
    group: [
      { by: JUNIE, text: 'Everyone welcome member number five!! 🎉' },
      { by: ARLO, text: 'Welcome. Dues are zero dollars. This is also our budget.' },
      { by: BEA, text: 'A new lead enters stage left! I’m Bea, darling. Publicity.' },
      { by: SAL, text: 'sup. sal. i founded this.' },
      { by: JUNIE, text: 'SAL TEXTED. Historic day for the club' },
    ],
    chat: {
      [JUNIE]: [{ say: 'so what’s my job in the club exactly', back: ['Official driver! Unofficial hero!', 'Also you might have to hold the tuba sometimes'] }],
      [CLUB]: [{ say: 'do we have a group chat name or', by: ARLO, back: ['Renaming it requires a quorum. Sal is asleep.'], more: [{ by: SAL, text: 'i abstain.' }] }],
    },
  },
  'story-2': {
    back: { say: 'actually free now. need hands?', back: ['Demand for hands remains high. Come by.'] },
    skip: { say: 'skip the commute. be right there' },
    again: { say: 'again. soup-on-the-roof driving' },
    left: ['You left in the middle of inventory.', 'I have paused the count. Sir Acorn is in a holding pattern.'],
    resume: { say: 'my bad. ready to count again' },
    group: [
      { by: ARLO, text: 'Sir Acorn has arrived safely. Please welcome him.' },
      { by: BEA, text: 'He’s GORGEOUS. A little lopsided. Like all great stars.' },
      { by: JUNIE, text: 'Arlo did you cry' },
      { by: ARLO, text: 'That information is confidential.' },
    ],
    chat: {
      [ARLO]: [{ say: 'how’s sir acorn holding up', back: ['Stable. Glossy. Facing slightly left.', 'I check on him between classes.'] }],
      [CLUB]: [{ say: 'has kofi lost the umbrella again yet', by: ARLO, back: ['It has been less than a day.'], more: [{ by: ARLO, text: 'Yes.' }] }],
    },
  },
  'story-3': {
    back: { say: 'actually i’m free. brunch still on?', back: ['Brunch is eternal, darling. Hurry!'] },
    skip: { say: 'cut to the next scene. i’m there' },
    again: { say: 'take two. from the top' },
    left: ['Darling? You exited without a line.', 'I’ve been holding this pose ever since. My calf is cramping.'],
    resume: { say: 'intermission’s over. i’m back' },
    group: [
      { by: BEA, text: 'Intel report: Chip’s 200 members only come for the muffins.' },
      { by: ARLO, text: 'So {his@story.chip} retention strategy is carbohydrates.' },
      { by: JUNIE, text: 'Wait is Chip… nice now?' },
      { by: BEA, text: '{He@story.chip}’s complicated, darling. Like a good scone.' },
    ],
    chat: {
      [BEA]: [{ say: 'did you keep chip’s business card', back: ['“Chief Handshake Officer.” It’s on my mirror.', 'For motivation. And a little bit for fear.'] }],
      [CLUB]: [{ say: 'anyone else still thinking about those muffins', by: SAL, back: ['there were muffins?'], more: [{ by: SAL, text: 'nobody wakes me for muffins.' }] }],
    },
  },
  'story-4': {
    back: { say: 'actually i’m free now. you up?', back: ['define up.', 'yeah come over.'] },
    skip: { say: 'blink and i’m there' },
    again: { say: 'tell mo we’re going again' },
    left: ['you disappeared.', 'that’s usually my thing. boxes are still around.'],
    resume: { say: 'back now. let’s get those boxes' },
    group: [
      { by: JUNIE, text: 'The boxes made it!! And Sal was UPRIGHT' },
      { by: SAL, text: 'personal growth.' },
      { by: ARLO, text: 'I found the original charter in there. It smells like pizza.' },
      { by: BEA, text: 'Rest up, darlings. Tomorrow we open!' },
      { by: JUNIE, text: 'Not too much rest, Sal' },
    ],
    chat: {
      [SAL]: [{ say: 'did mo ever find {his@world.mo} phone', back: ['yeah. it was in a box.', '{he@world.mo} had nine missed calls. all me.'] }],
      [CLUB]: [{ say: 'is everyone ready for tomorrow', by: JUNIE, back: ['Born ready!!'], more: [{ by: ARLO, text: 'I have prepared a checklist for my checklist.' }, { by: BEA, text: 'I’ve been ready since birth, darling.' }] }],
    },
  },
  'story-5': {
    back: { say: 'ok i’m up. where do you need me', back: ['Right here next to Gerald!! Come come come'] },
    skip: { say: 'no time to walk. i’ll be right there' },
    again: { say: 'round two. same optimism' },
    left: ['Hey!! You disappeared on the big day!', 'No stress. Okay some stress. The fair’s still waiting on us'],
    resume: { say: 'i’m back. let’s do this' },
    group: [
      { by: JUNIE, text: 'WE SAVED THE CLUB 🎉🎉' },
      { by: BEA, text: 'Standing ovation. I’m standing. You can’t see it but I am.' },
      { by: ARLO, text: 'For the record, our newest member is now an honorary founder. It’s in the minutes.' },
      { by: SAL, text: 'proud of you guys. gonna go lie down about it.' },
      { by: CHIP, text: 'Great synergy today, team! Who added me?' },
      { by: JUNIE, text: 'I did!! Welcome to the group chat Chip' },
    ],
    chat: {
      [JUNIE]: [{ say: 'so what does the club do now', back: ['Keep finding things! Kofi alone could keep us busy for years'] }],
      [CLUB]: [{ say: 'same time next year?', by: JUNIE, back: ['Same time next WEEK'], more: [{ by: CHIP, text: 'I’ll bring the muffins. And a slide deck.' }, { by: ARLO, text: 'No slide deck.' }] }],
    },
  },
};

export const ASIDES: Record<string, { from: string; text: Lines }> = {
  'story-3': { from: CHIP, text: ['Hey! Chip here. Chief Handshake Officer 🤝', 'Thanks for finding my cards. Most people just take the muffins.', 'Adding you to my network. And my newsletter. You can’t unsubscribe.'] },
  'story-5': { from: CHIP, text: ['Wanted to circle back and say thanks.', 'Turns out friendship has an incredible ROI.'] },
};

export const NEARBY: Record<string, string> = {
  [JUNIE]: 'Wait I can literally see you. Hi!! 👋',
  [ARLO]: 'You are standing quite close to me. Look up.',
  [BEA]: 'Darling, turn around. No, the other way.',
  [SAL]: 'i think i can hear you typing.',
};

export const REROUTE: Record<string, Answer> = {
  [JUNIE]: { say: 'got turned around. where are you again?', back: ['Dropping the pin again! Follow the pink'] },
  [ARLO]: { say: 'lost the route. send it again?', back: ['Resending. I keep copies of everything.'] },
  [BEA]: { say: 'missed my cue. where’s the stage?', back: ['Here’s your mark, darling.'] },
  [SAL]: { say: 'where u at again', back: ['same spot. haven’t moved. couldn’t.'] },
};

export const BREATHER: Record<string, Answer> = {
  [JUNIE]: { say: 'need a breather. back soon', back: ['Take all the time you need!! We’ll be here'] },
  [ARLO]: { say: 'taking five. we’ll finish later', back: ['Approved. Breaks improve output by 12%.'] },
  [BEA]: { say: 'calling an intermission', back: ['Fifteen minutes, darling. Or whenever. Art is patient.'] },
  [SAL]: { say: 'gonna take a break', back: ['finally someone gets it.'] },
};

export const MORNING: Lines = ['GOOD MORNING!! Today’s the day!! 🎉', 'Everyone else is somewhere else. Thank god I have you. See you soon!'];

export const SET_OFF: Record<string, string> = {
  [JUNIE]: 'see you in a few!',
  [ARLO]: 'heading over now',
  [BEA]: 'save my entrance. be there soon',
  [SAL]: 'omw. stay awake',
};

export const SKIP_PART: Answer = { say: 'can we skip the hard part this time?' };

const chatter: Record<string, Chat[]> = {
  [JUNIE]: [
    { say: 'how’s gerald doing', back: ['Thriving!! The check engine light turned off by itself', 'I choose to see that as healing'] },
    { say: 'what’s the weirdest thing in the lost & found', back: ['A single ski. A jar labeled “jar.”', 'And the tuba, obviously. We don’t talk about the tuba’s past'] },
    { say: 'do you ever stop being this upbeat', back: ['Once, during finals. For like ten minutes', 'Arlo filed an incident report'] },
  ],
  [ARLO]: [
    { say: 'what’s the club budget looking like', back: ['I would rather not say over text.', 'It is $3.17 and a coupon for a free eraser.'] },
    { say: 'do you do anything for fun, arlo', back: ['I reconcile accounts.', 'Sometimes I do it in pen, for the thrill.'] },
    { say: 'found a quarter. does the club want it', back: ['Yes. Please submit it with a brief description of where it was found.'], react: '👍' },
  ],
  [BEA]: [
    { say: 'how’s theatre life', back: ['I was cast as “Villager #3.”', 'By closing night they will know my name.'] },
    { say: 'any publicity tips?', back: ['Always arrive slightly out of breath, darling. People assume you’re important.'] },
    { say: 'what happened to that ambassador role', back: ['Fired in act one. The director said I was “too luminous.”', 'He said “too loud.” I translated.'] },
  ],
  [SAL]: [
    { say: 'you awake?', back: ['this is sal’s autoreply.', 'no it isn’t. yeah. barely.'] },
    { say: 'ever find your keys?', back: ['no.', 'at this point the keys are finding themselves.'] },
    { say: 'best nap spot on campus?', back: ['can’t share that. it’s sacred.', 'ok it’s anywhere. the secret is commitment.'] },
  ],
  [CHIP]: [
    { say: 'what does a chief handshake officer do', back: ['Great question! Let’s unpack that offline.', 'I shake hands. Sometimes I initiate.'] },
    { say: 'how’s the networking network', back: ['Pivoting! We’re exploring a model where people like me.'] },
    { say: 'got any muffins left?', back: ['For a key stakeholder like you? Always 🧁'] },
  ],
  [CLUB]: [
    { say: 'anyone seen my charger', by: JUNIE, back: ['A lost item!! This is what we trained for'], more: [{ by: ARLO, text: 'Check behind your bed. It is behind the bed 80% of the time.' }] },
    { say: 'who has the tuba', by: SAL, back: ['not me.'], more: [{ by: BEA, text: 'The tuba is in my room. We’re developing a piece together.' }] },
    { say: 'club meeting this week?', by: ARLO, back: ['Agenda: one item. Snacks.'], more: [{ by: JUNIE, text: 'I motion to approve snacks!!' }] },
  ],
};

export const CHATTER: Record<string, readonly Chat[]> = chatter;

const book: Book = {
  contacts,
  byId: Object.fromEntries(Object.entries(pitches).map(([id, p]) => [id, [p]])),
  chat: chatter,
};
export default book;
