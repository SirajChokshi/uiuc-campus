
import type { Pcm } from './dsp.ts';
import { BODY_BARS, arrange, renderSongBar, writeSong, type Song } from './score/arrange.ts';
import { GENRES } from './score/genres.ts';
import { RATE } from './score/synth.ts';
import type { Drum, Voice } from './score/voices.ts';

export interface Note { at: number; dur: number; vel: number; pan: number; inst?: Voice; midi?: number; drum?: Drum }

export interface Station { id: string; name: string; genre: string; bpm: [number, number]; words: [string[], string[]] }

const station = (id: string, name: string, genre: string, a: string, b: string): Station => {
  const g = GENRES[id];
  return { id, name, genre, bpm: [Math.min(...g.map((x) => x.bpm[0])), Math.max(...g.map((x) => x.bpm[1]))], words: [a.split(', '), b.split(', ')] };
};

export const STATIONS: Station[] = [
  station('lofi', 'Krannert After Hours 88.7', 'Lo-fi', 'Study, Late, Paper, Snowy, Quiet, Window Seat, Overdue, Rainy, Half-Awake, Library', 'Lamps, Stacks, Pages, Windows, Notes, Coffee, Margins, Daydream, Glow, Hours'),
  station('synth', 'Night Drive 101.1', 'Synthwave', 'Neon, Midnight, Electric, Chrome, Prairie, Ultraviolet, Analog, Infinite, Laser, Satellite', 'Horizon, Overpass, Signals, Runner, Skyline, Afterglow, Freeway, Mirage, Orbit, Pulse'),
  station('house', 'Campustown 124', 'House', 'Green Street, Last Call, Saturday, Rooftop, Block Party, Deep, Golden, Late Checkout, Open Air, Sunrise', 'Groove, Bounce, Lights, Fever, Shuffle, Session, Feeling, Rhythm, Motion, Jam'),
  station('jazz', 'Boneyard Jazz 90.9', 'Jazz', 'Blue, Autumn, Wandering, Smoky, Sunday, Velvet, Uptown, Midnight, Easy, Rainy Day', 'Creek, Serenade, Stroll, Bridges, Corner, Reverie, Promenade, Changes, Blues, Interlude'),
  station('folk', 'Prairie Folk 96.1', 'Folk', 'Cornfield, Gravel, Wooden, Harvest, Hometown, Goldenrod, Big Sky, County Line, Willow, Porchlight', 'Road, Moon, Song, Fields, River, Morning, Ramble, Homecoming, Wind, Farewell'),
  station('hiphop', 'Chambana Beats 93.5', 'Hip-hop', 'Flatland, Orange, South Side, Late Bus, Quad, Finals Week, Dorm Room, Prairie, Two-Flat, No Sleep', 'Anthem, Hustle, Cypher, Flex, Nights, Bounce, Flow, Blueprint, Season, Come Up'),
  station('rock', 'Garage Rock 104.5', 'Rock', 'Basement, Broken, Loud, Rusty, Friday, Burnt, Dead Battery, Cheap, Summer, Secondhand', 'Amps, Curfew, Engine, Bikes, Static, Feedback, Fuzz, Anthems, Fuse, Getaway'),
];

export const SONG_BARS = BODY_BARS + 1;
export const MUSIC_RATE = RATE;
export interface Bar { notes: Note[]; length: number; title: string }

export class Programme {
  readonly style: Station;
  readonly seed: number;
  private cache = new Map<number, Song>();
  readonly barLen: number;
  constructor(style: Station, seed: number) {
    this.style = style; this.seed = seed;
    const g = GENRES[style.id];
    this.barLen = 240 / (g.reduce((n, x) => n + (x.bpm[0] + x.bpm[1]) / 2, 0) / g.length);
  }

  song(index: number) {
    const i = Math.floor(index / SONG_BARS);
    let s = this.cache.get(i);
    if (!s) { if (this.cache.size > 1) this.cache.clear(); this.cache.set(i, (s = writeSong(this.style.id, this.style.words, this.seed, i))); }
    return s;
  }
  title(index: number) { return this.song(index).title; }

  bar(index: number): Bar {
    const s = this.song(index), a = arrange(s, index % SONG_BARS, this.seed);
    return { notes: a.evs.map((e) => ({ at: e.at, dur: e.dur, vel: e.vel, pan: e.pan, ...(e.midi ? { inst: e.id as Voice, midi: e.midi } : { drum: e.id as Drum }) })), length: a.length, title: s.title };
  }
}

export function renderBar(p: Programme, index: number): { pcm: Pcm; length: number; title: string } {
  const s = p.song(index);
  return { ...renderSongBar(s, index % SONG_BARS, p.seed), title: s.title };
}
