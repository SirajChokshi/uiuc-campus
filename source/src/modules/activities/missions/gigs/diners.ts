import type { Anim, Appearance } from '../../../characters/api.ts';

export type Byes = [string, string, string];

export interface DinerType {
  who: string;
  tag: string;
  hurry?: number;
  text: string;
  hail: string;
  bye: Byes;
  also?: string;
  look?: Partial<Appearance>;
  waits?: Anim;
}

export const REGULARS: DinerType[] = [
  { who: 'Marathoner', tag: 'Post-workout', hurry: 0.9, look: { outfit: 'athlete', backpack: false }, waits: 'catch_breath',
    text: 'I ran 13 miles to deserve this. Respect the miles.', hail: 'Carbs! Over here!',
    also: 'That handoff belongs in a relay final.', bye: ['What pace was that? Join my club. Now.', 'Negative split, decent. Thanks!', 'I could’ve jogged there. Backwards.'] },
  { who: 'Frazzled coder', tag: 'Deadline crunch', hurry: 0.9, waits: 'phone',
    text: 'My code compiled first try. I’m afraid to leave.', hail: 'The food loaded!',
    also: 'I named a bug after you. Affectionately.', bye: ['Zero latency. No notes.', 'It arrived without errors. Must be nice.', 'Even my code runs faster than that.'] },
  { who: 'Starving student', tag: 'Starving', hurry: 0.95,
    text: 'I just ate a cereal box. The box.', hail: 'FOOD! Blessed food!',
    also: 'Sorry I bit the receipt. Best day ever.', bye: ['I love you. I mean it. Go.', 'Yes. Good. Goodbye.', 'I aged a full semester out here.'] },
  { who: 'Overworked TA', tag: 'Grading night', hurry: 0.9,
    text: '200 essays left. One of them quoted me. Wrongly.', hail: 'A courier! Finally!',
    also: 'Extra credit. No rubric needed.', bye: ['A-plus. I never give A-pluses.', 'Solid B. See me about the footnotes.', 'I’d mark this late, but I’m too hungry.'] },
  { who: 'Study group scout', tag: 'Study group', hurry: 0.85, waits: 'hands_on_hips',
    text: 'We’ve talked for 3 hours. Studying starts when you arrive.', hail: 'Guys! Provisions!',
    also: 'Meeting adjourned. Nobody read. Worth it.', bye: ['The group voted. You’re one of us.', 'Fuel! Now someone open a book.', 'Half the group went home. More for me.'] },
  { who: 'Club treasurer', tag: 'Club meeting', hurry: 0.85,
    text: 'Please keep the receipt. The budget is sacred.', hail: 'Expense report, incoming!',
    also: 'Line item approved: “hero.”', bye: ['Fiscally and spiritually excellent.', 'Approved unanimously. Enjoy your tip.', 'This goes in the minutes.'] },
  { who: 'Philosophy major', tag: 'Big questions', hurry: 0.75, waits: 'talk',
    text: 'If I order food and don’t watch, does it exist?', hail: 'Proof! You exist!',
    also: 'Your speed raises wonderful questions.', bye: ['I eat, therefore I am. Brilliant.', 'Existence confirmed. Thank you.', 'Time is an illusion. A long one.'] },
  { who: 'Sneaky roommate', tag: 'Top secret', hurry: 0.9, waits: 'phone',
    text: 'Don’t ring. My roommate thinks I’m cooking tonight.', hail: 'Shh! Quick!',
    bye: ['Fast and silent. My compliments to me.', 'Okay. I made this. We agree?', 'They smelled it. Now we share.'] },
  { who: 'Map lover', tag: 'Watching the map', hurry: 0.85, waits: 'phone',
    text: 'I’m watching your little dot. Go, dot, go!', hail: 'It’s the dot!',
    also: 'I screenshotted your route. Art.', bye: ['Best dot I’ve ever followed.', 'You look taller than your dot.', 'Your dot took the scenic route.'] },
  { who: 'Theater kid', tag: 'In character', hurry: 0.8, look: { outfit: 'casual', backpack: false }, waits: 'talk',
    text: 'Wherefore art thou, lunch?', hail: 'Hark! Sustenance!',
    also: 'Standing ovation for the courier!', bye: ['A triumph! Bow with me!', 'A charming performance. Thank you!', 'That was a three-act wait.'] },
  { who: 'Betting roommate', tag: 'Bet on you', hurry: 0.95,
    text: 'I bet my roommate you’d be here in record time.', hail: 'Get over here!',
    bye: ['Pay up, roommate! Oh, this is sweet.', 'Too close to call. Snacks settle it.', 'That’s it. I’m doing dishes all week.'] },
  { who: 'Napper', tag: 'Just woke up', hurry: 0.75, waits: 'idle',
    text: 'Ordered this before a nap. What day is it?', hail: 'Is this real?',
    bye: ['So fast I’m still in my dream.', 'Wait, my dream food was real? Nice.', 'I napped twice. Thanks though.'] },
  { who: 'Football superfan', tag: 'Game day', hurry: 0.9, look: { shirt: '#ff5f05', backpack: false }, waits: 'cheer_pump',
    text: 'Protect the ball. I mean the bag.', hail: 'Over here, champ!',
    bye: ['TOUCHDOWN! That’s going in the highlights.', 'First down. Solid gain.', 'We need a replay review on that one.'] },
  { who: 'Stats major', tag: 'Running numbers', hurry: 0.85,
    text: 'Based on my model, you’re due right about now.', hail: 'Data point arriving!',
    bye: ['Two standard deviations early. Gorgeous.', 'Right on the mean. Comforting.', 'You’re an outlier. I’m removing you.'] },
  { who: 'Band kid', tag: 'After rehearsal', hurry: 0.85, look: { shirt: '#13294b' },
    text: 'I’ve marched six miles. You can do one block.', hail: 'Ten-hut! Lunch!',
    bye: ['Right on the beat. Bravo!', 'Half a count late, but who’s counting.', 'Way off tempo. Still eating it.'] },
  { who: 'Plant parent', tag: 'Can’t leave', hurry: 0.75, waits: 'idle',
    text: 'Can’t come out far. My fern is going through a lot.', hail: 'Oh good, hi!',
    bye: ['The fern and I both perked up.', 'Lovely. I’ll share a crumb with Fern.', 'Fern wilted a little. So did I.'] },
  { who: 'Blanket burrito', tag: 'Staying in', hurry: 0.8, look: { outfit: 'casual', backpack: false }, waits: 'idle',
    text: 'Leaving my room was a big step for me today.', hail: 'Outside is so bright.',
    bye: ['Back to my cocoon. Bless you.', 'Worth putting on shoes.', 'Those were outdoor minutes I’ll never get back.'] },
  { who: 'Grad student', tag: 'Year six', hurry: 0.8, waits: 'hands_on_hips',
    text: 'Writing one sentence of my thesis until you arrive.', hail: 'Is that for me?',
    also: 'You’re going in my acknowledgments.', bye: ['Faster than my entire thesis.', 'Still on the same sentence. Thanks.', 'At least something got finished today.'] },
  { who: 'Food critic', tag: 'Reviewing you', hurry: 0.85,
    text: 'I’ll be reviewing the handoff. Posture matters.', hail: 'Approach, courier.',
    bye: ['Exquisite posture. Brisk. A revelation.', 'Competent. A touch earnest.', 'The bag arrived with notes of regret.'] },
  { who: 'Gamer', tag: 'Can’t pause', hurry: 0.95, look: { outfit: 'casual', backpack: false },
    text: 'My team thinks I’m getting a charger. Hurry!', hail: 'Quick, quick, quick!',
    bye: ['Fastest respawn ever. Legendary.', 'Okay, only lost one round. Worth it.', 'They kicked me. You’re on my team now.'] },
  { who: 'Locked-out student', tag: 'Locked out', hurry: 0.85, look: { backpack: false }, waits: 'hands_on_hips',
    text: 'I’m locked out. Feed me while I wait.', hail: 'You have food! I have nothing!',
    bye: ['Best thing to happen on this sidewalk.', 'Now I just need a key and a fork.', 'I missed my whole afternoon out here.'] },
];

const special = (who: string, tag: string, text: string, hail: string, bye: Byes, more: Partial<DinerType> = {}): DinerType => ({ who, tag, text, hail, bye, ...more });

export const RUSHED: DinerType[] = [
  special('Double-booked', 'Rush order', 'I have four minutes and two places to be.', 'Throw it at me!',
    ['I have time to chew! Chewing!', 'Just made it. Thanks a lot!', 'Guess I’m eating in the hallway.']),
  special('Panicked presenter', 'Rush order', 'I present next. My stomach is louder than the projector.', 'Over here! Hurry!',
    ['Fed and fearless. I’m going to crush this.', 'Thirty seconds to eat. I accept.', 'I’ll chew during the questions.']),
  special('Hangry roommate', 'Rush order', 'My roommates sent me outside until I’m fed.', 'ME! GIVE!',
    ['I’m a delight again. Tell everyone.', 'Okay. My anger is at medium.', 'This better be incredible.']),
  special('Bus catcher', 'Rush order', 'My bus leaves soon and I’m not boarding hungry.', 'Here! I’m right here!',
    ['Window seat AND lunch. Hero.', 'Boarding with my mouth full. Thanks!', 'The next bus and I will be close.']),
  special('Overachiever', 'Rush order', 'I scheduled lunch in a ninety-second gap.', 'You’re in my calendar!',
    ['Ahead of schedule. I’ll color you green.', 'Right on the block. Moving on.', 'You’ve wrecked my whole spreadsheet.']),
  special('Group project lead', 'Rush order', 'Project due in four minutes. My part is the snacks.', 'Snacks! Over here!',
    ['You’re getting author credit.', 'My contribution has landed!', 'Typical group work. Late but here.']),
  special('Fake chef', 'Rush order', 'I told my guests I cooked. Be invisible.', 'Act like scenery!',
    ['You’ve never met me. Go!', 'Compliments to the chef. Me.', 'They think I was slow-cooking. Phew.']),
];

export const STROLLERS: DinerType[] = [
  special('Step counter', 'On the move', 'I need 2,000 more steps. Find me.', 'Keep up!',
    ['Caught me AND closed my rings!', 'You added 300 steps. Thanks!', 'I lapped myself twice waiting.']),
  special('Phone pacer', 'On the move', 'On a call with my mom. I’m pacing. Come find me.', 'Mom, the food’s here!',
    ['Mom says you look very fast. Five stars.', 'Mom says thank you. And sit up straight.', 'Even Mom asked where you were.']),
  special('Lost freshman', 'On the move', 'Not sure where I am. I’m near a building.', 'Do you know where we are?',
    ['You found me! Can I follow you?', 'Great. Now how do I get home?', 'I’ve seen this tree nine times.']),
  special('Memorizer', 'On the move', 'I memorize while I walk. Mitochondria. Somewhere outside.', 'The powerhouse arrived!',
    ['I’ll remember this for the exam.', 'Thanks! Now where was I? Enzymes.', 'I forgot three chapters waiting.']),
];

export const JOGGERS: DinerType[] = [
  special('Step-count rival', 'Keep up', 'I need 400 more steps to beat my dad. Keep up!', 'Dad checks at six!',
    ['Caught me AND beat my dad!', 'Okay, a few steps short, but worth it.', 'Well, I crushed my dad waiting for you.']),
  special('Tour guide', 'Keep up', 'Leading a campus tour. Can’t stop or I lose them.', 'And on your left, lunch!',
    ['Folks, observe the fastest courier on campus.', 'Quick snack break, everyone!', 'This is where we famously waited.']),
  special('Daydream jogger', 'Keep up', '...did I order this? Oh. Yes. I’m jogging.', 'Is this for me?',
    ['Wow. Past me had great ideas.', 'Thanks! Where was I going?', 'I forgot I ordered. Happy surprise.']),
  special('Cooldown jogger', 'Keep up', 'Mid-run. I can’t stop or my watch gets mad.', 'Catch me if you can!',
    ['You outran me holding lunch. Respect.', 'Okay, okay, you got me.', 'That was a lot of extra cardio.']),
  special('Running captain', 'Keep up', 'Captain’s rule: lunch gets delivered at pace.', 'Move those legs!',
    ['Nobody has ever caught me. Until lunch.', 'Good hustle. Hand it over.', 'I slowed down for you. A lot.']),
  special('Cross-country kid', 'Keep up', 'Tempo run. Deliver it in stride!', 'In stride! In stride!',
    ['Flawless exchange. Join the team.', 'Nice handoff, rookie.', 'We need to work on your splits.']),
];

export const PICKY: DinerType[] = [
  special('Combo architect', 'Special request', 'The pairing is everything. Don’t question the pairing.', 'Is it all there?',
    ['Every component. Piping hot. Genius.', 'The pairing lives. Thank you.', 'Late, but complete. I forgive.']),
  special('Surprise planner', 'Special request', 'It’s a surprise. Act natural. Extremely natural.', 'Act natural!',
    ['Flawless operation. You’re a natural.', 'Perfect. They suspect nothing.', 'They saw you coming a mile off.']),
  special('Apology sender', 'Special request', 'Forgot my best friend’s birthday. This is damage control.', 'Is the apology ready?',
    ['This will fix everything. Legend!', 'Okay. Groveling time.', 'Now I owe two apologies.']),
];

export const HOSTS: DinerType[] = [
  special('Birthday host', 'Handle with care', 'It’s a surprise party. Tilt nothing.', 'Gently! Gently!',
    ['Museum quality. I’m framing this.', 'Looks great. Into hiding, quick.', 'We’ll call it rustic.']),
  special('Date-night host', 'Handle with care', 'First date. This has to look effortless.', 'Easy with it!',
    ['Pristine. They’re going to love me.', 'Okay. Deep breath. Thank you.', 'Honesty it is. “The courier fell.”']),
  special('Party planner', 'Handle with care', 'This is the centerpiece. Carry it like a baby.', 'Slow hands!',
    ['Not a speck out of place. Beautiful!', 'Lovely. Nobody touch it.', 'Well. It’s abstract now.']),
];

export const CATERERS: DinerType[] = [
  special('Committee chair', 'Catering', 'We formed a subcommittee on lunch. It chose lunch.', 'Quorum! We have quorum!',
    ['Unanimous praise. A historic first.', 'The committee thanks you, four to three.', 'We’re tabling this. And eating it.']),
  special('Chess captain', 'Catering', 'They’ve stared at one pawn since noon. Feed them.', 'Check! I mean, hi!',
    ['Brilliant move. You’re my queen.', 'Solid opening. Thanks.', 'That took longer than our endgame.']),
  special('Event organizer', 'Catering', 'Forty people and one granola bar left.', 'The caterer!',
    ['Flawless. You’re on retainer.', 'The team thanks you. Loudly.', 'They ate the granola bar. And the mints.']),
  special('Frazzled intern', 'Catering', 'My boss said don’t mess this up. Please don’t.', 'Oh thank goodness!',
    ['I might get hired! Thank you!', 'Conference room, here I come.', 'I’ll say traffic. Lots of traffic.']),
  special('Club founder', 'Catering', 'Free food is our only recruitment plan.', 'Recruitment fuel!',
    ['Twelve new members already!', 'Snacks! Our club lives!', 'Everyone left except the treasurer.']),
  special('Lab manager', 'Catering', 'The lab meeting ran long. Morale is in your hands.', 'Supplies have arrived!',
    ['Peak morale. Publishing this.', 'Excellent. Data and dinner.', 'Morale is statistically low.']),
];

export const FRAGILE: Record<string, string[]> = {
  Cake: ['The frosting blinked!', 'A candle flew off!', 'The top tier leans now.'],
  Stack: ['Top pizza on the move!', 'The tower is swaying!', 'Cheese migration!'],
  Smoothies: ['Smoothie on your sleeve!', 'They truly have no lids!', 'Slosh!'],
  Shakes: ['Shake all over the tray!', 'Whipped cream airborne!', 'A cherry left the building!'],
  Dumplings: ['A dumpling burst!', 'The buns are rolling!', 'One escaped its wrapper!'],
  Ramen: ['Broth over the side!', 'A noodle made a break for it!', 'The egg is doing laps!'],
  Soup: ['Hot soup sloshed over!', 'Soup on the lid!', 'That soup had waves.'],
};

export const FRAGILE_WHAT: Record<string, string[]> = {
  Cake: ['a three-tier birthday cake', 'a cake shaped like a dorm', 'a four-layer anniversary cake'],
  Stack: ['a tower of six pizzas', 'a leaning tower of eight pizzas', 'five pizzas and one wobbly calzone'],
  Smoothies: ['four smoothies with no lids', 'a tray of very full smoothies', 'six smoothies and zero lids'],
  Shakes: ['a tray of milkshakes', 'five overflowing milkshakes', 'a pyramid of milkshakes'],
  Dumplings: ['twenty soup dumplings', 'a wobbly tower of steamer baskets', 'thirty jiggling soup dumplings'],
  Ramen: ['a bowl of ramen filled to the brim', 'a giant bowl of udon', 'four brimming bowls of pho'],
  Soup: ['a big pot of soup', 'an enormous vat of broth', 'a brimful tureen of soup'],
};
