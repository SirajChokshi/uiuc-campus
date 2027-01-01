import type { Kind, Setting } from '../api.ts';

export type Tale = readonly [call: string, who: string, here: string, bye: string];
export type Tales = Partial<Record<Setting, readonly Tale[]>> & { any: readonly Tale[] };

export const TALES: Record<Exclude<Kind, 'finale'>, Tales> = {
  building: {
    any: [
      ['Smoke pouring out {at}! Move it!', 'Witness', 'I came out for a walk and found a bonfire!', 'Thank you! I’ll stick to boring walks.'],
      ['Fire {at}, and it’s spreading. Hustle!', 'Neighbor', 'It’s hopping from window to window!', 'Lovely work. My eyebrows thank you.'],
      ['Flames in the windows {at}. Get rolling!', 'Witness', 'I thought that glow was a sunset. Nope!', 'Okay. Now I can enjoy the actual sunset.'],
    ],
    kitchen: [
      ['A flambé got ambitious {at}!', 'Line cook', 'The recipe said “a little flame.” Liar!', 'Dessert’s off the menu. Cold soup, anyone?'],
      ['Kitchen fire {at}! The fryer picked a fight.', 'Shift lead', 'I turned around for one second. One!', 'You saved dinner. Well, tomorrow’s dinner.'],
      ['Smoke in the kitchen {at}. Step on it!', 'Hungry customer', 'I asked for extra crispy, not THIS crispy!', 'Thanks! I’ll just have a salad.'],
      ['The lunch rush is literally heating up {at}!', 'Server', 'Table six wants their food. Table six is on fire!', 'Free refills for you. On the house. Forever.'],
    ],
    dorm: [
      ['Somebody microwaved a fork {at}!', 'Freshman', 'I wanted my noodles to have some spark!', 'Lesson learned. Wooden spoons only.'],
      ['Dorm fire {at}! Smells like burnt popcorn.', 'Resident', 'The bag said three minutes. I did thirty.', 'Thanks! Can we not tell my parents?'],
      ['An illegal hot plate went rogue {at}!', 'RA', 'I confiscated two. They had a third!', 'I’m banning heat. All of it. Even soup.'],
      ['Fire {at}! Too many power strips again.', 'Gamer', 'Nine monitors seemed reasonable at the time.', 'My save file survived! Oh, and thanks!'],
    ],
    apartments: [
      ['Fire {at}! A roommate left the stove on.', 'Roommate', 'It wasn’t me. It was probably me.', 'I’m putting “check stove” on the chore chart.'],
      ['Flames {at}! Somebody’s candle collection.', 'Tenant', 'Forty candles for ambience. Too much ambience!', 'From now on I relax in the dark.'],
      ['Smoke {at}! The dryer lint fought back.', 'Tenant', 'You’re supposed to clean that little screen?', 'I’ll clean the lint trap. Every single time.'],
    ],
    house: [
      ['Fire {at}! The toaster’s out of control.', 'Homeowner', 'That toaster has had it in for me for years!', 'Bless you. I’m switching to untoasted bread.'],
      ['Smoke {at}. A DIY project went sideways.', 'Handyman', 'The video made welding look so easy!', 'I’m hiring a professional. Like you.'],
      ['Fire {at}! Somebody’s soldering a robot.', 'Tinkerer', 'My robot was supposed to make toast!', 'The robot lives! It’s grounded, but it lives.'],
    ],
    campus: [
      ['A lab demo got out of hand {at}!', 'Professor', 'This was meant to be a small, tasteful flame.', 'Splendid! That concludes today’s lecture.'],
      ['Fire {at}! The projector overheated.', 'TA', 'Slide 212 was the one that did it.', 'Thanks. The lecture was dry anyway.'],
      ['Smoke {at}! A group project is combusting.', 'Group leader', 'Nobody did their part, so I did it all. With fire?', 'Best teamwork I’ve seen all semester!'],
      ['Fire {at}! The printer finally snapped.', 'Grad student', 'It jammed, it smoked, and then it chose chaos.', 'You saved my thesis! Mostly the footnotes.'],
    ],
  },
  car: {
    any: [
      ['Car fire {at}! Get there quick.', 'Driver', 'The check engine light was serious after all!', 'Thanks! I owe you a car wash. Or you owe me.'],
      ['Somebody’s ride is smoking {at}!', 'Driver', 'I only ignored that noise for six months!', 'Okay, okay. I’m getting an oil change.'],
      ['Flames under a hood {at}. Roll out!', 'Commuter', 'It made a “fwoomp.” Cars shouldn’t fwoomp!', 'You were amazing. My car, less so.'],
      ['A car’s cooking {at}! Step on it.', 'Driver', 'I tried to blow it out like a birthday candle.', 'Best birthday ever. It’s not my birthday.'],
    ],
    lot: [
      ['Car fire {at}! Don’t let it spread down the row.', 'Parker', 'Of course it happens in the good spot.', 'Thanks! Do I still have to pay for parking?'],
      ['Smoke rising {at}. Somebody’s engine gave up.', 'Student driver', 'My parallel parking was the least of my worries!', 'I’ll take the bus. The bus is my friend now.'],
      ['A parked car caught fire {at}!', 'Lot attendant', 'I ticket cars. I don’t extinguish them!', 'No ticket for you today. You’ve earned it.'],
    ],
    kerb: [
      ['Car burning {at}! Traffic’s backing up.', 'Driver', 'I pulled over. Then it got dramatic.', 'Free car wash! Sort of. Thank you!'],
      ['Roadside fire {at}. Get that hose moving!', 'Passerby', 'He said it was “just steam.” That’s not steam!', 'What a show. I’m walking from here.'],
      ['Engine fire {at}! Somebody pushed it too hard.', 'Driver', 'Zero to sixty was ambitious for this thing.', 'Slow and steady. That’s my new motto.'],
    ],
    tailgate: [
      ['A fan’s car is on fire {at}!', 'Superfan', 'I revved it for team spirit! Too much spirit!', 'I-L-L! Thank you!'],
      ['Car fire in the tailgate crowd {at}!', 'Tailgater', 'That’s my ride home! And my snack storage!', 'The snacks made it! You’re the MVP!'],
    ],
  },
  dumpster: {
    any: [
      ['Trash fire {at}! Keep it off the walls.', 'Witness', 'Somebody took out the trash. Aggressively.', 'Smells better already. Slightly.'],
      ['A dumpster’s ablaze {at}. Go, go, go!', 'Passerby', 'I thought it was a very warm recycling bin.', 'One person’s trash, another’s emergency!'],
      ['Garbage fire {at}! Don’t let it climb.', 'Janitor', 'I JUST emptied my cart in there!', 'Thanks. I’ll be sorting that later. Much later.'],
    ],
    kitchen: [
      ['Grease bin fire {at}! Keep it off the kitchen.', 'Dishwasher', 'That’s a whole week of fries in there!', 'You saved the kitchen! Dish pit forever.'],
      ['Dumpster fire {at}, right by the back door!', 'Prep cook', 'The cardboard mountain has turned on us!', 'Thanks! I owe you a mountain of napkins.'],
      ['Trash blaze {at}! Mind the building.', 'Manager', 'Not during the dinner rush. Please!', 'Come by anytime. Front door, preferably.'],
    ],
    dorm: [
      ['Dumpster fire {at}! Move-out day strikes again.', 'RA', 'Who throws away a lava lamp that’s still on?!', 'I’m adding this to the floor meeting agenda.'],
      ['Trash fire {at}! Keep it away from the dorm.', 'Sophomore', 'My old futon! I knew it had a fiery temper.', 'Goodbye, futon. You were uncomfortable anyway.'],
      ['The bins {at} are burning. Hustle!', 'Resident', 'That’s where all our pizza boxes live!', 'The recycling club sends its regards.'],
    ],
    apartments: [
      ['Dumpster fire {at}! It’s close to the wall.', 'Landlord', 'That dumpster was in the brochure!', 'Thanks! I’ll mention you in the newsletter.'],
      ['Trash blaze {at}. Somebody tossed hot coals.', 'Tenant', 'In my defense, the coals LOOKED sleepy.', 'Coals go in water. Got it. Tattooing that.'],
      ['Bin fire {at}! Don’t let it reach the windows.', 'Neighbor', 'My balcony has a terrible view right now.', 'Lovely. Now it just smells like wet garbage.'],
    ],
    campus: [
      ['Dumpster fire {at}! Old exams, probably.', 'Student', 'There goes my midterm. What a tragedy.', 'Aw. You put out my alibi.'],
      ['Trash fire {at}, right under the windows!', 'Custodian', 'Thirty years here. The trash never did that!', 'Fine work. I’ll mop up the rest.'],
    ],
    house: [
      ['Bin fire {at}! Keep it off the house.', 'Homeowner', 'I threw out the grill ashes a bit early!', 'Thank you! The bins will never know.'],
      ['Garbage cans burning {at}!', 'Neighbor', 'And on trash day, of all days!', 'You’re a gem. Have a lemonade sometime!'],
    ],
  },
  tailgate: {
    any: [
      ['A grill’s out of control {at}!', 'Grill master', 'I used a LITTLE extra lighter fluid!', 'The burgers are wet, but my pride is too.'],
      ['Cookout gone wild {at}! Bring water.', 'Cook', 'It’s supposed to be low and slow!', 'Thanks, chief. Want a very damp hot dog?'],
      ['Barbecue emergency {at}. Step on it!', 'Hungry friend', 'He said he was “searing” it!', 'I’m in charge of the grill from now on.'],
    ],
    tailgate: [
      ['Tailgate fire {at}! Kickoff waits for no one.', 'Superfan', 'Save the brats! Save the truck! In that order!', 'That’s a win before the game even starts!'],
      ['A grill blew its top {at}!', 'Alum', 'Twenty years of tailgates and NOW this happens!', 'Same time next season? Bring the hose.'],
      ['Flames at the pregame party {at}!', 'Grill master', 'The other team’s fans are laughing at me!', 'Defense wins championships. So does water!'],
      ['Tailgate trouble {at}! Somebody deep-fried a turkey.', 'Uncle-type fan', 'The turkey was only slightly frozen!', 'Next year: sandwiches.'],
    ],
    lot: [
      ['Parking lot cookout fire {at}!', 'Grill master', 'Nobody said I COULDN’T grill here!', 'Thanks! I’ll find a park. Like a normal person.'],
      ['A barbecue’s raging {at}. Roll out!', 'Club treasurer', 'This was a fundraiser! It’s raising smoke!', 'We raised four dollars and one firefighter!'],
      ['Grill fire {at}! Keep it off the cars.', 'Picnicker', 'The marinade was mostly flammable, I guess.', 'You’re invited to the next one. As security.'],
    ],
  },
  rescue: {
    any: [
      ['Someone’s trapped {at}! Clear them a path!', 'Witness', 'Hurry! They can’t get past the flames!', 'You got them out! You’re a hero!'],
      ['Rescue call {at}. Fire’s blocking the way out!', 'Neighbor', 'Over there! The fire’s got them stuck!', 'I was so scared. Thank you, thank you!'],
      ['Somebody can’t get out {at}! Go now!', 'Passerby', 'Please, knock that fire down so they can run!', 'That was incredible. I’m shaking!'],
    ],
    kitchen: [
      ['A cook is stuck behind the flames {at}!', 'Server', 'Our best cook is trapped back there!', 'The whole staff owes you lunch!'],
      ['Rescue {at}! Fire between staff and the exit.', 'Host', 'Please hurry! They were just grabbing aprons!', 'Free appetizers. For life. I mean it.'],
    ],
    dorm: [
      ['A student’s trapped {at}! Move!', 'RA', 'I did a head count twice. We’re one short!', 'Everyone’s accounted for. I can breathe again.'],
      ['Rescue {at}! Somebody slept through the alarm.', 'Roommate', 'They sleep through ANYTHING. Even this!', 'I’m buying them a louder alarm clock.'],
      ['Someone’s cut off by fire {at}!', 'Floor mate', 'They went back for a laptop! Clear the way!', 'No laptop is worth that. Thank you!'],
    ],
    apartments: [
      ['A tenant’s trapped {at}! Get moving!', 'Neighbor', 'The smoke filled the hall in seconds!', 'Our building is throwing you a party.'],
      ['Rescue needed {at}. The exit’s blocked by fire!', 'Roommate', 'They went back in for their houseplant!', 'The fern survived too. It’s thriving, honestly.'],
    ],
    house: [
      ['Somebody’s trapped {at}! Hurry!', 'Neighbor', 'They were napping when it started!', 'Thank goodness. This street owes you.'],
      ['Rescue call {at}. Fire’s got the way out!', 'Witness', 'I can hear them calling! Please help!', 'I’ll never forget what you did today.'],
    ],
    campus: [
      ['Someone’s trapped {at}! Clear a way out!', 'Classmate', 'They were studying and didn’t hear the alarm!', 'Now THAT deserves extra credit.'],
      ['Rescue {at}! A researcher is stuck inside.', 'Lab partner', 'They wouldn’t leave without their samples!', 'For the record, I’m never doing that.'],
    ],
    lot: [
      ['Someone’s boxed in by fire {at}!', 'Witness', 'They’re stuck between the burning cars!', 'That was way too close. You’re amazing!'],
      ['Rescue {at}! A driver’s cut off by flames.', 'Parker', 'Over there, past the smoke! Hurry!', 'My hands are still shaking. Thank you!'],
    ],
    kerb: [
      ['Driver trapped {at}! Knock those flames back!', 'Witness', 'The door won’t budge and the fire’s growing!', 'You were so fast. Thank you!'],
      ['Rescue {at}! Fire’s got someone pinned in.', 'Passerby', 'I tried my water bottle. It did nothing!', 'Remind me to carry a bigger water bottle.'],
    ],
    tailgate: [
      ['A fan is trapped behind the flames {at}!', 'Tailgater', 'They were guarding the cooler! Get them out!', 'The whole lot’s chanting your name!'],
    ],
  },
  triage: {
    any: [
      ['Several fires {at}! Pick your battles.', 'Witness', 'It’s everywhere! Where do you even start?', 'You made that look easy!'],
      ['Multiple fires {at}. The urgent ones first!', 'Passerby', 'That one! No, that one! I don’t know!', 'I count zero fires. Beautiful number.'],
      ['Fires breaking out all over {at}!', 'Bystander', 'I only looked away for a second!', 'How did you keep track of all that?'],
    ],
    lot: [
      ['Cars are catching one after another {at}!', 'Lot attendant', 'The whole row’s going up like dominoes!', 'Best parking enforcement I’ve ever seen.'],
      ['Chain reaction {at}! Choose fast.', 'Commuter', 'Mine’s the clean one! Was the clean one!', 'Insurance is going to LOVE this story.'],
    ],
    kerb: [
      ['A pileup of fires {at}! Prioritize!', 'Driver', 'One car went up and brought friends!', 'I’ll take a quiet commute now, thanks.'],
      ['Street’s full of fire {at}. Triage time!', 'Cyclist', 'Which one’s first? You’re the expert!', 'The street is yours. Well, ours. Thanks!'],
    ],
    tailgate: [
      ['Half the tailgate is burning {at}!', 'Superfan', 'Too many grills, not enough grown-ups!', 'Put that on the highlight reel!'],
    ],
    kitchen: [
      ['Fires on every side {at}! Prioritize!', 'Head chef', 'The fryer, the stove, the bins! Everything!', 'Kitchen closed. Chef grateful.'],
    ],
    dorm: [
      ['Fires on several floors {at}! Choose wisely.', 'RA', 'This is NOT the fire drill I planned!', 'Everyone gets a gold star. Especially you.'],
    ],
    apartments: [
      ['Multiple units burning {at}!', 'Tenant', 'The whole block is watching. No pressure!', 'You’re officially our favorite neighbor.'],
    ],
    campus: [
      ['Fires breaking out everywhere {at}!', 'Dean’s assistant', 'Facilities is going to need a bigger form.', 'I’m writing you a glowing recommendation.'],
    ],
  },
};

export const FAMOUS: readonly { at: RegExp; kind: Kind; tale: Tale }[] = [
  { at: /grainger/i, kind: 'building', tale: ['Fire {at}! Somebody crammed too hard.', 'Engineering student', 'My calculator was literally smoking!', 'Thanks! Back to problem set nine.'] },
  { at: /siebel/i, kind: 'building', tale: ['Smoke {at}! Somebody’s code is on fire.', 'Coder', 'It compiled on the first try. I should’ve known.', 'Rebooting the building now. Thanks!'] },
  { at: /noyes|chem/i, kind: 'building', tale: ['A chemistry demo flared up {at}!', 'Chemist', 'In theory, that reaction was endothermic!', 'Hypothesis revised: water works.'] },
  { at: /loomis|physics/i, kind: 'building', tale: ['Physics experiment overheating {at}!', 'Physicist', 'We achieved friction. So much friction.', 'Entropy decreased. Thank you!'] },
  { at: /armory$/i, kind: 'building', tale: ['Fire {at}! Right in the middle of exams!', 'Student', 'Is the final canceled? Please say canceled.', 'Oh no. The exams survived.'] },
  { at: /business instructional|wohlers/i, kind: 'building', tale: ['Fire {at}! A startup pitch got heated.', 'Founder', 'We were disrupting the candle industry!', 'Have you considered joining as an advisor?'] },
  { at: /bromley/i, kind: 'building', tale: ['Fire {at}! A midnight pancake party went big.', 'Resident', 'We flipped one pancake a little too high!', 'Pancakes on us! Cold ones.'] },
];
