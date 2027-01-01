import type { Answer, ART, Book, Lines, Pitch } from '../types.ts';

const DARIUS = 'play.darius', IMANI = 'play.imani', MARISOL = 'play.marisol', RORY = 'play.rory', TESS = 'play.tess';
const REYES = 'play.reyes', DEJA = 'play.deja', THEO = 'play.theo', BRANDT = 'play.brandt';
const RUBEN = 'play.ruben', GUS = 'play.gus';
const TEO = 'jobs.teo';
const CREW = 'play.crew';

function r(say: string, ...back: string[]): Answer {
  const react = back[0]?.startsWith('~') ? back.shift()!.slice(1) : undefined;
  return { say, ...(back.length ? { back } : {}), ...(react ? { react } : {}) };
}

interface Draft {
  art?: (typeof ART)[number];
  open: Lines; yes: Answer[]; later: Answer; no: Answer; ask?: Answer;
  won: Lines[]; lost: Lines[]; nudge?: Lines;
}

const from = (who: string, ...list: Draft[]): Pitch[] => list.map((d) => pitch(who, d));
const group = (who: string, ...list: Draft[]): Pitch[] => list.map((d) => ({ ...pitch(CREW, d), by: who }));
const pitch = (who: string, d: Draft): Pitch => ({
  from: who, open: d.open, ...(d.art ? { art: d.art } : {}),
  accept: d.yes, later: d.later, decline: d.no, ...(d.ask ? { ask: d.ask } : {}),
  won: d.won, lost: d.lost, ...(d.nudge ? { nudge: d.nudge } : {}),
});

const hoops: Pitch[] = [
  ...from(DARIUS, {
    open: ['got the court at washington park', 'five racks, sixty seconds. eight points and i pay you'],
    yes: [r('On my way. Warm up the rim for me', 'rim’s been begging for you'), r('I’m in. I need that {pay}', '~👍', 'everybody needs that {pay}')],
    later: r('Can’t right now, hit me later', 'bet. i’ll be here or at mia za’s'),
    no: r('I’m gonna pass on this one', 'all good. more shots for me'),
    ask: r('Where does the prize money come from?', 'my uncle bet me nobody on campus can shoot', 'i’m trying to prove him wrong with his own money'),
    won: [['clean. my uncle’s gonna hate this'], ['you got a real jumper {man=girl|man@me}', 'don’t tell the guys at the arc i said that']],
    lost: [['that rim’s been mean all week'], ['walk it off. i missed eleven in a row once and i still talk about it']],
  }, {
    open: ['painted one ball on every rack gold', 'those count double btw', 'come shoot before the paint dries'],
    yes: [r('I’m coming for the gold ones', 'bring your shooting hand')],
    later: r('Give me a bit, I’m in the middle of something', 'paint’s dry now but the offer stands'),
    no: r('Not my thing today, sorry', 'respect. i’ll guard the gold ones myself'),
    ask: r('Is the paint actually wet?', 'it’s tacky', 'call it extra grip'),
    won: [['you were hunting those gold balls like they owed you rent']],
    lost: [['next time slow down on the gold one. it’s worth two bricks otherwise']],
  }, {
    art: 'trophy',
    open: ['found a trophy at a garage sale. it’s the shootout prize now', 'somebody scratched “spelling bee 1994” on the bottom', 'you want it or not'],
    yes: [r('I want the spelling trophy. On my way', '~😂', 's-w-i-s-h')],
    later: r('Hold it for me, I’ll come later', 'holding. it’s heavier than it looks'),
    no: r('I’ll let someone else have the trophy', 'their gain. it’s shiny from one side'),
    ask: r('Do I get to keep it?', 'you get to hold it and take the cash', 'the trophy lives with me'),
    won: [['1994 regional spelling champ. how’s it feel']],
    lost: [['the spelling champ remains unclaimed']],
  }),
  ...group(DARIUS, {
    open: ['shootout’s open at washington park if you’ve got a minute', 'literally one minute. i timed it'],
    yes: [r('I’ll take that minute. Heading over', 'finally somebody in this chat with plans')],
    later: r('Maybe in a while, save me a rack', 'rack three is yours'),
    no: r('Count me out this time', 'this chat is a museum'),
    ask: r('What counts as a good score?', '8 gets you paid. 19 and i start asking where you went to high school'),
    won: [['y’all missed a show at the park']],
    lost: [['nobody saw anything. except me. and a guy with a stroller']],
  }),
];

const disc: Pitch[] = [
  ...from(IMANI, {
    open: ['Hi!! Are you free and do you have legs', 'I’m on the South Quad with a stack of discs and nobody to throw to'],
    yes: [r('I have legs. On my way', '~❤️', 'Amazing. Stretch on the walk over'), r('Sure, throw things at me', 'That’s the spirit I look for in a teammate')],
    later: r('Can I come by a little later?', 'Yes! I’ll be practicing my backhand at a tree'),
    no: r('I’m sitting this one out', 'Okay :( The tree and I will manage'),
    ask: r('How far are we talking?', 'Ten throws. The first one’s a gift. The last one is a lifestyle'),
    won: [['You have HANDS', 'I’m telling my captain about you'], ['That was so fun. My shoulder is filing a complaint but it was worth it']],
    lost: [['Those were tough throws. I take 30% of the blame'], ['Start running when you see where it’s going! We’ll get it next time']],
  }, {
    art: 'quad',
    open: ['Quick favor. My ultimate team thinks I can’t throw deep', 'If you catch my deep ones in public it becomes a fact'],
    yes: [r('I’ll be your witness. Heading over', 'You’re a good person and a credible witness')],
    later: r('Later? My hamstrings are in a meeting', 'Tell them I said hi. I’ll be out here'),
    no: r('Sorry, I can’t help with the propaganda', 'It’s not propaganda if it happened!!', 'But okay'),
    ask: r('Do I get anything for looking cool?', 'Jump for it and you get an extra point. String a few catches together for more'),
    won: [['Three people saw that. By Friday it’ll be thirty']],
    lost: [['We are calling that a scrimmage and scrimmages don’t go in the record']],
  }, {
    open: ['I keep a list of everyone who’s ever caught one of my deep passes', 'There’s room at the bottom'],
    yes: [r('Put me on the list. Coming now', '~‼️', 'I already picked a gel pen for you')],
    later: r('Keep my spot, I’ll come later', 'It’s in my pocket. It can wait forever'),
    no: r('Please leave me off the list', 'Crossing out the blank. Emotionally this is hard for me'),
    ask: r('How many people are on it?', 'Forty one. Two of them are my dad'),
    won: [['Number 42 looks incredible']],
    lost: [['I wrote you in pencil. Pencil is very forgiving']],
  }),
  ...group(IMANI, {
    open: ['Does anyone in here want to run down some long throws on the South Quad', 'Asking for the whole group but looking at one person'],
    yes: [r('I felt that. I’m on my way', 'Knew it')],
    later: r('Not now. I’ll catch the next round', 'Next round! Pun noticed and appreciated'),
    no: r('I don’t run for plastic. Pass', '~👎', 'It’s 175 grams of engineering'),
    ask: r('Is this a frisbee thing?', 'We say disc', 'But yes'),
    won: [['See everyone, this is what participation looks like']],
    lost: [['Good hustle today. The wind on that quad has a personal vendetta']],
  }),
];

const kicks: Pitch[] = from(REYES, {
  art: 'stadium',
  open: ['This is Coach Reyes. I have five footballs and a set of uprights by the stadium.', 'Need a leg. Is yours available.'],
  yes: [r('Yes Coach, on my way', 'Outstanding. Period.'), r('I’ll kick. Can’t promise where it goes', 'Nobody can. That’s why they call it kicking.')],
  later: r('Can I come by later, Coach?', 'Affirmative. The uprights aren’t going anywhere. I bolted them.'),
  no: r('I’m going to pass, Coach', 'Disappointing but I respect a clear answer.'),
  ask: r('Are you a real coach?', 'I coached kickers for nineteen years.', 'Now I do it for whoever walks by. The whistle still works.'),
  won: [['Good leg. Remind me to tell my brother in law about you. He doubts everything.'], ['That’s how it’s done. {pay} well earned.']],
  lost: [['Head down. Plant foot. We’ve all been there. I was there in 1987.'], ['Shake it off. The posts will be here tomorrow and so will I.']],
}, {
  open: ['Wind check. The flags are flapping sideways and my comb over is gone.', 'Perfect day for field goals.'],
  yes: [r('On my way, Coach', 'Aim into the wind. Write that on your hand.')],
  later: r('Not yet. Let me finish something first', 'Take your time. Illinois has plenty more wind.'),
  no: r('No thanks, I’ll stay out of the wind', 'Understood. Soft, but understood.'),
  ask: r('How does scoring work?', 'Five kicks, each one farther back. The long one is worth four points by itself.', 'Get four total and you’re paid.'),
  won: [['You read that wind like a farmer.']],
  lost: [['The wind won. It usually does. Come back angry.']],
}, {
  open: ['Sent from my phone', 'I need someone to kick. My grandson says nobody kicks anymore. Prove Brayden wrong.'],
  yes: [r('I’ll do it for Brayden. Coming', '~👍', 'His name is Tyler. Autocorrect.')],
  later: r('Rain check, Coach?', 'Granted. Not literally I hope.'),
  no: r('Sorry Coach, I’m out', 'Fine. Tyler wins another one.'),
  ask: r('How long do I get per kick?', 'Fifteen seconds. In my day we got nine and a lecture.'),
  won: [['Called Tyler. He hung up. That means you won.']],
  lost: [['I won’t be telling Tyler about this one.']],
}, {
  open: ['A man from the athletics office asked if I have a permit for these goalposts.', 'Come kick before he gets back with a supervisor.'],
  yes: [r('Coming. Stall him', 'I’m telling him about the 1983 season. We have time.')],
  later: r('Busy right now. Can I kick later?', 'I’ll allow it.'),
  no: r('I want no part of a permit situation', 'Sensible. The permit man would like you.'),
  ask: r('Do you have a permit?', 'I have a clipboard. It’s never failed me.'),
  won: [['Beautiful. Even the permit man clapped.']],
  lost: [['We’ll burn the tape. There is no tape.']],
});

const volley: Pitch[] = [
  ...from(MARISOL, {
    open: ['one on one. sand court by presby', 'first to 5. i’ve been stretching for an hour out of spite'],
    yes: [r('You’re on. Walking over now', 'walk faster'), r('I’m in. Go easy on me', 'no ❤️')],
    later: r('Can we play later?', 'later works. i’ll just be better by then'),
    no: r('I’m not playing you today', 'that’s a forfeit in my heart'),
    ask: r('Why spite?', 'someone said sand volleyball in champaign is pointless', 'it’s a whole beach. it’s just missing the ocean and the joy'),
    won: [['ok that was real. i want a rematch and a lawyer'], ['i had sand in my eye. both eyes. congrats i guess']],
    lost: [['good game!! you’re buying cocomero. those are the rules i just made'], ['5 points looks easy when i do it huh']],
  }, {
    open: ['my mom asked if i’ve made any friends this semester', 'i said i have opponents. come be one'],
    yes: [r('Happy to be your opponent. On my way', '~❤️', 'she’s gonna be so confused')],
    later: r('In a bit? I’m eating', 'chew fast'),
    no: r('Hard pass. Go make a real friend', 'wow. ok mom'),
    ask: r('Any tips before I embarrass myself?', 'wait till the rings meet, then swing', 'and hit it where i’m not. which is advice against me. forget it'),
    won: [['told my mom i lost. she said “good for them”']],
    lost: [['my mom says thank you for your service']],
  }, {
    open: ['found a ball. found a court. found your number', 'volleyball?'],
    yes: [r('Yeah I’m down, see you there', 'don’t be late i get bored and start serving at freshmen')],
    later: r('Not yet, text me again later', 'i will. repeatedly'),
    no: r('No volleyball for me', 'tragic. for you'),
    ask: r('Where did you find the ball?', 'it’s mine now and that’s what matters'),
    won: [['i’m appealing to the ref', 'i’m the ref. appeal denied. you won']],
    lost: [['come back when you’ve done some lunges']],
  }),
  ...group(MARISOL, {
    open: ['nobody in this chat can take 5 points off me at the sand court'],
    yes: [r('I can. On my way', '~‼️', 'SCREENSHOTTED')],
    later: r('I’ll humble you later', 'putting it in my calendar'),
    no: r('Probably true. I’m out', 'finally some honesty in here'),
    ask: r('What’s the winner get?', '{pay} and the right to be annoying in this chat'),
    won: [['everyone leave the chat. this never happened']],
    lost: [['as i was saying']],
  }),
];

const drums: Pitch[] = from(DEJA, {
  art: 'band',
  open: ['Rookie.', 'I have an open spot in the drumline and a pair of sticks with your name on them.', 'Outside the Harding Band Building. Move.'],
  yes: [r('On my way, Captain', 'Double time.'), r('I’m in. Is my name really on them?', 'It’s on a piece of masking tape. Move.')],
  later: r('Can’t make it yet. Next run-through?', 'Next one. I’m counting.'),
  no: r('I’ll pass. My rhythm is a liability', 'Everyone’s is. Dismissed.'),
  ask: r('What am I playing?', 'Snare on the left, bass on the right. I call it, you echo it.', 'Don’t rush. Don’t drag. Don’t look at the tubas.'),
  won: [['Acceptable. From me that is a parade.'], ['I nodded along. I never nod along. Good work.']],
  lost: [['You dropped the beat in front of Harding. People have transferred for less.'], ['Shake it out. Count to four. Come back.']],
}, {
  open: ['One of my snares quit to join a cappella.', 'They make drum noises with their MOUTHS.', 'Sit in for a run?'],
  yes: [r('I’ll fill in. Heading over', 'That’s commitment. Learn it, everyone.')],
  later: r('Give me a few, Captain', 'Five minutes. Then I’m giving the solo to a metronome.'),
  no: r('No thanks. I kind of like a cappella', '~👎', 'Get out of my sight. Two in one day.'),
  ask: r('Does it pay?', '{pay} from the uniform fund. We don’t have uniforms.'),
  won: [['You’re hired. Unofficially. There’s no paperwork because there’s no budget.']],
  lost: [['The metronome is disappointed. It only has one emotion and you found it.']],
}, {
  open: ['Wrote a new cadence on the back of a Jimmy John’s receipt.', 'Need someone brave enough to play it.'],
  yes: [r('I’m brave enough. On my way', 'Brave is all I ask. Accurate would be a bonus.')],
  later: r('Hold that receipt, I’ll come later', 'It’s in my sock. It’s safe.'),
  no: r('I’m gonna sit this one out', 'The receipt and I will remember.'),
  ask: r('What’s it called?', '“Turkey Tom Fury.” Working title.'),
  won: [['Turkey Tom Fury lives.']],
  lost: [['Back to the receipt.']],

});

const fair: Pitch[] = from(THEO, {
  art: 'flyer',
  open: ['Hello! This is Theo, president of several clubs.', 'Are you available to recruit on the Main Quad? I can’t be at four tables at once. I have tried.'],
  yes: [r('Sure, I’ll work a table', '~❤️', 'Wonderful!! I’ll have a lanyard ready.'), r('I’m in. {pay} helps', 'I moved it out of the snack line myself.')],
  later: r('Maybe later, I’m swamped', 'Completely understand. The Quad is eternal.'),
  no: r('I’ll pass, Theo. Not my thing', 'That’s alright. May I put you down as “interested”?', 'I won’t. Sorry.'),
  ask: r('Which club is it this time?', 'Whichever one needs you most when you arrive.', 'Could be acorns. Could be pancakes.'),
  won: [['We have a quorum!! I’ve never seen a quorum.'], ['People signed up AND gave real emails. I’m shaking.']],
  lost: [['It’s okay. My mom signed up twice.'], ['Low turnout builds character. I have so much character.']],
}, {
  open: ['Emergency (mild).', 'I’ve been rehearsing my club pitch to a tree and the tree hasn’t signed up.'],
  yes: [r('On my way. Leave the tree alone', 'Thank you. The tree was a tough crowd.')],
  later: r('Not now. Can you hold the booth a while?', 'I’ll stand near it and look approachable.'),
  no: r('I’m staying out of booth politics', 'Wise. It’s darker than you’d think.'),
  ask: r('What’s your pitch?', '“Do you like things? We have things.” It needs a second person.'),
  won: [['People signed up! I’m going back to tell the tree.']],
  lost: [['The tree remains my most loyal audience.']],
}, {
  open: ['Per my last text (there was no last text), the club fair needs you.'],
  yes: [r('Reporting for booth duty', 'I’ll alert the other members. Both of them.')],
  later: r('Can’t now. Circling back later', 'I love a circle back.'),
  no: r('No thanks. Take me off this list', 'You’re off the recruiting list.', 'You’re still on the newsletter, if that’s okay. It’s quarterly.'),
  ask: r('How hard can handing out flyers be?', 'Read the crowd, keep a streak going, and ring the bell for anyone in headphones.', 'It is shockingly hard.'),
  won: [['I’m framing the sign-up sheet. The frame costs more than our budget.']],
  lost: [['I reviewed the footage in my head and I think we were very polite.']],
}, {
  open: ['I considered promising pizza.', 'There is no pizza. But there is {pay}, which can become pizza.'],
  yes: [r('Fine. I’ll recruit for future pizza', 'That’s the most honest contract this club has ever signed.')],
  later: r('Later. Keep the hypothetical pizza warm', 'Keeping it hypothetically warm.'),
  no: r('No. I only work for actual pizza', 'A principled stance.'),
  won: [['You’re a natural. Have you considered joining? Or four?']],
  lost: [['Every signature is a journey. Ours was short.']],
});

const boxing: Pitch[] = from(BRANDT, {
  open: ['Boxing club. Grass by Huff Hall.', 'You coming or are you thinking about coming?'],
  yes: [r('Coming, Coach', 'Wrap your hands on the way.'), r('I’m in. Who am I fighting?', 'Whoever’s in front of you. That’s how boxing works.')],
  later: r('Later, Coach. Need to eat first', 'Eat light.'),
  no: r('I’ll pass on getting punched', 'Most people do. That’s why they’re slow.'),
  ask: r('Any advice?', 'Stop swinging first. Let them miss, then make them pay for it.'),
  won: [['Good hands. Come back before you get proud.'], ['You kept your guard up. I’m choosing to take credit.']],
  lost: [['You dropped your right hand. I saw it. My mother saw it.'], ['Ice. Water. Then back here.']],
}, {
  open: ['Got gloves, got grass, got somebody who wants to hit you.', 'Interested?'],
  yes: [r('Weirdly, yes. On my way', 'That’s the only kind of yes I get.')],
  later: r('Not right now. Keep them angry for me', 'They’ll keep.'),
  no: r('No thanks. I like my face', 'It’s fine. Your call.'),
  ask: r('Is this safe?', 'Gloves on, and I stop it early. Safer than crossing Green Street.'),
  won: [['{pay}. Don’t spend it on something stupid. Spend it on headgear.']],
  lost: [['Losing is just expensive learning.']],
}, {
  open: ['Malik’s been telling people the belt is permanent.', 'Come make some noise at the club.'],
  yes: [r('I’ll come make noise', 'Make it with your jab.')],
  later: r('Give me a little while', 'Don’t take all week.'),
  no: r('Malik can keep talking. I’m out', '{He@world.malik} will.'),
  ask: r('Who’s Malik?', 'Club champ. Three years. Guards high and lies with {his@world.malik} shoulders.'),
  won: [['People are asking your name. I told them to mind their business.']],
  lost: [['Watch the feet next time. Hands lie.']],

});

const calls: Pitch[] = from(RORY, {
  art: 'skate',
  open: ['Welcome to Skateboarding 101. I’m your professor, in the sense that nobody stopped me.', 'Class is at Graziano Plaza.'],
  yes: [r('On my way, professor', 'Office hours have begun.'), r('I’m enrolled. Heading to class', 'The department provides a board. The department is me.')],
  later: r('Can I take the later section?', 'The later section meets whenever you show up.'),
  no: r('I’m dropping this class', 'Withdrawal noted. There is a W on your transcript forever.'),
  ask: r('What’s on the syllabus?', 'I yell a trick. You land it. Ninety seconds. Four clean ones is passing.'),
  won: [['Passing grade! I’d curve it but you are the curve.'], ['Extra credit awarded. It has no value off this plaza.']],
  lost: [['See me after class. Class is ongoing.'], ['Incomplete. Retakes are free and encouraged.']],
}, {
  open: ['A passerby just asked if I was a statue.', 'Come do tricks so I look like faculty again.'],
  yes: [r('Coming to unfreeze the statue', '~😂', 'My knees thank you.')],
  later: r('Hold the pose, I’ll be there later', 'I’ve committed now.'),
  no: r('You’d make a good statue. I’m out', 'I’ll start charging for photos.'),
  ask: r('Why were you standing so still?', 'I was demonstrating a manual. In my mind.'),
  won: [['Class was a triumph. Nobody will mistake me for a statue now.']],
  lost: [['We’ll tell anyone who asks that it was modern dance.']],
}, {
  open: ['Pop quiz today.', 'I know I just told you. That’s what makes it pop.'],
  yes: [r('Didn’t study but I’m coming', 'The finest tradition of this university.')],
  later: r('Not yet, I need an extension', 'Granted, out of an abundance of nothing else to do.'),
  no: r('Skipping the quiz', 'Bold. I skipped one in 2019 and now I teach skateboarding.'),
  ask: r('Is it graded?', 'Everything is graded. Mostly by pigeons.'),
  won: [['Aced it. The pigeons are demanding a recount and I said no.']],
  lost: [['We’ll drop your lowest score. It was that one.']],
});

const jam: Pitch[] = [
  ...from(TESS, {
    art: 'skate',
    open: ['JAM IS UP', 'dragged every ledge i own over by townsend hall. 90 seconds, biggest score wins'],
    yes: [r('On my way. Don’t start without me', 'would never. might a little'), r('I’m there. Is the board included?', 'board, vibes, mild heckling, all included')],
    later: r('Give me a bit, I’ll pull up later', 'no rush. these ledges took an hour to haul'),
    no: r('Gonna skip this jam', 'noooo. ok. understandable. boooo'),
    ask: r('How do I score big?', 'chain stuff. flip, grind, manual, keep it rolling', 'doing the same kickflip nine times bores the judges. i’m the judges'),
    won: [['that run is going in my camera roll next to my cat'], ['who ARE you. come back and do it worse so i feel ok']],
    lost: [['warmup round!! doesn’t count. i deleted it'], ['the ground was being weird today']],
  }, {
    open: ['i told everyone about the pop-up jam and spelled it “jamm” in the invite', 'need a turnout so it looks intentional'],
    yes: [r('I’ll be the turnout. On my way', '~❤️', 'the jamm thanks you')],
    later: r('Save me a slot for later', 'slot saved. it’s the whole slot'),
    no: r('Can’t support that spelling. Pass', 'coward'),
    ask: r('Is there a prize?', '{pay} and a sticker of a possum in a helmet'),
    won: [['two m’s was correct all along']],
    lost: [['we go again when the jamm calls']],
  }),
  ...group(TESS, {
    open: ['skate jam by townsend!! someone come make rory look bad'],
    yes: [r('I volunteer. Heading over', 'HERO')],
    later: r('Later maybe. Keep it going', 'keeping it going out of pure stubbornness'),
    no: r('I’m staying out of this one', 'neutrality is how rory wins'),
    ask: r('What did Rory do?', 'called my manual “a rolling bibliography”'),
    won: [['screenshotting this for rory’s syllabus']],
    lost: [['deleting the footage. rory never finds out']],
  }),
];

const skate: Pitch[] = from(RORY, {
  open: ['Got a spot, a spare board and ninety seconds of your life to improve.'],
  yes: [r('I’m in. Where are we skating?', 'Follow the sound of wheels.')],
  later: r('Later. My knees need warning', 'Knees are a prerequisite. Take your time.'),
  no: r('No skating for me today', 'The pavement will wait. It has nowhere to be.'),
  ask: r('What’s the format?', 'Ninety seconds on the clock. Land enough and the department pays out.'),
  won: [['Scholarly work on four wheels.']],
  lost: [['An early draft. Revise and resubmit.']],
}, {
  open: ['The concrete is perfect today and I refuse to waste it alone.'],
  yes: [r('Coming. Wax something for me', 'Already waxy.')],
  later: r('Catch you on the next one', 'Next one it is.'),
  no: r('No thanks. Both feet stay on the ground', 'A classic, if unambitious, stance.'),
  won: [['That belongs in a textbook. Chapter one.']],
  lost: [['Gravity: still peer reviewed.']],
}, {
  art: 'skate',
  open: ['Enrollment is open for exactly one skater.'],
  yes: [r('Enrolling now', 'Tuition is waived. Dignity is not guaranteed.')],
  later: r('Put me on the waitlist for now', 'You’re first. You’re also the only one.'),
  no: r('No thanks, professor', 'I’ll hold a moment of silence at half speed.'),
  ask: r('Do I get paid?', '{pay} if you pass. The financial aid office fears me.'),
  won: [['Graduated with honors.']],
  lost: [['Academic probation, the fun kind.']],
});

const gym: Pitch[] = from(RUBEN, {
  open: ['WAIT are you in the gym right now??', 'Hot spots shootaround. One minute. I need a rival and you’re my rival now'],
  yes: [r('I’m your rival now. Let’s go', '~‼️', 'LET’S GOOO'), r('I’m in for one round. Then I stretch for a week', 'Stretching is just winning slowly!')],
  later: r('Later. Let me warm up first', 'Warm up! Dynamic stretches only!'),
  no: r('Not today, Ruben. I’m off the clock', 'Rest days are sacred. Hydrate anyway!'),
  ask: r('How does it work?', 'Shoot from the lit spots. Two up close, three from deep.', 'Hit three straight and you catch fire. Bonus points AND bonus time!'),
  won: [['HUGE. That’s going on the whiteboard!'], ['Look at that shooting! I’m so happy and so threatened!']],
  lost: [['Great cardio! Same thing but with buckets next time.'], ['My legs failed me once too. It was a whole year.']],
}, {
  open: ['Leg day got cancelled because I looked at the squat rack and felt fear', 'Shooting contest instead?'],
  yes: [r('Shooting contest it is', 'The squat rack can’t hurt us here!')],
  later: r('In a bit. Let me finish this set', 'Finish strong! I’ll be bouncing!'),
  no: r('Go do your leg day. I’m out', 'You’re right. I hate that you’re right.'),
  ask: r('What’s a good score?', '20 gets you through. 55 and people start whispering.'),
  won: [['People are whispering!! I started it but they’re keeping it going!']],
  lost: [['Call it active recovery!']],
}, {
  open: ['I did 400 calf raises waiting for someone to play', 'Please. I can’t feel my calves and I’m seeing spots. The spots are the game'],
  yes: [r('Putting you out of your misery. Let’s play', 'My calves thank you!')],
  later: r('Give me a few more minutes', 'I’ll switch to the other calf. There is no other calf. I did both!'),
  no: r('Not playing today', 'More calf raises for Ruben!'),
  won: [['That’s a personal best for somebody and I’m proud regardless!']],
  lost: [['Shake out the arms! Joy is the real score! The real score was low!']],
});

const darts: Pitch[] = from(TEO, {
  open: ['psst. the regular by the dartboard thinks nobody here can touch them', 'humble them?'],
  yes: [r('I’ll humble them', 'go. last round they always call the bull'), r('I’m in. Hold my fries', 'no promises on the fries')],
  later: r('Later, after I get food', 'fries first. i understand'),
  no: r('Pass. I’ll keep my dignity', 'cowardly and well preserved'),
  ask: r('How good are they?', 'good enough to own their own darts. in a little case'),
  won: [['THE CASE. they closed the little case so sadly'], ['this is going on the page. pinned']],
  lost: [['in ur defense the board moved. it didn’t. i’m being nice']],
}, {
  open: ['five rounds of darts. they call a number, u hit it for bonus', 'i already posted that ur a prodigy'],
  yes: [r('Stop telling people that. I’m playing', '~😂', 'too late prodigy')],
  later: r('Not yet. Give the prodigy a minute', 'the prodigy prepares'),
  no: r('No. The prodigy has retired', 'shortest career in campustown history'),
  ask: r('Why are you like this?', 'somebody has to run pr for this town'),
  won: [['i’m a talent scout now']],
  lost: [['deleted the post. told everyone it was a hack']],

});

const pip: Pitch[] = from(GUS, {
  open: ['Young Pip is at our table in the Pine Lounge begging for an opponent.', 'Would you oblige? I need the rest.'],
  yes: [r('I’ll play Pip', 'Splendid. First to take four pieces.')],
  later: r('Not yet, Gus. Shortly', 'We are retired and unemployed respectively. Take your time.'),
  no: r('Not today, Gus', 'Pip will be crushed for nearly a minute.'),
  ask: r('Is Pip any good?', 'Pip learned on Tuesday and has been insufferable since Wednesday.'),
  won: [['Well played. Pip has asked for a written explanation.']],
  lost: [['Pip is telling strangers. I’m sorry.']],
}, {
  open: ['Checkers? Pip promises not to say “yoink” this time.'],
  yes: [r('Deal. Sitting down now', 'I made no such promise on Pip’s behalf, for the record.')],
  later: r('Later, I promise', 'Promises are the currency of this lounge.'),
  no: r('I’ll have to say no, Gus', 'Another time, then.'),
  ask: r('Does Pip ever stop saying yoink?', 'Not once since Tuesday.'),
  won: [['A dignified win. Pip is already asking for another.']],
  lost: [['Pip will speak of this for weeks. I will hear all of it.']],
});

const mari: Pitch[] = from(GUS, {
  open: ['Our club regular, Marisol, has a free board in the Pine Lounge.', '{She@world.marisol} plays properly. I expect the same of you.'],
  yes: [r('I’ll take {her@world.marisol} on', 'Good. Jumps are compulsory here. We are not anarchists.')],
  later: r('Not yet. Tell {her@world.marisol} I’ll be by soon', '{She@world.marisol} has a reading for class and no intention of doing it.'),
  no: r('I’ll pass on this game', 'As you like.'),
  ask: r('How does {she@world.marisol} play?', 'Patiently. {She@world.marisol} waits for you to get clever and then punishes it.'),
  won: [['A sound win. {She@world.marisol}’ll study it for a week.']],
  lost: [['{She@world.marisol} thanks you kindly. {She@world.marisol} always does. It’s chilling.']],
}, {
  open: ['Marisol says nobody rushes {her+@world.marisol} back row.', 'I am merely passing this along.'],
  yes: [r('I’m rushing it. Be right there', 'Heavens. Well, go on.')],
  later: r('I’ll rush it later', 'The back row will keep.'),
  no: r('I’ll pass. {Her+@world.marisol} back row is safe', 'Prudent.'),
  ask: r('How long is a game?', 'Ninety seconds on your clock, a little added each move. Brisk, like a good waltz.'),
  won: [['The back row has fallen. {She@world.marisol}’s taking notes on a napkin.']],
  lost: [['The back row stands, smug as ever.']],

});

const gus: Pitch[] = from(GUS, {
  art: 'union',
  open: ['This is Gus, champion of the Pine Lounge checkers table.', 'I find myself without a worthy opponent. Come and be an unworthy one. We’ll build from there.'],
  yes: [r('I’m coming for the title, Gus', 'They all are. Sit.'), r('I’ll play. Prepare to lose politely', '~😂', 'I have prepared for forty years.')],
  later: r('Not yet. Let me work up the nerve', 'Nerve is useful. Openings are better.'),
  no: r('No thanks. I know better than to play you', 'Wisdom is its own crown.'),
  ask: r('How long have you been champion?', 'Since before the Union had that frozen yogurt.', 'I have outlasted four frozen yogurts.'),
  won: [['Remarkable. I shall need to lie down on a davenport.'], ['The club is yours in spirit. The trophy stays on my mantel.']],
  lost: [['Come back when you’ve studied. Or sooner. I get bored.'], ['A valiant effort, briefly.']],
}, {
  open: ['The board is set by the fireplace and my tea has gone cold.', 'A game?'],
  yes: [r('Pull out a chair, I’m coming', 'The chair is out. It was always out.')],
  later: r('Warm the tea up, I’ll be a minute', 'It will be cold again by then. Such is tea.'),
  no: r('Not this time, champ', 'The tea and I shall reflect.'),
  ask: r('Any advice before we start?', 'Never trade even with an old {man=woman|man@} who looks pleased.'),
  won: [['I demand a rematch and a fresh cup.']],
  lost: [['You played into my hands. Comfortable hands, I hope.']],
}, {
  open: ['I was told texting in capitals is shouting.', 'CHECKERS?', 'My apologies.'],
  yes: [r('CHECKERS. On my way', 'Now you’re shouting. Come along.')],
  later: r('Not now, Gus. Soon', 'I have been retired eleven years. Soon is nothing.'),
  no: r('No shouting matches for me. Pass', 'Quite right.'),
  won: [['I am shouting internally.']],
  lost: [['Better luck in your next campaign.']],
});

const checkers: Pitch[] = from(GUS, {
  open: ['There is an open seat at the checkers table. Will you fill it?'],
  yes: [r('I’ll fill it', 'Capital.')],
  later: r('Not yet. Save it for me', 'It is saved, in the honorary sense.'),
  no: r('No game for me. I’ll keep standing', 'Standing is also a pastime.'),
  ask: r('House rules?', 'Take four to win. Jumps are forced. Kings may go backward. I find that relatable.'),
  won: [['Handsomely done.']],
  lost: [['The table remembers. So should you.']],
}, {
  open: ['Have you a moment for a civilized contest?'],
  yes: [r('I have a moment. Deal me in', 'One does not deal checkers. Come anyway.')],
  later: r('Not a moment to spare yet', 'Spend them wisely.'),
  no: r('I’m feeling uncivilized. Pass', 'Then the food court is that way.'),
  won: [['Civilization prevails.']],
  lost: [['Civilization weeps, softly.']],
});

const settle: Pitch = pitch(TEO, {
  art: 'couch',
  open: ['u officially have places to live in this town and u haven’t even sat on the couch', 'go home. eat something. be a person w a lamp'],
  yes: [r('Going home to be a person with a lamp', '~❤️', 'growth'), r('Fine, I’ll go unpack one box', 'one box is legally moved in')],
  later: r('I’ll head home in a bit', 'the couch believes in u'),
  no: r('No. I’m not ready for that kind of commitment', 'to ur own bed?? ok'),
  ask: r('What’s there to do at home?', 'free snacks, a shower, ur own music, a bed that skips the boring part of the day', 'also studying at the desk gets u paid more after. capitalism'),
  won: [['WELCOME HOME. posted a housewarming announcement. nobody’s invited']],
  lost: [['home will be there when ur ready. that’s its whole deal']],
  nudge: ['ur bed asked about u'],
});

const chat: Record<string, Answer[]> = {
  [DARIUS]: [
    r('What’s the best court on campus?', 'whichever one i’m hitting on', 'today that’s none of them'),
    r('You ever going to wash that shooting shirt?', 'and lose the streak? no'),
    r('How’s your uncle?', 'still betting against strangers. i got a meal plan out of him once'),
    r('Teach me a crossover', 'step one, have handles', 'we’ll circle back'),
    r('Did you eat today?', 'half a protein bar and a gatorade that’s mostly ice', 'so no'),
  ],
  [IMANI]: [
    r('How’s the ultimate team?', 'We won our last game and lost a cleat forever'),
    r('Why do you love this sport so much?', 'Running full speed at something in the air is the only time my brain shuts up'),
    r('Settle this: is a hot dog a sandwich?', 'It’s a turnover'),
    r('Any fun plans this week?', 'Laminating play cards!', 'I heard it as I typed it'),
    r('How windy is too windy?', '~❤️', 'When the disc comes back to me on its own'),
  ],
  [MARISOL]: [
    r('Do you ever lose?', 'i experience delays in winning'),
    r('How much sand is in your car?', 'my car is a beach now. i charge admission'),
    r('Want to get food sometime, no competing?', 'i’ll finish first'),
    r('What’s your major?', 'kinesiology and grudges. grudges is the minor'),
    r('Ever play on grass?', 'grass is for people who are afraid of laundry'),
  ],
  [REYES]: [
    r('How are you, Coach?', 'Knee hurts. Spirits high. The usual.'),
    r('What was your longest kick?', 'Fifty two yards into a wind that took my whistle.', 'Fifty one. I round up when I’m happy.'),
    r('Thoughts on the Illini this year?', 'I have several. My doctor asked me to keep them to myself.'),
    r('Do you own anything that isn’t a windbreaker?', 'A formal windbreaker.'),
    r('Thanks for the coaching', '~👍', 'Somebody has to. You’re welcome. Period.'),
  ],
  [DEJA]: [
    r('How do I stop drumming on my desk?', 'You don’t. You get better furniture.'),
    r('What’s the drumline drama this week?', 'Tenor section wants chairs. Denied.'),
    r('Got any music recs?', 'Anything over 120 beats per minute. And one Enya song for cooldowns.'),
    r('Are you always this intense?', 'This is my relaxed setting.'),
    r('1 2 3 4', '~‼️', 'Now you get it.'),
  ],
  [THEO]: [
    r('How many clubs are you in, exactly?', 'Nine. I hold office in six. I’m under review in one.'),
    r('Which club is your favorite?', 'I love all my clubs equally.', 'Midnight Pancake Crew.'),
    r('Did the Acorn Society ever meet?', 'Yes! We looked at an acorn for forty minutes. Quorum was emotional.'),
    r('You should take a day off', 'I founded a club for that. It meets daily.'),
    r('I still have your lanyard', 'Keep it. Everyone should have one lanyard for emergencies.'),
  ],
  [BRANDT]: [
    r('How do I get faster hands?', 'Jump rope. Then jump more rope.'),
    r('What do you do for fun?', 'This.'),
    r('Ever been knocked down?', 'Once. I got up before he finished looking surprised.'),
    r('Is the heavy bag supposed to hurt?', 'Yes.'),
    r('I’m sore everywhere', 'Good. Means you showed up.'),
  ],
  [RORY]: [
    r('Will this be on the exam?', 'Life is the exam. The concrete is the rubric.'),
    r('What’s your actual major?', 'Mechanical engineering. I’m behind in a way that has become philosophical.'),
    r('How do I stop falling?', 'You don’t stop. You fall with citations.'),
    r('Rate my kickflip', 'B plus. See me about the landing.'),
    r('Do pigeons really watch?', 'Every session. One of them is taking notes for the dean.'),
  ],
  [TESS]: [
    r('Where do you keep all those ledges?', 'my landlord thinks i build very aggressive furniture'),
    r('Show me your best trick sometime', 'i only do it when nobody’s filming. it’s a curse'),
    r('How’s the possum sticker business?', 'booming. i have 400. i’ve sold 2'),
    r('You and Rory beefing again?', 'it’s academic beef. very civil. i replaced rory’s chalk with string cheese'),
    r('I’m getting food, you want anything?', 'fries. and more fries in case the first fries run out'),
  ],
  [RUBEN]: [
    r('How’s marathon training?', 'Ran 16 miles and waved at every bus! The buses are my rivals too!'),
    r('What’s meal prep this week?', 'Rice with chicken. For dessert, different rice.'),
    r('Do you ever get tired?', 'Only on the inside! And in my legs!'),
    r('How’s Splash?', 'Splash got dented at the ARC. He’s more aerodynamic now!'),
    r('Give me one rest day tip', 'Lie down and think about running!'),
  ],
  [GUS]: [
    r('How’s the club, Gus?', 'Three members, two opinions each. Thriving.'),
    r('Did you go to school here?', 'Class of long ago. The Quad was just as windy and the coffee was worse.'),
    r('Checkers or chess?', 'Chess is a lecture. Checkers is an argument.'),
    r('What’s your secret?', 'Patience, and sitting where I can see the door.'),
    r('Teach me an opening sometime', 'Come early. Bring nothing with mustard.'),
  ],
  [CREW]: [
    r('Who has a ball?', 'i have three and none of them are inflated'),
    r('Anyone around?', 'define around'),
    r('Who keeps renaming the chat?', 'not saying', 'but they did a great job'),
    r('Loser buys Insomnia?', 'why would the loser buy. the loser is already sad'),
    r('Does anyone here go to class?', 'this chat is my class'),
  ],
};

const book: Book = {
  contacts: [
    { id: DARIUS, name: 'Darius', about: 'Runs the shootout at Washington Park', color: 'orange' },
    { id: IMANI, name: 'Imani', about: 'Ultimate club. Throws deep', color: 'cyan' },
    { id: MARISOL, name: 'Marisol (Volleyball)', about: 'Sand volleyball. Keeps score forever', color: 'teal' },
    { id: REYES, name: 'Coach Reyes', about: 'Kicking coach, self-appointed', color: 'indigo' },
    { id: DEJA, name: 'Captain Deja', about: 'Drumline captain', color: 'pink' },
    { id: THEO, name: 'Theo (Clubs)', about: 'President of too many clubs', color: 'green' },
    { id: BRANDT, name: 'Coach Brandt', about: 'Campus boxing club', color: 'red' },
    { id: RORY, name: 'Rory', about: 'Teaches skateboarding, unaccredited', color: 'mint' },
    { id: TESS, name: 'Tess', about: 'Pop-up skate jams', color: 'purple' },
    { id: RUBEN, name: 'Ruben', about: 'Your loudest gym buddy', color: 'blue' },
    { id: GUS, name: 'Gus', about: 'Pine Lounge checkers champion', color: 'gray' },
    { id: CREW, name: 'pickup ppl', about: 'Whoever is around to play', color: 'purple', glyph: 'people', members: [DARIUS, IMANI, MARISOL, RORY, TESS] },
  ],
  byId: {
    'skate-calls': calls,
    'skate-jam': jam,
    'insideunion-pip': pip,
    'insideunion-marisol': mari,
    'insideunion-gus': gus,
    'settle-in': [settle],
  },
  byKind: {
    basketball: hoops,
    disc_catch: disc,
    field_goals: kicks,
    volleyball: volley,
    sparring: boxing,
    skate_session: skate,
    drumline: drums,
    club_fair: fair,
    gymhoops: gym,
    darts,
    checkers,
    home: [settle],
  },
  chat,
};

export default book;
