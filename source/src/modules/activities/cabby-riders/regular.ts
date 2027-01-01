import { LOOKS, teller, wearing } from './story.ts';

const S = teller('regular');

export const REGULAR = [
  S('soil-tour', 'Accidental tourist', 'Knows too much about dirt now', [
    ['hi! just finished a campus tour. i think', 'no rush. the soil isn’t going anywhere'],
    'Over here! The dusty one!',
    '{to}, please. I’ve walked enough for one lifetime.',
    ['I joined a guided tour today.', 'Wrong tour. I now know everything about soil.', 'Ask me about loam. Actually, don’t. I can’t stop.'],
    ['Smoothest thing all day. Five stars.', 'Right here is perfect. Thanks!', 'Even the soil tour was gentler.'],
    ['Richer than topsoil. Would ride again.', 'Solid ride. Slightly clay-like.', 'This driver aerated my spine.'],
  ], { look: LOOKS.visitor, say: { ouch: 'Careful! You’ll compact me!', lost: 'Ooh, new soil samples.' } }),

  S('group-doc', 'Hiding from group', 'Look for someone dodging notifications', [
    ['can you pick me up quietly? long story', 'if my group asks, you never saw me'],
    'Psst! That’s my ride!',
    '{to}, thanks. No rush. I’m hiding from my group project.',
    ['I’m the only one who opens the shared doc.', 'I left my cursor blinking in there.', 'They think I’m working. I’ve never felt freer.'],
    ['Five stars. Group projects could never.', 'Thanks. Back to carrying the team.', 'Somehow that was worse than the project.'],
    ['Did all the work without complaining. Rare.', 'Contributed adequately to the ride.', 'Would not add this driver to my group.'],
  ], { look: LOOKS.student, say: { horn: 'Shh! They’ll hear us!', idle: 'Take your time. I’m off the grid.' } }),

  S('wrong-wave', 'Starting over', 'Not waving. I’ve learned my lesson', [
    ['i’m outside. i won’t be waving', 'please just assume it’s me'],
    '...Hi. Is this for me?',
    'Long day. Could you take me to {to}?',
    ['I waved back at someone who wasn’t waving at me.', 'Then I committed and turned it into a stretch.', 'I’ve decided to live on the other side of campus.'],
    ['New life, great start. Thank you!', 'This is far enough. Thank you.', 'I wave at one stranger and THIS happens.'],
    ['The only person today who meant it.', 'Got me away from the scene. Grateful.', 'Second most awkward moment of my day.'],
  ], { look: LOOKS.student, say: { horn: 'Was that honk for me? I never know.', near: 'Nobody here knows me. Perfect.' } }),

  S('pendulum', 'Fresh out of lab', 'Swaying gently on the curb', [
    ['lab ran three hours. i’m a husk', 'outside now. oscillating slightly'],
    'Hi! Over here!',
    '{to}, please. I just had a three-hour lab.',
    ['We measured a pendulum.', 'It swung. That’s the whole finding.', 'My lab report is eleven pages on that.'],
    ['Zero oscillations. Beautiful driving.', 'Thanks. Smooth enough for science.', 'My pendulum had less swing than that.'],
    ['Results within margin of error. Peer reviewed.', 'Acceptable data. Some noise.', 'Inconclusive. Requesting a new driver.'],
  ], { look: LOOKS.grad, say: { stunt: 'That’s going in the appendix.', ouch: 'Uncontrolled variable!' } }),

  S('nap-scout', 'Nap scout', 'Yawning near the curb', [
    ['on my way out. slowly', 'sorry, autocorrect fell asleep too'],
    'Mm? Oh. Hi!',
    'To {to}, thanks. I’m on a mission for a nap.',
    ['I keep a ranked list of napping spots.', 'Number one has an outlet and no windows.', 'This back seat is making a strong case.'],
    ['I nearly dozed off. Highest praise.', 'Thanks. Wake me never.', 'Well, I’m wide awake now.'],
    ['New entry on my nap list. Top five.', 'Decent. Lumpy pillow energy.', 'More effective than six espressos.'],
  ], { look: LOOKS.light, say: { idle: 'No complaints. This is nap-adjacent.', ouch: 'I wasn’t asleep! I was asleep.' } }),

  S('sibling-visit', 'Visiting {sister}', 'Carrying an embarrassing amount of love', [
    ['visiting my sibling at college!!', 'they said act normal. define normal'],
    'Yoo-hoo! That’s me!',
    'Could I get a lift to {to}?',
    ['I’m surprising my sibling at college.', 'They said, quote, “please act normal.”', 'So I brought baby photos. Laminated.'],
    ['Splendid. Now where’s my air horn?', 'Thanks! Off to embarrass someone.', 'Even I found that embarrassing.'],
    ['Lovely driver. Told them all about my sibling.', 'Nice ride. Driver heard about the bathtub years.', 'Rattled my laminated photos.'],
  ], { look: LOOKS.visitor, say: { horn: 'Great honk! Can I borrow that?', near: 'Ooh, get the camera ready.' } }),

  S('squirrel-feud', 'Squirrel rival', 'Keeping an eye on the trees', [
    ['hurry-ish. a squirrel is watching me', 'it took my granola bar. this is personal'],
    'Quick, before it follows me!',
    '{to}, please. Get me away from {from|that squirrel}.',
    ['A squirrel back there stole my granola bar.', 'Looked me dead in the eye while eating it.', 'I’m moving on. Emotionally. And by car.'],
    ['Clean getaway. You’re my accomplice now.', 'Thanks. I think we lost it.', 'I’d rather take my chances with the squirrel.'],
    ['Outran a squirrel with dignity.', 'Escape successful. Granola still gone.', 'The squirrel had better manners.'],
  ], { look: LOOKS.student, say: { lost: 'Don’t take me back to the squirrel!', horn: 'Yes! Let the squirrels know!' } }),

  S('pencil-claim', 'Seat claimer', 'Anxious about a pencil', [
    ['need to get to the library before my seat’s gone', 'i left a pencil guarding it'],
    'Here! Pencil business!',
    '{to}! I finally found a study spot there.',
    ['I left one pencil on the table to claim it.', 'That’s legally binding. I looked it up. I didn’t.', 'If someone moved my pencil, we riot politely.'],
    ['My pencil awaits! You’re a star.', 'Thanks. Wish my pencil luck.', 'Someone has definitely taken my pencil.'],
    ['Drove like my pencil mattered.', 'Fine ride. Pencil status pending.', 'Shook the lead right out of me.'],
  ], { at: 'library', look: LOOKS.student, say: { late: 'My pencil can’t hold out forever.', near: 'Library voice from here on.' } }),

  S('lucky-shirt', 'Superfan', 'In orange. Obviously', [
    ['wearing my lucky shirt. do not comment on it', 'it hasn’t been washed since the win streak'],
    'I-L-L! Sorry. Over here!',
    '{to}, please! Big game today.',
    ['We haven’t lost since I started wearing this shirt.', 'I also have to eat exactly nine pretzels.', 'The team doesn’t know how much I do for them.'],
    ['That’s a good omen! We’re winning!', 'Thanks! Go Illini!', 'If we lose, I’m blaming this ride.'],
    ['Part of the win streak now.', 'Got me to the game. Shirt intact.', 'Cursed ride. Washing the shirt.'],
  ], { at: 'stadium', look: LOOKS.fan, say: { horn: 'I-N-I!', stunt: 'Highlight reel!' } }),

  S('laundry-mountain', 'Laundry day', 'Emotionally buried in laundry', [
    ['heading home to face the laundry', 'take the long way if you want'],
    'That’s me. Sadly.',
    '{to}, I guess. Laundry’s waiting.',
    ['My laundry pile has developed weather.', 'I found a sock in there from orientation.', 'It had a class ring on it. Not mine.'],
    ['Lovely ride. Now, to the mountain.', 'Thanks. Wish me luck in there.', 'I’ll just lie down in the pile.'],
    ['Smoother than a fitted sheet. Folded.', 'Got me home. Laundry still exists.', 'Tumble dry on high.'],
  ], { at: 'dorm', look: LOOKS.light, say: { idle: 'Honestly, stall all you want.', ouch: 'Hey! I’m on my last clean shirt!' } }),

  S('trivia-ringer', 'Trivia ringer', 'Mouthing capitals of the world', [
    ['trivia night! i’ve been cramming', 'what’s the capital of burkina faso. don’t tell me'],
    'Ouagadougou! I mean, hi!',
    '{to}, please. Trivia starts soon.',
    ['My team recruited me for geography.', 'I’m actually only good at flags.', 'Our team name is Quiz Pro Quo. We’re very proud.'],
    ['Final answer: five stars!', 'Thanks! Off to shout at a screen.', 'You shook every capital out of my head.'],
    ['Correct in every category.', 'Won the ride, lost the tiebreaker.', 'Negative points.'],
  ], { at: 'bar', look: LOOKS.casual, say: { lost: 'Geography bonus round!', horn: 'No buzzing in early!' } }),

  S('home-weekend', 'Going home', 'Packed for a month. Gone two days', [
    ['catching a ride home for the weekend', 'my mom has texted me eleven times'],
    'Hi! Train person!',
    '{to}, please. Going home for the weekend.',
    ['My mom asked what I want for dinner.', 'I sent a list. It has chapters.', 'I’m bringing an empty bag just for leftovers.'],
    ['Perfect start to the weekend!', 'Thanks! Home cooking, here I come.', 'I’m telling my mom about this.'],
    ['Mom-approved driving.', 'Made my connection. All good.', 'I’d have felt safer on the luggage rack.'],
  ], { at: 'station', look: LOOKS.student, say: { late: 'If I miss this, Mom drives down herself.', near: 'I can almost smell dinner.' } }),

  S('night-cereal', 'Midnight snacker', 'Craving cereal. Don’t judge', [
    ['is it weird to want cereal this late', 'don’t answer that. i’m outside'],
    'Hey. Cereal run.',
    '{to}, please. It’s a cereal emergency.',
    ['I had a dream about the crunchy kind.', 'The ones that turn the milk purple.', 'Breakfast is a state of mind.'],
    ['You’re my hero. A crunchy hero.', 'Thanks. Cereal awaits.', 'Now I need soup. Lying-down soup.'],
    ['Magically delicious driving.', 'Got me closer to cereal.', 'Soggy flakes of a ride.'],
  ], { when: 'night', look: LOOKS.casual, say: { ouch: 'My marshmallows!', idle: 'The milk is getting warm somewhere.' } }),

  S('raccoon-standoff', 'Night owl', 'Just lost a staring contest', [
    ['a raccoon and i are having a moment', 'please come collect me before it escalates'],
    'Over here. Walk slowly.',
    '{to}, thanks. Don’t look at the raccoon.',
    ['That raccoon by {from|the bins} knows my schedule.', 'Every night. Same bin. Same stare.', 'I think I owe it rent now.'],
    ['Smooth escape. Good night!', 'Thanks. I’ll sleep with one eye open.', 'The raccoon would’ve driven better.'],
    ['Safe passage out of raccoon territory.', 'Adequate nocturnal transport.', 'I’d carpool with the raccoon first.'],
  ], { when: 'night', look: LOOKS.casual, say: { horn: 'Don’t honk! It’ll learn that!', lost: 'This is how the raccoons win.' } }),

  S('aux-thief', 'Backseat DJ', 'Already has a playlist queued', [
    ['omw!! do you have an aux', 'nvm i brought a speaker. and opinions'],
    'My ride! It’s my ride now!',
    '{to}! But first, the vibe check.',
    ['My last driver said my music was “a lot.”', 'It’s sea shanties remixed with dubstep.', 'I call it Shanty Bass. It’s going to be huge.'],
    ['You GET Shanty Bass! Five stars!', 'Decent. Needed more bass.', 'You have no respect for the sea.'],
    ['Immaculate vibes. Future Shanty Bass fan.', 'Okay ride. Weak sound system.', 'Hostile to emerging genres.'],
  ], { wild: true, look: wearing('#18b5a4'), say: { horn: 'HONK ON THE BEAT!', stunt: 'DROP THE BASS!', ouch: 'Percussion!' } }),

  S('road-snacks', 'Snack sharer', 'Holding something drippy', [
    ['bringing a snack. it’s mostly contained', 'it is no longer contained'],
    'Hi! Ignore the dripping!',
    '{to}, please! Want a bite? No? Fair.',
    ['It’s a burrito inside a waffle inside a question.', 'I invented it. The dining hall has banned it.', 'Crumbs are just tiny souvenirs.'],
    ['Great ride! I left you a souvenir.', 'Thanks! Sorry about the syrup.', 'My waffle-rito is in three places now.'],
    ['Very tolerant of innovative cuisine.', 'Fine. Judged my lunch a little.', 'Waffle casualties. Unforgivable.'],
  ], { wild: true, look: LOOKS.light, say: { ouch: 'The syrup! It’s everywhere!', stunt: 'My toppings shifted!' } }),

  S('birthday-crew', 'Birthday crew', 'We’re the ones singing', [
    ['it’s a birthday!! act excited', 'we’ve been singing for an hour. send help or join'],
    'The birthday ride is here!',
    '{to}, please! Somebody here is a year older!',
    ['We have to sing every time we pass a bus.', 'That’s the birthday rule. We made it up just now.', 'You can join on the chorus. There is no chorus.'],
    ['Best birthday ride ever!', 'Thanks! That was fun.', 'Worst. Birthday. Carriage.'],
    ['Made the birthday unforgettable. In a good way.', 'Solid ride for the birthday crew.', 'Forgot whose birthday. Remembered only fear.'],
  ], { group: true, look: wearing('#ff5fa2'), crew: wearing('#ffc93c'), say: { horn: 'Birthday honk!', near: 'Places, everyone! Look festive!' } }),

  S('indecisive-friends', 'Can’t decide', 'Still debating where to eat', [
    ['we picked a place!', 'we un-picked it. picking it again. come anyway'],
    'That’s us! Probably!',
    '{to}, I think. Is that okay with everyone?',
    ['It took us two hours to choose.', 'One of us wanted breakfast. One wanted “texture.”', 'We’ll probably change our minds when we get there.'],
    ['Finally, something we all agree on!', 'Thanks! Now, what are we ordering?', 'We agree on one thing: never again.'],
    ['Unanimous five stars. Historic.', 'The committee approves.', 'Motion to walk passes unanimously.'],
  ], { group: true, look: LOOKS.casual, say: { lost: 'Ooh, what if we went there instead?', idle: 'Are you also deciding?' } }),
];
