
import type { Answer, Book, Lines, Pitch } from '../types.ts';

const a = (say: string, ...back: string[]): Answer => (back.length ? { say, back } : { say });
const r = (react: string, say: string, ...back: string[]): Answer => ({ ...a(say, ...back), react });
const by = (from: string, list: Omit<Pitch, 'from'>[]): Pitch[] => list.map((p) => ({ from, ...p }));
const w = (...sets: string[][]): Lines[] => sets;

const KENDRA = 'jobs.kendra', ODALYS = 'jobs.odalys', PIP = 'jobs.pip', INES = 'jobs.ines', DEZ = 'jobs.dez', ROBIN = 'jobs.robin';
const ODESSA = 'jobs.odessa', MOSS = 'jobs.moss', OKAFOR = 'jobs.okafor', JUNIPER = 'jobs.juniper', TEO = 'jobs.teo';


const delivery = by(KENDRA, [
  {
    open: ['Got hungry people on my board and a free courier in my contacts', 'That’s you. I checked twice. Want a run?'],
    accept: [a('Yeah, I’ll take it', 'Bless you. Go grab the food'), a('On it. I need the money', 'That’s the spirit I like to hear')],
    later: a('Can’t right now, maybe the next one', 'There will be a next one. There’s always a next one'),
    decline: a('Not doing deliveries today, sorry', 'Fine. I’ll give it to the kid who hums'),
    ask: a('Do they tip?', 'Fed people tip out of gratitude. Hungry people tip out of hope. Both spend'),
    won: w(['Delivered. Somebody out there is eating because of you. And me. Mostly the kitchen'], ['Nice work. Your dot moved with purpose']),
    lost: w(['That one got away from us. I’m going to stare at my dashboard until I feel better'], ['Shake it off. Hunger always comes back']),
  },
  {
    open: ['I just watched a DashHound courier jog past my window looking smug', 'I need a win today. Can you run some food for me?'],
    accept: [r('❤️', 'I’m in. For the honor of your window', 'Go. And if you ever pass one of them, wave a little')],
    later: a('Give me a bit, I’m in the middle of something', 'Okay but I’m stewing and I don’t like it'),
    decline: a('Let DashHound have today. I’m out', 'Don’t ever text me that again'),
    ask: a('Why do you hate DashHound so much?', 'Their {guy=gal|guy@world.zip} Zip took my parking spot in 2023', 'I don’t own a car. It’s about respect'),
    won: w(['Ha! Take that, DashHound. They can’t hear me. I feel great'], ['Clean run. I’m doing a little lap of my desk']),
    lost: w(['Rough one. Nobody tell DashHound'], ['We’ll get the next one. I’m choosing to believe that']),
  },
  {
    open: ['Rush just hit and half my couriers have an 8 a.m.', 'Want a run?'],
    accept: [a('Sure, put me on', 'You’re my favorite. Don’t tell the others'), a('I’ll do one before class', 'One’s all I ask. For now')],
    later: a('After this class maybe', 'I’ll be here. I’m always here. I think I live here'),
    decline: a('I’ve got an 8 a.m. too. Pass', 'Go learn something. Order lunch after so I get paid either way'),
    ask: a('Is it far?', 'Depends on the run. I believe in your legs more than mine'),
    won: w(['Five stars and a comment about your “hustle.” Their word']),
    lost: w(['That run fell apart. Happens on rush days', 'I’m blaming the rush. It’s easier']),
  },
  {
    open: ['My dashboard is blinking at me and I’ve started blinking back', 'Please take a delivery run before I lose the staring contest'],
    accept: [a('I’ll save you from the dashboard. Taking it', 'Saint. Go get cooking. Well, carrying')],
    later: a('Busy rn, ask me later', 'I’ll put on sunglasses and hold out'),
    decline: a('Gonna sit this one out', 'Understood. The blinking continues'),
    ask: a('What else does the dashboard show?', 'Things I wish I didn’t know. One guy orders soup every day at the same minute'),
    won: w(['The blinking stopped. My dashboard is at peace'], ['Food’s there. Thanks for handling it']),
    lost: w(['The dashboard won this round. It’s being very smug for a screen']),
  },
  {
    open: ['Quick one for you if your legs work', 'Mine don’t. I’ve been in this chair so long the chair has my shape'],
    accept: [a('Legs work. I’m on it', 'Love that for both of us')],
    later: a('Legs are dead from climbing the ISR stairs. Later?', 'Rest them. I’ll ping you again'),
    decline: a('No deliveries for me right now', 'Fair enough. Go be a student'),
    ask: a('Why don’t you deliver it yourself?', 'I did once. Ate half the dumplings at a red light on Kirby. I’m better behind a desk'),
    won: w(['Another one done. I’m putting your name on the whiteboard', 'In permanent marker. That was a mistake but I’m committing']),
    lost: w(['That order’s dead. Come back when you’re ready for another']),
  },
]);

const downtownChampaign = by(KENDRA, [
  {
    open: ['Downtown Champaign’s lighting up on my board', 'People downtown want food. Can you cover it?'],
    accept: [a('Yeah, I can cover downtown', 'Perfect. Watch for the one-ways')],
    later: a('Maybe in a little while', 'I’ll hold what I can'),
    decline: a('Not taking downtown orders today', 'All good. Downtown will survive'),
    ask: a('Do downtown people tip better?', 'They tip in exact percentages. To the cent. It’s unsettling'),
    won: w(['Delivered downtown. You’re basically a professional now']),
    lost: w(['Lost that one. Downtown’s a tough crowd']),
  },
  {
    open: ['Downtown Champaign needs a courier and I’m too comfortable in this chair to be one'],
    accept: [a('I’ll cover it', 'My chair and I thank you')],
    later: a('Can’t yet. Check back with me', 'Sure thing. I’ll be in the chair'),
    decline: a('Pass on that one', 'Okay. More staring out the window for me'),
    won: w(['Downtown’s fed and I never stood up. Teamwork']),
    lost: w(['That one stung. Even from the chair']),
  },
  {
    open: ['You anywhere near downtown Champaign? Need a courier who knows where Neil and Main are'],
    accept: [a('I know where those are. I’m on it', 'Overqualified. I love it'), a('I’ll take it and figure out the streets', 'Honest. Sending it anyway')],
    later: a('Can’t now, maybe later', 'Ping you then'),
    decline: a('No thanks, I’m off the clock', 'Enjoy being off the clock. Tell me what it’s like'),
    ask: a('Why me?', 'You’re close and you answer texts. That’s the whole hiring process'),
    won: w(['Run’s done. Go treat yourself to something you didn’t carry']),
    lost: w(['Rough one. We’ll pretend that was a training run']),
  },
]);

const downtownUrbana = by(KENDRA, [
  {
    open: ['Order up in downtown Urbana. It’s quieter over there and the customers say thank you with punctuation'],
    accept: [a('I like punctuation. I’ll take it', 'Wonderful. See, now I’m doing it.')],
    later: a('Not yet, maybe later', 'No rush on my end. Some rush on theirs'),
    decline: a('I’ll pass, thanks', 'Look at you with the manners'),
    ask: a('Anyone else covering Urbana?', 'One guy on a unicycle and he’s unreliable in wind'),
    won: w(['Lovely work. I’m adding punctuation to my own texts in your honor.']),
    lost: w(['They cancelled. Very politely. Somehow worse']),
  },
  {
    open: ['Somebody in downtown Urbana is hungry and I promised them my most dependable courier', 'Can you be that for a few minutes?'],
    accept: [a('I can fake dependable. On my way', 'Knew I could count on you')],
    later: a('Tied up right now. Next one?', 'Next one’s yours'),
    decline: a('Can’t help with that', 'Then I’ll have to lower everyone’s expectations'),
    ask: a('Am I actually your most dependable?', 'You’re the one who reads my texts. Same thing'),
    won: w(['Dependable! I’m putting that in your file. I don’t have files. I’ll remember']),
    lost: w(['We’ll call that a dependable effort']),
  },
]);


const mail = by(ODALYS, [
  {
    open: ['Hello dear, it’s Odalys at the mail counter.', 'I have a stack of parcels that I would describe as unusual. Could you ride them around for me?'],
    accept: [a('Sure, Odalys. I’ll come by', 'Wonderful. The bike is out front.'), r('❤️', 'Unusual is my specialty. On my way', 'I was hoping you’d say that.')],
    later: a('Can I come by a little later?', 'Of course. Parcels are very patient. It’s the people who aren’t.'),
    decline: a('Sorry, I can’t ride today', 'That’s all right. I’ll guard them myself.'),
    ask: a('How unusual are we talking?', 'One of them is humming.', 'I have decided it’s a music box.'),
    won: w(['The round is done. You’re a treasure.'], ['Lovely riding. I watched from the window until you turned the corner, and then I imagined the rest.']),
    lost: w(['The parcels have come back to me. They look disappointed, but that may be the packing tape.']),
  },
  {
    open: ['The pile behind my counter has started to lean, dear.', 'It leans toward the door. I believe it wants to go out. Could you ride the round?'],
    accept: [a('I’ll ride before it falls on you', 'Such courage. Come see me.')],
    later: a('I’ve got class first. Later today?', 'Later is fine. I’ll prop it up with a dictionary.'),
    decline: a('I’m going to pass on this round', 'I understand completely. The pile and I will manage.'),
    ask: a('What’s in the parcels?', 'I am not permitted to speculate about a customer’s parcels.', 'Odd things. Always odd things.'),
    won: w(['My counter is clear. I had forgotten its color.']),
    lost: w(['Never mind, dear. Even the postal service has its days. Mostly Tuesdays.']),
  },
  {
    open: ['My regular rider transferred to Purdue.', 'We don’t talk about it. Would you take the mail round?'],
    accept: [a('I’ll take it. I would never transfer to Purdue', 'That’s what he said. Come on over.')],
    later: a('Not right now, but keep me in mind', 'You’re penciled in. I only use pen for family.'),
    decline: a('Can’t do it, sorry Odalys', 'No apology needed.'),
    ask: a('Do I get a bike?', 'You get the good bike. The blue one with the bell that works on the second try.'),
    won: w(['Better than what’s-his-name ever managed. I’ve forgotten him already.']),
    lost: w(['Come back and we’ll try again. I won’t mention it at dinner.']),
  },
  {
    open: ['People keep calling to ask where their packages are.', 'I keep telling them a very capable young person is on the way. Could you make that true?'],
    accept: [a('On my way to protect your reputation', 'I knew it. See you shortly.'), a('I can do a round, yeah', 'Splendid.')],
    later: a('Give me a little while?', 'I’ll tell them there’s weather.'),
    decline: a('I really can’t today', 'Then I shall tell them the truth. How dreadful.'),
    ask: a('What did you tell them I look like?', 'Capable. I kept it vague so you could grow into it.'),
    won: w(['Three people called back just to compliment you. One called to complain, but he calls daily. It’s how he says hello.']),
    lost: w(['The phone is ringing again. I’ll let it.']),
  },
]);


const party = by(PIP, [
  {
    open: ['ok don’t be mad', 'i threw a party and took everyone’s drink order and i do not know a single one of their names', 'can u come hand them out'],
    accept: [r('❤️', 'Omw. You’re a disaster', 'a disaster with a FRIEND'), a('I’ll do it. This is becoming a habit', 'a habit is just a tradition!! come find me')],
    later: a('Kinda busy, can it wait?', 'the ice can’t but i respect it'),
    decline: a('You’re on your own for this one, Pip', 'that’s fair. that’s so fair. i’m going to go stand behind a tree'),
    ask: a('How am I supposed to know whose is whose?', 'i wrote clues on the cups!!', 'like what they’re doing and what balloon they have. it’s a system'),
    won: w(['everyone thinks i planned that. i’m a genius and ur my secret'], ['u saved me. someone asked for my number and i gave them yours sry']),
    lost: w(['it’s fine. i told everyone it was performance art'], ['we never speak of this. see u next party']),
  },
  {
    open: ['are u near the south quad', 'i have a tray of drinks and a guest list in my head and my head is empty'],
    accept: [a('Coming. Guard the tray', 'guarding!! 🫡')],
    later: a('Not yet, text me in a bit', 'ok ok i’ll stall. i know four fun facts about the bell tower'),
    decline: a('Can’t make it, Pip', 'no worries!! have fun being responsible'),
    ask: a('What’s the party even for?', 'honestly i think someone just had a free afternoon', 'i respect that deeply'),
    won: w(['iconic. people are calling u “the closer.” i started it']),
    lost: w(['the party’s over. i’m keeping one balloon for emotional support']),
  },
  {
    open: ['how good are u at carrying drinks while strangers judge u'],
    accept: [a('Pretty good. I’ll be there', 'MUSIC to my ears')],
    later: a('Ask me later?', 'later works if i hide in the bushes till then'),
    decline: a('No. I’m retired from drink duty', 'nobody retires from drink duty. but ok'),
    ask: a('Are strangers judging you right now?', 'i plead the fifth and also yes'),
    won: w(['not one person judged us!! ur an athlete']),
    lost: w(['i’m throwing a smaller party next time. like 3 people. i’ll still forget']),
  },
  {
    open: ['quick q', 'if someone calls u “bestie” for 40 min is it too late to ask their name', 'anyway i need u to deliver drinks again'],
    accept: [a('Way too late. I’m coming', 'thank u bestie'), a('Yes. You owe me so much', 'i owe u my life and also like $6')],
    later: a('In a bit, I’m eating', 'eat fast. or slow. i’ll survive. maybe'),
    decline: a('Nope, learn their names, Pip', 'this is tough love and i felt it'),
    ask: a('Who’s the bestie?', 'tall. or sitting? green shirt. knows my MOM somehow'),
    won: w(['they all had fun and one of them is definitely named either kyle or lyle']),
    lost: w(['i have been exposed as a fraud', 'anyway same time next week?']),
  },
]);


const rover = by(INES, [
  {
    open: ['Biscuit has library books in him and he’s doing laps of the engineering quad.', 'I need someone with knees to catch him.'],
    art: 'books',
    accept: [a('My knees are available. On my way', 'Great. Approach slowly. He can smell fear and also has a lidar.'), a('I’ll come catch your robot', 'Rover. But yes. Thank you.')],
    later: a('Can’t chase anything right now. Later?', 'He’ll still be loose. His battery is better than my attendance.'),
    decline: a('Not chasing a robot today', 'Understandable. I’ll go negotiate with him.'),
    ask: a('Why did you build a robot that runs away?', 'I built a robot that returns books. The running away emerged.', 'It’s emergent behavior. Look it up.'),
    won: w(['Hollis has the books. Biscuit is in time-out. Thank you.'], ['You caught him. I’m proud of you and a little insulted as an engineer.']),
    lost: w(['He’s gone. I mean he’s on the same loop as always, but emotionally he’s gone.']),
  },
  {
    open: ['Hollis from the library emailed me.', 'subject line: “Biscuit (again)”', 'Can you help?'],
    accept: [a('Yeah, I’ll round him up', 'You’re a good person. I’m naming a subroutine after you.')],
    later: a('Give me an hour?', 'The late fee is per day so technically yes.'),
    decline: a('I’ve got my own late fees. Pass', 'Solidarity.'),
    ask: a('What did the email say?', '“See subject.”', '{He@world.hollis}’s very efficient.'),
    won: w(['Hollis replied “Received. Thank you.” Two sentences. I’ve never seen two sentences.']),
    lost: w(['Hollis sent a follow-up. It was just a calendar invite.']),
  },
  {
    open: ['I pushed a firmware update to Biscuit to make him calmer.', 'It did not make him calmer. Need a runner.'],
    accept: [a('I’ll run. Lacing up now', 'If he drops any books grab those too.')],
    later: a('After my lab maybe', 'OK. I’ll be here pretending this is an experiment.'),
    decline: a('I’m not beta testing with my legs', 'Fair. I’ll find another tester.'),
    ask: a('What was in the update?', 'A subroutine called please_stop.', 'In hindsight the naming was optimistic.'),
    won: w(['Data from that chase was excellent. Also thanks for the books or whatever. Mostly the data.']),
    lost: w(['Logging that as “unexpected field performance.”']),
  },
  {
    open: ['Are you anywhere near Grainger? Small emergency. Knee-high.'],
    accept: [a('It’s Biscuit, isn’t it. On my way', 'It’s Biscuit.')],
    later: a('Later today, maybe', 'OK. Text me if you get bored and athletic.'),
    decline: a('Sorry, I’m staying out of this one', 'That’s what my advisor said.'),
    ask: a('Is anyone in danger?', 'Only my library privileges and my dignity.'),
    won: w(['Biscuit is back on his charger making a noise I choose to interpret as remorse.']),
    lost: w(['He outlasted you. Don’t feel bad, he doesn’t have lactic acid.']),
  },
]);

const bookrun = by(INES, [
  {
    open: ['Since you’re in the library anyway.', 'The library needs someone to run requested books for two minutes. I said I knew a person.'],
    art: 'library',
    accept: [a('I’m a person. I’ll do it', 'Cart’s right there. Three books at a time max.')],
    later: a('Later. Let me find a seat first', 'Good luck. There’s one left and somebody put a single shoe on it.'),
    decline: a('No, I came here to study for once', 'In a library? Bold.'),
    ask: a('Why aren’t you doing it?', 'Libraries and I are maintaining a professional distance.'),
    won: w(['You were useful in a library. I’ve been trying for years. I’m so jealous.']),
    lost: w(['The backlog survives. It always survives. It’s the apex predator here.']),
  },
  {
    open: ['I bet a librarian you could handle a two-minute shift at the request cart.', 'I said you could. Please make an honest engineer of me.'],
    accept: [a('I’ll clear it. What’s the bet?', 'A first edition and half a scone. The scone is mine.')],
    later: a('Give me a few minutes first', 'Fine. I’m guarding the scone.'),
    decline: a('You shouldn’t have bet on me. I’m out', 'I’m already composing a concession email.'),
    won: w(['The scone is mine. You get half. A third.']),
    lost: w(['I have lost a scone. We rebuild from here.']),
  },
  {
    open: ['The request cart has a backlog and I have a sudden prior commitment.', 'Can you run books to the cart for a quick shift?'],
    accept: [a('Fine, I’ll cover for you', 'My prior commitment thanks you.')],
    later: a('Maybe after this chapter', 'Sure.'),
    decline: a('No thanks. Do it yourself', 'I walked right into that.'),
    ask: a('Any rules?', 'Carry three max, get them in before they’re overdue, don’t sprint in the quiet corner.'),
    won: w(['Efficient. I’d hire you if I had a budget or a company.']),
    lost: w(['Rough shift. The cart will be there when you recover.']),
  },
]);


const pickup = by(DEZ, [
  {
    open: ['yo got a client who needs a car handled and I’m already handling two', 'you want it'],
    art: 'car',
    accept: [a('I’m on it. Send me the details', 'coming at you. keep it pretty'), r('👍', 'Easy money. I’ll drive', 'easy money if you don’t hit stuff')],
    later: a('Can’t drive right now, hit me later', 'bet'),
    decline: a('Pass. Find another driver', 'all good, I got a guy. he’s worse but I got him'),
    ask: a('Why can’t they do it themselves?', 'busy people. busy people are my whole business model'),
    won: w(['client’s happy. you’re good for business'], ['that’s how it’s done. respect']),
    lost: w(['yeah that one’s coming out of my reputation'], ['we don’t gotta talk about it. we will later tho']),
  },
  {
    open: ['need a driver for a client’s car. treat it right', 'asking you first'],
    accept: [a('Honored. I’ll take it', 'don’t be honored be careful')],
    later: a('Busy. Next one maybe', 'ight I’ll circle back'),
    decline: a('Not feeling it, Dez', 'cold. respect it'),
    ask: a('Why me first?', 'you’re the only one who answered a text before noon this week'),
    won: w(['job’s done. I’m raising my rates and giving you some of that. some']),
    lost: w(['client called me twice. I let it ring twice. that’s on you']),
  },
  {
    open: ['somebody called off one of my flyers. the laminated ones', 'they got a car that needs moving. can you handle it'],
    accept: [a('Yeah I got them', 'lifesaver. try to finish with the same number of mirrors'), a('I’ll take it. You laminate your flyers?', 'clients trust lamination. that’s just science')],
    later: a('Give it an hour and ask again', 'ight I’ll ask'),
    decline: a('Can’t help today', 'no stress'),
    ask: a('What’s on the flyer?', '“DEZ MOVES CARS” and a phone number. had a car drawing on it but it looked like a shoe so I took it off'),
    won: w(['another happy client. the lamination was worth every cent']),
    lost: w(['gonna need a thicker lamination']),
  },
]);

const moving = by(DEZ, [
  {
    open: ['side hustle update. I haul stuff now', 'people need their precious cargo driven around real gentle. you in?'],
    art: 'couch',
    accept: [a('I’m in. I’ll drive like a grandma', 'grandmas in this town drive crazy. drive like a librarian'), a('Sure, give me the truck', 'truck’s ready. brake early')],
    later: a('Not right now. Maybe later', 'stuff ain’t going anywhere. that’s the whole problem'),
    decline: a('No way. I don’t even move my own stuff', 'this is for money. but ok'),
    ask: a('When did you start hauling?', 'guy asked if I could move a lamp. I said yes. business plan done'),
    won: w(['cargo made it. customer’s thrilled. Dez Hauling is a real company now'], ['job well done. I’m framing the receipt']),
    lost: w(['Dez Hauling is reviewing its insurance options'], ['customer’s upset. I’m gonna go be unavailable']),
  },
  {
    open: ['got a moving job. every customer I have owns one thing they love more than their family'],
    accept: [a('I’ll treat it like family. On my way', 'treat it better. you’ve seen how they drive family')],
    later: a('Catch me later on that', 'will do'),
    decline: a('Hard pass on hauling', 'heard'),
    ask: a('What am I hauling?', 'you’ll see when you get there. I try not to get attached'),
    won: w(['precious cargo delivered. I’m basically in logistics now']),
    lost: w(['customer’s gonna need a minute. so is my business plan']),
  },
  {
    open: ['need soft hands on a pickup truck. everybody else I know drives like the bus is about to leave without them'],
    accept: [a('Soft hands checking in. I’ll do it', 'go meet the customer')],
    later: a('Later, I’ve got stuff', 'everybody’s got stuff. that’s why I have a truck'),
    decline: a('No hauling for me', 'aight. more for the leadfoots'),
    won: w(['delivered. Dez Hauling thanks you for your service'], ['another happy customer. they want to know if you do stairs. I said no']),
    lost: w(['we lost that customer and maybe a little cargo']),
  },
  {
    open: ['it’s always move-in day for somebody in campustown', 'got a load that needs moving. want the truck?'],
    art: 'boxes',
    accept: [a('Give me the truck', 'go get em'), a('Yeah, I could use the cash', 'cash could use you too')],
    later: a('Ask me again after lunch', 'after lunch it is'),
    decline: a('I’m out. My back hurts in advance', 'preventive. smart'),
    ask: a('Is this even legal, Dez?', 'it’s a truck and a favor. don’t make it weird'),
    won: w(['done and dusted. mostly dusted']),
    lost: w(['that haul got away from us. walk it off']),
  },
]);

const stranded = by(DEZ, [
  {
    open: ['somebody I know is stuck with a dead car right by you', 'can you take a look'],
    accept: [a('I’ll go take a look', 'you’re a real one')],
    later: a('Maybe in a few, Dez', 'they’ll be sitting there a minute probably'),
    decline: a('I know nothing about cars. Skipping', 'neither do they so you’d be even. ok'),
    ask: a('Do I get paid for this?', 'they pay. I just do the networking'),
    won: w(['heard you got it running. I might subcontract you']),
    lost: w(['they called a tow. tow guy’s name is also Dez. weird day for me']),
  },
  {
    open: ['got a text that just says “car trouble pls help” and a location', 'location’s basically you'],
    art: 'car',
    accept: [a('I’ll handle it', 'knew you were close for a reason')],
    later: a('Give me a few', 'I’ll tell em maybe'),
    decline: a('Can’t stop, sorry', 'all good I’ll find somebody'),
    ask: a('Who’s it from?', 'number I don’t have saved. I help first and save contacts later'),
    won: w(['they saved your number. you’re in the network now']),
    lost: w(['they figured something else out. all good']),
  },
]);


const veo = by(ROBIN, [
  {
    open: ['Hi!! Robin from the Veo crew 🚲', 'All the bikes ended up on one side of campus AGAIN. Want to help me rebalance?'],
    art: 'bike',
    accept: [r('❤️', 'I’m in. Where do we start?', 'Yay! Meet me by the bikes!'), a('Sure, I can move some bikes', 'You’re the best. Stretch first!')],
    later: a('Maybe later today?', 'Totally! The bikes believe in you anyway.'),
    decline: a('I’ll pass on bike duty', 'No problem! Have a super day!'),
    ask: a('How do they all end up on one side?', 'Everyone rides to class and then walks home out of guilt.', 'That’s my theory. I’m presenting it Friday.'),
    won: w(['Shift complete! I made a little chart about you and then lost it 📈'], ['Rebalanced! You’re a natural.']),
    lost: w(['No worries! The bikes will drift back. They never drift back.']),
  },
  {
    open: ['Somebody parked a Veo in a bush again.', 'Different problem. But also I need bikes moved between hubs, are you free?'],
    accept: [a('I’m free. On my way to ride', 'Amazing. Avoid bushes!')],
    later: a('A bit later if that’s ok', 'Later is great!'),
    decline: a('Can’t ride today', 'All good, I’ll stretch for both of us.'),
    ask: a('Did you get it out of the bush?', 'Yes! A bird lives in the basket now so technically it’s his.'),
    won: w(['Zero bikes in bushes. Personal best for the program!']),
    lost: w(['Happens to the best of us. And to me, constantly!']),
  },
  {
    open: ['Some of my hubs are EMPTY empty', 'Can you ride a few over?'],
    accept: [a('On my way to the bikes', 'Hero!! 🚲🚲')],
    later: a('Can you hold off a bit?', 'I’ll try! Students are famously patient. (They are not.)'),
    decline: a('Can’t, Robin. I’m booked', 'Booked is good! Proud of you!'),
    ask: a('How empty is empty empty?', 'One guy is standing at the rack reading the instructions to nobody.'),
    won: w(['Full racks! I waved at one for a long time.']),
    lost: w(['No stress! I’ll go apologize to the empty racks.']),
  },
]);

const rescue = by(ROBIN, [
  {
    open: ['Emergency! Well, bike emergency.', 'Riders all over campus have dead batteries. Can you run fresh ones out to them?'],
    art: 'bike',
    accept: [a('Grab the batteries, I’m coming', 'You’re amazing! Each rescue buys us more time!'), a('I’ll do a rescue run', 'Go go go! 🔋')],
    later: a('Could I do the next run instead?', 'Okay! I’ll pedal emotionally in the meantime.'),
    decline: a('I can’t, someone else will have to', 'Understood! Thanks for answering!'),
    ask: a('How many riders?', 'So many. My map is just red dots with names.'),
    won: w(['Look at all those rescued riders! Coffee’s on me. I owe you one anyway!']),
    lost: w(['We lost a few to walking. Walking!! 😢 Next time.']),
  },
  {
    open: ['My phone will not stop buzzing and every buzz is a sad person on a dead Veo', 'Battery run? Right now?'],
    accept: [a('Right now. Let’s go', 'YES. Thank you!')],
    later: a('Give me ten minutes', 'I’ll put the phone in a drawer until then!'),
    decline: a('I’m gonna skip this', 'Totally fair! Muting you. Not you. The buzzing.'),
    ask: a('Why are so many dead at once?', 'Nice weather! Everyone rides everywhere and nobody remembers batteries exist.'),
    won: w(['The buzzing stopped! It’s so quiet. I can hear birds!']),
    lost: w(['Still buzzing. It’s fine! I’m fine!']),
  },
  {
    open: ['Are your legs and your heart both available? Riders are stranded!'],
    accept: [a('Both available. Sign me up', 'That’s the spirit of the Veo crew!')],
    later: a('Ask my heart again later', 'I’ll check back with your heart!'),
    decline: a('Neither’s available. Can’t today', 'Rest up! 💛'),
    ask: a('Do I need my own bike?', 'Nope, I’ve got one for you. I always have one. It’s kind of my thing.'),
    won: w(['A rider just called you “the battery angel.” I’m putting it on a t-shirt.']),
    lost: w(['Even angels have off days!']),
  },
]);


const medic = by(ODESSA, [
  {
    open: ['Hello sweetheart, Nurse Odessa. I’m short a driver and campus is being clumsy today.', 'Could you take the ambulance for a shift?'],
    accept: [a('Yes {ma’am=ma’am|sir@}, I can drive', 'Bless you. Gently over the bumps, they’re bruised enough.'), a('I’ll take the shift', 'Good. The keys are in it and so is a mint for you.')],
    later: a('Can I come in a little later?', 'You can. People will keep tripping, I’ve found.'),
    decline: a('Sorry, I can’t take the ambulance', 'Few are, sweetheart. Look after yourself.'),
    ask: a('Am I qualified for this?', 'Can you drive without hitting the Alma Mater?', 'Then you’re ahead of my last one.'),
    won: w(['Shift’s done. You were a real help, sweetheart.'], ['Fine work. Come by and I’ll put a dinosaur bandage on you for morale.']),
    lost: w(['That shift got away from us. Drink some water and we’ll go again.']),
  },
  {
    open: ['I’ve patched up this campus for thirty years and it keeps finding new ways to get hurt.', 'I need a driver, dear.'],
    accept: [a('What happened? Never mind, I’m coming', 'You’ll hear all about it. They love to tell it.')],
    later: a('I’m in class, can it wait a bit?', 'A bit. People in this town are patient once they’re sitting down.'),
    decline: a('Sorry, can’t drive today', 'All right. Look both ways out there.'),
    ask: a('What kind of calls?', 'The kind that start with “it seemed like a good idea.”'),
    won: w(['That’s the shift done. I may finally drink this tea.']),
    lost: w(['We couldn’t keep up this time. It happens, even to me.']),
  },
  {
    open: ['Would you drive for me? My other driver is afraid of left turns.'],
    accept: [a('On my way. I can turn left', 'Music to my ears.')],
    later: a('A little later, if you still need me', 'I always need somebody.'),
    decline: a('I’ll have to say no', 'That’s all right, dear.'),
    ask: a('How does he get anywhere?', 'Three rights, sweetheart. It takes him all day.'),
    won: w(['Thank you. You drive like someone who was raised right.']),
    lost: w(['Never mind. Come back and we’ll have another go.']),
  },
]);


const patrol = by(MOSS, [
  {
    open: ['Moss here.', 'Pranksters all over campus and I’m down a car. You driving or not.'],
    accept: [a('I’m driving, Sarge', 'Good. Car’s waiting.'), r('👍', 'Reporting for duty', 'Don’t salute over text. Just come in.')],
    later: a('Can’t right now. Later?', 'Pranks keep. Unfortunately.'),
    decline: a('I’m staying out of law enforcement', 'Sensible. Disappointing, but sensible.'),
    ask: a('What kind of pranksters?', 'The kind with a car and a theme. They always have a theme.'),
    won: w(['Decent shift. I almost smiled. Didn’t, but almost.'], ['Good work. Campus is quiet. I don’t trust it.']),
    lost: w(['They got away. I’m writing it up in very small letters so nobody reads it.']),
  },
  {
    open: ['My cocoa’s gone cold and the prank calls keep coming.', 'I can fix one of those. Need you on patrol.'],
    accept: [a('Count me in. Go fix your cocoa', 'Fixing the cocoa.')],
    later: a('Give me a little while, Sarge', 'A little while. Then I’m sending a worse driver.'),
    decline: a('Count me out, Sarge', 'Fine. More cold cocoa for me.'),
    ask: a('Why is it always pranksters?', 'College town. I transferred here for the quiet.'),
    won: w(['Good shift. Drank half a cocoa while it was warm. Personal record.']),
    lost: w(['Trail went cold. Like my cocoa.']),
  },
  {
    open: ['Dispatch says it’s going to be a quiet shift.', 'Dispatch is never right. Suit up.'],
    accept: [a('I’ll take it. Suiting up', 'There’s no suit. Get in the car.'), a('I’m in. Let’s prove dispatch right', 'Nobody’s ever done it. I admire the hope.')],
    later: a('Not now. Can it wait?', 'Trouble waits for nobody. I’ll wait a little.'),
    decline: a('I’ll pass. Trouble’s all yours', 'Everybody leaves the trouble to me.'),
    ask: a('What am I walking into?', 'If I knew, I’d have finished my lunch.'),
    won: w(['Order restored. I’m suspicious, but I’ll take it.']),
    lost: w(['Lost that one. Dispatch owes me nothing and will hear about it anyway.']),
  },
]);

const prankChase = by(MOSS, [
  {
    open: ['Got a prankster tearing around right near you.', 'You’re in a car. I’m choosing to call that fate. Stop them.'],
    accept: [a('I’m on them', 'Keep it clean. Cleaner than they would.')],
    later: a('Ask me later, Sarge', 'They’ll be gone by later. That’s how cars work.'),
    decline: a('Leave me out of it', 'Leaving you out.'),
    ask: a('Am I allowed to ram them?', 'You’re allowed to discourage them. Firmly.'),
    won: w(['Saw that. Didn’t hate it.']),
    lost: w(['They slipped you. Happens to professionals. And you.']),
  },
  {
    open: ['Citizen assist. Prankster on the loose in your area. Interested?'],
    accept: [a('I’m in. Point me at them', 'You’ll know them when you see them.')],
    later: a('Maybe the next one', 'There’s always a next one.'),
    decline: a('No thanks, Sergeant', 'Sergeant. Very formal. Fine.'),
    ask: a('Does a citizen assist pay?', 'It pays in gratitude and also money.'),
    won: w(['Assist complete. I’d give you a badge but they’re eleven dollars.']),
    lost: w(['Next time use more car.']),
  },
]);


const fire = by(OKAFOR, [
  {
    open: ['CHIEF OKAFOR HERE.', 'Got calls coming in and an empty seat on the engine. You riding?'],
    accept: [a('I’m riding, Chief', 'THAT’S what I like to hear. Grab a helmet!'), r('‼️', 'Count me in, Chief', 'I was born ready. Mustache was too.')],
    later: a('Can’t jump on right now. Next call?', 'Next call it is. Fire’s not going out of style.'),
    decline: a('I’ll leave the fires to the pros', 'Ha! Honest. I respect honest.'),
    ask: a('Why are you yelling?', 'THIS IS MY INSIDE VOICE.'),
    won: w(['OUTSTANDING. The station’s doing a chili night in your honor.'], ['Shift complete. I’d hug you but I’m holding a hose.']),
    lost: w(['We lost that one. Hose down, chin up, go again.']),
  },
  {
    open: ['My mustache is tingling. That means calls are coming.', 'Need you on the truck!'],
    accept: [a('Rolling out now, Chief', 'Move like your eyebrows depend on it!')],
    later: a('Call me on the next one, Chief', 'Busy! Everyone’s busy till the smoke alarm sings.'),
    decline: a('Not available today', 'Copy that. Stay hydrated.'),
    ask: a('Is the mustache ever wrong?', 'Once. It was chili night. Close enough.'),
    won: w(['Beautiful work. The mustache is at peace.']),
    lost: w(['Rough shift. Even I had those. One. We don’t discuss the year.']),
  },
  {
    open: ['Calls keep coming and my pancakes are getting cold.', 'Drive the engine for me?'],
    art: 'coffee',
    accept: [a('I’ll drive. You eat', 'Can’t eat on the engine. I’ll chew with determination.')],
    later: a('A bit later, Chief?', 'I’ll hold the fort. Forts are flammable, so hurry.'),
    decline: a('Can’t help, Chief', 'Understood. Go on then.'),
    ask: a('Can’t the pancakes wait?', 'They’ve waited years for me to learn to flip them. They can wait ten minutes.'),
    won: w(['Now THAT is how you drive twelve tons of truck!']),
    lost: w(['Bad call. Cold pancakes. We’ll bounce back.']),
  },
]);


const parade = by(JUNIPER, [
  {
    open: ['Darling!! It’s Marshal Juniper!', 'I have floats, I have a crowd, I have NO escort. Will you drive in my parade?'],
    art: 'band',
    accept: [r('❤️', 'I’d be honored. On my way', 'The honor is MINE. Well, shared. Mostly yours!'), a('Sure, I’ll escort', 'Marvelous! To your car!')],
    later: a('Can you save me a spot for later?', 'For you? I’ll hold the whole route. I can’t legally. Emotionally, though!'),
    decline: a('No thanks, parades aren’t my thing', 'Not YET. I’ll win you over.'),
    ask: a('What’s the parade for?', 'Does a parade need a reason?', 'It’s different every time! The reason is joy. And a permit.'),
    won: w(['SPECTACULAR. I’m weeping into my sash.'], ['The crowd adored you! One woman threw a pretzel. That’s love here.']),
    lost: w(['A shambles, darling. But a shambles with heart!']),
  },
  {
    open: ['Emergency in the parade office!!', 'My escort car quit to “focus on his studies.” Can you believe? Take the wheel?'],
    accept: [a('His loss. I’ll drive', 'His loss indeed! Onward!')],
    later: a('I also have studies. Later?', 'Ugh, academia. Later!'),
    decline: a('Can’t. Focusing on my studies too', 'Et tu?!'),
    ask: a('What was he studying?', 'Leisure studies! The betrayal writes itself.'),
    won: w(['You outshone the floats. Don’t tell the floats.']),
    lost: w(['We’ll call it a dress rehearsal and burn the photos.']),
  },
  {
    open: ['The floats are polished. The crowd is gathering. All I need is YOU!'],
    accept: [a('I’m in. You’ve got me', 'Eeeee! Places, everyone!')],
    later: a('Not just now, Juniper', 'I’ll fluff the streamers in the meantime.'),
    decline: a('Going to skip the parade', 'My heart! It’s cracked, but still festive.'),
    ask: a('What are the floats like?', 'Papier-mâché majesty! Each one hand-sponged by devoted amateurs.'),
    won: w(['A triumph! They’re chanting. I don’t know what, but it’s rhythmic!']),
    lost: w(['The floats have seen things today.']),
  },
  {
    open: ['I need a driver with flair, timing, and a valid-ish license.', 'Two out of three is fine!!'],
    accept: [a('I have at least two. I’m in', 'Perfect! See you at the start!')],
    later: a('Ask me again soon', 'I will ask LOUDER.'),
    decline: a('I have zero of those. No', 'Such honesty! Such tragedy!'),
    ask: a('Do you provide the car?', 'There’ll be one for you if you need it! You can’t miss the parade either way!'),
    won: w(['Flair! Timing! I’m not checking the third!']),
    lost: w(['Next time, more flair and a little more order, my sweet.']),
  },
]);


const chase = by(TEO, [
  {
    open: ['🚨 somebody just snatched a bag right near u', 'are u seeing this?? go get them'],
    accept: [a('I see them. I’m going after them', 'LETS GOOO')],
    later: a('Maybe in a minute', 'fair fair. they looked fast anyway'),
    decline: a('Not getting involved', 'valid. society is crumbling but valid'),
    ask: a('How do you know where I am?', 'i run the campustown sightings page. people send me everything. it’s a burden'),
    won: w(['THE TAKEDOWN. someone filmed it. ur famous in a 40 person group chat'], ['got the bag back?? actual folk hero']),
    lost: w(['they got away. cardio diff'], ['lost them. we go again tomorrow']),
  },
  {
    open: ['thief spotted near u. just grabbed a bag and ran', 'u look like u can run'],
    accept: [a('I can run. Going after them', 'im watching. everyone’s watching')],
    later: a('Not in the mood to sprint yet', 'ok stretching arc'),
    decline: a('Wrong shoes for this. I’m out', 'respect the shoes'),
    ask: a('Have they done this before?', 'third time this week. they have a route. like a mail carrier but evil'),
    won: w(['u actually caught them. i owe someone five bucks']),
    lost: w(['tough. they got the better of that one']),
  },
  {
    open: ['yo somebody got their bag stolen and they are NOT winning this footrace', 'u could tho'],
    accept: [a('Yeah I could. On it', 'main character moment')],
    later: a('Not right now, give me a sec', 'a sec is about all there is ngl'),
    decline: a('Staying out of this', 'ok side character moment'),
    ask: a('What’s in the bag?', 'no idea. something worth screaming about on a sidewalk'),
    won: w(['returned it and everything. faith in humanity +2']),
    lost: w(['gone. rip']),
  },
]);

const bikeChase = by(TEO, [
  {
    open: ['bike thief!! right there!!', 'owner’s just standing there holding the lock. u gonna let that slide?'],
    art: 'bike',
    accept: [a('I’m getting that bike back', 'GET EM')],
    later: a('Hold on, not yet', 'holding. loosely'),
    decline: a('Not my problem. Letting it slide', 'cold world'),
    ask: a('Was it even locked?', 'owner says they looked away for “one second.” it was a whole sandwich'),
    won: w(['BIKE RECOVERED. the owner is crying a little. happy crying']),
    lost: w(['that bike is in indiana by now']),
  },
  {
    open: ['someone just rode off on a bike that is clearly not theirs', 'u can tell. there’s yelling'],
    accept: [a('I’ll go get it back', 'hero szn')],
    later: a('In a minute', 'minute might be long for this one'),
    decline: a('Not my chase', 'understandable have a nice day'),
    won: w(['caught them. bike’s back with its rightful owner']),
    lost: w(['that didn’t work out. i’m holding my own bike tighter now']),
  },
  {
    open: ['live from the page: bike getting stolen near u', 'the owner paid ten bucks to register it and everything. help?'],
    accept: [a('I’ll go catch them', 'the registration sticker believes in u')],
    later: a('Not this second', 'ok but that bike has wheels'),
    decline: a('Skipping this chase', 'skipped. i’ll post a candle'),
    won: w(['bike’s home. owner is buying a second lock as we speak']),
    lost: w(['gone. somewhere a very nice bike has a very bad new owner']),
  },
]);

const favor = by(TEO, [
  {
    open: ['psst. someone near u is holding a thing their friend forgot', 'friend already walked off. wanna be nice and run it over?'],
    accept: [a('Sure, I’ll run it over', 'character development')],
    later: a('Give me a few minutes', 'they might figure it out. they wont'),
    decline: a('They can manage without me', 'they cannot but ok'),
    ask: a('Why can’t they run it over?', 'i asked. they looked at me like i’d suggested swimming'),
    won: w(['delivered. u have restored my faith in this campus for 1 hour']),
    lost: w(['never made it. that thing is lost media now']),
  },
  {
    open: ['somebody left their stuff behind again. it’s giving every day', 'can u catch them with it?'],
    accept: [a('On it. Which way?', 'follow the person walking with confidence and no belongings')],
    later: a('Kinda busy, maybe later', 'all good'),
    decline: a('Not running errands for strangers', 'strangers are just friends u havent disappointed yet. ok'),
    ask: a('What’d they forget?', 'lunch, a poster, gym clothes. the sacred objects of undergrad life'),
    won: w(['the reunion was beautiful. i watched from a respectful distance. like 10 ft']),
    lost: w(['they’ll live. probably check their pockets in an hour and scream']),
  },
  {
    open: ['small act of kindness available in ur area'],
    art: 'lostfound',
    accept: [a('I’ll take one small act of kindness', 'love that')],
    later: a('Save it for later', 'kindness has a short shelf life but ill try'),
    decline: a('No thanks, I’m out of kindness today', 'restock soon'),
    won: w(['u did a good. posting about it. no caption just a candle emoji']),
    lost: w(['the kindness did not land. points for effort']),
  },
]);

const search = by(TEO, [
  {
    open: ['someone near u lost something and they’re doing the sad pocket pat', 'help them look?'],
    art: 'lostfound',
    accept: [a('I know the pocket pat. I’ll help', 'ur an angel')],
    later: a('I can look in a little bit', 'the pat continues'),
    decline: a('Not helping. They’ll find it', 'that’s what they said 20 min ago'),
    ask: a('What’d they lose?', 'something that beeps or rings. follow ur ears'),
    won: w(['FOUND IT. the pocket pat is over']),
    lost: w(['it’s part of the earth now']),
  },
  {
    open: ['lost item alert 🔎', 'owner is searching the same spot for the third time. wanna step in?'],
    accept: [a('Stepping in', 'check literally any other spot')],
    later: a('Maybe after I deal with this', 'ok. spot four awaits'),
    decline: a('I’ll pass, I lose enough of my own stuff', 'self aware. respect'),
    ask: a('Any idea where to start?', 'wherever the noise is. im more of a big picture {guy=gal|guy@}'),
    won: w(['eagle eye behavior']),
    lost: w(['the ground wins again']),
  },
  {
    open: ['u hear that beeping? that’s not ur phone. somebody dropped their stuff by u'],
    accept: [a('I’ll go find it', 'bloodhound mode')],
    later: a('Not this second', 'ok it should keep beeping for a bit'),
    decline: a('Nope, ignoring the beeping', 'just like my smoke detector. ok'),
    ask: a('Is there a reward?', 'they seemed emotional so probably'),
    won: w(['reward collected i assume. either way, vibes']),
    lost: w(['beeping stopped. moment of silence']),
  },
]);

const getaway = by(TEO, [
  {
    open: ['🚨🚨 car just peeled out with somebody’s stuff in it', 'ur in a car. this is a movie. chase it'],
    art: 'car',
    accept: [a('I’m chasing it', 'I’M SHAKING')],
    later: a('Catch me next time', 'the sequel then'),
    decline: a('I’m not doing a car chase today', 'deleted the soundtrack i had ready'),
    ask: a('What’d they take?', 'something important to a college student. so like a laptop or a cake'),
    won: w(['CINEMATIC. sending the clip to my film professor']),
    lost: w(['they escaped. sequel bait']),
  },
  {
    open: ['getaway driver near u. someone on the sidewalk is screaming at it', 'u in?'],
    accept: [a('Yeah, I’m going after it', 'go go go')],
    later: a('Can’t right now, give it a minute', 'in a minute that’s just a driver'),
    decline: a('No chance', 'ok responsible'),
    won: w(['got the stuff back. sidewalk person wants to know ur name. i gave them a fake one for mystique']),
    lost: w(['gone like my meal swipes in november']),
  },
  {
    open: ['bounty just went up in the group chat for whoever stops that getaway car'],
    accept: [a('I’m going after it', 'tail them or take the shortcut and cut them off')],
    later: a('Can’t chase anyone right now', 'ok i’ll keep watching the thread'),
    decline: a('I don’t do bounties', 'ok mysterious drifter'),
    ask: a('Who’s paying a bounty?', 'like 30 people venmoing $2 out of spite'),
    won: w(['30 people just venmoed. one wrote “for justice and snacks”']),
    lost: w(['the bounty rolls over. so does my disappointment. in them, not u']),
  },
]);

const joyride = by(TEO, [
  {
    open: ['somebody’s “friend” just took their car for a joyride', 'the owner is right there losing it. help?'],
    accept: [a('I’ll help get it back', 'friendship is so beautiful and so fragile')],
    later: a('Hit me up later', 'ok. the friendship may not survive'),
    decline: a('Staying out of their drama', 'it is extremely their drama'),
    ask: a('Why do they hang out with this friend?', 'they have history. and split a costco membership'),
    won: w(['car’s back. they’re hugging it out. or yelling. hard to tell from here']),
    lost: w(['car’s still out there. the group chat is in shambles']),
  },
  {
    open: ['do u want to be owed a favor for life', 'go help the person whose car just got borrowed without the asking part'],
    art: 'car',
    accept: [a('I love lifelong favors. On my way', 'knew that would work')],
    later: a('In a minute maybe', 'the car is leaving in this minute but ok'),
    decline: a('I have enough favors. Pass', 'no one has enough favors'),
    ask: a('Chase it or pick up the owner?', 'chase if u want it fast. pick them up if u want it back in one piece', 'they know how to talk the thief down'),
    won: w(['favor banked. they’re naming a houseplant after u']),
    lost: w(['it’ll turn up. cars that ugly always turn up']),
  },
  {
    open: ['joyrider alert 🚨', 'owner is waving at cars like it’s the last chopper out'],
    accept: [a('This is the last chopper. On my way', 'rotor noises')],
    later: a('The chopper needs a minute', 'refuel faster'),
    decline: a('No, the chopper is off duty', 'grounded. tragic'),
    ask: a('Does it matter if the car gets dented?', 'they pay more if it comes back pretty'),
    won: w(['clean extraction. or at least an extraction']),
    lost: w(['we don’t talk about this mission']),
  },
]);

prankChase.push(...by(TEO, [
  {
    open: ['the neighborhood chat is losing its mind about some prankster in a car', 'u have a car. connect the dots'],
    accept: [a('Dots connected. I’m on it', 'bump them or ride their tail and honk till they crack')],
    later: a('Not right now, Teo', 'a minute is how pranks happen but ok'),
    decline: a('I’m not chasing strangers today', 'mature. boringly mature'),
    ask: a('What did they even do?', 'depends who u ask. one lady just typed “UNACCEPTABLE” nine times'),
    won: w(['the lady typed “acceptable” once. huge']),
    lost: w(['she’s at fourteen unacceptables']),
  },
]));

stranded.push(...by(TEO, [
  {
    open: ['someone messaged the page that their car died', 'and ur like right next to it'],
    accept: [a('I see it. I’ll go help', 'ur a saint')],
    later: a('Can’t stop this second', 'they’ll cope. someone always has cables'),
    decline: a('Last time I touched an engine it got worse. No', 'self awareness. love that'),
    ask: a('What if I don’t know anything about cars?', 'nobody in champaign knows anything about cars', 'u just look under the hood and go “yep”'),
    won: w(['they posted “whoever that was i love you”', 'i’m taking 10% credit']),
    lost: w(['they called their dad. dads are the original roadside assistance']),
  },
]));


const book: Book = {
  contacts: [
    { id: KENDRA, name: 'Kendra (Dispatch)', about: 'Runs food delivery dispatch from a windowless office', color: 'orange', glyph: 'food' },
    { id: ODALYS, name: 'Odalys', about: 'Campus mail clerk with the strangest parcels', color: 'brown', glyph: 'mail' },
    { id: PIP, name: 'Pip', about: 'Throws parties, forgets every name', color: 'pink', glyph: 'drink' },
    { id: INES, name: 'Ines (Robotics)', about: 'Engineer. Built Biscuit the book rover', color: 'green', glyph: 'gear' },
    { id: DEZ, name: 'Dez', about: 'Moves cars, hauls stuff, books stunt shows', color: 'teal', glyph: 'key' },
    { id: ROBIN, name: 'Robin (Veo)', about: 'Upbeat Veo crew lead. Loses everything but bikes', color: 'mint', glyph: 'bike' },
    { id: ODESSA, name: 'Nurse Odessa', about: 'Patches up clumsy students', color: 'cyan', glyph: 'cross' },
    { id: MOSS, name: 'Sergeant Moss', about: 'Campus patrol. Tired of pranksters', color: 'indigo', glyph: 'shield' },
    { id: OKAFOR, name: 'Chief Okafor', about: 'Fire chief with one volume', color: 'red', glyph: 'flame' },
    { id: JUNIPER, name: 'Marshal Juniper', about: 'Grand marshal of every parade', color: 'purple', glyph: 'star-fill' },
    { id: TEO, name: 'Teo', about: 'Runs the Campustown sightings page', color: 'yellow', glyph: 'eye' },
  ],
  byId: {
    'errands-mail': mail,
    'errands-party': party,
    'errands-rover': rover,
    'veo-shift': veo,
    'veo-rescue': rescue,
    'delivery-downtown-champaign': downtownChampaign,
    'delivery-downtown-urbana': downtownUrbana,
  },
  byKind: {
    delivery,
    errand_parcel: mail,
    errand_drink: party,
    errand_books: rover,
    bookrun,
    car_errand: pickup,
    furniture_delivery: moving,
    auto_repair: stranded,
    bike_share: veo,
    paramedic: medic,
    pursuit: patrol,
    chase: prankChase,
    firefighter: fire,
    parade_escort: parade,
    sprint_chase: chase,
    bike_chase: bikeChase,
    parcel_favor: favor,
    item_search: search,
    getaway,
    joyride_chase: joyride,
  },
  chat: {
    [KENDRA]: [
      a('How’s the rush?', 'Someone ordered one taco and paid more in fees than the taco. So, normal'),
      a('Ever take a day off?', 'Took one in March. Came back to 200 messages and a guy named Kyle running things', 'There is no Kyle anymore'),
      a('What’s the weirdest order you’ve seen?', 'Forty pounds of ice to the Morrow Plots. No note'),
      a('Any tips for tips?', 'Don’t eat their fries. They count. People who order fries always count'),
      r('😂', 'Is Zip still around?', 'Unfortunately {he@world.zip} stretched {his@world.zip} way into my nightmares'),
    ],
    [ODALYS]: [
      a('How long have you worked here?', 'Long enough to have delivered the acceptance letter of someone’s father.', 'He still owes a library book, I expect.'),
      a('What’s the strangest thing anyone mailed?', 'A single snow globe with a note saying “you know what you did.” No return address.'),
      a('Slow day?', 'Delightfully. I’ve alphabetized the rubber bands.'),
      a('Do you ever get mail yourself?', 'Seed catalogs, dear. And jury duty.'),
      r('❤️', 'Thanks for always having work for me', 'Thank you for having legs, dear.'),
    ],
    [PIP]: [
      a('Do you remember my name?', 'YES', 'it’s in my phone so that counts'),
      a('Who’s hosting this weekend?', 'me. my roommate doesn’t know yet. act surprised when she finds out'),
      a('How many cups do you own', 'own is a strong word. possess'),
      r('😂', 'You should try name tags', 'i did. everyone drew fake mustaches on them and now i only know “steve”'),
      a('What’s your major?', 'communications!!', 'i know. i KNOW'),
    ],
    [INES]: [
      a('How’s Biscuit?', 'He learned to open the lab door. I’m being told this is a milestone by people who are scared.'),
      a('Are you sleeping?', 'I got 40 minutes in a Grainger booth. The guy next to me was soldering in his sleep.'),
      a('Will Biscuit ever get brakes?', 'Brakes are a solved problem. I’m interested in unsolved problems.'),
      a('What are you building next?', 'A second Biscuit.', 'So the first one has a friend and stops imprinting on the vending machine.'),
      r('👍', 'You’re kind of a genius', 'Kind of is accurate. Put it on my poster.'),
    ],
    [DEZ]: [
      a('How’s business?', 'business is good. overhead is a lanyard'),
      a('You ever go to class?', 'I go to the class that matters', 'it’s econ. I’m failing it. unrelated'),
      a('What’s your actual major?', 'supply chain. I am the supply chain'),
      a('Teach me to drift sometime', 'find an empty lot and some humility. then call me'),
      r('👍', 'Still laminating those flyers?', 'every one. new batch has a real car on it. growth'),
    ],
    [ROBIN]: [
      a('How many bikes are out there?', 'All of them! Somewhere! That’s the challenge!'),
      a('Do you ever take the bus?', 'The 22 Illini and I have an understanding. I wave at it!'),
      a('Best place to ride?', 'Down by the Arboretum when the light gets gold. Don’t tell my manager I said a feeling.'),
      a('Do you have your keys?', 'Yes!', 'Checking.', 'The bikes are all accounted for, which is what matters!'),
      r('❤️', 'Thanks for the shifts, Robin', 'Thank YOU! You’re in the newsletter. Page one. There’s one page!'),
    ],
    [ODESSA]: [
      a('Quiet day at the clinic?', 'Hush. You never say that word, sweetheart.'),
      a('What’s the most common injury?', 'Freshmen carrying everything in one trip. Every August, like geese.'),
      a('Any health advice?', 'Sleep, water, and look both ways on Green Street. Then look again, because of the buses.'),
      a('How do you stay so calm?', 'Thirty years of people telling me they fell. Nobody falls that interestingly.'),
      r('❤️', 'Thanks for looking after everyone', 'Someone has to. Now sit up straight.'),
    ],
    [MOSS]: [
      a('How’s the cocoa?', 'Cold. It’s always cold. I’ve made peace.'),
      a('Ever thought about retiring?', 'Every day at 8:05. Then somebody glitters a statue.'),
      a('Who’s the worst prankster you’ve seen?', 'Kid in 2011 filled the fountain with noodles. Never caught him. I see him at the farmers market. He nods.'),
      a('Any advice for staying out of trouble?', 'Don’t be where trouble is. You won’t listen.'),
      a('Do you like your job, Sarge?', '...Ask me after homecoming.'),
    ],
    [OKAFOR]: [
      a('How’s the mustache?', 'MAGNIFICENT. Thanks for asking.'),
      a('What’s cooking at the station?', 'Chili. It’s always chili. On my birthday we put a candle in it.'),
      a('Any fire safety tips?', 'Don’t microwave foil. Don’t microwave a fork. Honestly, look at the microwave with suspicion.'),
      a('Were you ever scared on the job?', 'Once. Goose in the station. We don’t discuss the goose.'),
      r('‼️', 'CHIEF!', 'KID!'),
    ],
    [JUNIPER]: [
      a('How many parades have you run?', 'Two hundred and six! Two hundred and five if you ask the fire marshal.'),
      a('Favorite float ever?', 'A sixteen-foot teapot in 2019. It whistled. Several dogs enrolled.'),
      a('What’s the sash for?', 'Authority, darling. And pockets are for cowards.'),
      a('Got any hobbies besides parades?', 'Smaller parades. In my kitchen. For the cat.'),
      r('❤️', 'You put on a great parade', 'Stop it. Continue!'),
    ],
    [TEO]: [
      a('Anything happening?', 'a guy on green st is trying to carry 3 pizzas and a floor lamp. monitoring'),
      a('Who even are you?', 'just a {guy=gal|guy@} with a phone and no hobbies. this is the hobby'),
      a('How do you hear about everything?', 'i have 31 group chats and notifications on for all of them. i haven’t known peace since sophomore year'),
      a('Have you posted about me?', 'only the flattering angles. there were two'),
      a('What’s the gossip?', 'a frat on fourth street bought a bouncy castle with the dues', 'the treasurer has gone silent'),
    ],
  },
};

export default book;
