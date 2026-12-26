// Photos that ship with the template, in public/photos as <name>-480, -960,
// and -1600.webp. `at` is the part of the picture that must stay visible when
// it's cropped. Add your own with `pnpm photo <file> <name>`.

export type SamplePhoto = {
  alt: string;
  /** Width and height in pixels, before resizing. */
  size: [number, number];
  /** Horizontal and vertical focus, in percent. */
  at?: [number, number];
  title: string;
  author: string;
  license: string;
  source: string;
};

const commons = (file: string) => ({
  title: file.replace(/\.jpg$/, ''),
  author: 'Jules Clancy (stonesoup)',
  license: 'CC BY 2.0',
  source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_')).replace(/%2C/g, ',').replace(/%27/g, "'")}`
});
const burst = (slug: string, author: string, license = 'Burst license') => ({
  title: slug.replace(/-/g, ' '),
  author,
  license,
  source: `https://burst.shopify.com/photos/${slug}`
});
const unsplash = (slug: string, author: string) => ({
  title: slug.replace(/-[\w-]{11}$/, '').replace(/-/g, ' '),
  author,
  license: 'Unsplash License',
  source: `https://unsplash.com/photos/${slug}`
});

export const photos: Record<string, SamplePhoto> = {
  'red-lentil-soup': { alt: 'A white bowl of orange lentil soup with a spoonful of yogurt, cilantro, and black pepper.', size: [1600, 2203], at: [50, 52], ...commons('Red lentil & preserved lemon soup.jpg') },
  'bean-minestrone': { alt: 'Tomato soup with white beans and zucchini coins, topped with a mound of green pesto, on a blue table.', size: [1600, 1601], at: [35, 65], ...commons('Simple minestrone.jpg') },
  'carrot-soup': { alt: 'A deep white bowl of smooth orange carrot soup with a torn loaf behind it.', size: [1600, 2260], at: [50, 72], ...commons('Carrot soup.jpg') },
  'green-curry-broccoli-soup': { alt: '2 white bowls of pale green curry broth with bright broccoli florets.', size: [1600, 1065], at: [28, 62], ...commons('Green curry of broccoli soup-2.jpg') },
  'white-chicken-chili': { alt: 'White bean and chicken chili with avocado, radish slices, and cilantro, with limes and garlic around the bowl.', size: [1600, 1143], at: [50, 55], ...burst('hearty-bowl-of-vegetable-noodle-soup-on-marble-counter', 'Henry Geddes') },
  'spaghetti-meat-sauce': { alt: 'Spaghetti on a pale green plate with meat sauce on top, finely grated cheese, and parsley, beside yellow daffodils.', size: [1600, 2400], at: [45, 66], ...unsplash('pasta-with-sauce-on-white-ceramic-plate-OMp3XpMiqGU', 'Karolina Kołodziejczak') },
  lasagna: { alt: 'A square of lasagna with dark spots of melted cheese on a white plate, beside the baking dish it was cut from.', size: [1600, 2134], at: [80, 85], ...unsplash('a-slice-of-lasagna-is-served-from-a-baking-dish-ofpQwWR4dfs', 'sheri silver') },
  'roast-chicken': { alt: 'A flattened roast chicken with brown skin and thyme in a roasting pan.', size: [1600, 1065], at: [45, 55], ...commons('Roast Butterflied Chicken.jpg') },
  'hasselback-potatoes': { alt: 'Golden potatoes cut into fans, with thyme, in a white enamel dish with a blue rim.', size: [1600, 1065], ...commons('Hassel Back Spuds-3.jpg') },
  'roasted-carrots': { alt: 'Red, yellow, and purple roasted carrots, whole, on a white oval platter.', size: [1600, 1493], ...burst('roasted-rainbow-carrots', 'Sarah Pflug') },
  'slow-lamb-shoulder': { alt: 'Dark roasted lamb on the bone in an enamel tray, with pink beet yogurt and a spinach salad behind it.', size: [1600, 1065], at: [45, 60], ...commons("Épaule d'agneau rôtie.jpg") },
  'red-chicken': { alt: 'Chicken legs and thighs in a glossy red paprika sauce with flecks of herbs, in a deep cream bowl.', size: [1600, 1280], at: [45, 50], ...unsplash('chicken-curry-in-a-white-bowl-with-sauce-VtNLbOAeO68', 'Kalindu Waranga') },
  'chicken-leek-pot-pies': { alt: '2 small pies with golden pastry and spinach leaves, in blue-rimmed enamel dishes. 1 is open.', size: [1600, 1065], at: [30, 60], ...commons('Flexitarian Pot Pies-2.jpg') },
  'beef-and-broccoli': { alt: 'Thin slices of beef and dark green broccoli next to white rice on 1 plate, with chopsticks.', size: [1600, 2134], at: [48, 57], ...unsplash('a-bowl-of-beef-and-broccoli-with-white-rice-BA2UZ6w8JfY', 'sheri silver') },
  'chicken-snow-peas': { alt: 'Chicken with snow peas and strips of red pepper on a white plate, and a jar of green basil sauce.', size: [1600, 1065], at: [38, 50], ...commons('Italian stir fry-3.jpg') },
  'tofu-cabbage-stir-fry': { alt: 'Fried tofu with ribbons of cabbage and carrot sticks in a white bowl, chopsticks across it.', size: [1600, 1022], at: [30, 60], ...commons('Winter veggie stir fry-2.jpg') },
  'chorizo-kale': { alt: 'A black pan of bright green kale with crisp chorizo coins and whole almonds.', size: [1600, 1601], at: [60, 50], ...commons('Chorizo with kale.jpg') },
  'baked-eggs-spinach': { alt: 'Eggs with set whites in tomato and spinach, with chunks of feta, in a black pan.', size: [1600, 1600], at: [55, 45], ...commons('Cumulus spiced eggs.jpg') },
  'butter-chicken': { alt: 'Butter chicken in a big white pan with sliced almonds, strips of red chili, and cilantro, a yellow cloth on the handle, and small bowls with rice, cucumber, and red onion around it.', size: [1600, 1544], at: [8, 24], ...unsplash('a-bowl-of-red-curry-next-to-a-bowl-of-rice-and-a-bowl-of-soup-PPgBVHj0ecQ', 'shibani Mishra') },
  'chicken-chopped-salad': { alt: 'Spiced chicken over greens with cucumber, red onion, tomatoes, and feta, on a plate with a blue rim.', size: [1600, 1067], at: [40, 50], ...burst('salad-with-chicken', 'Brodie', 'CC0 1.0') },
  'potato-ham-salad': { alt: 'Sliced potatoes with torn ham and whole parsley leaves on a white enamel plate with a blue rim.', size: [1600, 1065], at: [45, 50], ...commons('Warm potato salad with ham.jpg') },
  'fish-cakes': { alt: 'Small browned fish cakes on wilted spinach with a spoonful of mayonnaise, on a dark blue table.', size: [1600, 1875], at: [50, 62], ...commons('Fish cakes-4.jpg') },
  'strawberry-pancakes': { alt: 'A stack of pancakes with sliced strawberries, powdered sugar, and syrup running down the side.', size: [1600, 1680], at: [50, 60], ...burst('pancakes-made-better-with-syrup', 'Sarah Pflug') },
  'country-loaf': { alt: '2 hands setting down a round loaf with a floury crust, cut in a star.', size: [1600, 1920], at: [50, 45], ...burst('bread-loaf-on-a-wooden-cutting-board', 'Sarah Pflug') },
  baguettes: { alt: '2 crusty baguettes dusted with flour on a wooden board, beside a third cut open to show its airy crumb.', size: [1600, 1183], at: [22, 50], ...unsplash('brown-bread-on-white-table-JWz5jMjsblU', 'Anastasia gezalova') },
  'chocolate-chunk-cookies': { alt: 'Wrinkled chocolate chunk cookies with flakes of salt on a lined pan.', size: [1600, 1065], at: [35, 60], ...commons("Molly's chocolate chip cookies-3 (5775169464).jpg") },
  'lemon-tart': { alt: 'A bright yellow lemon tart in a dark crumb crust with a wedge missing.', size: [1496, 1876], at: [50, 35], ...commons('Lemon curd tart with crumbs, 2008.jpg') },
  'almond-custard': { alt: '2 white bowls of pale yellow custard with toasted sliced almonds.', size: [1600, 1161], at: [70, 60], ...commons('Lemon posset-3.jpg') },

  // Not recipes: the empty list, the sign-in pages, and a lost page.
  vegetables: { alt: 'Tomatoes, green onions, a red cabbage, broccoli, radishes, and peppers laid out on white marble.', size: [1600, 1067], ...burst('colorful-fresh-vegetables-flatlay', 'Amanda Kirsh') },
  tomatoes: { alt: 'Sliced red and yellow tomatoes with basil on a white oval plate.', size: [1600, 1680], ...burst('a-plate-of-sliced-tomatoes-and-basil', 'Sarah Pflug') },
  'vegetable-soup': { alt: '2 white bowls of clear vegetable soup with thyme on a white wooden table.', size: [1600, 1065], at: [30, 65], ...commons('Chicken & veg soup-3.jpg') }
};
