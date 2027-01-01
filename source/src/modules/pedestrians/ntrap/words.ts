export const WORDS = {
  forgiven: ['Fine. Just watch where you\'re going.', 'Okay. We\'re good.', 'Thanks. Forget about it.', 'All right. No harm done.'],
  stoodDown: ['Good. Now leave them alone.', 'Smart choice. Keep moving.', 'That\'s better. Go cool off.'],
  conceded: ['Okay, okay! I\'m done!', 'Enough! You win, all right?', 'Stop, stop. I give up.', 'All right! I\'ve had enough.'],
  truce: ['Fine. We\'re done here.', 'Yeah. Let\'s both walk away.', 'Okay. This isn\'t worth it.', 'Good call. I\'m out.'],
  won: ['That\'s what I thought.', 'Learn to pick your fights.', 'Had enough? Good.', 'Don\'t start what you can\'t finish.'],
  chased: ['Yeah, keep running!', 'And don\'t come back!', 'That\'s right, run!'],
  floored: ['Ugh... I\'m going, I\'m going.', 'Just leave me alone.', 'Okay... I\'m out of here.'],
  againLost: ['Hey, I don\'t want any more trouble.', 'Please, not again.', 'We\'re done, remember?'],
  againWon: ['Back for more?', 'You again? Keep walking.', 'Didn\'t learn your lesson?'],
  againTruce: ['We still good?', 'Let\'s not do that again.', 'Easy. We\'re cool, right?'],
} satisfies Record<string, string[]>;

export type Words = keyof typeof WORDS;
