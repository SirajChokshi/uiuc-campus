export const CRIES = {
  shock: ['Hey! What are you doing?!', 'Whoa! What\'s your problem?', 'Hey! That\'s my friend!', 'Are you serious right now?!'],
  plead: ['Stop! Leave my friend alone!', 'Please, just stop!', 'Come on, let\'s just go!', 'Somebody help my friend!'],
  scold: ['Hands off my friend!', 'Back off! I mean it!', 'What is wrong with you?!', 'Leave my friend out of this!'],
  cheer: ['Don\'t let them push you around!', 'You\'ve got this! Watch out!', 'Show them what you\'ve got!', 'Keep your guard up!'],
  down: ['No! Are you okay?!', 'Stop, that\'s enough!', 'Get away from my friend!', 'Okay, okay! You win!'],
  tend: ['I\'m here. I\'ve got you.', 'Hey, look at me. You okay?', 'Easy, easy. I\'m right here.', 'Can you get up? I\'ve got you.'],
  go: ['Come on, let\'s get out of here!', 'Run! I\'m right behind you!', 'Let\'s go, let\'s go!', 'Wait for me!'],
  walk: ['Come on. Let\'s go.', 'Leave it. We\'re going.', 'Let\'s get away from here.', 'You okay? Come on.'],
} satisfies Record<string, string[]>;

export type Cry = keyof typeof CRIES;
