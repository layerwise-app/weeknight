import type { AisleId } from '~/weeknight.config';

// What the app knows about ingredients: where they are in the store, how they
// are sold, what they weigh, and how long an open one keeps.
//
// name | aisle | sold as (grams each) | grams per cup, piece, … | days | also called
//   ~ before the name: a liquid, so metric amounts are in ml
//   * before the name: usually always in the pantry
//   ! before the name: can't be split well when scaling (eggs, cans)
// Items without days don't leave a useful piece behind.

const TABLE = `
parsley | produce | bunch 60 | cup 30, tbsp 3.8, sprig 2, handful 15 | 7 | flat-leaf parsley, italian parsley, parsley leaves
cilantro | produce | bunch 50 | cup 20, tbsp 3, sprig 2, handful 15 | 6 | coriander leaves, cilantro leaves, fresh coriander
basil | produce | package 21 | cup 20, leaf 0.5, handful 12, bunch 40 | 5 | basil leaves
thyme | produce | bunch 20 | sprig 1, tbsp 2.5, tsp 0.8 | 10 | fresh thyme, thyme sprigs, thyme leaves
dill | produce | bunch 30 | cup 9, tbsp 1, sprig 1 | 6 | fresh dill
rosemary | produce | bunch 20 | sprig 2, tbsp 2 | 10 | fresh rosemary
mint | produce | bunch 30 | cup 25, sprig 2, handful 12 | 6 | mint leaves
green cabbage | produce | head 900 | cup 80, each 900 | 14 | cabbage, white cabbage, savoy cabbage, napa cabbage
spinach | produce | bag 280 | cup 30, handful 30, bunch 200, package 280 | 5 | baby spinach, spinach leaves
kale | produce | bunch 250 | cup 65, handful 40, each 250 | 6 | curly kale, lacinato kale
arugula | produce | bag 140 | cup 20, handful 25 | 5 | baby arugula, rocket
romaine | produce | head 350 | cup 50, each 350 | 7 | romaine lettuce, lettuce, salad greens, mixed greens, baby greens
celery | produce | bunch 500 | stalk 45, cup 100, each 45 | 14 | celery stalks
carrot | produce | bag 900 | each 75, cup 125, bunch 400 | | carrots, baby carrots
onion | produce | each 200 | each 200, cup 150 | | yellow onion, white onion, brown onion, onions
red onion | produce | each 180 | each 180, cup 150 | 7 | red onions
shallot | produce | each 40 | each 40, tbsp 10, cup 150 | | shallots
green onion | produce | bunch 100 | each 15, cup 60, stalk 15 | 7 | scallion, scallions, green onions, spring onions
leek | produce | each 220 | each 220, cup 90 | | leeks
garlic | produce | head 50 | clove 5, tbsp 9, tsp 3, each 5, head 50 | | garlic cloves
ginger | produce | piece 60 | inch 12, tbsp 8, tsp 2.7, piece 30, knob 15 | 20 | fresh ginger, ginger root
potato | produce | bag 1360 | each 200, cup 150 | | potatoes, russet potatoes, yukon gold potatoes, baking potatoes
waxy potato | produce | bag 680 | each 60, cup 150 | | waxy potatoes, small potatoes, new potatoes, fingerling potatoes, baby potatoes
sweet potato | produce | each 280 | each 280, cup 135 | | sweet potatoes
tomato | produce | each 150 | each 150, cup 180 | | tomatoes, ripe tomatoes, plum tomatoes
cherry tomatoes | produce | pint 300 | cup 150, each 15, pint 300 | 6 | grape tomatoes, cherry tomato
cucumber | produce | each 300 | each 300, cup 130 | 6 | english cucumber, cucumbers
zucchini | produce | each 200 | each 200, cup 125 | | courgette, zucchinis
broccoli | produce | head 400 | head 400, cup 90, each 400 | 6 | broccoli florets, broccoli crown
snow peas | produce | bag 170 | cup 65, handful 40 | | mangetout, sugar snap peas
red bell pepper | produce | each 170 | each 170, cup 150 | | red pepper, bell pepper, red bell peppers, bell peppers
jalapeno | produce | each 15 | each 15 | | jalapeño, jalapenos, jalapeño pepper, green chile, green chili, fresh chile
red chili | produce | each 15 | each 15 | | red chile, red chilies, red chiles, red chili pepper, fresno chile, fresno chili
corn on the cob | produce | each 90 | each 90, ear 90, cup 145 | | ears of corn, fresh corn, sweet corn
green beans | produce | bag 340 | cup 110 | 6 | french beans, haricots verts, string beans
radish | produce | bunch 200 | each 15, cup 115, bunch 200 | 7 | radishes
beet | produce | bunch 450 | each 110, cup 135, bunch 450 | 14 | beets, beetroot
mushroom | produce | package 227 | cup 90, each 18 | 5 | mushrooms, cremini mushrooms, button mushrooms
avocado | produce | each 170 | each 170 | | avocados
lemon | produce | each 110 | each 110, tbsp 37, cup 590, tsp 12 | | lemons, lemon juice
lime | produce | each 70 | each 70, tbsp 35, tsp 12 | | limes, lime juice
orange | produce | each 180 | each 180, cup 480, tbsp 30 | | oranges, orange juice
apple | produce | each 180 | each 180, cup 110 | | apples
strawberry | produce | box 450 | each 15, cup 150, pint 300 | 4 | strawberries
pearl onion | produce | bag 280 | each 15, cup 120 | | pearl onions, small whole onions, cipollini onions
crusty bread | bakery | loaf 450 | slice 45, loaf 450, cup 40, each 450 | 3 | bread, country bread, sourdough bread, baguette
rice noodles | dry | package 400 | cup 60 | | rice noodle
whole chicken | meat | each 1800 | each 1800 | | chicken
chicken thighs | meat | package 680 | each 110, piece 110, cup 140 | | boneless chicken thighs, boneless skinless chicken thighs, chicken thigh
chicken legs | meat | package 1000 | each 270, piece 270 | | whole chicken legs, chicken leg quarters, bone-in chicken legs
chicken breast | meat | package 680 | each 225, piece 225, cup 140 | | chicken breasts, boneless chicken breasts, boneless skinless chicken breasts
cooked chicken | meat | each 700 | cup 140 | 4 | shredded cooked chicken, leftover chicken, rotisserie chicken
ground beef | meat | package 454 | cup 225 | | lean ground beef, minced beef, ground chuck
flank steak | meat | package 454 | each 680, cup 150 | | skirt steak, sirloin steak, stir-fry beef, steak
tuna steak | meat | package 340 | each 170, piece 170 | | tuna steaks, fresh tuna, ahi tuna
lamb shoulder | meat | each 2000 | each 2000 | | bone-in lamb shoulder
bacon | meat | package 340 | slice 28, strip 28 | 7 | thick-cut bacon, bacon slices
ham | meat | package 225 | slice 28, cup 140 | 5 | thick-sliced ham, cooked ham, ham steak
spanish chorizo | meat | package 225 | each 110, cup 140 | | chorizo, dry-cured chorizo, dry-cured spanish chorizo
white fish | meat | package 454 | fillet 170, each 170, piece 170 | | cod, cod fillets, haddock, skinless cod, firm white fish
salmon | meat | package 454 | fillet 170, each 170, piece 170 | | salmon fillet, salmon fillets
shrimp | meat | bag 454 | cup 145 | | raw shrimp
firm tofu | meat | package 400 | cup 250, package 400 | | tofu, extra-firm tofu
!egg | dairy | carton 600 | each 50 | | eggs, large eggs, large egg
egg yolk | dairy | each 50 | each 18 | | egg yolks, large egg yolks
~milk | dairy | carton 950 | cup 245 | 7 | whole milk, warm milk, warm whole milk
~buttermilk | dairy | carton 480 | cup 245 | 12 | cultured buttermilk
~heavy cream | dairy | carton 240 | cup 235 | 8 | whipping cream, cream, heavy whipping cream
plain yogurt | dairy | tub 450 | cup 245, tbsp 15 | 14 | greek yogurt, yogurt, whole-milk yogurt, plain greek yogurt
sour cream | dairy | tub 225 | cup 230 | 14 | soured cream
butter | dairy | box 454 | cup 227, stick 113, tbsp 14, knob 20 | | unsalted butter, salted butter, cold butter, cold unsalted butter, softened butter
parmesan | dairy | piece 200 | cup 90, tbsp 5.6 | | parmesan cheese, grated parmesan, parmigiano, finely grated parmesan
mozzarella | dairy | bag 227 | cup 113 | 7 | low-moisture mozzarella, shredded mozzarella
feta | dairy | package 170 | cup 135, tbsp 9 | 10 | feta cheese, crumbled feta
cream cheese | dairy | package 226 | cup 230, tbsp 14.5 | 10 | softened cream cheese
ricotta | dairy | tub 425 | cup 245 | 6 | ricotta cheese, whole-milk ricotta
cottage cheese | dairy | tub 450 | cup 225 | 7 |
goat cheese | dairy | package 113 | cup 115 | 10 | chevre
~half-and-half | dairy | carton 480 | cup 242 | 7 |
~almond milk | dairy | carton 1890 | cup 240 | 7 | oat milk, soy milk
cheddar | dairy | package 227 | cup 113 | | sharp cheddar, cheddar cheese
spaghetti | dry | box 454 | cup 100 | | linguine
lasagna noodles | dry | box 454 | sheet 22, each 22 | | dried lasagna noodles, lasagna sheets
pasta | dry | box 454 | cup 100 | | penne, short pasta, rigatoni, fusilli, macaroni, elbow macaroni, farfalle, orzo, fettuccine, ziti, shells, bucatini, tagliatelle
rice | dry | bag 900 | cup 190 | | long-grain rice, white rice, basmati rice, jasmine rice, long-grain white rice
brown rice | dry | bag 900 | cup 190 | | long-grain brown rice
arborio rice | dry | box 454 | cup 200 | | risotto rice
rice paper | dry | package 340 | sheet 10, each 10 | | rice paper wrappers
egg noodles | dry | bag 340 | cup 40 | | wide egg noodles
ramen noodles | dry | package 280 | each 85 | | ramen, instant ramen
quinoa | dry | bag 340 | cup 170 | |
rolled oats | dry | box 510 | cup 90 | | oats, old-fashioned oats
cornmeal | dry | bag 680 | cup 150 | | polenta
crackers | dry | box 380 | cup 60 | | saltines
papadums | dry | box 100 | each 12 | | papadum, poppadoms, pappadams
dried beans | dry | bag 454 | cup 190 | | dried black beans, dried white beans, dried pinto beans, dried kidney beans, dried cannellini beans, dried chickpeas
brown lentils | dry | bag 454 | cup 190 | | lentils, green lentils, french lentils, black lentils
red lentils | dry | bag 454 | cup 190 | | split red lentils, red lentil
panko | dry | box 227 | cup 55 | | breadcrumbs, panko breadcrumbs, dry breadcrumbs
couscous | dry | box 280 | cup 175 | |
~chicken broth | cans | carton 950 | cup 240, carton 950 | 5 | chicken stock, low-sodium chicken broth, broth, stock
~vegetable broth | cans | carton 950 | cup 240, carton 950 | 5 | vegetable stock, low-sodium vegetable broth
~!coconut milk | cans | can 400 | cup 230 | 4 | full-fat coconut milk, unsweetened coconut milk
!white beans | cans | can 425 | cup 180, can 425 | | cannellini beans, great northern beans, butter beans, canned white beans
!black beans | cans | can 425 | cup 180, can 425 | |
!chickpeas | cans | can 425 | cup 165, can 425 | | garbanzo beans
!crushed tomatoes | cans | can 794 | cup 245, can 794 | 5 | canned crushed tomatoes, tomato puree
!diced tomatoes | cans | can 411 | cup 245, can 411 | | canned diced tomatoes, canned tomatoes
!whole peeled tomatoes | cans | can 794 | cup 245, can 794 | | canned whole tomatoes
!canned corn | cans | can 432 | cup 165, can 432 | |
!canned peas | cans | can 425 | cup 160, can 425 | |
!kidney beans | cans | can 425 | cup 180, can 425 | | red kidney beans
!pinto beans | cans | can 425 | cup 180, can 425 | |
!mixed beans | cans | can 425 | cup 180, can 425 | | canned beans, navy beans, baked beans, chili beans
!refried beans | cans | can 454 | cup 240, can 454 | |
!tuna | cans | can 142 | cup 145, can 142 | | canned tuna, albacore tuna
!canned salmon | cans | can 418 | cup 150, can 418 | | pink salmon
sardines | cans | can 106 | each 20, can 106 | |
anchovies | cans | can 56 | each 4, fillet 4 | | anchovy, anchovy fillets, anchovy paste
!tomato sauce | cans | can 425 | cup 245, can 425 | 5 | passata, strained tomatoes
marinara | cans | jar 680 | cup 250 | 7 | marinara sauce, pasta sauce, spaghetti sauce, pizza sauce
pesto | cans | jar 190 | cup 225, tbsp 15 | 14 | basil pesto
salsa | cans | jar 450 | cup 260 | 10 | salsa verde, tomato salsa
!enchilada sauce | cans | can 283 | cup 245, can 283 | |
!green chiles | cans | can 113 | cup 225, tbsp 14, can 113 | | diced green chiles, chopped green chiles, canned green chiles, diced green chilies
pickled jalapenos | cans | jar 340 | cup 135, tbsp 9 | | pickled jalapeño, sliced pickled jalapenos
chipotles in adobo | cans | can 200 | each 15, tbsp 15 | 30 | chipotle in adobo, chipotle peppers in adobo, chipotle chiles in adobo, chipotle chilies in adobo, chipotle pepper, chipotle peppers
roasted red peppers | cans | jar 340 | each 90, cup 200 | 10 | roasted red pepper, roasted peppers, piquillo peppers, roasted red bell peppers
!artichoke hearts | cans | can 400 | cup 170, can 400 | | canned artichoke hearts, marinated artichoke hearts
sun-dried tomatoes | cans | jar 240 | cup 110, tbsp 7 | 30 | sundried tomatoes, sun-dried tomato, oil-packed sun-dried tomatoes
!pumpkin puree | cans | can 425 | cup 245, can 425 | 5 | canned pumpkin, pumpkin purée
!water chestnuts | cans | can 227 | cup 125, can 227 | |
!bamboo shoots | cans | can 227 | cup 130, can 227 | |
pickles | cans | jar 680 | each 65, cup 155 | | dill pickle, dill pickles, pickle, cornichons, gherkins
sauerkraut | cans | jar 680 | cup 140 | 30 |
~!coconut cream | cans | can 400 | cup 240 | 4 | cream of coconut
~beef broth | cans | carton 950 | cup 240, carton 950 | 5 | beef stock, bone broth
bouillon | cans | jar 227 | tsp 6, each 10 | | chicken bouillon, beef bouillon, vegetable bouillon, bouillon cube, bouillon cubes, chicken bouillon cube, stock cube
!cream of mushroom soup | cans | can 298 | cup 245, can 298 | | cream of chicken soup, cream of celery soup, condensed mushroom soup
!tomato soup | cans | can 305 | cup 245, can 305 | | condensed tomato soup
peanut butter | cans | jar 454 | cup 256, tbsp 16 | | almond butter, cashew butter
tahini | cans | jar 454 | cup 240, tbsp 15 | |
jam | cans | jar 340 | cup 320, tbsp 20 | | strawberry jam, raspberry jam, apricot jam, fig jam, strawberry preserves, apricot preserves, orange marmalade, marmalade
applesauce | cans | jar 650 | cup 245 | 10 | apple sauce, unsweetened applesauce
ketchup | cans | bottle 570 | cup 270, tbsp 17 | | tomato ketchup
hot sauce | cans | bottle 150 | tbsp 15, tsp 5 | | sriracha, chili sauce, chili garlic sauce, chili crisp
barbecue sauce | cans | bottle 510 | cup 280, tbsp 17 | | bbq sauce
~worcestershire sauce | cans | bottle 296 | tbsp 17, tsp 6 | | worcestershire
hoisin sauce | cans | jar 240 | tbsp 18, tsp 6 | | hoisin
red curry paste | cans | jar 113 | tbsp 15, tsp 5 | 60 | thai red curry paste, curry paste
~rice wine | cans | bottle 640 | cup 236, tbsp 15 | | shaoxing wine, mirin, rice cooking wine
~dry white wine | cans | bottle 750 | cup 236 | 4 | white wine
tomato paste | cans | tube 130 | tbsp 16, cup 260, can 170 | 30 | concentrated tomato paste
green curry paste | cans | jar 113 | tbsp 15, tsp 5 | 60 | thai green curry paste
frozen spinach | frozen | bag 284 | cup 155, box 284, package 284 | | frozen chopped spinach, frozen leaf spinach
frozen broccoli | frozen | bag 340 | cup 90 | | frozen broccoli florets
frozen green beans | frozen | bag 340 | cup 110 | |
frozen mixed vegetables | frozen | bag 340 | cup 135 | | frozen vegetables, frozen peas and carrots, frozen stir-fry vegetables
frozen berries | frozen | bag 340 | cup 140 | | frozen blueberries, frozen strawberries, frozen raspberries, frozen mixed berries
frozen shrimp | frozen | bag 454 | cup 145 | | frozen raw shrimp, frozen peeled shrimp
edamame | frozen | bag 340 | cup 155 | | frozen edamame, shelled edamame
phyllo dough | frozen | box 454 | sheet 14 | | filo dough, phyllo pastry, filo pastry, phyllo
pie crust | frozen | box 400 | each 200 | | frozen pie crust, pie shell
french fries | frozen | bag 900 | cup 100 | | frozen fries, tater tots, frozen french fries, frozen potatoes
~ice cream | frozen | tub 900 | cup 135 | | vanilla ice cream
corn | frozen | bag 340 | cup 145, ear 90 | | frozen corn, corn kernels
peas | frozen | bag 340 | cup 135 | | frozen peas
puff pastry | frozen | box 490 | sheet 245, box 490 | | frozen puff pastry, all-butter puff pastry
dijon mustard | cans | jar 215 | tbsp 16, tsp 5 | | mustard, whole-grain mustard, dijon
mayonnaise | cans | jar 430 | cup 220, tbsp 14 | | mayo
capers | cans | jar 100 | tbsp 9 | | drained capers
olives | cans | jar 180 | cup 135, each 4 | | green olives, kalamata olives
honey | cans | bottle 340 | tbsp 21, cup 340, tsp 7 | |
~maple syrup | cans | bottle 330 | cup 315, tbsp 20 | | pure maple syrup
~fish sauce | cans | bottle 200 | tbsp 18, tsp 6 | |
~*soy sauce | cans | bottle 300 | tbsp 18, tsp 6, cup 255 | | low-sodium soy sauce, tamari
oyster sauce | cans | bottle 255 | tbsp 18 | |
~dry red wine | cans | bottle 750 | cup 236 | 4 | red wine
~red wine vinegar | spices | bottle 375 | tbsp 15, tsp 5 | | sherry vinegar, wine vinegar, white wine vinegar
~apple cider vinegar | spices | bottle 473 | tbsp 15, tsp 5 | | cider vinegar
~balsamic vinegar | spices | bottle 250 | tbsp 16, tsp 5 | |
~white vinegar | spices | bottle 473 | tbsp 15, tsp 5 | | distilled white vinegar, vinegar
~rice vinegar | spices | bottle 300 | tbsp 15, tsp 5 | |
~*olive oil | spices | bottle 460 | tbsp 13.5, tsp 4.5, cup 216 | | extra-virgin olive oil
~*neutral oil | spices | bottle 440 | tbsp 13.5, tsp 4.5, cup 216 | | vegetable oil, canola oil, oil
~toasted sesame oil | spices | bottle 150 | tbsp 13.5, tsp 4.5 | | sesame oil
*kosher salt | spices | box 1360 | tsp 5, tbsp 15 | | salt, fine salt, sea salt, flaky salt, flaky sea salt
*black pepper | spices | jar 50 | tsp 2.3 | | freshly ground black pepper, pepper, ground black pepper
*salt and pepper | spices | box 50 | tsp 4 | | salt and black pepper, salt & pepper, kosher salt and black pepper
ground cumin | spices | jar 45 | tsp 2.6, tbsp 7.8 | | cumin
smoked paprika | spices | jar 45 | tsp 2.3, tbsp 6.8 | | smoked sweet paprika, smoked spanish paprika
sweet paprika | spices | jar 45 | tsp 2.3, tbsp 6.8 | | paprika, hungarian paprika, sweet hungarian paprika
garlic powder | spices | jar 60 | tsp 3.1, tbsp 9.7 | | granulated garlic
onion powder | spices | jar 60 | tsp 2.4, tbsp 7 | |
ground ginger | spices | jar 45 | tsp 1.8, tbsp 5.3 | |
curry powder | spices | jar 45 | tsp 2, tbsp 6.3 | |
italian seasoning | spices | jar 20 | tsp 1, tbsp 3 | |
taco seasoning | spices | package 28 | tbsp 7, package 28 | |
mustard powder | spices | jar 45 | tsp 2, tbsp 6.3 | | dry mustard, ground mustard
celery salt | spices | jar 60 | tsp 4 | | celery seed, celery seeds
lemon pepper | spices | jar 60 | tsp 2.5 | |
fennel seeds | spices | jar 40 | tsp 2, tbsp 6 | | fennel seed
ground allspice | spices | jar 40 | tsp 2 | | allspice
ground cloves | spices | jar 40 | tsp 2.1 | |
dried thyme | spices | jar 20 | tsp 1, tbsp 3 | |
dried basil | spices | jar 20 | tsp 0.7, tbsp 2.1 | |
dried parsley | spices | jar 10 | tsp 0.5, tbsp 1.6 | |
dried dill | spices | jar 20 | tsp 1, tbsp 3 | | dill weed
dried rosemary | spices | jar 20 | tsp 1.2, tbsp 3.3 | |
dried mint | spices | jar 20 | tsp 0.5, tbsp 1.6 | |
dried cilantro | spices | jar 10 | tsp 0.6, tbsp 1.8 | |
ground coriander | spices | jar 40 | tsp 1.8, tbsp 5 | |
garam masala | spices | jar 45 | tsp 2.2, tbsp 6.5 | |
ground turmeric | spices | jar 45 | tsp 3 | | turmeric
dried oregano | spices | jar 20 | tsp 1, tbsp 3 | | oregano
chili powder | spices | jar 60 | tsp 2.7, tbsp 8 | | ancho chili powder
red pepper flakes | spices | jar 40 | tsp 1.8 | | chili flakes, crushed red pepper
cayenne | spices | jar 40 | tsp 1.8 | | cayenne pepper
bay leaf | spices | jar 5 | each 0.2, leaf 0.2 | | bay leaves
ground nutmeg | spices | jar 45 | tsp 2.2 | | nutmeg
ground cinnamon | spices | jar 45 | tsp 2.6 | | cinnamon
sesame seeds | spices | jar 60 | tbsp 9, tsp 3 | |
almonds | baking | bag 170 | cup 143, tbsp 9 | | whole almonds, roasted almonds, roasted whole almonds
sliced almonds | baking | bag 170 | cup 92, tbsp 6 | | flaked almonds
pecans | baking | bag 170 | cup 100 | | pecan halves
peanuts | baking | jar 454 | cup 146 | | roasted peanuts
cashews | baking | bag 227 | cup 130 | | roasted cashews
pine nuts | baking | bag 60 | cup 135, tbsp 8.4 | |
raisins | baking | box 340 | cup 145 | | golden raisins, currants
dried cranberries | baking | bag 170 | cup 120 | | dried cherries
shredded coconut | baking | bag 200 | cup 85 | | coconut flakes, desiccated coconut, unsweetened coconut
cocoa powder | baking | can 227 | cup 85, tbsp 5.3 | | unsweetened cocoa powder, cocoa
~!evaporated milk | baking | can 354 | cup 252, can 354 | |
!sweetened condensed milk | baking | can 397 | cup 306, can 397 | | condensed milk
molasses | baking | jar 340 | cup 337, tbsp 21 | |
corn syrup | baking | bottle 470 | cup 328, tbsp 20 | | light corn syrup
almond flour | baking | bag 454 | cup 96 | | almond meal
rice flour | baking | bag 680 | cup 158 | |
walnuts | baking | bag 227 | cup 110 | | walnut halves
*all-purpose flour | baking | bag 2270 | cup 125, tbsp 8, tsp 2.6 | | flour, plain flour
bread flour | baking | bag 2270 | cup 128, tbsp 8 | | strong flour
whole wheat flour | baking | bag 2270 | cup 120, tbsp 7.5 | |
*sugar | baking | bag 1800 | cup 200, tbsp 12.5, tsp 4.2 | | granulated sugar, white sugar
brown sugar | baking | bag 900 | cup 213, tbsp 13 | | light brown sugar, dark brown sugar
powdered sugar | baking | bag 900 | cup 120, tbsp 7.5 | | confectioners' sugar, icing sugar
*baking powder | baking | can 230 | tsp 4.6, tbsp 13.8 | |
*baking soda | baking | box 454 | tsp 4.6 | | bicarbonate of soda
*cornstarch | baking | box 454 | tbsp 8, tsp 2.7, cup 128 | | corn starch
instant yeast | baking | package 21 | tsp 3.1, package 7 | | active dry yeast, yeast
~*vanilla extract | baking | bottle 60 | tsp 4.3, tbsp 13 | | vanilla
dark chocolate | baking | bar 100 | cup 170, oz 28 | | bittersweet chocolate, dark chocolate chunks, chocolate chips
graham crackers | baking | box 400 | each 15, cup 100, sheet 15 | | graham cracker sheets, graham cracker crumbs
flour tortillas | bakery | package 500 | each 50 | 10 |
hamburger buns | bakery | package 400 | each 50 | 5 | burger buns, hot dog buns, brioche buns
pita | bakery | package 360 | each 60 | 5 | pita bread, naan, flatbread
chips | other | bag 227 | cup 28 | | potato chips, tortilla chips, corn chips
corn tortillas | bakery | package 640 | each 25 | 10 | tortillas, small tortillas
~*water | other | bottle 1000 | cup 237, tbsp 15, tsp 5 | | warm water, hot water, cold water, ice water, boiling water
`;

export type CatalogItem = {
  name: string;
  aisle: AisleId;
  sold: { unit: string; grams: number };
  grams: Record<string, number>;
  keeps: number | null;
  liquid: boolean;
  pantry: boolean;
  whole: boolean;
  aliases: string[];
};

export const catalog: CatalogItem[] = TABLE.trim()
  .split('\n')
  .map((row) => {
    const [head, aisle, sold, grams, keeps, also] = row
      .split('|')
      .map((c) => c.trim());
    const marks = /^[~*!]*/.exec(head!)![0];
    const [soldUnit, soldGrams] = sold!.split(' ');
    return {
      name: head!.slice(marks.length),
      aisle: aisle as AisleId,
      sold: { unit: soldUnit!, grams: Number(soldGrams) },
      grams: Object.fromEntries(
        grams!.split(',').map((g) => {
          const [u, n] = g.trim().split(' ');
          return [u!, Number(n)];
        })
      ),
      keeps: keeps ? Number(keeps) : null,
      liquid: marks.includes('~'),
      pantry: marks.includes('*'),
      whole: marks.includes('!'),
      aliases: also ? also.split(',').map((a) => a.trim()) : []
    };
  });

export const catalogByName = new Map(catalog.map((c) => [c.name, c]));

const index = catalog
  .flatMap((c) =>
    [c.name, ...c.aliases].map((a) => ({ words: ` ${plain(a)} `, item: c }))
  )
  .sort((a, b) => b.words.length - a.words.length);

function plain(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z&' -]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const cache = new Map<string, CatalogItem | null>();

/** Finds what "2 large ripe Roma tomatoes" is. The longest known name wins. */
export function lookUp(text: string): CatalogItem | null {
  const key = plain(text);
  if (cache.has(key)) return cache.get(key)!;
  const padded = ` ${key} `;
  const single = ` ${key.replace(/(oes|ves|s)\b/g, (e) => (e === 'oes' ? 'o' : e === 'ves' ? 'f' : ''))} `;
  const found =
    index.find((e) => padded.includes(e.words)) ??
    index.find((e) => single.includes(e.words)) ??
    null;
  if (cache.size > 5000) cache.clear();
  cache.set(key, found?.item ?? null);
  return found?.item ?? null;
}

const FRESH: AisleId[] = ['produce', 'bakery', 'meat', 'dairy', 'dry', 'frozen'];
const SAME_IN_A_CAN: Record<string, string> = { corn: 'canned corn', 'corn on the cob': 'canned corn', peas: 'canned peas', salmon: 'canned salmon', 'tuna steak': 'tuna', 'dried beans': 'mixed beans' };

/**
 * What a line means once we know how it's sold. A tomato is in Produce, but a
 * can of tomatoes isn't, and frozen spinach isn't next to the fresh one.
 * Without an entry of its own it keeps its name and gets the right aisle.
 */
export function lookUpAsSold(item: string, o: { line: string; unit: string | null; packGrams: number | null }): { item: CatalogItem | null; aisle: AisleId | null } {
  // "Tuna in olive oil" is tuna.
  const packed = /^(.+?)\s+(?:packed\s+)?in\s+\S/i.exec(item);
  const found = (packed && lookUp(packed[1]!)) || lookUp(item);
  const line = plain(o.line);
  const as = (name: string) => ({ item: catalogByName.get(name)!, aisle: null });
  if (/\bfrozen\b/.test(line) && !/\b(fresh|if|or|not|never|until)\b.{0,12}\bfrozen\b|\bfrozen or\b/.test(line)) {
    if (found?.aisle === 'frozen') return { item: found, aisle: null };
    return catalogByName.has(`frozen ${found?.name}`) ? as(`frozen ${found!.name}`) : { item: null, aisle: 'frozen' };
  }
  if (o.unit === 'can' || o.unit === 'jar' || /\b(canned|tinned|jarred)\b/.test(line)) {
    if (found && !FRESH.includes(found.aisle)) return { item: found, aisle: null };
    if (found?.name === 'tomato' || found?.name === 'cherry tomatoes') {
      if (/\bcrushed\b|\bpureed?\b/.test(line)) return as('crushed tomatoes');
      const whole = /\b(whole|peeled|plum|roma|san marzano)\b/.test(line) || (o.packGrams ?? 0) >= 600;
      return as(whole && !/\b(diced|chopped)\b/.test(line) ? 'whole peeled tomatoes' : 'diced tomatoes');
    }
    if (found?.name === 'jalapeno') return as(o.unit !== 'jar' && /\b(green )?(chile|chili)/.test(line) ? 'green chiles' : 'pickled jalapenos');
    if (found?.name === 'red bell pepper' && o.unit !== 'can') return as('roasted red peppers');
    if (/\bpumpkin\b/.test(line)) return as('pumpkin puree');
    if (found && SAME_IN_A_CAN[found.name]) return as(SAME_IN_A_CAN[found.name]!);
    return { item: null, aisle: 'cans' };
  }
  if (found && /\bdried\b/.test(line) && catalogByName.has(`dried ${found.name}`)) return as(`dried ${found.name}`);
  if (found?.name === 'corn' && o.unit === 'ear') return as('corn on the cob');
  return { item: found, aisle: null };
}
