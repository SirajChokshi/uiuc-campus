import { LOOKS, teller, wearing } from './story.ts';

const S = teller('gentle');

export const GENTLE = [
  S('professor-cake', 'Fragile cake', 'Carrying a cake shaped like a dean', [
    ['please pull up gently. cake on board', 'it’s a very detailed cake'],
    'Slowly! Over here, slowly!',
    '{to}, please. Gently. This cake took all morning.',
    ['It’s shaped like my professor.', 'The nose is structural.', 'If the nose goes, it’s just a cake shaped like a guy.'],
    ['Not a crumb out of place. Velvet hands.', 'The nose survived. Thank you!', 'Now it’s an abstract professor.'],
    ['Drove like the frosting depended on it. It did.', 'Minor sprinkle displacement.', 'My professor is now modern art.'],
  ], { look: LOOKS.casual, say: { ouch: 'The frosting face!', slow: 'Slower! The ears are wobbling!', stunt: 'Cakes don’t drift!' } }),

  S('grandma-vase', 'Borrowed vase', 'Hugging something wrapped in a towel', [
    ['i have my grandma’s vase', 'she doesn’t know i have my grandma’s vase'],
    'Gently, please!',
    'To {to}, nice and easy. Grandma’s good vase.',
    ['I borrowed it for a centerpiece.', 'Nobody knows. Let’s keep it that way.', 'It’s older than this car. And this road.'],
    ['Grandma suspects nothing. Bless you.', 'One piece. Thank you!', 'I need a minute. And glue.'],
    ['Grandma would approve. She approves of nothing.', 'Vase intact. Nerves less so.', 'Now I own several smaller vases.'],
  ], { look: LOOKS.casual, say: { ouch: 'Grandma felt that!', slow: 'Could we glide? Glide, please?' } }),

  S('pasta-bridge', 'Pasta engineer', 'Holding a bridge made of spaghetti', [
    ['transporting a spaghetti bridge', 'it’s load-bearing but emotionally fragile'],
    'Easy! Engineer coming through!',
    '{to}. Slow and smooth. This bridge is pasta.',
    ['It’s my final project. Spaghetti trusses.', 'Rated for forty pounds. Not for potholes.', 'If it snaps, I’m eating the evidence.'],
    ['Every noodle intact. Magnificent!', 'The bridge holds! Thank you!', 'Well. Dinner is served.'],
    ['Structural integrity maintained.', 'One fusilli casualty. Acceptable.', 'Turned my bridge into a side dish.'],
  ], { look: LOOKS.student, say: { ouch: 'My trusses!', slow: 'Easy! It’s al dente!' } }),

  S('leg-day', 'Leg day survivor', 'Walking like a newborn giraffe', [
    ['just did leg day', 'getting into the car may take a while'],
    'I’m coming! Slowly!',
    '{to}, please. Very gently. I did leg day.',
    ['My legs are decorative now.', 'I took the elevator up one floor.', 'Someone dropped a hat and I just left it there for them.'],
    ['Like riding a cloud. Thank you.', 'We made it. Help me up? Kidding. Slightly.', 'I felt that in muscles I just met.'],
    ['The only gentle thing in my life today.', 'Merciful enough.', 'Leg day, part two.'],
  ], { look: LOOKS.athlete, say: { ouch: 'My quadriceps!', slow: 'Too fast! Too fast for soup legs!' } }),

  S('ant-farm', 'Ant keeper', 'Carrying forty named ants', [
    ['i have an ant farm with me', 'please drive like forty tiny lives matter'],
    'Hello! Carefully!',
    'To {to}. Carefully. This is my ant farm.',
    ['Forty ants. I named them all.', 'That one’s Duchess. Duchess gets carsick.', 'They’re building a tiny parliament.'],
    ['The colony salutes you.', 'All forty present. Thank you!', 'The Duchess demands a refund.'],
    ['Endorsed by the entire colony.', 'A few tunnels need repairs.', 'The parliament has collapsed.'],
  ], { look: LOOKS.grad, say: { ouch: 'Duchess!', slow: 'Slow down for the Duchess!' } }),

  S('souffle', 'Soufflé escort', 'Do not speak above a whisper', [
    ['soufflé in transit', 'no sudden moves. no sudden opinions'],
    '(Over here!)',
    '{to}, gently please. Soufflé on board.',
    ['Don’t brake hard. Don’t even think hard.', 'Soufflés sense fear.', 'This one is cheese and anxiety.'],
    ['Still risen! A miracle!', 'Only slightly humbled. Thank you!', 'It’s a pancake now.'],
    ['Light, airy, perfect.', 'A little deflated but edible.', 'Served me a crepe I didn’t order.'],
  ], { look: LOOKS.cook, say: { ouch: 'It sighed! The soufflé sighed!', slow: 'The soufflé is nervous!', horn: 'No honking near eggs!' } }),

  S('houseplant', 'Plant parent', 'Holding a fern like a newborn', [
    ['moving my fern. she’s sensitive', 'her name is Fernanda'],
    'Hi! Mind the fronds!',
    '{to}, please. Gently, for Fernanda.',
    ['Fernanda doesn’t love change.', 'Or sunlight. Or shade. Or water.', 'I’m honestly not sure what Fernanda loves.'],
    ['Not a leaf lost. Fernanda thanks you.', 'She’ll recover. We both will.', 'Fernanda has seen too much.'],
    ['Fern-approved transportation.', 'A little wilting. Nothing personal.', 'Shaken, not potted.'],
  ], { at: 'dorm', look: LOOKS.light, say: { ouch: 'Fernanda!', slow: 'Her fronds are flapping!' } }),

  S('rare-book', 'Rare book courier', 'Wearing white gloves', [
    ['transporting a very old book', 'from 1890. it smells like a wise attic'],
    'Careful! Rare book!',
    'To {to}, very gently. This book is an antique.',
    ['It’s a first edition about Illinois drainage.', 'Thrilling, if you’re into ditches.', 'I’m told it’s the only copy. I understand why.'],
    ['Preserved for another century. Thank you.', 'Safe and sound. Mostly sound.', 'That book’s been through floods. Not this.'],
    ['Handled history with care.', 'Adequate archival transport.', 'Aged this book another hundred years.'],
  ], { at: 'library', look: LOOKS.prof, say: { ouch: 'The drainage!', slow: 'Gently! The pages are rustling!' } }),

  S('trophy', 'Trophy bearer', 'Guarding a very tall trophy', [
    ['carrying the championship trophy', 'it’s taller than my nephew'],
    'Over here! Precious cargo!',
    '{to}, nice and smooth. Trophy aboard.',
    ['It’s taller than some freshmen.', 'I wasn’t supposed to take it out for ice cream.', 'If anyone asks, it was being polished.'],
    ['Champion driving!', 'A smudge. I’ll buff it.', 'That’s a dent. That’s a story now.'],
    ['Drove like a title holder.', 'Solid season.', 'Rebuilding year.'],
  ], { at: 'stadium', look: LOOKS.athlete, team: true, say: { ouch: 'The trophy!', slow: 'Easy! It’s top-heavy!' } }),

  S('pottery-gifts', 'Homemade gifts', 'Holding mugs I made myself', [
    ['bringing home pottery i made for my family', 'the mugs are already a bit lumpy'],
    'Gently! I’m fragile-adjacent!',
    '{to}, please. Slowly. Handmade mugs.',
    ['I took one pottery class.', 'Each mug leans a little to the left.', 'I’m calling it a style.'],
    ['Every lump survived! Thank you!', 'Only one handle gone. It’s a bowl now.', 'Now they’re a mosaic. Also handmade.'],
    ['Smoother than my glazing.', 'Mostly intact. Like my mugs.', 'Abstract art now, I suppose.'],
  ], { at: 'station', look: LOOKS.student, say: { ouch: 'My lumpy babies!', slow: 'They’re clinking! Clinking is bad!' } }),

  S('jello-tower', 'Gelatin architect', 'Steady hands, wobbly cargo', [
    ['bringing a gelatin sculpture to a party', 'it has seven layers and zero confidence'],
    'Don’t breathe on it!',
    '{to}. Gently. This gelatin is structural-ish.',
    ['Seven layers. Each one a different flavor.', 'The middle one is mystery.', 'If it jiggles, I jiggle.'],
    ['Not one wobble. You’re an artist.', 'A slight lean. Very fashionable.', 'It’s a beverage now.'],
    ['Rock-solid driving for a wobbly cargo.', 'Some jiggle. Within tolerances.', 'Liquefied my masterpiece.'],
  ], { at: 'bar', look: LOOKS.casual, say: { ouch: 'The mystery layer!', slow: 'It’s oscillating! Slow down!' } }),

  S('sleepy-lab', 'Running on empty', 'Awake for 30 hours. Please be soft', [
    ['been in the lab since yesterday', 'please drive like a lullaby'],
    'Mm. Hello. Gently.',
    '{to}... please. Softly. I’m so tired.',
    ['My experiment ran all night.', 'I watched a progress bar for six hours.', 'It went to ninety-nine and stayed there. Like me.'],
    ['I dreamed of a cloud. It was this.', 'Thanks. Bed. Now.', 'I’m awake again. Horrible.'],
    ['A lullaby with seatbelts.', 'Got me home in one sleepy piece.', 'Rude awakening after rude awakening.'],
  ], { when: 'night', look: LOOKS.lab, say: { ouch: 'I’m up! What year is it?', slow: 'Too fast... for my soul...' } }),

  S('snow-globe', 'Snow globe', 'Carrying a snow globe collection', [
    ['i collect snow globes. bringing several', 'they need to arrive un-snowed'],
    'Careful, careful!',
    'Gently to {to}. These globes must stay calm.',
    ['It’s for a contest. Calmest globe wins.', 'That’s not a real contest yet.', 'I’m lobbying.'],
    ['Not a flake disturbed!', 'Light flurries. Acceptable.', 'It’s a blizzard in here!'],
    ['Perfectly still. Like a winter morning.', 'Minor flurries.', 'Whiteout conditions.'],
  ], { look: LOOKS.visitor, say: { ouch: 'The flurries!', slow: 'Easy! It’s blizzarding!' } }),

  S('motion-sick', 'Queasy rider', 'A little green. Crack a window?', [
    ['i get carsick. sorry in advance', 'i’ll be staring at the horizon'],
    'Hi. I’ll sit near a window.',
    '{to}. And please, drive like a cloud.',
    ['I shouldn’t have had the gas station sushi.', 'Or watched that sailing video.', 'Talk to me about something dry. Like crackers.'],
    ['Not even a little green! Thank you.', 'I’m okay. I’m okay.', 'Pull over. No, we’re here. Good. Bye.'],
    ['My stomach and I are grateful.', 'Survived. Ginger ale needed.', 'Never again. Never, ever again.'],
  ], { wild: true, look: LOOKS.casual, say: { ouch: 'Oh, that was a mistake.', slow: 'Slower. Please. Think of your seats.', stunt: 'Why would you DO that?' } }),

  S('model-city', 'Model builders', 'Carrying a tiny cardboard city', [
    ['we built a model city for class', 'it has a working paper monorail'],
    'Slowly! City incoming!',
    '{to}, please. Gently. We have a whole city.',
    ['Four hundred paper people live here.', 'That’s the mayor. He’s a jellybean.', 'We zoned it for mixed use and kindness.'],
    ['The city thanks you! You’re the new mayor.', 'Minor urban damage. Thanks!', 'Urban renewal starts now, I guess.'],
    ['Honorary citizens, all of us agree.', 'A few zoning issues.', 'Declared a state of emergency.'],
  ], { group: true, look: LOOKS.student, say: { ouch: 'The monorail!', slow: 'The mayor is sliding!' } }),
];
