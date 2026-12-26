import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core';
import type { AisleId } from '~/weeknight.config';

// Better Auth tables. After adding an auth plugin, run
// `pnpm run auth:generate --yes`, copy only its new tables and columns from the
// generated `auth-schema.ts` into this section, then delete that file.

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' })
    .notNull()
    .default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  role: text('role'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('ban_reason'),
  banExpires: integer('ban_expires', { mode: 'timestamp' })
});

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by')
});

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', {
    mode: 'timestamp'
  }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', {
    mode: 'timestamp'
  }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  )
});

// A kitchen and everything in it. Rows that sync carry `seq`, the kitchen's
// change number at their last write; "what changed since 42?" is `seq > 42`.
// Deleted rows stay as `deleted` so the other devices hear about it.

export const kitchen = sqliteTable('kitchen', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  seq: integer('seq').notNull().default(0),
  /** The private part of the calendar address. */
  calendarToken: text('calendar_token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date())
});

const kitchenId = () =>
  text('kitchen_id')
    .notNull()
    .references(() => kitchen.id, { onDelete: 'cascade' });
const synced = () => ({
  kitchenId: kitchenId(),
  id: text('id').notNull(),
  seq: integer('seq').notNull(),
  deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false)
});

export const member = sqliteTable(
  'member',
  {
    kitchenId: kitchenId(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').$type<'owner' | 'member'>().notNull(),
    joinedAt: integer('joined_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (t) => [
    primaryKey({ columns: [t.kitchenId, t.userId] }),
    index('member_user_idx').on(t.userId)
  ]
);

export const recipe = sqliteTable(
  'recipe',
  {
    ...synced(),
    /** The recipe as its owner wrote it, private note included. */
    text: text('text').notNull(),
    title: text('title').notNull(),
    servings: integer('servings').notNull(),
    makes: text('makes'),
    tags: text('tags', { mode: 'json' }).$type<string[]>().notNull(),
    sourceName: text('source_name'),
    sourceUrl: text('source_url'),
    photo: text('photo'),
    createdAt: integer('created_at').notNull(),
    /** `seq` when the text last changed, to notice 2 edits at once. */
    textSeq: integer('text_seq').notNull(),
    versionOf: text('version_of'),
    versionBy: text('version_by'),
    shareToken: text('share_token')
  },
  (t) => [
    primaryKey({ columns: [t.kitchenId, t.id] }),
    index('recipe_seq_idx').on(t.kitchenId, t.seq),
    uniqueIndex('recipe_share_idx').on(t.shareToken)
  ]
);

/** Read from the recipe's text on every save. Shared pages are built from these. */
export const ingredient = sqliteTable(
  'ingredient',
  {
    kitchenId: kitchenId(),
    recipeId: text('recipe_id').notNull(),
    position: integer('position').notNull(),
    line: text('line').notNull(),
    item: text('item').notNull(),
    known: text('known'),
    grams: integer('grams')
  },
  (t) => [primaryKey({ columns: [t.kitchenId, t.recipeId, t.position] })]
);

export const step = sqliteTable(
  'step',
  {
    kitchenId: kitchenId(),
    recipeId: text('recipe_id').notNull(),
    position: integer('position').notNull(),
    line: text('line').notNull(),
    lane: text('lane').notNull(),
    minutes: integer('minutes').notNull(),
    hands: integer('hands', { mode: 'boolean' }).notNull()
  },
  (t) => [primaryKey({ columns: [t.kitchenId, t.recipeId, t.position] })]
);

export const plan = sqliteTable(
  'plan',
  {
    ...synced(),
    date: text('date').notNull(),
    meal: text('meal').notNull(),
    kind: text('kind').notNull(),
    status: text('status').notNull(),
    recipeIds: text('recipe_ids', { mode: 'json' }).$type<string[]>().notNull(),
    label: text('label').notNull(),
    servings: integer('servings'),
    readyAt: text('ready_at'),
    movedFrom: text('moved_from'),
    shop: integer('shop', { mode: 'boolean' }).notNull()
  },
  (t) => [
    primaryKey({ columns: [t.kitchenId, t.id] }),
    index('plan_seq_idx').on(t.kitchenId, t.seq)
  ]
);

export const listItem = sqliteTable(
  'list_item',
  {
    ...synced(),
    name: text('name').notNull(),
    aisle: text('aisle').$type<AisleId>().notNull(),
    manual: integer('manual', { mode: 'boolean' }).notNull(),
    dates: text('dates', { mode: 'json' }).$type<string[]>().notNull(),
    done: integer('done', { mode: 'boolean' }).notNull()
  },
  (t) => [
    primaryKey({ columns: [t.kitchenId, t.id] }),
    index('list_item_seq_idx').on(t.kitchenId, t.seq)
  ]
);

/** Ratings per person, and notes with dates. */
export const recipeLog = sqliteTable(
  'recipe_log',
  {
    ...synced(),
    recipeId: text('recipe_id').notNull(),
    kind: text('kind').notNull(),
    who: text('who').notNull(),
    stars: integer('stars').notNull(),
    text: text('text').notNull(),
    date: text('date').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.kitchenId, t.id] }),
    index('recipe_log_seq_idx').on(t.kitchenId, t.seq)
  ]
);

export const pantryItem = sqliteTable(
  'pantry_item',
  {
    ...synced(),
    name: text('name').notNull(),
    always: integer('always', { mode: 'boolean' }).notNull()
  },
  (t) => [
    primaryKey({ columns: [t.kitchenId, t.id] }),
    index('pantry_item_seq_idx').on(t.kitchenId, t.seq)
  ]
);

/** The kitchen's store in walking order, and its everyday settings. */
export const store = sqliteTable(
  'store',
  {
    ...synced(),
    aisles: text('aisles', { mode: 'json' }).$type<AisleId[]>().notNull(),
    people: text('people', { mode: 'json' }).$type<string[]>().notNull(),
    units: text('units').notNull(),
    dinnerTime: text('dinner_time').notNull(),
    servings: integer('servings').notNull(),
    allMeals: integer('all_meals', { mode: 'boolean' }).notNull()
  },
  (t) => [
    primaryKey({ columns: [t.kitchenId, t.id] }),
    index('store_seq_idx').on(t.kitchenId, t.seq)
  ]
);

/** Links that work once. Only a hash is kept, so the table can't open a door. */
export const invitation = sqliteTable(
  'invitation',
  {
    id: text('id').primaryKey(),
    kitchenId: kitchenId(),
    tokenHash: text('token_hash').notNull().unique(),
    email: text('email'),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    usedAt: integer('used_at', { mode: 'timestamp' }),
    usedBy: text('used_by')
  },
  (t) => [index('invitation_kitchen_idx').on(t.kitchenId)]
);

export const photo = sqliteTable(
  'photo',
  {
    id: text('id').primaryKey(),
    kitchenId: kitchenId(),
    storageKey: text('storage_key').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (t) => [index('photo_kitchen_idx').on(t.kitchenId)]
);

/** Counts per day: emails sent, addresses imported. */
export const dailyCount = sqliteTable(
  'daily_count',
  {
    key: text('key').notNull(),
    day: text('day').notNull(),
    count: integer('count').notNull()
  },
  (t) => [primaryKey({ columns: [t.key, t.day] })]
);
