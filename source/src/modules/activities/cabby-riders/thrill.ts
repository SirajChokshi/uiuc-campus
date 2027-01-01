import { LOOKS, teller, wearing } from './story.ts';

const S = teller('thrill');

export const THRILL = [
  S('coaster-league', 'Coaster critic', 'Stretching for G-forces', [
    ['ready for some SPEED?', 'i review rides. make it count'],
    'Let’s GO! Pick me!',
    'Take me to {to} and don’t baby it!',
    ['I ride roller coasters competitively.', 'There’s no league yet. I’m founding one.', 'Rule one: drifts count double.'],
    ['You’re the founding driver!', 'Decent ride. Needs a loop.', 'I’ve had wilder rides on an escalator.'],
    ['Would stand in line two hours for this.', 'Good coaster. Short on drops.', 'This was a carousel.'],
  ], { look: LOOKS.athlete, say: { stunt: 'THAT’S podium material!', slow: 'My league has minimum speeds!' } }),

  S('sonic', 'Human sonic boom', 'Warmed up vocally for whooping', [
    ['told my friends this car goes sonic', 'don’t make me a liar'],
    'Wooo! Over here!',
    '{to}! Make my hair blow back. Indoors!',
    ['I told my group chat you’re basically a jet.', 'They think I’m exaggerating.', 'I am exaggerating. Make it true!'],
    ['Sonic! I heard the boom!', 'Subsonic, but respectable.', 'I’m deleting that group chat.'],
    ['Broke the sound barrier and my expectations.', 'Brisk. Not quite sonic.', 'I’ve been passed by faster shopping carts.'],
  ], { look: wearing('#e84118', 'athlete'), say: { stunt: 'CLIP IT! Somebody clip it!', slow: 'The group chat is laughing!' } }),

  S('espresso', 'Overcaffeinated', 'Vibrating slightly', [
    ['FOUR ESPRESSOS. LET’S GO', 'sorry. caps lock is stuck. so am i'],
    'HI! HI! LET’S GO!',
    '{to}! I just drank four espressos!',
    ['Everything’s too slow today.', 'I read a whole textbook while you pulled up.', 'I can hear my own eyebrows growing.'],
    ['You matched my heart rate!', 'Okay! Good! Fine! Bye!', 'I could feel each individual second.'],
    ['Kept up with me. Impossible. Incredible.', 'Pretty fast. I was faster.', 'Decaffeinated driving.'],
  ], { look: LOOKS.light, say: { stunt: 'AGAIN! AGAIN!', idle: 'Why stop? Never stop!' } }),

  S('stunt-double', 'Stunt student', 'Wearing driving gloves for no reason', [
    ['i study stunt driving', 'academically. on video sites'],
    'Your student has arrived!',
    '{to}! Show me something for my reel.',
    ['I’m putting together a stunt reel.', 'So far it’s me reversing out of a driveway.', 'In slow motion it looks incredible.'],
    ['That’s going in the reel!', 'Some usable footage. Thanks!', 'I’m cutting this whole scene.'],
    ['Pure cinema.', 'Decent B-roll.', 'Straight to the blooper bin.'],
  ], { look: wearing('#222222'), say: { stunt: 'Oscar! Oscar for that!', slow: 'This is a dialogue scene. Speed up!' } }),

  S('wind-tunnel', 'Aero nerd', 'Holding a tiny wind gauge', [
    ['doing field research on drag', 'please provide drag'],
    'For science! Over here!',
    '{to}! Fast as you can. It’s for science.',
    ['My hypothesis: this will be awesome.', 'My method: you, driving very fast.', 'My control group walked.'],
    ['Hypothesis confirmed!', 'Promising preliminary results!', 'Hypothesis rejected.'],
    ['Peer review can’t stop this.', 'Statistically okay.', 'Data indistinguishable from standing still.'],
  ], { look: LOOKS.lab, say: { stunt: 'Significant findings!', slow: 'I need more data! Faster data!' } }),

  S('tailgate-hype', 'Hype captain', 'Already chanting', [
    ['GAME DAY. bring the energy', 'i’ve been yelling since 7am'],
    'LET’S GOOOO!',
    '{to}! Drive like we’re down by six!',
    ['I’m in charge of hype.', 'It’s self-appointed. Nobody stopped me.', 'Fourth quarter! No timeouts! Go!'],
    ['TOUCHDOWN! Or goal! Whatever! YES!', 'Solid drive! See you at the game!', 'That was a rain delay on wheels.'],
    ['MVP performance.', 'Made the playoffs.', 'Should be benched.'],
  ], { at: 'stadium', look: LOOKS.fan, say: { stunt: 'Highlight of the season!', horn: 'DEFENSE! DEFENSE!' } }),

  S('silent-disco', 'Bored bookworm', 'Needs excitement after eight hours of quiet', [
    ['i’ve been whispering for eight hours', 'need the opposite of a library NOW'],
    'I CAN TALK NOW! HI!',
    '{to}! I’ve been quiet all day. Make some noise!',
    ['Eight hours in the silent section.', 'I got shushed for turning a page.', 'Now I want to hear tires sing!'],
    ['THAT was worth the wait!', 'Pretty good. My ears are awake.', 'The library was louder.'],
    ['The opposite of a library. Perfect.', 'Moderately loud fun.', 'Shh. Too quiet.'],
  ], { leaving: 'library', look: LOOKS.student, say: { stunt: 'NO SHUSHING HERE!', horn: 'HONK! It’s allowed!' } }),

  S('drift-gamer', 'Racing gamer', 'Holding an imaginary steering wheel', [
    ['top of the leaderboard in kart racing', 'show me how it’s done in real life'],
    'Player two has entered!',
    '{to}! Drift like there’s a boost at the end!',
    ['In my game you get a boost out of every drift.', 'Is that real? Don’t tell me if it’s not.', 'Watch out for banana peels.'],
    ['New high score!', 'Not bad for a beginner!', 'I’m going back to karts.'],
    ['First place, no contest.', 'Middle of the pack.', 'Drove like the tutorial was on.'],
  ], { at: 'dorm', look: wearing('#3d8bff', 'student'), say: { stunt: 'BOOST! Did you feel the boost?', slow: 'Did you pick the slow kart?' } }),

  S('adrenaline-tour', 'Visiting daredevil', 'In town for one day only', [
    ['one day in town. show me the fast way', 'my guidebook says “flat.” prove it wrong'],
    'Adventure! This way!',
    'To {to}! Give me the thrilling tour!',
    ['Everyone said the Midwest was flat.', 'Flat means fast. That’s just physics.', 'I want a story for the folks back home.'],
    ['Best stop on the whole trip!', 'Fun! I’ll mention it.', 'I’m telling everyone it’s flat.'],
    ['Five stars from a seasoned traveler.', 'Worth a detour.', 'Flat in every sense.'],
  ], { at: 'station', look: LOOKS.visitor, say: { stunt: 'That’s the postcard!', slow: 'Is this the scenic portion?' } }),

  S('dance-warmup', 'Pregame dancer', 'Stretching for the dance floor', [
    ['need to get hyped before dancing', 'consider this my warm-up song'],
    'Let’s ride!',
    '{to}! Get my adrenaline up!',
    ['I only dance well after a thrill.', 'Otherwise I just sort of sway apologetically.', 'Drift and I’ll do the worm. Not in here.'],
    ['I’m READY. Watch out, dance floor!', 'Warmed up enough. Thanks!', 'I’ll be swaying apologetically.'],
    ['Better than the DJ.', 'Good opener.', 'Killed the vibe.'],
  ], { at: 'bar', look: wearing('#ff3fa4'), say: { stunt: 'THAT drop!', slow: 'Where’s the beat? Faster!' } }),

  S('night-rider', 'Midnight rider', 'Can’t sleep. Wants velocity', [
    ['can’t sleep. want speed', 'the empty roads are calling'],
    'Night ride! Let’s go!',
    '{to}! Punch it!',
    ['Something about the city at night.', 'The lights. The quiet. The total lack of traffic.', 'I feel like I’m in a movie trailer.'],
    ['In a world... where you’re the best. Bye!', 'Good trailer. Thanks!', 'Straight to streaming.'],
    ['Cinematic night driving.', 'Enjoyable feature.', 'Fell asleep in the second act.'],
  ], { when: 'night', look: wearing('#1e1e2e'), say: { stunt: 'Roll credits!', slow: 'Trailers are faster than this!' } }),

  S('chaos-gremlin', 'Agent of chaos', 'Grinning too widely', [
    ['hehe. pick me', 'i have no plans. only velocity'],
    'Hehehe! Hi!',
    '{to}! Take the most ridiculous way!',
    ['My last driver called me “a lot.”', 'Then they rated me one star. Then they blocked me.', 'Anyway! Can this car do a flip?'],
    ['You’re my favorite now! Hehe!', 'Fun! Do a flip next time.', 'Boring. I’m walking into the wind.'],
    ['hehehehe. five stars.', 'needed more chaos.', 'too normal.'],
  ], { wild: true, look: wearing('#7ed321'), say: { stunt: 'HEHEHE! MORE!', ouch: 'Hehe! Ow. Hehe!', slow: 'Faster faster faster!' } }),

  S('bucket-list', 'Bucket list crew', 'Checking off a bucket list', [
    ['bucket list item: ride like an action movie', 'we’re very serious about this list'],
    'The crew is READY!',
    '{to}! This is number twelve on our list!',
    ['Number eleven was “eat a watermelon.”', 'We did that this morning.', 'In hindsight, the order was wrong.'],
    ['NUMBER TWELVE! CHECK!', 'Counts! It counts!', 'We’re crossing that off. Unchecked.'],
    ['Legendary. Item twelve complete.', 'Worthy of the list.', 'Watermelon regrets.'],
  ], { group: true, look: LOOKS.athlete, crew: wearing('#ff9f1c', 'athlete'), say: { stunt: 'THAT’S THE ONE!', slow: 'The list demands speed!' } }),

  S('improv-troupe', 'Improv troupe', 'Saying “yes, and” to traffic', [
    ['improv team here! surprise us', 'yes, AND drive fast'],
    'Yes, AND it’s our ride!',
    '{to}! Give us a scene, driver!',
    ['Okay, scene: we’re getaway drivers.', 'What did we steal? A single perfect grape.', 'And the grape... is the mayor.'],
    ['And SCENE! Incredible!', 'Good scene! A little long.', 'No. Just no. We broke the one rule.'],
    ['Yes, and five stars.', 'Strong choices, weak ending.', 'Denied every offer.'],
  ], { group: true, look: wearing('#111111'), say: { stunt: 'YES, AND?!', lost: 'Plot twist! We love it!' } }),
];
