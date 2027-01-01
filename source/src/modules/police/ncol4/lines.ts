export const LINES = {
  call: ['Suspect is on two wheels. Bike patrol, take it.', 'We have a rider fleeing. Sending the bike patrol.', 'Bike unit, you are up. Suspect is riding off.'],
  spot: ['Bike patrol! Pull over!', 'Police! Stop pedalling!', 'Hey, on the wheels! Pull it over!', 'Police! Get off and stop!'],
  chase: ['I train for this every morning!', 'You cannot outride me!', 'Pull over and we can talk!', 'I have got twenty-one gears!', 'Stop that bike!', 'This is not the Tour de Quad!'],
  grab: ['Got you now!', 'Coming alongside!', 'That is far enough!', 'Hold still!'],
  hit: ['I have got your handlebar!', 'Slow it down!', 'Not so fast!', 'Got a hand on you!'],
  miss: ['Whoa, whoa!', 'Hey! Come back!', 'Missed! Keep after {him}!', 'Nearly had {him}!'],
  tired: ['Need a second... keep going!', 'My legs are gone!', 'Give me a breath!', 'I skipped breakfast for this?'],
  shaken: ['Where did {she} go?', 'I overshot! Which way?', 'Lost the rider!', 'Hang on, wrong path!'],
  ahead: ['Cutting {him} off up ahead!', 'I will meet {him} at the next crossing.', 'Heading {him} off!'],
  found: ['There is our rider!', 'Found {him}! Back on the pedals!'],
  lost: ['Lost sight of the rider. Check the paths.', 'Rider slipped away. Sweep the walkways.'],
} satisfies Record<string, string[]>;

export type Line = keyof typeof LINES;
