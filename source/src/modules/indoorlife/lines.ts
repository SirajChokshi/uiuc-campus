type Pair = [string, string];

const CAMPUS: Pair[] = [
  ['Did you start the problem set?', 'Define "start".'],
  ['Want to get coffee after this?', 'I thought you’d never ask.'],
  ['I left my charger in the library again.', 'Again? That’s your third.'],
  ['How was the midterm?', 'Let’s talk about literally anything else.'],
  ['Are you going to the game this weekend?', 'Obviously.'],
  ['I walked into the wrong lecture this morning.', 'How long did you stay?'],
  ['My roommate borrowed my bike.', 'With or without asking?'],
  ['Group project meeting at four?', 'Only if someone brings snacks.'],
  ['I-L-L!', 'I-N-I!'],
  ['I’ve read the same page three times.', 'Time for a walk.'],
  ['Is office hours today?', 'Pretty sure. Check the syllabus.'],
  ['This building is huge.', 'I got lost twice yesterday.'],
];
const TOWN: Pair[] = [
  ['How’s your week going?', 'Busy, but good.'],
  ['Did you find parking okay?', 'Eventually.'],
  ['I’ll meet you out front in ten.', 'Sounds good.'],
  ['Any plans for the weekend?', 'Sleeping in, probably.'],
  ['Nice day out there.', 'We should make the most of it.'],
];
const OFFICE: Pair[] = [
  ['Can you send me those slides?', 'Sending them now.'],
  ['This meeting could have been an email.', 'They all could.'],
  ['Printer’s jammed again.', 'Of course it is.'],
  ['How’s the new intern doing?', 'Already faster than me.'],
];
const BY_ROOM: Record<string, Pair[]> = {
  cafe: [['What did you order?', 'The usual. Iced latte.'], ['I needed this coffee.', 'Same. Long night.'], ['Is that seat taken?', 'All yours.']],
  dining: [['Is this any good?', 'Try it. It’s the best thing here.'], ['I’m going back for seconds.', 'Save me a seat.'], ['Lunch at this time is the move.', 'You call this avoiding the rush?']],
  bar: [['Next round’s on me!', 'I’ll hold you to that.'], ['I love this song!', 'Come on, let’s dance.'], ['What a game last night.', 'I still can’t believe that finish.']],
  ballroom: [['Glad you made it.', 'Wouldn’t miss it.'], ['Do you know anyone else here?', 'Just you so far.']],
  gym: [['Nice shot!', 'That was mostly luck.'], ['First to eleven?', 'You’re on.'], ['Pass it next time.', 'I was open too!']],
  fitness: [['One more set?', 'One more. Then I’m done.'], ['My legs are going to hurt tomorrow.', 'That’s how you know it worked.']],
  gallery: [['What do you think this one means?', 'No idea, but I like it.'], ['Look at the detail up close.', 'Oh wow, I missed that.']],
  game_room: [['Best two out of three?', 'Loser buys snacks.'], ['No way you made that.', 'Pure skill.']],
  shop: [['Do you think this comes in blue?', 'Ask someone up front.'], ['We came in for one thing.', 'And yet here we are.']],
  classroom: [['Wait, is the quiz today?', '…What quiz?'], ['Can I borrow your notes?', 'Sure, as long as you share yours.']],
  open_office: OFFICE, office: OFFICE, meeting: OFFICE,
  lab: [['Can you check my measurements?', 'Let me take a look.']],
  studio: [['I like where that’s going.', 'It still needs something.']],
  laundry: [['Is this machine done?', 'Just finished. Go ahead.']],
};
BY_ROOM.restaurant = BY_ROOM.dining; BY_ROOM.lecture = BY_ROOM.classroom;

const WORK: Record<string, Pair[]> = {
  police: [['How was the night shift?', 'Quiet, for once.'], ['Did you finish that report?', 'Almost. One more page.'], ['Briefing’s in five.', 'I’ll grab a coffee first.']],
  medical: [['Is the next patient checked in?', 'Just arrived.'], ['Can you cover for me at noon?', 'Sure, go ahead.'], ['Busy morning.', 'It usually eases off after lunch.']],
  office: OFFICE, research: [...BY_ROOM.lab, ['Did the samples come in?', 'This morning. They’re in the fridge.']],
  works: [['Is that order in yet?', 'Due this afternoon.']],
};

export function exchange(rnd: () => number, room: string, campus: boolean, setting = ''): Pair {
  const work = WORK[setting];
  if (work && (!BY_ROOM[room] || /classroom|lecture|office|meeting|lab/.test(room))) return work[Math.floor(rnd() * work.length) % work.length];
  const own = BY_ROOM[room], base = campus ? CAMPUS : TOWN, list = own && rnd() < 0.6 ? own : base;
  return list[Math.floor(rnd() * list.length) % list.length];
}

const HELLO = ['Hey!', 'Oh, hi.', 'How’s it going?', 'Hi there.'];
const HELLO_IN: Record<string, string[]> = {
  library: ['Shh, people are studying.', 'Hi. The stacks are over there.'],
  shop: ['Lots to look at in here.', 'Just browsing?'],
  gym: ['Want in on the next game?', 'Good to get moving.'],
  fitness: ['Can’t stop, mid-workout!', 'Getting my reps in.'],
  gallery: ['Take your time with these.', 'Some lovely pieces in here.'],
  cafe: ['Great spot for a break.'], dining: ['Come back hungry.'], bar: ['What a crowd!'],
  classroom: ['Find a seat anywhere.'], lecture: ['Plenty of seats up front.'],
};
const HELLO_AT: Record<string, string[]> = {
  police: ['Can I help you?', 'The front desk can help you.'], medical: ['Hi. Are you checked in?', 'Can I help you find your way?'],
  office: ['Hello.', 'Can I help you?'], research: ['Hello.', 'Mind the equipment.'], works: ['Hello.', 'Watch your step in here.'],
};
export function greetings(room: string, staff: boolean, setting = ''): string[] {
  if (staff && HELLO_AT[setting] && !/cafe|dining|restaurant|shop|bar/.test(room)) return HELLO_AT[setting];
  if (staff && /office/.test(room)) return HELLO_AT.office;
  if (staff && /classroom|lecture|meeting/.test(room)) return ['Grab a seat wherever you like.', 'Happy to answer questions after class.'];
  if (staff) return ['Welcome in!', 'Let me know if you need anything.', 'Can I help you find something?'];
  return [...(HELLO_IN[room] ?? []), ...HELLO];
}
