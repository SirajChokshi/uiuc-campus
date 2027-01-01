import { learnBooks } from '../peaceful-texts/offers.ts';
import { shelve } from './book.ts';
import type { Book } from './types.ts';

const books = Object.values(import.meta.glob<Book>('./lines/*.ts', { eager: true, import: 'default' }));
export const shelf = shelve(books);
learnBooks(books);
