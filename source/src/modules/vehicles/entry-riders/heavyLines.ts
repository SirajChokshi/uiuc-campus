
type Lines = readonly string[];
export type Moment = 'SCARED' | 'CALLING' | 'AGAIN' | 'PROTEST' | 'TUG' | 'BANG' | 'CHASE' | 'BEATEN';
type Script = Record<Moment, Lines> & { TAKEN: string[]; RUN_AFTER: string[] };

const BUS: Script = {
  TAKEN: ['Hey! That\'s my bus!', 'You can\'t just take a whole bus!', 'I\'m calling dispatch!'],
  RUN_AFTER: ['Stop that bus!', 'Hey! I\'m calling this in!'],
  SCARED: ['Take the bus! Just take it!', 'Okay! Okay! I\'m off duty now!', 'Whoa! I only drive the thing!'],
  CALLING: ['Dispatch? Somebody took my bus!', 'Hello, police? My bus left without me.', 'Hi, 911? Someone stole the whole bus. I\'m hiding.'],
  AGAIN: ['I gave you the bus already!', 'Why are you following me?!'],
  PROTEST: ['Do you even know the route?', 'I hope you enjoy making every stop.', 'This is going in my incident report.'],
  TUG: ['Get off my bus!', 'That\'s my seat, buddy!', 'Last stop! Everybody off!'],
  BANG: ['Open these doors right now!', 'I know you can hear me!', 'Don\'t you dare touch the fare box!'],
  CHASE: ['Stop that bus!', 'Get back here with my bus!', 'That bus is due back at the depot!'],
  BEATEN: ['Okay! Okay! Keep the bus!', 'I yield! I yield!'],
};

const TRUCK: Script = {
  TAKEN: ['I\'m calling dispatch!', 'My whole route is in that thing!', 'That\'s company property!'],
  RUN_AFTER: ['Stop that truck!', 'Hey! I\'m calling this in!'],
  SCARED: ['Take the truck! The keys are in there!', 'Whoa! I just do deliveries!', 'Okay! Okay! The cargo\'s yours!'],
  CALLING: ['Dispatch? Somebody took my truck!', 'Hello, police? My truck\'s been stolen.', 'Hi, 911? Someone drove off with my whole load.'],
  AGAIN: ['I gave you the truck already!', 'Why are you following me?!'],
  PROTEST: ['Do you even have a license for that?', 'Great. Now every delivery is late.', 'The company is going to hear about this.'],
  TUG: ['Get out of my truck!', 'Get down from my cab!', 'That\'s my rig, buddy!'],
  BANG: ['Open this door right now!', 'I know you can hear me up there!', 'Don\'t you dare touch my logbook!'],
  CHASE: ['Stop that truck!', 'Get back here with my truck!', 'Those are somebody\'s deliveries!'],
  BEATEN: ['Okay! Okay! Keep the truck!', 'I yield! I yield!'],
};

const ENGINE: Script = {
  TAKEN: ['Hey! That\'s a fire engine!', 'We need that truck!', 'I\'m calling this in to the chief!'],
  RUN_AFTER: ['Stop that engine!', 'Hey! I\'m calling this in!'],
  SCARED: ['Take it! Just don\'t touch the ladders!', 'Whoa! I only put out fires!', 'Okay! Okay! I\'m getting clear!'],
  CALLING: ['Dispatch? Somebody took our engine!', 'Chief? You\'re not going to believe this.', 'Hello, police? Yes, a fire truck. The whole thing.'],
  AGAIN: ['I gave you the engine already!', 'Why are you following me?!'],
  PROTEST: ['That\'s a fire engine. People need that.', 'Where exactly are you hiding a fire truck?', 'The chief is going to hear about this.'],
  TUG: ['Get out of my engine!', 'Get down from that cab!', 'That seat is for firefighters!'],
  BANG: ['Open this door right now!', 'I know you can hear me up there!', 'Hands off my siren!'],
  CHASE: ['Stop that engine!', 'Bring our truck back!', 'We have calls to answer!'],
  BEATEN: ['Okay! Okay! Keep the engine!', 'I yield! I yield!'],
};

const AMBULANCE: Script = {
  TAKEN: ['Hey! That\'s an ambulance!', 'We need that ambulance!', 'I\'m calling dispatch!'],
  RUN_AFTER: ['Stop that ambulance!', 'Hey! I\'m calling this in!'],
  SCARED: ['Take it! Take the ambulance!', 'Whoa! I\'m just a paramedic!', 'Okay! Okay! I\'m backing off!'],
  CALLING: ['Dispatch? Somebody took our ambulance!', 'Hello, police? Someone stole an ambulance.', 'Hi, 911? Yes, I know I usually answer these.'],
  AGAIN: ['I gave you the ambulance already!', 'Why are you following me?!'],
  PROTEST: ['That\'s an ambulance. Seriously?', 'People are waiting on that ambulance.', 'My supervisor is going to hear about this.'],
  TUG: ['Get out of my ambulance!', 'That\'s my rig, buddy!', 'Out! Out! Out!'],
  BANG: ['Open this door right now!', 'I know you can hear me!', 'Don\'t you dare touch the siren!'],
  CHASE: ['Stop that ambulance!', 'Bring our rig back!', 'We have patients waiting!'],
  BEATEN: ['Okay! Okay! Keep the ambulance!', 'I yield! I yield!'],
};

const SCRIPTS: Record<string, Script> = { bus: BUS, truck: TRUCK, firetruck: ENGINE, ambulance: AMBULANCE };

export const heavyLines = (kind: string): Script | null => SCRIPTS[kind] ?? null;

export const heavyAll = (m: Moment) => Object.values(SCRIPTS).flatMap((s) => s[m]);
