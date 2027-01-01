import { LOOKS, teller, wearing } from './story.ts';

const S = teller('star');

export const STAR = [
  S('disguise', 'Star in disguise', 'Sunglasses and a fake mustache', [
    ['it’s me. you know who. keep it quiet', 'i’m in disguise. look for the mustache'],
    'Act like you don’t know me!',
    '{to}! The fans can’t know I’m here.',
    ['I’m in disguise. Do you like the mustache?', 'It’s on upside down? Bold. Artistic.', 'Nobody suspects a thing. Except everyone.'],
    ['Magnificent! You get a backstage pass.', 'Lovely ride, darling.', 'Next tour, I’m walking.'],
    ['Fast, smooth, discreet. A legend.', 'Kept my secret. Mostly.', 'My mustache fell off.'],
  ], { look: LOOKS.star, say: { ouch: 'My mustache!', horn: 'Don’t draw attention! Okay, a little.' } }),

  S('owl-voice', 'Voice actor', 'Sounds oddly familiar', [
    ['you might know my voice', 'i’m the owl in the cereal ads'],
    'Hoo-hoo! Over here!',
    '{to}, darling. The meet-and-greet awaits.',
    ['I voiced a cartoon owl for twenty years.', 'People still hoot at me in airports.', 'My own mother asks me to do the voice.'],
    ['Iconic. I’m hooting for you.', 'Hoo-ray. Thank you, dear.', 'A deeply un-owl ride.'],
    ['Who’s the best driver? You. Hoo.', 'A wise enough ride.', 'Night-owlmare.'],
  ], { look: wearing('#a0522d'), say: { stunt: 'Hoo-HOO-hoo!', late: 'Owls are punctual!' } }),

  S('tv-chef', 'TV chef', 'Wearing chef whites and confidence', [
    ['filming my cooking show today!', 'please get me there unscrambled'],
    'Ah, my chauffeur!',
    '{to}! My cooking show films today.',
    ['Forty million viewers.', 'I’ve never actually cracked an egg.', 'They add the eggs in post.'],
    ['Chef’s kiss! To you and your car!', 'Delicious drive. Thanks!', 'I’d send that ride back.'],
    ['Five stars. Michelin would agree.', 'Comfort food of a ride.', 'Raw in the middle.'],
  ], { look: LOOKS.cook, say: { ouch: 'My signature dish!', slow: 'Simmer! We’re at a boil!' } }),

  S('new-single', 'Pop sensation', 'Humming an unreleased chorus', [
    ['debuting a new single today!!', 'need to arrive glowing'],
    'Hi hi! No photos! Okay, one.',
    '{to}! I’m debuting a new single.',
    ['It’s called “Backseat Heart.”', 'Or it will be, if this ride is cute.', 'Right now the bridge is just me saying your name.'],
    ['You’re in the music video!', 'Sweet ride. Maybe a bridge credit.', 'I’m calling it “Never Again.”'],
    ['Platinum-certified driver.', 'Catchy enough.', 'Skipped.'],
  ], { look: wearing('#ff4fa0'), say: { stunt: 'That’s the key change!', late: 'The drop waits for no one!' } }),

  S('astronaut', 'Retired astronaut', 'Looking wistfully at the sky', [
    ['i’ve been to space. twice', 'running late on earth though'],
    'Greetings, ground control!',
    '{to}, please. Smooth as a launch.',
    ['People ask what space is like.', 'Quiet. Cramped. Lots of snacks in pouches.', 'So, a bit like this. Fewer pouches.'],
    ['A textbook landing!', 'Solid reentry. Thanks!', 'Houston, we had a problem.'],
    ['Out of this world.', 'Reached orbit eventually.', 'Abort. Abort.'],
  ], { look: wearing('#e8e8e8'), say: { slow: 'Reentry is cooler than this. Ease off.', stunt: 'We trained for this!' } }),

  S('influencer', 'Mega influencer', 'Filming the curb', [
    ['hiii! might film a lil in the car', '12 million followers say drive cute'],
    'Hi besties! Found my ride!',
    '{to}! Quick but smooth. For the content.',
    ['Hey besties, rate my ride!', 'They love you. Chat is going wild.', 'Someone asked if the car is single.'],
    ['Obsessed. Linking you in my bio!', 'Cute! Posting a story.', 'Deleted. All of it.'],
    ['No filter needed. Iconic.', 'Mid but make it charming.', 'Unfollowed in real life.'],
  ], { look: wearing('#f8a5c2'), say: { stunt: 'Chat, did you SEE that?', ouch: 'Not the content we want!' } }),

  S('author', 'Bestselling author', 'Signing a stranger’s receipt', [
    ['Book signing shortly. Do hurry.', 'Gracefully, of course.'],
    'Ah! The next chapter arrives.',
    '{to}. My readers are waiting.',
    ['I write thrillers about accountants.', 'The numbers never add up.', 'Every deduction hides a secret.'],
    ['A flawless ending!', 'A satisfying conclusion.', 'I’m writing you out.'],
    ['Couldn’t put it down. Gripping pace.', 'Solid middle chapters.', 'Derivative and jarring.'],
  ], { at: 'library', look: LOOKS.prof, say: { lost: 'An unexpected subplot.', ouch: 'Plot armor, please!' } }),

  S('hall-of-famer', 'Hall of famer', 'Signing autographs at the curb', [
    ['they’re honoring me at halftime', 'can’t be late to my own tribute'],
    'Hey! Over here, champ!',
    '{to}! They’re putting my name up today!',
    ['I once scored fifty points in one game.', 'Or fifteen. The banner says fifteen.', 'Let me have fifty for one car ride.'],
    ['Hall of fame driving!', 'Good hustle, champ!', 'I’m trading you.'],
    ['Retired this driver’s jersey number.', 'Strong role player.', 'Cut from the team.'],
  ], { at: 'stadium', look: LOOKS.navy, team: true, say: { slow: 'Easy, champ. Protect the ball.', late: 'Clock’s running out!' } }),

  S('alum-return', 'Famous alum', 'Gazing at buildings nostalgically', [
    ['visiting my old dorm!', 'i made it big. they still have my deposit'],
    'Oh my gosh, hi!',
    '{to}! I used to live there!',
    ['Before the fame, I lived on instant noodles.', 'Now I eat fancy noodles. Same noodles.', 'I’m getting my security deposit back. Personally.'],
    ['You’re part of my origin story now!', 'Thanks! Smells like memories.', 'This is why I left!'],
    ['Drove me home to my roots in style.', 'Nostalgic and only a little bumpy.', 'Keeping the deposit was less painful.'],
  ], { at: 'dorm', look: LOOKS.star, say: { near: 'There it is! My old window!' } }),

  S('one-hit', 'One-hit wonder', 'Everyone knows the one song', [
    ['surprise show tonight!', 'yes i’ll play THE song'],
    'You know me from the song!',
    '{to}! Surprise show!',
    ['I had one hit. Twenty years ago.', 'It’s about a sandwich.', 'Every night. The sandwich song.'],
    ['That ride was a hit!', 'Thanks! Sandwich song time.', 'Worse than my second album.'],
    ['A smash hit of a ride.', 'Radio-friendly.', 'B-side.'],
  ], { at: 'bar', look: wearing('#d4a017'), say: { horn: 'That’s the intro!', stunt: 'Key change!' } }),

  S('magician', 'Famous magician', 'You didn’t see me arrive', [
    ['look behind you. no, the other way', 'i’m at the pickup spot. or am i'],
    'Ta-da!',
    '{to}! And swiftly. Like magic.',
    ['Pick a card. Any card. In your mind.', 'Was it... the seven of hearts?', 'No? It will be later.'],
    ['Presto! Wonderful!', 'A fine illusion. Thank you.', 'I’d like to disappear now.'],
    ['Pure magic.', 'A neat trick.', 'I saw the wires.'],
  ], { at: 'station', look: wearing('#4a0e4e'), say: { lost: 'Misdirection! I respect it.', ouch: 'That trick needs rehearsal!' } }),

  S('late-show', 'Late-night host', 'Practicing a monologue', [
    ['taping a late show monologue', 'need a smooth, fast ride for my nerves'],
    'Welcome to the show! Hi!',
    '{to}! We’ve got a show to do!',
    ['So! What’s the deal with campus squirrels?', 'They don’t pay tuition. They don’t pay rent.', 'I’ll work on it.'],
    ['We’ll be right back! Thank you!', 'Great crowd. Goodnight!', 'Cut to commercial!'],
    ['Tonight’s top guest.', 'Good for a chuckle.', 'Didn’t make the edit.'],
  ], { when: 'night', look: LOOKS.sharp, say: { ouch: 'We’ll fix that in post!', idle: 'Dead air! Dead air!' } }),

  S('method-actor', 'Method actor', 'In character as a lighthouse keeper', [
    ['I am preparing for a role.', 'Address me only as Keeper.'],
    'Who goes there?!',
    'To {to}. The Keeper must reach the light.',
    ['I haven’t broken character in nine weeks.', 'My houseplants call me Keeper.', 'There is no lighthouse in Illinois. That’s the art.'],
    ['The Keeper is grateful.', 'Adequate passage.', 'The Keeper will remember this.'],
    ['A beacon of excellence.', 'Stormy but seaworthy.', 'Dashed upon the rocks.'],
  ], { wild: true, look: wearing('#e1b12c'), say: { ouch: 'Rocks! ROCKS!', horn: 'The foghorn calls!' } }),

  S('band-reunion', 'Reunited band', 'Matching jackets, frosted tips', [
    ['the band is back together!', 'for one night only. drive iconic'],
    'Your chariot awaits? No, ours!',
    '{to}! The reunion tour starts now!',
    ['We broke up over choreography.', 'Someone zigged. Someone zagged.', 'We’ve agreed to just sway.'],
    ['That’s a number one hit!', 'Thanks from the band!', 'We’re breaking up again.'],
    ['Drove in perfect harmony.', 'A little off-key, still fun.', 'Broke up the band. Again.'],
  ], { group: true, look: wearing('#e0e0e0'), crew: wearing('#c0c0c0'), say: { stunt: 'Choreography!', ouch: 'My frosted tips!' } }),
];
