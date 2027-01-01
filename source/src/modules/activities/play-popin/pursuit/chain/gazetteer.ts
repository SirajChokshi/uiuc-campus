import type { XZ } from '../../../../../core/data.ts';
import type { CaseKind, Setting } from '../api.ts';

export type Want = CaseKind | 'hideout' | 'meetup';

export const BUILDINGS: [RegExp, string, Want[]][] = [
  [/^Activities and Recreation Center$/, 'the ARC', ['getaway', 'split', 'finale', 'meetup']],
  [/^Campus Recreation Center East$/, 'CRCE', ['getaway', 'split', 'meetup']],
  [/^Ice Arena$/, 'the Ice Arena', ['getaway', 'sting', 'hideout']],
  [/^Huff Hall$/, 'Huff Hall', ['split', 'finale']],
  [/^Illini Union Bookstore$/, 'the Illini Union Bookstore', ['getaway', 'stakeout']],
  [/^Campus Instructional Facility$/, 'the CIF', ['stakeout', 'getaway']],
  [/^Electrical and Computer Engineering Building$/, 'the ECE Building', ['stakeout', 'sting']],
  [/^National Center for Supercomputing Applications$/, 'NCSA', ['sting', 'stakeout', 'hideout']],
  [/^Digital Computer Laboratory$/, 'the Digital Computer Lab', ['stakeout', 'dodger']],
  [/^Everitt Laboratory$/, 'Everitt Lab', ['getaway', 'dodger']],
  [/^Loomis Laboratory of Physics$/, 'Loomis Lab', ['stakeout', 'dodger']],
  [/^Henry Administration Building$/, 'the Henry Admin Building', ['finale', 'getaway']],
  [/^Davenport Hall$/, 'Davenport Hall', ['finale', 'stakeout']],
  [/^Harding Band Building$/, 'the Harding Band Building', ['getaway', 'split']],
  [/^Wohlers Hall$/, 'Wohlers Hall', ['stakeout', 'getaway']],
  [/^Temple Hoyne Buell Hall$/, 'Temple Buell Hall', ['sting', 'stakeout']],
  [/^Turner Hall$/, 'Turner Hall', ['getaway', 'split']],
  [/^Stock Pavilion$/, 'the Stock Pavilion', ['sting', 'hideout', 'meetup']],
  [/College of Law$/, 'the College of Law', ['finale', 'sting']],
  [/^Allen Hall$/, 'Allen Hall', ['getaway', 'dodger', 'meetup']],
  [/^Busey Hall$/, 'Busey Hall', ['stakeout', 'dodger']],
  [/^Food Service Building$/, 'the ISR dining hall', ['getaway', 'split', 'meetup']],
  [/^Pennsylvania Lounge Building$/, 'PAR', ['getaway', 'split', 'meetup']],
  [/^Food Service Building - FARH$/, 'FAR', ['getaway', 'split', 'hideout']],
  [/^Nugent Hall$/, 'Ikenberry Commons', ['getaway', 'split', 'finale']],
  [/^Snyder Hall$/, 'Snyder Hall', ['dodger', 'meetup']],
  [/^Hopkins Hall$/, 'Hopkins Hall', ['split', 'hideout']],
  [/^Wassaja Hall$/, 'Wassaja Hall', ['getaway', 'sting']],
  [/^Ubben Basketball Complex$/, 'the Ubben Basketball Complex', ['sting', 'finale']],
  [/^EnterpriseWorks$/, 'Research Park', ['sting', 'hideout', 'finale']],
  [/^Illinois Terminal$/, 'Illinois Terminal', ['getaway', 'sting', 'hideout']],
];

export const SHOPS: [RegExp, string][] = [
  [/^KAMS$/i, 'KAMS'], [/^Joe's Brewery$/, 'Joe’s Brewery'], [/^Legends/, 'Legends'], [/^Murphy's Pub$/, 'Murphy’s'],
  [/^Cocomero$/, 'Cocomero'], [/^BrewLab/i, 'BrewLab'], [/^Jurassic Grill$/, 'Jurassic Grill'], [/^The Bread Company$/, 'the Bread Company'], [/^Caffe Paradiso$/, 'Caffe Paradiso'],
  [/^D\.P\. Dough$/, 'D.P. Dough'], [/^Papa Del's/, 'Papa Del’s'], [/^Merry Ann's/, 'Merry Ann’s Diner'],
  [/^Strawberry Fields/, 'Strawberry Fields'], [/^Jupiter's/, 'Jupiter’s'], [/^Black Dog/, 'Black Dog'],
];

export const GREENS: [RegExp, string][] = [
  [/^Illini Grove$/, 'Illini Grove'], [/^Grange Grove$/, 'Grange Grove'],
  [/^Boneyard Greenway$/, 'the Boneyard Greenway'], [/^Scott Park/, 'Scott Park'], [/Arboretum$/, 'the Arboretum'],
  [/^Crystal Lake Park$/, 'Crystal Lake Park'], [/^Leal Park$/, 'Leal Park'],
  [/^Bousfield Greens$/, 'Bousfield Greens'],
];

export const STREETS: [string, string, Setting, XZ][] = [
  ['Green St', 'Green St at Sixth', 'strip', [-330, -305]],
  ['Green St', 'Green St at Fourth', 'strip', [-600, -305]],
  ['Green St', 'Green St at Second', 'strip', [-800, -305]],
  ['Green St', 'Green St at Locust', 'strip', [-1110, -300]],
  ['Green St', 'Green St in Urbana', 'strip', [560, -320]],
  ['Springfield Ave', 'Springfield Ave', 'avenue', [-450, -575]],
  ['Springfield Ave', 'Springfield Ave at Lincoln', 'avenue', [560, -580]],
  ['University Ave', 'University Ave', 'avenue', [-500, -990]],
  ['University Ave', 'University Ave at Lincoln', 'avenue', [450, -990]],
  ['Kirby Ave', 'Kirby Ave', 'avenue', [-700, 1045]],
  ['Florida Ave', 'Florida Ave', 'avenue', [250, 1040]],
  ['Lincoln Ave', 'Lincoln Ave', 'avenue', [690, 250]],
  ['Lincoln Ave', 'Lincoln Ave at Florida', 'avenue', [700, 950]],
  ['Neil St', 'Neil St', 'avenue', [-1440, 250]],
  ['First St', 'First St', 'avenue', [-970, 100]],
  ['Fourth St', 'Fourth St', 'avenue', [-550, 150]],
  ['Goodwin Ave', 'Goodwin Ave', 'avenue', [270, -450]],
  ['Pennsylvania Ave', 'Pennsylvania Ave', 'avenue', [-200, 760]],
  ["Saint Mary's Rd", 'St Mary’s Rd', 'avenue', [-600, 1440]],
  ['Wright St', 'Wright St', 'avenue', [-140, -780]],
  ['John St', 'John St in Campustown', 'lanes', [-480, -170]],
  ['Daniel St', 'Daniel St in Campustown', 'lanes', [-350, -50]],
  ['Chalmers St', 'Chalmers St in Campustown', 'lanes', [-620, 75]],
  ['Healey St', 'Healey St in Campustown', 'lanes', [-480, -440]],
  ['Armory Ave', 'Armory Ave in Campustown', 'lanes', [-620, 230]],
  ['Sixth St', 'Sixth St in Campustown', 'lanes', [-275, -100]],
  ['Fifth St', 'Fifth St in Campustown', 'lanes', [-412, 0]],
  ['Third St', 'Third St in Campustown', 'lanes', [-700, -380]],
  ['Stoughton St', 'Stoughton St', 'lanes', [-450, -670]],
  ['White St', 'White St', 'lanes', [-600, -765]],
  ['Oregon St', 'Oregon St', 'lanes', [400, 50]],
  ['Nevada St', 'Nevada St', 'lanes', [560, 160]],
  ['California Ave', 'California Ave', 'lanes', [880, -90]],
  ['Gregory Dr', 'Gregory Dr', 'lanes', [-700, 372]],
  ['Peabody Dr', 'Peabody Dr', 'lanes', [-700, 668]],
  ['Dorner Dr', 'Dorner Dr', 'lanes', [458, 560]],
];

export const FAME: [RegExp, Want[]][] = [
  [/Alma Mater/, ['finale']], [/Illini Union$/, ['finale', 'getaway', 'stakeout']], [/Main Quad/, ['finale', 'dodger']],
  [/stadium/, ['finale', 'sting', 'split']], [/State Farm/, ['finale', 'sting', 'split', 'hideout']], [/Krannert/, ['finale', 'sting']],
  [/Foellinger|Altgeld/, ['finale']], [/Library/, ['stakeout', 'getaway']], [/Armory/, ['split', 'sting', 'finale']],
  [/Beckman Institute/, ['sting', 'finale']], [/Quad/, ['dodger', 'split']],
];
