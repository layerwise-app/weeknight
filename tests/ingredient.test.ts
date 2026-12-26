import { describe, expect, it } from 'vitest';
import { aisleOf, grams, parseIngredient, scaleIngredient } from '~/kitchen/ingredient';

// line → quantity, highest, unit, item contains, known name
type Row = [string, number | null, number | null, string | null, string, string | null];
const rows: Row[] = [
  ['1 1/2 cups all-purpose flour', 1.5, null, 'cup', 'flour', 'all-purpose flour'],
  ['1½ cups milk', 1.5, null, 'cup', 'milk', 'milk'],
  ['½ tsp kosher salt', 0.5, null, 'tsp', 'salt', 'kosher salt'],
  ['2-3 cloves garlic, minced', 2, 3, 'clove', 'garlic', 'garlic'],
  ['2 – 3 garlic cloves', 2, 3, null, 'garlic', 'garlic'],
  ['4 to 6 chicken thighs', 4, 6, null, 'chicken thighs', 'chicken thighs'],
  ['a 14 oz can diced tomatoes', 1, null, 'can', 'diced tomatoes', 'diced tomatoes'],
  ['1 (14.5-ounce) can diced tomatoes', 1, null, 'can', 'diced tomatoes', 'diced tomatoes'],
  ['2 15-oz cans black beans, drained', 2, null, 'can', 'black beans', 'black beans'],
  ['2 cans (15 oz each) chickpeas', 2, null, 'can', 'chickpeas', 'chickpeas'],
  ['salt', null, null, null, 'salt', 'kosher salt'],
  ['Salt and pepper to taste', null, null, null, 'Salt and pepper', 'salt and pepper'],
  ['3 tbsp olive oil, divided', 3, null, 'tbsp', 'olive oil', 'olive oil'],
  ['200 g (7 oz) feta, crumbled', 200, null, 'g', 'feta', 'feta'],
  ['7 oz (200g) feta', 7, null, 'oz', 'feta', 'feta'],
  ['200g feta', 200, null, 'g', 'feta', 'feta'],
  ['1 cup / 240 ml whole milk', 1, null, 'cup', 'whole milk', 'milk'],
  ['1 cup plus 2 tablespoons sugar', 1, null, 'cup', 'sugar', 'sugar'],
  ['1 T soy sauce', 1, null, 'tbsp', 'soy sauce', 'soy sauce'],
  ['1 t ground cumin', 1, null, 'tsp', 'cumin', 'ground cumin'],
  ['Juice of 1 lemon', 1, null, null, 'lemon', 'lemon'],
  ['zest and juice of 2 limes', 2, null, null, 'lime', 'lime'],
  ['a pinch of cayenne', 1, null, 'pinch', 'cayenne', 'cayenne'],
  ['one large onion, finely chopped', 1, null, null, 'onion', 'onion'],
  ['half a cabbage', 0.5, null, null, 'cabbage', 'green cabbage'],
  ['1/2 head green cabbage, shredded', 0.5, null, 'head', 'cabbage', 'green cabbage'],
  ['a dozen eggs', 12, null, null, 'eggs', 'egg'],
  ['3 large eggs', 3, null, null, 'eggs', 'egg'],
  ['2 large egg yolks', 2, null, null, 'egg yolks', 'egg yolk'],
  ['1.5 lbs ground beef', 1.5, null, 'lb', 'ground beef', 'ground beef'],
  ['1,5 kg potatoes', 1.5, null, 'kg', 'potatoes', 'potato'],
  ['1 lb. spaghetti', 1, null, 'lb', 'spaghetti', 'spaghetti'],
  ['• 2 carrots, sliced', 2, null, null, 'carrots', 'carrot'],
  ['- 1 bunch parsley', 1, null, 'bunch', 'parsley', 'parsley'],
  ['[ ] 2 stalks celery', 2, null, 'stalk', 'celery', 'celery'],
  ['1 bunch of cilantro, leaves only', 1, null, 'bunch', 'cilantro', 'cilantro'],
  ['about 2 cups baby spinach', 2, null, 'cup', 'spinach', 'spinach'],
  ['~300 ml vegetable broth', 300, null, 'ml', 'broth', 'vegetable broth'],
  ['1 quart low-sodium chicken broth', 1, null, 'quart', 'broth', 'chicken broth'],
  ['8 fl oz buttermilk', 8, null, 'floz', 'buttermilk', 'buttermilk'],
  ['1 stick butter, softened', 1, null, 'stick', 'butter', 'butter'],
  ['1-inch piece ginger, grated', 1, null, 'inch', 'ginger', 'ginger'],
  ['2 sprigs fresh thyme', 2, null, 'sprig', 'thyme', 'thyme'],
  ['4 slices thick-cut bacon', 4, null, 'slice', 'bacon', 'bacon'],
  ['olive oil, for frying', null, null, null, 'olive oil', 'olive oil'],
  ['Parmesan for serving', null, null, null, 'Parmesan', 'parmesan'],
  ['1 whole chicken (about 4 lb)', 1, null, null, 'chicken', 'whole chicken'],
  ['1 1/2 pounds boneless, skinless chicken thighs', 1.5, null, 'lb', 'chicken thighs', 'chicken thighs'],
  ['6 scallions, thinly sliced', 6, null, null, 'scallions', 'green onion'],
  ['3/4 cup (75 g) grated Parmesan', 0.75, null, 'cup', 'Parmesan', 'parmesan'],
  ['1 jalapeño, seeded (optional)', 1, null, null, 'jalapeño', 'jalapeno'],
  ['2 x 400 g cans white beans', 2, null, 'can', 'white beans', 'white beans'],
  ['.5 cup sour cream', 0.5, null, 'cup', 'sour cream', 'sour cream'],
  ['1⁄4 cup honey', 0.25, null, 'cup', 'honey', 'honey'],
  ['Handful of arugula', null, null, null, 'arugula', 'arugula'],
  ['2 handfuls arugula', 2, null, 'handful', 'arugula', 'arugula'],
  ['3 medium-size zucchini', 3, null, null, 'zucchini', 'zucchini'],
  ['1 package (14 oz) extra-firm tofu', 1, null, 'package', 'tofu', 'firm tofu'],
  ['freshly ground black pepper', null, null, null, 'black pepper', 'black pepper'],
  ['1 tablespoon dragon fruit powder', 1, null, 'tbsp', 'dragon fruit powder', null],
  ['two cups cooked rice', 2, null, 'cup', 'rice', 'rice'],
  ['4 cod fillets (6 oz each)', 4, null, null, 'cod fillets', 'white fish']
];

describe('reading ingredient lines', () => {
  it('covers at least 60 styles', () => expect(rows.length).toBeGreaterThanOrEqual(60));
  it.each(rows)('%s', (line, qty, max, unit, item, known) => {
    const i = parseIngredient(line);
    expect(i.raw).toBe(line.trim());
    expect(i.amount?.qty ?? null).toBe(qty);
    expect(i.amount?.max ?? null).toBe(max);
    expect(i.amount?.unit ?? null).toBe(unit);
    expect(i.item.toLowerCase()).toContain(item.toLowerCase());
    expect(i.known).toBe(known);
  });

  it('reads the size of cans and packages', () => {
    for (const line of ['a 14 oz can tomatoes', '1 (14 oz) can tomatoes', '1 can (14 oz) tomatoes'])
      expect(parseIngredient(line).pack).toMatchObject({ qty: 14, unit: 'oz' });
    expect(grams(parseIngredient('2 x 400 g cans white beans'))).toBe(800);
  });

  it('keeps flags and preparation', () => {
    expect(parseIngredient('3 tbsp olive oil, divided')).toMatchObject({ divided: true, prep: '' });
    expect(parseIngredient('1 jalapeño, seeded (optional)')).toMatchObject({ optional: true, prep: 'seeded' });
    expect(parseIngredient('salt')).toMatchObject({ toTaste: true, question: null });
    expect(parseIngredient('200 g (7 oz) feta').alt).toMatchObject({ qty: 7, unit: 'oz' });
  });

  it('says what it did not understand and never drops a line', () => {
    for (const line of ['something crunchy', '2 cups', '???', '14', 'love']) {
      const i = parseIngredient(line);
      expect(i.question).toBeTruthy();
      expect(i.raw).toBe(line);
      expect(i.item).not.toBe('');
    }
  });

  it('knows headings from ingredients', () => {
    expect(parseIngredient('For the sauce:').heading).toBe(true);
    expect(parseIngredient('Dressing:').heading).toBe(true);
    expect(parseIngredient('1 cup milk').heading).toBe(false);
  });
});

describe('scaling', () => {
  const s = (line: string, f: number) => scaleIngredient(parseIngredient(line), f);
  it('moves to the measure a cook would use', () => {
    expect(s('1/4 cup olive oil', 0.25)).toMatchObject({ main: '1 tbsp', side: '15 ml' });
    expect(s('1 tbsp soy sauce', 4)).toMatchObject({ main: '¼ cup' });
    expect(s('8 oz spaghetti', 2)).toMatchObject({ main: '1 lb', side: '450 g' });
    expect(s('2-3 cloves garlic', 2).main).toBe('4–6 cloves');
  });
  it('always gives both systems', () => {
    expect(s('1 1/2 cups flour', 1)).toMatchObject({ main: '1½ cups', side: '190 g' });
    expect(s('200 g feta', 1)).toMatchObject({ main: '7 oz', side: '200 g' });
    expect(scaleIngredient(parseIngredient('1 cup milk'), 1, 'metric')).toMatchObject({ main: '240 ml', side: '1 cup' });
  });
  it('never says 0.7 eggs without a suggestion', () => {
    const egg = s('1 egg', 0.7);
    expect(egg.main).toBe('part of 1');
    expect(egg.advice).toMatch(/Beat 1 egg and use 2¼ tbsp \(35 g\)/);
    expect(s('2 eggs', 1.5)).toMatchObject({ main: '3', advice: null });
    expect(s('3 eggs', 0.5).advice).toMatch(/Use 1, then beat 1 more/);
  });
  it('is honest about cans', () => {
    expect(s('1 (15 oz) can black beans', 1.5)).toMatchObject({ main: '1½ 15 oz cans' });
    expect(s('1 (15 oz) can black beans', 1.5).advice).toMatch(/Opens 2 cans/);
  });
});

// line → aisle, known name
const packaged: [string, string, string | null][] = [
  // Cans
  ['1 14 oz can tomatoes', 'cans', 'diced tomatoes'],
  ['1 (28 oz) can tomatoes', 'cans', 'whole peeled tomatoes'],
  ['1 can crushed San Marzano tomatoes', 'cans', 'crushed tomatoes'],
  ['2 tins plum tomatoes', 'cans', 'whole peeled tomatoes'],
  ['2 cups canned tomatoes, drained', 'cans', 'diced tomatoes'],
  ['1 can diced tomatoes with green chiles', 'cans', 'diced tomatoes'],
  ['1 (15 oz) can tomato sauce', 'cans', 'tomato sauce'],
  ['1 (10.75 oz) can tomato soup', 'cans', 'tomato soup'],
  ['1 (15 oz) can corn, drained', 'cans', 'canned corn'],
  ['1 can peas', 'cans', 'canned peas'],
  ['1 can sliced mushrooms', 'cans', null],
  ['1 can sliced beets', 'cans', null],
  ['1 (8 oz) can pineapple chunks', 'cans', null],
  ['1 (8 oz) can water chestnuts', 'cans', 'water chestnuts'],
  ['1 (4 oz) can green chiles', 'cans', 'green chiles'],
  ['1 can chipotles in adobo', 'cans', 'chipotles in adobo'],
  ['1 can beans', 'cans', null],
  ['1 can kidney beans', 'cans', 'kidney beans'],
  ['1 can lentils', 'cans', null],
  ['2 (5 oz) cans tuna in olive oil', 'cans', 'tuna'],
  ['1 can salmon', 'cans', 'canned salmon'],
  ['1 can chicken', 'cans', null],
  ['1 can coconut milk', 'cans', 'coconut milk'],
  ['1 can pumpkin', 'cans', 'pumpkin puree'],
  ['1 can cream of mushroom soup', 'cans', 'cream of mushroom soup'],
  ['1 (12 oz) can evaporated milk', 'baking', 'evaporated milk'],
  ['1 (14 oz) can sweetened condensed milk', 'baking', 'sweetened condensed milk'],
  ['1 can baking powder', 'baking', 'baking powder'],
  // Jars, bottles, and tubs
  ['1 jar roasted red peppers', 'cans', 'roasted red peppers'],
  ['1 jar red peppers', 'cans', 'roasted red peppers'],
  ['1 (24 oz) jar marinara sauce', 'cans', 'marinara'],
  ['1/2 cup sun-dried tomatoes', 'cans', 'sun-dried tomatoes'],
  ['2 tbsp pickled jalapeños', 'cans', 'pickled jalapenos'],
  ['1 jar minced garlic', 'cans', null],
  ['3 tbsp peanut butter', 'cans', 'peanut butter'],
  ['1/4 cup strawberry jam', 'cans', 'jam'],
  ['1 cup applesauce', 'cans', 'applesauce'],
  ['1 jar oregano', 'spices', 'dried oregano'],
  ['2 tbsp apple cider vinegar', 'spices', 'apple cider vinegar'],
  ['1/2 cup dry white wine', 'cans', 'dry white wine'],
  ['1/4 cup ketchup', 'cans', 'ketchup'],
  // Jars of spices named after something fresh
  ['1 tsp garlic powder', 'spices', 'garlic powder'],
  ['1 tsp onion powder', 'spices', 'onion powder'],
  ['1/2 tsp ground ginger', 'spices', 'ground ginger'],
  ['1 tsp dried thyme leaves', 'spices', 'dried thyme'],
  ['2 tsp dried basil', 'spices', 'dried basil'],
  // Bags and boxes
  ['1 bag baby spinach', 'produce', 'spinach'],
  ['1 box strawberries', 'produce', 'strawberry'],
  ['1 box elbow macaroni', 'dry', 'pasta'],
  ['12 oz egg noodles', 'dry', 'egg noodles'],
  ['1 cup dried black beans', 'dry', 'dried beans'],
  ['1 cup rolled oats', 'dry', 'rolled oats'],
  ['1 bag potato chips', 'other', 'chips'],
  ['1 bag shredded mozzarella', 'dairy', 'mozzarella'],
  ['8 oz cream cheese', 'dairy', 'cream cheese'],
  ['1 cup raisins', 'baking', 'raisins'],
  ['1 cup corn syrup', 'baking', 'corn syrup'],
  ['1 carton beef broth', 'cans', 'beef broth'],
  // Frozen
  ['1 (10 oz) package frozen spinach, thawed', 'frozen', 'frozen spinach'],
  ['1 bag frozen broccoli florets', 'frozen', 'frozen broccoli'],
  ['2 cups frozen strawberries', 'frozen', 'frozen berries'],
  ['1 lb frozen shrimp', 'frozen', 'frozen shrimp'],
  ['1 cup peas, frozen', 'frozen', 'peas'],
  ['2 cups frozen mango', 'frozen', null],
  ['1 sheet puff pastry', 'frozen', 'puff pastry'],
  // Still fresh
  ['1 lb shrimp, thawed if frozen', 'meat', 'shrimp'],
  ['2 cups strawberries, fresh or frozen', 'produce', 'strawberry'],
  ['2 ears corn', 'produce', 'corn on the cob'],
  ['3 tomatoes', 'produce', 'tomato'],
  ['1 green chile', 'produce', 'jalapeno'],
  ['2 tbsp thyme leaves', 'produce', 'thyme']
];
describe('the aisle of what comes in a package', () => {
  it.each(packaged)('%s', (line, aisle, known) => {
    const i = parseIngredient(line);
    expect([aisleOf(i), i.known]).toEqual([aisle, known]);
    expect(i.question).toBeNull();
  });
});
