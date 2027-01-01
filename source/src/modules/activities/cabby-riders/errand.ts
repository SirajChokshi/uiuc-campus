import { LOOKS, teller, wearing } from './story.ts';

const S = teller('errand');

export const ERRAND = [
  S('backpack', 'Forgot backpack', 'Suspiciously unencumbered', [
    ['might need one quick stop. that ok?', 'left my backpack with a friend again'],
    'Hi! Quick favor to ask!',
    '{to}, please. Mind a tiny stop on the way?',
    ['My backpack is at a friend’s place.', 'My friend is forgetful. So am I.', 'Between us we remember one whole thing.'],
    ['Above and beyond. Thank you!', 'Thanks for rolling with it!', 'I’ll walk off the confusion.'],
    ['Patron saint of forgetful people.', 'Good sport about detours.', 'Lost my train of thought AND my stop.'],
  ], { look: LOOKS.light, favor: ['Could we swing by and grab my backpack?', 'Backpack! I missed you so much.'] }),

  S('cactus', 'Cactus rescue', 'Worried about a cactus', [
    ['need to pick someone up on the way', 'he’s a cactus'],
    'Over here! Cactus business!',
    '{to}. Could we grab one thing on the way?',
    ['It’s my roommate’s emotional support cactus.', 'Long story. He went to a party without us.', 'His name is Spike. We were tired.'],
    ['Spike and I salute you!', 'Thanks! Spike says hi.', 'I’ve been through enough prickly stuff today.'],
    ['Went out of their way for a cactus. Hero.', 'Helpful, if a little thorny.', 'Pricklier than the cactus.'],
  ], { look: LOOKS.casual, favor: ['Can we stop and rescue Spike the cactus?', 'Got him! He’s prickly but thriving.'] }),

  S('lucky-pencil', 'Guilty borrower', 'Visibly guilty about a pencil', [
    ['i need to return something on the way', 'a pencil. it’s important to them'],
    'Here! Pencil courier!',
    'To {to}! But I owe someone a stop first.',
    ['I borrowed a friend’s lucky pencil.', 'They have a quiz today. I have guilt.', 'It’s chewed. Lovingly. By them. Mostly.'],
    ['Karma restored! Thank you!', 'Phew. Thanks for the lift.', 'My karma’s fine. My spine isn’t.'],
    ['Restored balance to the universe.', 'Decent karma.', 'This ride was bad luck.'],
  ], { when: 'day', look: LOOKS.student, favor: ['Quick stop to return a lucky pencil?', 'Pencil delivered. Guilt gone!'] }),

  S('coffee-first', 'Needs coffee', 'Not a person until caffeinated', [
    ['coffee. then destination', 'sorry. full sentences after coffee'],
    'Mmf. Hi.',
    '{to}. But coffee first. Please.',
    ['I’m running on fumes and optimism.', 'The optimism ran out an hour ago.', 'I tried to text my coffee order to my mom.'],
    ['You understand me. Truly.', 'Thanks. Human again. Ish.', 'Even the coffee couldn’t fix that.'],
    ['Essential to my continued functioning.', 'Got the job done.', 'Decaf behavior.'],
  ], { look: LOOKS.grad, favor: ['Could we stop for coffee? I’ll be quick.', 'Iced coffee acquired. I can see colors!'] }),

  S('permission-slip', 'Missing signature', 'Waving an unsigned form', [
    ['need one signature before i get there', 'one!! tiny!! signature!!'],
    'Hi! Form emergency!',
    '{to}, please. One stop for a signature?',
    ['This form needs my advisor’s signature.', 'I’ve been chasing them for three weeks.', 'I know their walking route now. In a normal way.'],
    ['Signed, sealed, delivered!', 'Bureaucracy wins again. Thanks!', 'I’d rather fill out the form twice.'],
    ['Signed off with full marks.', 'Form accepted.', 'Request denied.'],
  ], { when: 'day', look: LOOKS.student, favor: ['Can we stop so I can get a signature?', 'Signed! I could cry. I won’t. Maybe.'] }),

  S('costume-swap', 'Costume change', 'Half in costume', [
    ['need to grab the rest of my costume', 'i’m a pirate from the waist up'],
    'Ahoy! I mean, hi!',
    '{to}! But I need my other half first.',
    ['I’m going as a pirate astronaut.', 'Right now I’m just confusing.', 'People keep asking if I’m lost. Yes. Thematically.'],
    ['To the stars! And the seas! Thanks!', 'They’ll get the idea. Thanks!', 'That ride was the real disaster.'],
    ['Legendary side quest support.', 'Helped a pirate astronaut out.', 'Made me walk the plank.'],
  ], { look: wearing('#c0392b'), favor: ['Stop for the rest of my costume?', 'Helmet on. Arr. To infinity.'] }),

  S('library-snacks', 'Study supplier', 'In charge of snacks for six', [
    ['study group is waiting on me', 'and i promised snacks'],
    'Snack captain, reporting!',
    '{to}, please. Snack stop on the way?',
    ['I’m the snack captain of my study group.', 'It’s the only role I take seriously.', 'Last week I forgot and they studied anyway. Grim.'],
    ['The group will write songs about you!', 'Okay. Study time. Thanks!', 'My gummy worms are somewhere in your car.'],
    ['Kept six students fed and focused.', 'Reliable snack logistics.', 'Crumbs everywhere. Morale nowhere.'],
  ], { at: 'library', look: LOOKS.student, favor: ['Can we grab study snacks on the way?', 'Gummy worms! Productivity unlocked.'] }),

  S('face-paint', 'Face paint run', 'Half my face is orange', [
    ['need face paint before the game', 'only did half. ran out of blue'],
    'Go team! Over here!',
    '{to}! Quick stop for face paint first?',
    ['I ran out of blue halfway through.', 'Right now I look like a sunset.', 'A confused, one-sided sunset.'],
    ['Fully painted and ready! Let’s go!', 'Good enough for the upper deck!', 'My face slid off.'],
    ['True team player.', 'Solid assist.', 'Fumbled the face paint.'],
  ], { at: 'stadium', look: LOOKS.fan, favor: ['Can we stop for more face paint?', 'Blue acquired! I’m complete!'] }),

  S('borrowed-pan', 'Returning a pan', 'Carrying guilt, not the pan', [
    ['i have to return my neighbor’s pan', 'i borrowed it in september'],
    'Hi! Pan-related trip!',
    '{to}, please. But first, a pan.',
    ['I lent my neighbor’s pan to another friend.', 'It’s been on quite a journey.', 'I hear it made lasagna in three apartments.'],
    ['The pan is home. So am I. Thank you!', 'Home again. Thanks for the ride!', 'I think the pan had a smoother trip.'],
    ['Returned a pan and my honor.', 'Pan recovered.', 'Scrambled.'],
  ], { at: 'dorm', look: LOOKS.casual, favor: ['Could we pick up a borrowed pan?', 'The pan! It’s seen so much.'] }),

  S('forgot-gift', 'Forgot the gift', 'Empty-handed and panicking', [
    ['going to a birthday thing', 'i forgot the gift. and the card'],
    'Help! Birthday emergency!',
    '{to}! Stop for a gift on the way? Please?',
    ['What do you get someone who has everything?', 'And eleven dollars?', 'A candle says “I care.” A big candle says it louder.'],
    ['Gift AND on time. You’re a wizard!', 'They’ll love anything. Right? Thanks!', 'I’m the gift now. A shaken one.'],
    ['Saved a friendship for eleven dollars.', 'Crisis averted-ish.', 'Showed up late with a broken candle.'],
  ], { at: 'bar', look: LOOKS.casual, favor: ['Emergency gift stop? Two minutes!', 'One enormous candle. Nailed it.'] }),

  S('charger', 'Forgot charger', 'Phone at 3 percent', [
    ['phone at 3%. need my charger otw', 'if i vanish that’s why'],
    'Here! Battery critical!',
    '{to}. Can we grab my charger first?',
    ['Three percent. I’m in low power mode too.', 'I’ve dimmed my personality.', 'Wake me when we get to the charger.'],
    ['Fully charged! Emotionally!', 'Two percent. Worth it. Bye!', 'My phone died. And so did my patience.'],
    ['Brought me back to 100%.', 'Made it. Battery anxiety and all.', 'Drained me.'],
  ], { at: 'station', look: LOOKS.student, favor: ['Could we grab my charger on the way?', 'Charger! I live again!'] }),

  S('night-ice', 'Ice run', 'Hosting. Out of ice. Out of calm', [
    ['hosting people tonight. no ice', 'how do you run out of frozen water'],
    'Hi! Ice emergency!',
    '{to}, please! But I need ice first.',
    ['I invited a few people over.', 'A few became a lot.', 'Someone brought a trombone. I don’t know them.'],
    ['You’re invited! You won’t come, but you’re invited!', 'Okay, hosting time. Thanks!', 'The ice melted out of spite.'],
    ['Coolest driver in town.', 'Kept it chill.', 'Total meltdown.'],
  ], { when: 'night', look: LOOKS.casual, favor: ['Quick stop for a bag of ice?', 'Ice! I’m a legitimate host!'] }),

  S('mystery-box', 'Mysterious errand', 'Don’t ask about the box', [
    ['need to collect a package en route', 'no questions. ok one question'],
    'Act natural. Hi.',
    '{to}. We’ll need to make a stop. Discreetly.',
    ['You must be wondering about the box.', 'Everyone wonders about the box.', 'Fine. It’s a custom pillow of my own face.'],
    ['Discreet. Professional. Five stars.', 'The box and I thank you.', 'My face pillow deserves better.'],
    ['Handled sensitive cargo.', 'Asked zero questions. Mostly.', 'Shook my pillow face.'],
  ], { wild: true, look: wearing('#2d3436'), favor: ['Pull over up here. For the box.', 'The box is secured. Drive casually.'] }),

  S('potluck', 'Potluck panic', 'Assigned to bring “something good”', [
    ['potluck tonight and we have nothing', 'can we make a stop??'],
    'The potluck people! That’s us!',
    '{to}! We need one stop for a dish.',
    ['We told everyone we’re making lasagna.', 'We’re buying lasagna.', 'And a pan to put it in so it looks homemade.'],
    ['Homemade-adjacent perfection!', 'Act casual, everyone. Thanks!', 'The lasagna is wearing us now.'],
    ['Co-conspirator of the year.', 'Nobody will suspect a thing. Probably.', 'Noodles on the ceiling.'],
  ], { group: true, look: LOOKS.casual, favor: ['Can we stop and pick up a “homemade” lasagna?', 'Transfer it to the pan. Nobody saw that.'] }),

  S('move-in', 'Moving day', 'Surrounded by too many lamps', [
    ['moving day! might need a stop', 'we own four lamps and zero forks'],
    'Hi! Careful, it’s all lamps!',
    '{to}, please! One stop for forks?',
    ['How did we get four lamps?', 'Each of us thought the others packed forks.', 'We’re eating cereal with a spatula.'],
    ['Home sweet home! With forks!', 'Let the unpacking begin. Thanks!', 'I think a lamp is broken. And my spirit.'],
    ['Made moving day almost fun.', 'Got us there with most lamps.', 'Down to three lamps.'],
  ], { group: true, at: 'dorm', look: LOOKS.light, favor: ['Could we stop for forks? We have none.', 'Forks! We’re a real household!'] }),
];
