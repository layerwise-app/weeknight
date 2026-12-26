// The one file to edit to make this template yours: name, colors, fonts, units,
// aisles, limits, and which parts are switched on.

export type AisleId =
  | 'produce'
  | 'bakery'
  | 'meat'
  | 'dairy'
  | 'dry'
  | 'cans'
  | 'spices'
  | 'baking'
  | 'frozen'
  | 'other';

export const config = {
  name: 'Weeknight',
  tagline: 'What’s for dinner, and when to start it',
  description:
    'A home for the recipes you really cook, a plan for the week, and a shopping list that writes itself.',

  /**
   * White enamel, 1 deep blue, tomato for what is hot or due now, parsley for
   * what is done. Every color in the app comes from these 9 values.
   */
  colors: {
    enamel: '#ffffff', // the page
    basin: '#f1f5fd', // a quiet well inside the page
    cobalt: '#16389c', // rims, strong lines, buttons
    rim: '#b9c6e8', // thin secondary lines
    ink: '#0e1730', // text
    slate: '#4a5675', // quiet text, 4.5:1 or better on enamel and basin
    tomato: '#c92f17', // hot, or due now
    parsley: '#2a7230', // done
    butter: '#ffffff' // text on cobalt, tomato, and parsley
  },

  /** Both families are self-hosted; see src/styles/design-system.css. */
  fonts: {
    display: "'Young Serif', 'Rockwell', 'Georgia', serif",
    body: "'Atkinson Hyperlegible Next Variable', 'Verdana', sans-serif"
  },

  /** Which amounts to lead with. Both are always shown. */
  units: 'us' as 'us' | 'metric',

  /** The sample store, in walking order. People drag these into their own order. */
  aisles: [
    { id: 'produce', name: 'Produce' },
    { id: 'bakery', name: 'Bakery' },
    { id: 'meat', name: 'Meat and fish' },
    { id: 'dairy', name: 'Dairy and eggs' },
    { id: 'dry', name: 'Pasta, rice, and beans' },
    { id: 'cans', name: 'Cans and jars' },
    { id: 'spices', name: 'Oils and spices' },
    { id: 'baking', name: 'Baking' },
    { id: 'frozen', name: 'Frozen' },
    { id: 'other', name: 'Everything else' }
  ] satisfies { id: AisleId; name: string }[],

  defaults: {
    servings: 3,
    dinnerTime: '18:30',
    /** 1 is Monday, 0 is Sunday. */
    weekStartsOn: 1,
    people: ['Dana', 'Theo', 'Ro']
  },

  limits: {
    kitchenMembers: 6,
    invitationDays: 7,
    emailsPerDay: 100,
    importsPerDayPerVisitor: 60,
    importsPerDay: 2000,
    importBytes: 2 * 1024 * 1024,
    importMs: 8000,
    importRedirects: 3,
    photoBytes: 10 * 1024 * 1024,
    /** The longest side of a photo after resizing in the browser. */
    photoPixels: 1800,
    recipeText: 20_000,
    recordsPerKitchen: 20_000,
    changesPerSync: 400,
    recipesPerMeal: 3,
    withIngredients: 5,
    /** Seconds between syncs while the shopping list is open and visible. */
    listSyncSeconds: 10,
    /** Leftovers smaller than this part of a pack aren't worth a reminder. */
    openPieceFrom: 0.2,
    /** Minutes the oven needs to move from 1 temperature to another. */
    ovenChangeMinutes: 10
  },

  features: {
    accounts: true,
    sharing: true,
    importFromWeb: true,
    calendar: true,
    suggestions: true,
    photos: true,
    print: true
  }
} as const;

export type Units = 'us' | 'metric';
export const aisleIds = config.aisles.map((a) => a.id) as AisleId[];
