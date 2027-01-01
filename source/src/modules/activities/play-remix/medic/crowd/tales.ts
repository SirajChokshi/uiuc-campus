import type { Icon, Lines, Outfit, Setting } from '../api.ts';

export interface Mishap {
  id: string; title: string; at: Setting[]; prefer?: RegExp; outfit: Outfit; icon: Icon; prop: string;
  radio: string;
  urgent: Lines; minor: Lines & { fixed: string }; wish: Lines & { ask: string; there: string }; bulky: Lines;
    gear: string;
  fix: string;
  wishAt: Setting[]; wishPerk: string; wishIcon: Icon; tip: boolean;
}

export const MISHAPS: Mishap[] = [
  { id: 'skaters', title: 'Skater pile-up', at: ['plaza', 'street'], outfit: 'casual', icon: 'dash', prop: 'prop_traffic_cone',
    radio: '{n} skaters tried the same trick at {v}. Pick who rides first!',
    urgent: { hello: 'I landed on my tailbone. And my dignity.', ride: 'Every bump is a personal attack.', thanks: 'Next time I skate sitting down.' },
    minor: { hello: 'Just a scraped elbow. I think.', thanks: 'A whole ambulance for an elbow. Iconic.', fixed: 'Bandaged! Back to falling over.' },
    wish: { hello: 'My board went one way. I went the other.', ask: 'Forget the clinic. {d} has new wheels!', there: 'New wheels. Same terrible balance.' },
    bulky: { hello: 'The ramp comes with me. We’re a team.', ride: 'Sorry, the ramp gets carsick.', thanks: 'The ramp and I thank you.' },
    gear: 'ramp', fix: 'scraped elbow', wishAt: ['shop'], wishPerk: 'new wheels, big tip', wishIcon: 'bag', tip: true },
  { id: 'ultimate', title: 'Frisbee collision', at: ['green'], prefer: /quad/i, outfit: 'athlete', icon: 'frisbee', prop: 'prop_traffic_cone',
    radio: '{n} players dove for one frisbee at {v}. Who rides first?',
    urgent: { hello: 'I called “mine”. So did everyone.', ride: 'Is the frisbee okay? Priorities.', thanks: 'Tell the team I had it.' },
    minor: { hello: 'Jammed finger. Classic rookie catch.', thanks: 'This seems like a lot for a finger.', fixed: 'Taped up! I’m unstoppable again.' },
    wish: { hello: 'I have grass in places grass shouldn’t be.', ask: 'Drop me at {d}? I’ve got a lab in ten.', there: 'Made it to lab. Smelling like a lawn.' },
    bulky: { hello: 'Careful, I’m carrying the team cooler.', ride: 'The ice in here is judging us.', thanks: 'The cooler survived. That’s what matters.' },
    gear: 'cooler', fix: 'jammed finger', wishAt: ['study'], wishPerk: 'make lab, +15s', wishIcon: 'book', tip: false },
  { id: 'tugofwar', title: 'Tug-of-war tumble', at: ['sport', 'green'], outfit: 'athlete', icon: 'dumbbell', prop: 'prop_traffic_cone',
    radio: 'The rope snapped in tug-of-war at {v}. {n} down. Choose who goes first!',
    urgent: { hello: 'I was the anchor. Anchors sink.', ride: 'Gently! My back is filing paperwork.', thanks: 'We demand a rematch. In six weeks.' },
    minor: { hello: 'Rope burn. Spicy hands.', thanks: 'Bit dramatic, but I’ll take it.', fixed: 'Good as new. Where’s that rope?' },
    wish: { hello: 'We lost, but we lost together.', ask: 'Take me to {d}. Losers eat free. I hope.', there: 'Consolation fries. The best fries.' },
    bulky: { hello: 'I’m not leaving the trophy. It’s participation.', ride: 'This trophy has more muscle than me.', thanks: 'Put the trophy in the bed next to mine.' },
    gear: 'trophy', fix: 'rope burn', wishAt: ['food'], wishPerk: 'consolation fries, big tip', wishIcon: 'food', tip: true },
  { id: 'pancakes', title: 'Pancake overload', at: ['dorm', 'food'], outfit: 'student', icon: 'food', prop: 'prop_table_picnic_wood',
    radio: 'Pancake-eating contest at {v} went too far. {n} stuffed. Who rides first?',
    urgent: { hello: 'Thirty-one pancakes. Thirty was my limit.', ride: 'No bumps. I am begging you. No bumps.', thanks: 'I never want to see syrup again. Till brunch.' },
    minor: { hello: 'Mild syrup sweats. That’s all.', thanks: 'An ambulance for hiccups. Wow.', fixed: 'Antacid! I’m a new person. A sticky one.' },
    wish: { hello: 'I can hear maple.', ask: 'Just take me to {d}. I need to lie down.', there: 'Wake me when it’s dinner. Or never.' },
    bulky: { hello: 'Me and the griddle. Package deal.', ride: 'The griddle says thank you for the ride.', thanks: 'Check the griddle in too.' },
    gear: 'griddle', fix: 'syrup sweats', wishAt: ['dorm'], wishPerk: 'sleep it off, +15s', wishIcon: 'check', tip: false },
  { id: 'conga', title: 'Conga line crash', at: ['stage', 'plaza', 'dorm'], outfit: 'casual', icon: 'music', prop: 'balloons',
    radio: 'A conga line derailed at {v}. {n} dancers down. Pick who rides first!',
    urgent: { hello: 'Somebody kicked left. The line went right.', ride: 'My ankle is still doing the conga.', thanks: 'I’ll be back. The conga never dies.' },
    minor: { hello: 'Twisted toe. Very small toe.', thanks: 'Best afterparty transport ever.', fixed: 'Taped toe! Cue the music!' },
    wish: { hello: 'I peaked during the second chorus.', ask: 'Can you drop me at {d}? The afterparty!', there: 'The afterparty! I’ll dance from a chair.' },
    bulky: { hello: 'The disco ball stays with me.', ride: 'Look at the sparkles. Look at them.', thanks: 'Even the disco ball is tired.' },
    gear: 'disco ball', fix: 'twisted toe', wishAt: ['food', 'dorm'], wishPerk: 'afterparty, big tip', wishIcon: 'music', tip: true },
];

export interface Rush {
  id: string; title: string; at: Setting[]; prefer?: RegExp; outfit: Outfit; icon: Icon; prop: string;
  radio: string;
    again: string; againNote: string;
  lines: Lines[];
  own: { at: Setting[]; name: string; perk: string; icon: Icon; worth: number; room: number; time?: number; kits?: number; pay?: number; thanks: string; pitch: string };
  done: string;
}

export const RUSHES: Rush[] = [
  { id: 'finishline', title: 'Fun-run finish', at: ['green', 'sport'], prefer: /quad|field|track/i, outfit: 'athlete', icon: 'dash', prop: 'balloons',
    radio: 'The fun run at {v} stopped being fun. Runners down everywhere!',
    again: 'The second pack just crossed the line!', againNote: 'More runners need help',
    lines: [
      { hello: 'I sprinted the first mile. All of it.', ride: 'Does riding the rest count?', thanks: 'I’m framing this bandage.' },
      { hello: 'My legs quit at kilometre three.', ride: 'Is there a medal for this?', thanks: 'Next year I walk. Briskly.' },
      { hello: 'A guy in a banana suit passed me.', ride: 'Twice. He passed me twice.', thanks: 'Tell the banana this isn’t over.' },
    ],
    own: { at: ['food', 'shop'], name: 'the refuel station', perk: 'snacks, +15s, 2 spots', icon: 'food', worth: 0.95, room: 2, time: 15, thanks: 'Bagels! I could run another metre.', pitch: 'The refuel station at {d} buys you time, but only fits two.' },
    done: 'Every runner accounted for. Even the banana.' },
  { id: 'movein', title: 'Move-in mayhem', at: ['dorm'], outfit: 'student', icon: 'delivery', prop: 'prop_sl_boxes',
    radio: 'Move-in day at {v}! Freshmen lifted with their backs. Go, go!',
    again: 'Another floor just tried carrying a futon upstairs!', againNote: 'More movers need help',
    lines: [
      { hello: 'Nobody told me mini fridges were heavy.', ride: 'My roommate brought a canoe.', thanks: 'I’m living out of one backpack now.' },
      { hello: 'I carried nine boxes to impress my RA.', ride: 'Did the RA see? Be honest.', thanks: 'Worth it? Ask my shoulders.' },
      { hello: 'The beanbag fought back.', ride: 'I still don’t know my room number.', thanks: 'First day of college. Nailed it.' },
    ],
    own: { at: ['dorm', 'study'], name: 'the RA lounge', perk: 'rest + 1 kit, 2 spots', icon: 'check', worth: 0.95, room: 2, kits: 1, thanks: 'The RA has ice packs and stickers!', pitch: 'The RA lounge at {d} has a spare kit and room for two.' },
    done: 'Move-in day survived. Lift with your legs, people.' },
  { id: 'finals', title: 'Finals meltdown', at: ['study'], prefer: /library/i, outfit: 'student', icon: 'book', prop: 'box',
    radio: 'Finals week meltdown at {v}. Students running on fumes!',
    again: 'The study group just pulled a second all-nighter!', againNote: 'More crammers need help',
    lines: [
      { hello: 'What day is it? What major is it?', ride: 'Will this be on the exam?', thanks: 'I’m going to dream in flashcards.' },
      { hello: 'I highlighted my entire textbook. And my arm.', ride: 'Wake me if there’s a pop quiz.', thanks: 'Sleep. I remember sleep.' },
      { hello: 'Seven espressos. I can see sounds.', ride: 'This siren is in B flat.', thanks: 'Decaf. Forever. Probably.' },
    ],
    own: { at: ['dorm', 'food'], name: 'the nap lounge', perk: 'a nap, +15s, 2 spots', icon: 'moon', worth: 0.95, room: 2, time: 15, thanks: 'A couch. I love this couch.', pitch: 'The nap lounge at {d} saves time. Only two couches, though.' },
    done: 'Finals week is handled. Pencils down, everyone.' },
  { id: 'tailgate', title: 'Tailgate trouble', at: ['sport', 'plaza'], prefer: /stadium|arena|field/i, outfit: 'casual', icon: 'goalpost', prop: 'tent',
    radio: 'Tailgate chaos at {v}! Too much cheering, not enough water.',
    again: 'Halftime! And another wave of overheated fans!', againNote: 'More fans need help',
    lines: [
      { hello: 'I cheered so hard I forgot to sit.', ride: 'Are we winning? Honk if we’re winning.', thanks: 'Go team. Quietly.' },
      { hello: 'Cornhole got competitive.', ride: 'That beanbag came out of nowhere.', thanks: 'I’m retiring from cornhole. Undefeated-ish.' },
      { hello: 'Four hours in the sun for a parking spot.', ride: 'Is my face paint smeared?', thanks: 'Same time next Saturday?' },
    ],
    own: { at: ['sport', 'food', 'shop'], name: 'the trainers’ tent', perk: 'trainers, big tip, 2 spots', icon: 'goalpost', worth: 0.95, room: 2, pay: 0.04, thanks: 'The team trainer knows my name now!', pitch: 'The trainers’ tent at {d} tips well but only has two cots.' },
    done: 'That’s the final whistle. Great game, crew.' },
];
