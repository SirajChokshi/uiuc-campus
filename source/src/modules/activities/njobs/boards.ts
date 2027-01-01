import type { Buff, Item } from '../goods.ts';

const FED: Buff = { name: 'Well fed', seconds: 150, health: 0.6, stamina: 1.5 };
const COFFEE: Buff = { name: 'Caffeinated', seconds: 150, stamina: 4 };
const SUGAR: Buff = { name: 'Sugar rush', seconds: 75, stamina: 6 };
const FRESH: Buff = { name: 'Hydrated', seconds: 180, stamina: 3 };

type Dish = [name: string, price: number, kind: 'm' | 's' | 'd' | 'c' | 'w' | 'f'];
const main = (n: string, p: number): Dish => [n, p, 'm'];
const side = (n: string, p: number): Dish => [n, p, 's'];
const sweet = (n: string, p: number): Dish => [n, p, 'd'];
const coffee = (n: string, p: number): Dish => [n, p, 'c'];
const soda = (n: string, p: number): Dish => [n, p, 'w'];
const fresh = (n: string, p: number): Dish => [n, p, 'f'];

const BOARDS: [RegExp, Dish[]][] = [
  [/noodles (&|and) company/, [main('Wisconsin Mac & Cheese', 11), main('Creamy Cheddar Mac & Cheese', 10), main('Japanese Pan Noodles', 12), main('Buttered Noodles', 8)]],
  [/chipotle/, [main('Chicken Burrito Bowl', 11), main('Steak Burrito', 13), main('Crispy Chicken Tacos', 11), side('Chips & Guacamole', 5)]],
  [/mia ?za/, [main('Build-It-Yourself Pizza', 12), main('Pasta Bowl', 11), main('Panini', 10), main('Build-It-Yourself Salad', 9)]],
  [/qdoba/, [main('Chicken Quesadilla', 11), main('Burrito Bowl', 11), main('Loaded Tortilla Soup', 9), side('Chips & 3-Cheese Queso', 5)]],
  [/moe'?s southwest/, [main('Homewrecker Burrito', 12), main('Moe Value Meal', 10), main('Quesadilla', 11), side('Chips & Queso', 5)]],
  [/taco bell/, [main('Crunchwrap Supreme', 6), main('Cheesy Gordita Crunch', 5), side('Crunchy Taco', 2), soda('Baja Blast', 3)]],
  [/mcdonald/, [main('Big Mac', 6), main('10 pc. Chicken McNuggets', 6), side('World Famous Fries', 4), sweet('McFlurry', 5)]],
  [/burger king/, [main('Whopper', 7), main('Original Chicken Sandwich', 6), side('Onion Rings', 4), soda('Fountain Drink', 3)]],
  [/steak ?'?n ?shake/, [main('Frisco Melt', 9), main('Original Double Steakburger', 8), side('Thin ’n Crispy Fries', 4), soda('Chocolate Milkshake', 6)]],
  [/culver/, [main('ButterBurger', 7), main('Chicken Tenders', 10), side('Wisconsin Cheese Curds', 6), sweet('Concrete Mixer', 6)]],
  [/arby/, [main('Classic Roast Beef', 6), main('Beef ’n Cheddar', 7), side('Curly Fries', 4), soda('Jamocha Shake', 5)]],
  [/\bkfc\b/, [main('Original Recipe Chicken', 10), main('Famous Bowl', 7), main('Chicken Sandwich', 6), side('Mashed Potatoes & Gravy', 4)]],
  [/raising cane/, [main('The Box Combo', 12), main('The 3 Finger Combo', 10), side('Crinkle-Cut Fries', 4), soda('Fresh Lemonade', 3)]],
  [/dave'?s hot chicken/, [main('Dave’s #1: 2 Tenders with Fries', 14), main('Dave’s #2: 2 Sliders with Fries', 15), side('Mac & Cheese', 5), soda('Top-Loaded Shake', 8)]],
  [/bb\.?q chicken/, [main('Golden Original Fried Chicken', 16), main('Secret Sauce Wings', 15), main('Galbi Chicken', 17), side('Honey Garlic Fries', 6)]],
  [/panda express/, [main('Orange Chicken Bowl', 10), main('Beijing Beef Plate', 12), main('Honey Walnut Shrimp Bowl', 11), side('Cream Cheese Rangoon', 3)]],
  [/subway/, [main('Footlong Italian B.M.T.', 12), main('6" Turkey Breast', 8), main('Meatball Marinara', 8), sweet('Chocolate Chip Cookie', 2)]],
  [/jimmy john/, [main('#9 Italian Night Club', 10), main('#4 Turkey Tom', 8), main('#12 Beach Club', 11), side('Jimmy Chips', 2)]],
  [/potbelly/, [main('A Wreck', 10), main('Turkey Breast Sandwich', 9), side('Broccoli Cheddar Soup', 5), sweet('Oatmeal Chocolate Chip Cookie', 3)]],
  [/einstein/, [main('Turkey-Sausage & Cheddar Egg Sandwich', 8), main('Avocado Toast', 8), side('Bagel with Shmear', 4), coffee('Cold Brew', 5)]],
  [/domino/, [main('Pepperoni Pizza', 12), main('ExtravaganZZa Pizza', 16), side('Stuffed Cheesy Bread', 8), sweet('Chocolate Lava Crunch Cakes', 7)]],
  [/papa john/, [main('The Works Pizza', 15), main('Pepperoni Pizza', 12), side('Garlic Knots', 7), sweet('Chocolate Chip Cookie', 8)]],
  [/little caesar/, [main('Classic Pepperoni Pizza', 8), main('Detroit-Style Deep Dish', 11), side('Crazy Bread', 4), main('Italian Cheese Bread', 6)]],
  [/perkins/, [main('Buttermilk Pancakes', 11), main('Tremendous Twelve', 14), sweet('French Silk Pie', 7), coffee('Coffee', 3)]],
  [/starbucks/, [coffee('Caffè Latte', 6), coffee('Caramel Macchiato', 6), coffee('Cold Brew', 5), sweet('Butter Croissant', 4)]],
  [/dunkin/, [coffee('Original Blend Coffee', 3), coffee('Iced Latte', 5), sweet('Glazed Donut', 2), side('Bacon, Egg and Cheese', 6)]],
  [/kung fu tea/, [coffee('Kung Fu Milk Tea', 6), coffee('Taro Milk Tea', 7), fresh('Mango Green Tea', 6), fresh('Passionfruit Green Tea', 6)]],
  [/smoothie king/, [fresh('Strawberry Banana Smoothie', 8), fresh('The Hulk Strawberry', 10), fresh('Gladiator Chocolate', 10), fresh('Pineapple Surf', 8)]],
  [/baskin/, [sweet('Single Scoop', 5), sweet('Two Scoops', 7), sweet('Hot Fudge Sundae', 8), soda('Cappuccino Blast', 7)]],
  [/\bdq\b|dairy queen/, [sweet('Oreo Blizzard', 7), main('Bacon Two Cheese Deluxe', 9), main('Chicken Strip Basket', 10), sweet('Dipped Cone', 4)]],
  [/crumbl/, [sweet('Milk Chocolate Chip Cookie', 5), sweet('Pink Sugar Cookie', 5), sweet('Semi-Sweet Chocolate Chunk Cookie', 5)]],
  [/fannie may/, [sweet('Pixies', 6), sweet('Mint Meltaways', 6), sweet('Trinidads', 7)]],
];

function item([name, price, k]: Dish, n: number): Item {
  switch (k) {
    case 'm': return { id: `dish${n}`, name, price, health: Math.min(75, 25 + price * 3), stamina: 30, buff: FED };
    case 's': return { id: `side${n}`, name, price, health: 12 + price * 3, stamina: 15 };
    case 'd': return { id: `sweet${n}`, name, price, health: 10 + price, stamina: 40, buff: SUGAR };
    case 'c': return { id: `tea${n}`, name, price, health: 6, stamina: 40 + price * 4, buff: COFFEE };
    case 'w': return { id: `drink${n}`, name, price, health: 0, stamina: 30, buff: SUGAR };
    case 'f': return { id: `drink${n}`, name, price, health: 10 + price, stamina: 50, buff: FRESH };
    default: { const never: never = k; return never; }
  }
}

export function boardOf(b: { name?: unknown; brand?: unknown }): Item[] | undefined {
  const t = `${typeof b.brand === 'string' ? b.brand : ''} ${typeof b.name === 'string' ? b.name : ''}`.toLowerCase().replace(/’/g, "'");
  return BOARDS.find(([re]) => re.test(t))?.[1].map(item);
}
