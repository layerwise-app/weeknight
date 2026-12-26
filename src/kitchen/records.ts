import { aisleIds, config, type AisleId } from '~/weeknight.config';
import { isDay, isTime, type Day } from './dates';

// Everything a kitchen keeps, as flat records. The browser stores them, the
// server stores the same fields in tables, and a change is a list of fields.

export type Meal = 'breakfast' | 'lunch' | 'dinner';
export type PlanKind = 'cook' | 'leftovers' | 'takeout';
export type PlanStatus = 'planned' | 'cooked' | 'skipped';

type Base = { id: string; deleted?: boolean };

export type RecipeRecord = Base & {
  text: string;
  /** A sample photo's name, or "local:…" / "stored:…" for someone's own. */
  photo: string | null;
  createdAt: number;
  /** Set when 2 people edited the same recipe: the recipe this is a version of. */
  versionOf: string | null;
  versionBy: string | null;
  /** Written by the server only. */
  shareToken?: string | null;
};
export type PlanRecord = Base & {
  date: Day;
  meal: Meal;
  kind: PlanKind;
  status: PlanStatus;
  recipeIds: string[];
  label: string;
  servings: number | null;
  readyAt: string | null;
  movedFrom: Day | null;
  /** On the shopping list. */
  shop: boolean;
};
export type ItemRecord = Base & {
  /** "need:parsley" for something a dinner needs, or a random id. */
  name: string;
  aisle: AisleId;
  manual: boolean;
  /** The dinners this tick covers. A new dinner puts it back on the list. */
  dates: Day[];
  done: boolean;
};
export type LogRecord = Base & {
  recipeId: string;
  kind: 'rating' | 'note';
  who: string;
  stars: number;
  text: string;
  date: Day;
};
export type PantryRecord = Base & { name: string; always: boolean };
export type StoreRecord = Base & {
  aisles: AisleId[];
  people: string[];
  units: 'us' | 'metric';
  dinnerTime: string;
  servings: number;
  allMeals: boolean;
};

export type Records = {
  recipe: RecipeRecord;
  plan: PlanRecord;
  item: ItemRecord;
  log: LogRecord;
  pantry: PantryRecord;
  store: StoreRecord;
};
export type Kind = keyof Records;
export const kinds: Kind[] = ['recipe', 'plan', 'item', 'log', 'pantry', 'store'];

export type Change<K extends Kind = Kind> = {
  kind: K;
  id: string;
  fields: Record<string, unknown>;
  /** For recipes: the version of the text this edit started from. */
  base?: number | null;
};

const str = (max: number, min = 0) => (v: unknown) => typeof v === 'string' && v.length >= min && v.length <= max;
const orNull = (f: (v: unknown) => boolean) => (v: unknown) => v === null || f(v);
const oneOf = (...all: readonly string[]) => (v: unknown) => typeof v === 'string' && all.includes(v);
const int = (min: number, max: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const bool = (v: unknown) => typeof v === 'boolean';
const list = (f: (v: unknown) => boolean, max: number) => (v: unknown) => Array.isArray(v) && v.length <= max && v.every(f);
const aisle = oneOf(...aisleIds);
const id = str(80, 1);

/** What each field may hold. Anything else is refused, in the browser and on the server. */
export const fieldRules: { [K in Kind]: Record<string, (v: unknown) => boolean> } = {
  recipe: {
    text: str(config.limits.recipeText, 1),
    photo: orNull(str(200)),
    createdAt: int(0, 1e15),
    versionOf: orNull(id),
    versionBy: orNull(str(120)),
    deleted: bool
  },
  plan: {
    date: isDay,
    meal: oneOf('breakfast', 'lunch', 'dinner'),
    kind: oneOf('cook', 'leftovers', 'takeout'),
    status: oneOf('planned', 'cooked', 'skipped'),
    recipeIds: list(id, config.limits.recipesPerMeal),
    label: str(200),
    servings: orNull(int(1, 50)),
    readyAt: orNull(isTime),
    movedFrom: orNull(isDay),
    shop: bool,
    deleted: bool
  },
  item: { name: str(200, 1), aisle, manual: bool, dates: list(isDay, 60), done: bool, deleted: bool },
  log: { recipeId: id, kind: oneOf('rating', 'note'), who: str(60), stars: int(0, 5), text: str(2000), date: isDay, deleted: bool },
  pantry: { name: str(120, 1), always: bool, deleted: bool },
  store: {
    aisles: list(aisle, 20),
    people: list(str(60, 1), 20),
    units: oneOf('us', 'metric'),
    dinnerTime: isTime,
    servings: int(1, 50),
    allMeals: bool,
    deleted: bool
  }
};

export const blank: { [K in Kind]: Omit<Records[K], 'id'> } = {
  recipe: { text: 'Untitled recipe', photo: null, createdAt: 0, versionOf: null, versionBy: null, deleted: false },
  plan: { date: '2000-01-01', meal: 'dinner', kind: 'cook', status: 'planned', recipeIds: [], label: '', servings: null, readyAt: null, movedFrom: null, shop: true, deleted: false },
  item: { name: '', aisle: 'other', manual: false, dates: [], done: false, deleted: false },
  log: { recipeId: '', kind: 'note', who: '', stars: 0, text: '', date: '2000-01-01', deleted: false },
  pantry: { name: '', always: true, deleted: false },
  store: { aisles: [...aisleIds], people: [], units: config.units, dinnerTime: config.defaults.dinnerTime, servings: config.defaults.servings, allMeals: false, deleted: false }
};

export function checkChange(c: unknown): Change {
  const v = c as Change;
  if (!v || typeof v !== 'object' || !kinds.includes(v.kind)) throw new Error('Unknown kind of change');
  if (!id(v.id)) throw new Error('A change needs an id');
  if (!v.fields || typeof v.fields !== 'object') throw new Error('A change needs fields');
  const rules = fieldRules[v.kind];
  const fields: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(v.fields)) {
    if (!Object.hasOwn(rules, name)) throw new Error(`Unknown field: ${name}`);
    if (!rules[name]!(value)) throw new Error(`This value doesn’t fit: ${name}`);
    fields[name] = value;
  }
  const base = Number.isInteger(v.base) ? v.base! : null;
  return { kind: v.kind, id: v.id, fields, base };
}

export const planId = (date: Day, meal: Meal = 'dinner') => `${date}:${meal}`;
export type Tables = { [K in Kind]: Record<string, Records[K]> };
export const emptyTables = (): Tables => ({ recipe: {}, plan: {}, item: {}, log: {}, pantry: {}, store: {} });
export const live = <T extends Base>(table: Record<string, T>): T[] => Object.values(table).filter((r) => !r.deleted);

export function applyChange(tables: Tables, c: Change): void {
  const table = tables[c.kind] as Record<string, Base>;
  table[c.id] = { ...blank[c.kind], ...table[c.id], ...c.fields, id: c.id };
}
