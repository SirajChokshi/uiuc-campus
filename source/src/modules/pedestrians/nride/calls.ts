export type Call = 'open' | 'stop' | 'scold' | 'egg' | 'film' | 'hard' | 'down' | 'slip' | 'hurt' | 'out' | 'tend' | 'over' | 'cheer' | 'won' | 'lost';

export const CALLS: Record<Call, readonly string[]> = {
  open: ['Oh no, they\'re really fighting!', 'Is that a fight over there?', 'Whoa, what\'s going on?', 'Not in the middle of the path!'],
  stop: ['Stop it, both of you!', 'Come on, it\'s not worth it!', 'Break it up!', 'Somebody stop them!'],
  scold: ['What is wrong with you two?', 'Take it somewhere else!', 'This is ridiculous!', 'Grow up, both of you!'],
  egg: ['Fight! Fight! Fight!', 'Come on, swing back!', 'Don\'t let them get away with that!', 'Keep your hands up!'],
  film: ['I\'m getting all of this.', 'This is going to go viral.', 'Hold on, I\'m recording.', 'Nobody move, I\'ve got the angle.'],
  hard: ['Oof, that one landed!', 'Ooh, I felt that!', 'Did you see that hit?', 'Oh, that had to hurt!'],
  down: ['They\'re down!', 'Okay, that\'s enough!', 'Oh my god, are they okay?', 'Whoa! Right on the ground!'],
  slip: ['Nice dodge!', 'Missed by a mile!', 'Ooh, so close!', 'Did you see them slip that?'],
  hurt: ['Oh, they hit back!', 'That one got through!', 'Watch out!', 'Now it\'s a real fight!'],
  out: ['They\'re out cold!', 'Is that person okay?', 'You didn\'t have to do that!', 'Okay, it\'s over! Enough!'],
  tend: ['Hey, can you hear me?', 'I\'ve got you. Easy now.', 'Are you all right? Look at me.'],
  over: ['Finally, it\'s over.', 'Well, that was something.', 'Show\'s over, I guess.', 'Glad that\'s done with.'],
  cheer: ['You\'ve got this!', 'Go get \'em!', 'Nice one!', 'Don\'t back down now!'],
  won: ['Yeah! Way to go!', 'That was amazing!', 'What a finish!', 'Now that\'s how it\'s done!'],
  lost: ['Ouch. Better luck next time.', 'That didn\'t go well.', 'Rough one.'],
};
