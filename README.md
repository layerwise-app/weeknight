<a href="https://layerwise.app"><img src="https://layerwise.app/powered-by.png" alt="Powered by Layerwise" width="174" height="28" /></a>

# Weeknight

A home for the recipes you really cook, a plan for the week, and a shopping
list that writes itself. For people who ask "what's for dinner?" at 5 PM.

- **Everything at once.** Each recipe is drawn as a score, with 1 line per pot,
  pan, oven, or pair of hands, and time running across. Cook mode moves the
  score with the clock and names each timer after its pot.
- **Ready at 6:30.** Say when you want to eat, and every step gets a clock time.
  2 or 3 recipes are woven together, with 1 pair of hands and 1 oven
  temperature at a time.
- **Use it up.** Half a cabbage stays open on the week until another dinner
  takes it, and recipes that use it move to the front.
- **The list walks the store.** Amounts are added up in what you can buy, in the
  order of your own aisles, and it works without a signal.

Everything works without an account, in the browser. An account adds sync and a
shared kitchen for up to 6 people.

## Start

```bash
pnpm install
pnpm db:migrate   # the local database
pnpm dev
```

| Command | What it does |
| --- | --- |
| `pnpm test` | Runs every test |
| `pnpm lint` | Runs oxlint |
| `pnpm check-types` | Checks the types |
| `pnpm build` | Checks the types and builds the site |
| `pnpm photo <file> <name>` | Makes the 3 sizes of a sample photo |
| `pnpm db:generate --name <change>` | Writes a migration after you edit `src/db/schema.ts` |

## Make it yours

### Name, colors, fonts, units, aisles, and limits

Edit `src/weeknight.config.ts`. It holds the name, the 9 colors, both font
stacks, the units to lead with, the aisles, the defaults, every limit, and
switches for accounts, sharing, web import, the calendar, suggestions, photos,
and print. If you change a font, also change its `@import` in
`src/styles/design-system.css`. The share image is `public/og-image.jpg`, and
`public/site.webmanifest` holds the name for home screens.

### The sample recipes

Each file in `content/recipes/` is 1 recipe, and its file name is its id. Open
one and change it, or replace all of its text. It looks like this:

```text
Lemon beans on toast
Serves: 2
Tags: quick, beans
Photo: bean-toast
Note: Double the garlic.

Ingredients
1 (15 oz) can white beans, drained
2 cloves garlic, sliced
2 tbsp olive oil
1/2 lemon

Steps
[Small pan 8 in, 6 min, hands] Cook {2 cloves garlic} in {2 tbsp olive oil} until gold. Add the beans.
[Oven 450 F, 5 min, alone, meanwhile] Toast the bread.
[Hands, 1 min] Squeeze in {1/2 lemon} and pile the beans on the toast.
```

- The first line is the name. `Serves`, `Makes`, `Tags`, `Photo`, `Note`, and
  `Source` are optional.
- Ingredients are 1 per line, the way you'd say them: "1 1/2 cups", "2-3
  cloves", "a 14 oz can", "salt". Metric amounts are worked out for you.
- A step can start with brackets: the pot and its size (`5 qt`, `12 in`,
  `9x13 in`, or `425 F` for the oven), the time, and `hands` when it needs you
  or `alone` when it doesn't. Use the same pot name to stay in the same pot.
- Steps follow each other. `meanwhile` lets a step run beside the one before
  it, and `after 2` makes it wait only for step 2. `by size` lets the time grow
  with the amount of food.
- Amounts in braces, like `{2 tbsp olive oil}`, change with the number of
  people.
- The tags `side`, `dessert`, `bread`, and `breakfast` keep a recipe out of the
  dinner suggestions.

To add a recipe, add a file. To remove one, delete its file and take its name
out of `content/plan.txt` and `content/kitchen.txt`. A name that has no file is
skipped.

**Its photo.** Run `pnpm photo ~/Pictures/beans.jpg bean-toast`, write
`Photo: bean-toast` in the recipe, and paste the line it prints into
`content/photos.ts` with your alt text and credit. A recipe without a photo gets
an empty plate.

### The sample plan and household

`content/plan.txt` holds 5 weeks around the visitor's own date. Week 0 has today
in it. `content/kitchen.txt` holds the people, their ratings, and their notes.
Each note is dated the last time its dish was cooked in the plan.
Both explain their format at the top or by example.

Visitors who already changed something in their browser keep their own copy, so
look at your edits in a private window, or press **Start over** on the Kitchen
page.

People can clear the sample under **Make it yours** on the Kitchen page, and are
asked once after they sign up. `src/kitchen/clear.ts` compares every record with
these files, so what someone added or changed is found and never cleared without
asking. A `Note:` that names someone from the `People:` line goes with them.

## How it works

| Where | What |
| --- | --- |
| `src/kitchen/` | The rules, without a browser or a server: reading amounts and recipes, scaling, weaving scores, open pieces, suggestions, and the list |
| `src/client/` | What the browser keeps: the kitchen in local storage, photos in IndexedDB, the cooking session, and sync |
| `src/server/` | What the server allows: membership on every request, sync, invitations, sharing, and web import |
| `src/lib/kitchen.functions.ts` | The server functions the pages call |
| `src/routes/`, `src/components/` | The pages and their parts |
| `public/sw.js` | Opens the site without a signal, in the published app only |
| `tests/` | The automated tests |

**Sync.** Every change is saved in the browser first. The server numbers each
change in a kitchen, and a browser asks for what came after the last number it
saw: when the page opens, becomes visible, or changes something, and every 10
seconds while the shopping list is open. Changes are sent field by field, so 2
people ticking different items never undo each other. When 2 people edit the
same recipe, both texts are kept until someone chooses.

**Web import.** The server reads only the recipe data a site publishes for
search engines, and keeps the source's name and link. It opens only public
`https` addresses, follows at most 3 redirects and checks each one, and stops at
2 MB or 8 seconds.

**The list and the fridge.** Every pack a dinner opens is followed until it's used
up or too old. The list takes from open packs first and buys what's missing.
When someone says a piece isn't there, the week, the suggestions, and the list all
forget it.

**Suggestions** are rules, not AI. They're in `src/kitchen/plan.ts`, each with
the words that explain it.

**Email.** Address confirmation, password reset, and kitchen invitations go
through Layerwise Email, at most 100 a day in total, counted in the database.
There are no scheduled tasks.

## Fonts

Both are self-hosted under the SIL Open Font License 1.1.

- [Young Serif](https://github.com/noirblancrouge/YoungSerif) by Bastien Sozeau, for names and headings
- [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute, for everything else

## Photos

Every photo was resized and saved as WebP. The recipes were written to fit them.
The timer's sound is made in code.

| Photo | Source | Author | License |
| --- | --- | --- | --- |
| `red-lentil-soup` | [Red lentil & preserved lemon soup](https://commons.wikimedia.org/wiki/File:Red_lentil_%26_preserved_lemon_soup.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `bean-minestrone` | [Simple minestrone](https://commons.wikimedia.org/wiki/File:Simple_minestrone.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `carrot-soup` | [Carrot soup](https://commons.wikimedia.org/wiki/File:Carrot_soup.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `green-curry-broccoli-soup` | [Green curry of broccoli soup-2](https://commons.wikimedia.org/wiki/File:Green_curry_of_broccoli_soup-2.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `white-chicken-chili` | [hearty bowl of vegetable noodle soup on marble counter](https://burst.shopify.com/photos/hearty-bowl-of-vegetable-noodle-soup-on-marble-counter) | Henry Geddes | Burst license |
| `spaghetti-meat-sauce` | [pasta with sauce on white ceramic plate](https://unsplash.com/photos/pasta-with-sauce-on-white-ceramic-plate-OMp3XpMiqGU) | Karolina Kołodziejczak | Unsplash License |
| `lasagna` | [a slice of lasagna is served from a baking dish](https://unsplash.com/photos/a-slice-of-lasagna-is-served-from-a-baking-dish-ofpQwWR4dfs) | sheri silver | Unsplash License |
| `roast-chicken` | [Roast Butterflied Chicken](https://commons.wikimedia.org/wiki/File:Roast_Butterflied_Chicken.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `hasselback-potatoes` | [Hassel Back Spuds-3](https://commons.wikimedia.org/wiki/File:Hassel_Back_Spuds-3.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `roasted-carrots` | [roasted rainbow carrots](https://burst.shopify.com/photos/roasted-rainbow-carrots) | Sarah Pflug | Burst license |
| `slow-lamb-shoulder` | [Épaule d'agneau rôtie](https://commons.wikimedia.org/wiki/File:%C3%89paule_d'agneau_r%C3%B4tie.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `red-chicken` | [chicken curry in a white bowl with sauce](https://unsplash.com/photos/chicken-curry-in-a-white-bowl-with-sauce-VtNLbOAeO68) | Kalindu Waranga | Unsplash License |
| `chicken-leek-pot-pies` | [Flexitarian Pot Pies-2](https://commons.wikimedia.org/wiki/File:Flexitarian_Pot_Pies-2.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `beef-and-broccoli` | [a bowl of beef and broccoli with white rice](https://unsplash.com/photos/a-bowl-of-beef-and-broccoli-with-white-rice-BA2UZ6w8JfY) | sheri silver | Unsplash License |
| `chicken-snow-peas` | [Italian stir fry-3](https://commons.wikimedia.org/wiki/File:Italian_stir_fry-3.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `tofu-cabbage-stir-fry` | [Winter veggie stir fry-2](https://commons.wikimedia.org/wiki/File:Winter_veggie_stir_fry-2.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `chorizo-kale` | [Chorizo with kale](https://commons.wikimedia.org/wiki/File:Chorizo_with_kale.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `baked-eggs-spinach` | [Cumulus spiced eggs](https://commons.wikimedia.org/wiki/File:Cumulus_spiced_eggs.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `butter-chicken` | [a bowl of red curry next to a bowl of rice and a bowl of soup](https://unsplash.com/photos/a-bowl-of-red-curry-next-to-a-bowl-of-rice-and-a-bowl-of-soup-PPgBVHj0ecQ) | shibani Mishra | Unsplash License |
| `chicken-chopped-salad` | [salad with chicken](https://burst.shopify.com/photos/salad-with-chicken) | Brodie | CC0 1.0 |
| `potato-ham-salad` | [Warm potato salad with ham](https://commons.wikimedia.org/wiki/File:Warm_potato_salad_with_ham.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `fish-cakes` | [Fish cakes-4](https://commons.wikimedia.org/wiki/File:Fish_cakes-4.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `strawberry-pancakes` | [pancakes made better with syrup](https://burst.shopify.com/photos/pancakes-made-better-with-syrup) | Sarah Pflug | Burst license |
| `country-loaf` | [bread loaf on a wooden cutting board](https://burst.shopify.com/photos/bread-loaf-on-a-wooden-cutting-board) | Sarah Pflug | Burst license |
| `baguettes` | [brown bread on white table](https://unsplash.com/photos/brown-bread-on-white-table-JWz5jMjsblU) | Anastasia gezalova | Unsplash License |
| `chocolate-chunk-cookies` | [Molly's chocolate chip cookies-3 (5775169464)](https://commons.wikimedia.org/wiki/File:Molly's_chocolate_chip_cookies-3_(5775169464).jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `lemon-tart` | [Lemon curd tart with crumbs, 2008](https://commons.wikimedia.org/wiki/File:Lemon_curd_tart_with_crumbs,_2008.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `almond-custard` | [Lemon posset-3](https://commons.wikimedia.org/wiki/File:Lemon_posset-3.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |
| `vegetables` | [colorful fresh vegetables flatlay](https://burst.shopify.com/photos/colorful-fresh-vegetables-flatlay) | Amanda Kirsh | Burst license |
| `tomatoes` | [a plate of sliced tomatoes and basil](https://burst.shopify.com/photos/a-plate-of-sliced-tomatoes-and-basil) | Sarah Pflug | Burst license |
| `vegetable-soup` | [Chicken & veg soup-3](https://commons.wikimedia.org/wiki/File:Chicken_%26_veg_soup-3.jpg) | Jules Clancy (stonesoup) | CC BY 2.0 |

Licenses: [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/),
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/),
[Burst license](https://burst.shopify.com/licenses/shopify-some-rights-reserved),
[Unsplash License](https://unsplash.com/license).
`public/og-image.jpg` uses the `chicken-leek-pot-pies` photo.
