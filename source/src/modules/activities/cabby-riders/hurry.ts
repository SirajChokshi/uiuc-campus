import { LOOKS, teller, wearing } from './story.ts';

const S = teller('hurry');

export const HURRY = [
  S('wrong-chapter', 'Exam panic', 'Pacing and muttering formulas', [
    ['PLEASE hurry. exam in minutes', 'i’m stretching so i can sprint from the car'],
    'Here! Go go go!',
    '{to}! My exam starts soon! Floor it!',
    ['I studied all night.', 'Wrong chapter.', 'So now my only plan is arriving early and looking keen.'],
    ['You just saved my semester!', 'Made it! Off to guess C!', 'I’ll tell them it was traffic.'],
    ['Faster than my GPA is falling.', 'Got there. Guessed C with confidence.', 'Adding this ride to my appeal letter.'],
  ], { when: 'day', look: LOOKS.student, say: { slow: 'Faster! C won’t guess itself!', late: 'They’re handing out the sheets!' } }),

  S('interview', 'Interview jitters', 'Rehearsing a handshake on a lamppost', [
    ['job interview!! please come quick', 'i’ve ironed one side of my shirt'],
    'Here! That’s me! Hurry!',
    '{to}! Job interview! Please hurry!',
    ['Ask me my greatest weakness.', 'It’s being late. Don’t tell them.', 'My other weakness is oversharing in cars.'],
    ['Early AND employed. Probably!', 'Made it. How’s my handshake?', 'My weakness arrived before I did.'],
    ['References available upon request. Hire them.', 'Meets expectations.', 'Did not align with company values.'],
  ], { when: 'day', look: LOOKS.office, say: { slow: 'Can we circle back to going fast?', ouch: 'My one ironed side!' } }),

  S('five-minutes', 'Running late', 'Hair still wet', [
    ['told my friends i’m five minutes away', 'that was twenty minutes ago'],
    'Go! Go! I’m in! Almost!',
    'Floor it to {to}! I said I was five minutes away.',
    ['That was a while ago.', 'I was in a towel when I sent it.', 'I’ve since sent “parking.” I don’t own a car.'],
    ['Nobody will ever know about the towel!', 'I’ll say six minutes. Thanks!', 'They know. They always know.'],
    ['Turned my lie into the truth.', 'Only moderately exposed.', 'My friends saw my location. It’s over.'],
  ], { look: LOOKS.casual, say: { ouch: 'Keep going! I’ll ice it later!', slow: 'My dot is barely moving!' } }),

  S('forty-tabs', 'Forgot laptop', 'Patting empty pockets', [
    ['i left my laptop behind like a fool', 'it has my whole life on it. hurry pls'],
    'Here! Laptop rescue!',
    '{to}, fast! I left my laptop there.',
    ['It has my whole life on it.', 'And forty open tabs I swore I’d read.', 'One of them is playing music. That’s how we’ll find it.'],
    ['My tabs are saved! Bless you!', 'Okay. Sprint time. Thanks!', 'Goodbye, tabs. I never read you.'],
    ['Recovered my laptop and my dignity.', 'Quick enough. Thanks.', 'Slower than campus Wi-Fi.'],
  ], { look: LOOKS.light, say: { slow: 'Someone could be reading my search history!', near: 'I can hear the music!' } }),

  S('free-shirts', 'Free shirt hunter', 'Wearing three free shirts already', [
    ['they are giving away FREE T-SHIRTS', 'this is not a drill'],
    'Drive! Shirts await!',
    '{to}, quick! They’re giving away shirts!',
    ['I own nine of them.', 'I need ten. It’s a system.', 'At ten I become the shirt.'],
    ['Ten shirts! I’m complete!', 'Please have a medium left!', 'Only small left. I can feel it.'],
    ['Earned an honorary eleventh shirt.', 'Got an XL. It’ll do.', 'All that was left was a pamphlet.'],
  ], { when: 'day', look: wearing('#ff5f05', 'student'), say: { slow: 'The mediums are going!', horn: 'Yes! Part the crowd!' } }),

  S('seat-jacket', 'Saved seat', 'Receiving threatening texts', [
    ['my friend saved me a seat. with a jacket', 'a stranger is eyeing the jacket'],
    'Hurry! The jacket!',
    '{to}! Step on it! A jacket is holding my seat.',
    ['A jacket only holds a seat for so long.', 'People are asking the jacket if it’s taken.', 'The jacket isn’t answering. It’s under pressure.'],
    ['The jacket held! You’re a hero!', 'Barely made it. Thank you!', 'Someone is wearing that jacket now.'],
    ['Saved a seat and a jacket.', 'Close call, but we made it.', 'That jacket deserved better.'],
  ], { look: LOOKS.casual, say: { late: 'They’re folding the jacket! HURRY!', idle: 'The jacket believes in you!' } }),

  S('book-due', 'Overdue book', 'Clutching a book in a panic', [
    ['library book due in minutes!!', 'i will not pay another fine. i can’t'],
    'Here! Book emergency!',
    '{to}! This book is due any minute!',
    ['I checked it out to look smart at a café.', 'Never opened it. Looked very smart, though.', 'The fine is small. The shame is enormous.'],
    ['Returned! My record is clean!', 'Sliding it in the slot now!', 'That fine is coming out of your tip.'],
    ['Returned me in mint condition.', 'A little dog-eared, but on time.', 'Overdue.'],
  ], { at: 'library', look: LOOKS.student, say: { slow: 'I can hear the late fees ticking!' } }),

  S('anthem', 'Anthem singer', 'Warming up loudly. You’ll hear me', [
    ['i’m singing the anthem at the game!!', 'and i’m HERE. not THERE'],
    'Miii miii MIII! Here!',
    '{to}! I sing the anthem before the game!',
    ['I’ve been warming up since breakfast.', 'Do you think they’ll let me add a key change?', 'I’m adding a key change.'],
    ['What a ride! I’m dedicating the high note to you!', 'No time for the key change! Thanks!', 'I’ll be singing to an empty parking lot.'],
    ['Hit every light like a high note.', 'On pitch, mostly.', 'Flat. Painfully flat.'],
  ], { at: 'stadium', look: LOOKS.navy, say: { slow: 'Faster! The tuba section is stalling!', horn: 'That’s my note!' } }),

  S('ra-check', 'Room inspection', 'Holding a banned toaster', [
    ['my RA is doing room checks!!', 'i have a toaster. and a griddle. and a koi pond'],
    'Drive! No time to explain!',
    '{to}! Room checks started early!',
    ['Toasters aren’t allowed. Neither are griddles.', 'The koi pond is more of a gray area.', 'It’s a paddling pool with ambitions.'],
    ['The koi are safe! Thank you!', 'If anyone asks, it’s modern art.', 'Well. The koi and I live outside now.'],
    ['The fastest getaway in housing history.', 'Toaster confiscated. Koi survived.', 'Lost my koi privileges.'],
  ], { at: 'dorm', look: LOOKS.student, say: { slow: 'Swim faster! I mean drive faster!', ouch: 'Think of the koi!' } }),

  S('last-train', 'Catching a train', 'One shoe on, one in hand', [
    ['my train leaves SO soon', 'putting shoes on in the car'],
    'Wait! Okay! Go!',
    '{to}! My train leaves any minute!',
    ['I packed in four minutes.', 'I have six phone chargers and no socks.', 'Priorities of a modern traveler.'],
    ['I’m going to make it! I love you!', 'Running! Thank you! Bye!', 'Guess I live here now.'],
    ['Faster than the train, probably.', 'Caught it with seconds to spare.', 'Watched my train leave. Cinematic. Awful.'],
  ], { at: 'station', look: LOOKS.student, say: { slow: 'The train won’t wait! I asked once!', near: 'I see it! I see it!' } }),

  S('karaoke-slot', 'Karaoke slot', 'Rehearsing power ballads', [
    ['my karaoke slot got moved up!!', 'i haven’t picked a song. or stretched'],
    'Is this thing on? Hi!',
    '{to}! I’m about to sing karaoke!',
    ['I’m doing an eight-minute power ballad.', 'With the spoken-word part.', 'You’re my rehearsal audience. Feel free to cry.'],
    ['You’re getting a shout-out from the stage!', 'Just in time for my big note!', 'Someone else sang my ballad. I felt it.'],
    ['A power ballad on wheels.', 'Good tempo.', 'Skipped straight to the sad part.'],
  ], { at: 'bar', look: wearing('#e0407a'), say: { slow: 'Pick up the tempo!', horn: 'Key change!' } }),

  S('midnight-deadline', 'Deadline looming', 'Typing while walking', [
    ['essay due at midnight. wifi at home is down', 'need to get somewhere with wifi NOW'],
    'Here! Don’t jostle the laptop!',
    '{to}! It’s due at midnight!',
    ['I’ve written the title. It’s a strong title.', 'Now I just need the other two thousand words.', 'What if I make the font slightly bigger?'],
    ['Submitted with seconds to spare!', 'Uploading! Uploading! Bye!', 'I’ll just become a farmer.'],
    ['Clutch. Would cite in my bibliography.', 'Got it in at 11:59.', 'This ride cost me a letter grade.'],
  ], { when: 'night', look: LOOKS.student, say: { slow: 'Even my loading bar is faster!', late: 'It’s 11:58 energy in here!' } }),

  S('lockout-pizza', 'Locked out', 'In slippers. Long story', [
    ['locked myself out getting a snack', 'my roommate leaves in ten minutes. hurry!'],
    'That’s me! The slipper one!',
    '{to}, quick! Before my roommate leaves!',
    ['I stepped out for one second.', 'One second and a family-size bag of pretzels.', 'If they’re gone, I live in this car now.'],
    ['Lights are on! I’m saved!', 'I think that’s them! Wait up!', 'So. Do you have a guest room?'],
    ['Rescued a pretzel-based emergency.', 'Roommate waited. Grumpily.', 'Slept in a hallway. Character building.'],
  ], { when: 'night', look: LOOKS.casual, say: { slow: 'My slippers are getting cold!' } }),

  S('goose-chase', 'Fleeing a goose', 'Walk fast. Don’t look back', [
    ['come quick. a goose has chosen me', 'i made eye contact. that was the contract'],
    'Open the door! OPEN IT!',
    '{to}! Anywhere, really! But there!',
    ['I honked at a goose. As a joke.', 'It did not take it as a joke.', 'It’s been following me since Tuesday.'],
    ['We lost it! I’m free!', 'I think it’s circling back. Bye!', 'The goose is going to catch up!'],
    ['Outdrove a goose. A true professional.', 'Escaped. Goose remains at large.', 'Slower than an angry goose.'],
  ], { wild: true, look: LOOKS.light, say: { horn: 'DON’T HONK! That’s how it started!', slow: 'It’s gaining! I can hear flapping!' } }),

  S('group-project-dash', 'Late presenters', 'Matching outfits, rising panic', [
    ['our presentation starts in 5!!', 'one of us is still making the slides'],
    'Go go go! Everybody in!',
    '{to}! We’re presenting right now!',
    ['Who has the slides?', 'I thought YOU had the slides.', 'Okay. We’ll act it out. Interpretive dance.'],
    ['Places, everyone! Thank you!', 'We can still make it! Probably!', 'We’ll present from the car, I guess.'],
    ['Got the whole group there. A miracle.', 'Arrived slightly out of breath.', 'Our project is now about this driver.'],
  ], { group: true, when: 'day', look: LOOKS.office, say: { slow: 'Faster! We’re losing our thesis!', idle: 'Rehearse while we wait! Go!' } }),

  S('surprise-party', 'Surprise party', 'Hiding balloons badly', [
    ['surprise party and we’re late!!', 'the guest of honor is EARLY. who does that'],
    'Hurry! Act natural!',
    '{to}! We have to get there before they do!',
    ['Nobody be suspicious.', 'We’re just normal people. With balloons. Speeding.', 'On three we yell. One, two... not yet!'],
    ['We beat them here! Hide!', 'Places! Quick! Thanks!', 'They saw us. We surprised ourselves.'],
    ['Faster than gossip.', 'Slightly deflated. Still surprised them.', 'The surprise was how late we were.'],
  ], { group: true, look: wearing('#ff5fa2'), crew: wearing('#3d8bff'), say: { ouch: 'The balloons!', slow: 'They’re EARLY! Be earlier!' } }),
];
