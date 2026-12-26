import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import * as s from '~/db/schema';
import { grams } from '~/kitchen/ingredient';
import { blank, checkChange, type Change, type Kind } from '~/kitchen/records';
import { parseRecipe } from '~/kitchen/recipe';
import { config } from '~/weeknight.config';

// Everything the server knows how to do with a kitchen. Each function takes the
// signed-in user's id and checks membership itself, on every call.

export type Db = DrizzleD1Database<Record<string, never>> | DrizzleD1Database;
export type Who = { id: string; name: string };

/** Safe to show to people. Anything else becomes a general message. */
export class KitchenError extends Error {
  constructor(
    readonly code: 'not-member' | 'not-found' | 'not-owner' | 'full' | 'link' | 'limit' | 'invalid',
    message: string
  ) {
    super(message);
    this.name = 'KitchenError';
  }
}

// The same words for "doesn't exist" and "isn't yours".
const outsider = () => new KitchenError('not-member', 'You don’t have access to this kitchen.');

export async function requireMember(db: Db, userId: string, kitchenId: string) {
  const [m] = await db
    .select({ role: s.member.role, seq: s.kitchen.seq, name: s.kitchen.name, calendarToken: s.kitchen.calendarToken })
    .from(s.member)
    .innerJoin(s.kitchen, eq(s.kitchen.id, s.member.kitchenId))
    .where(and(eq(s.member.kitchenId, String(kitchenId)), eq(s.member.userId, userId)));
  if (!m) throw outsider();
  return m;
}

async function requireOwner(db: Db, userId: string, kitchenId: string) {
  const m = await requireMember(db, userId, kitchenId);
  if (m.role !== 'owner') throw new KitchenError('not-owner', 'Only the owner of this kitchen can do that.');
  return m;
}

/** 128 random bits, or more, safe in an address. */
export function randomToken(bytes = 16): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const isToken = (t: unknown): t is string => typeof t === 'string' && /^[\w-]{22,64}$/.test(t);

async function hash(token: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function listKitchens(db: Db, userId: string) {
  return db
    .select({ id: s.kitchen.id, name: s.kitchen.name, role: s.member.role })
    .from(s.member)
    .innerJoin(s.kitchen, eq(s.kitchen.id, s.member.kitchenId))
    .where(eq(s.member.userId, userId))
    // The kitchen joined last comes first, so an invitation leads to it on every device.
    .orderBy(desc(s.member.joinedAt), desc(s.kitchen.id));
}

export async function createKitchen(db: Db, user: Who, name: string) {
  const mine = await listKitchens(db, user.id);
  if (mine.length >= 5) throw new KitchenError('limit', 'You’re already in 5 kitchens. Leave 1 first.');
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(s.kitchen).values({ id, name: name.trim().slice(0, 80) || `${user.name}’s kitchen`, ownerId: user.id, calendarToken: randomToken() }),
    db.insert(s.member).values({ kitchenId: id, userId: user.id, role: 'owner' })
  ]);
  return { id };
}

export async function renameKitchen(db: Db, userId: string, kitchenId: string, name: string) {
  await requireOwner(db, userId, kitchenId);
  const clean = name.trim().slice(0, 80);
  if (!clean) throw new KitchenError('invalid', 'A kitchen needs a name.');
  await db.update(s.kitchen).set({ name: clean }).where(eq(s.kitchen.id, kitchenId));
}

// ---- Sync ----------------------------------------------------------------

const tables = { recipe: s.recipe, plan: s.plan, item: s.listItem, log: s.recipeLog, pantry: s.pantryItem, store: s.store } as const;

/** Columns worked out from a recipe's text. */
function recipeColumns(text: string) {
  const r = parseRecipe(text);
  return {
    row: {
      text,
      title: r.title.slice(0, 140),
      servings: r.servings,
      makes: r.makes?.slice(0, 80) ?? null,
      tags: r.tags.slice(0, 20),
      sourceName: r.source?.name.slice(0, 80) ?? null,
      sourceUrl: r.source?.url?.slice(0, 500) ?? null
    },
    parsed: r
  };
}

export type SyncInput = { kitchenId: string; cursor: number; changes: unknown[]; adopt?: boolean };
export type SyncResult = {
  cursor: number;
  more: boolean;
  records: { kind: Kind; row: Record<string, unknown> }[];
  /** Recipes that became a second version because someone else saved first. */
  versions: { of: string; id: string }[];
  kitchen: { id: string; name: string; role: 'owner' | 'member' };
};

const PAGE = 1500;

export async function sync(db: Db, user: Who, input: SyncInput): Promise<SyncResult> {
  const { kitchenId } = input;
  const me = await requireMember(db, user.id, kitchenId);
  if (!Array.isArray(input.changes) || input.changes.length > config.limits.changesPerSync)
    throw new KitchenError('invalid', 'Too many changes at once.');
  const cursor = Number.isInteger(input.cursor) && input.cursor >= 0 ? input.cursor : 0;
  let changes: Change[];
  try {
    changes = input.changes.map(checkChange);
  } catch (e) {
    throw new KitchenError('invalid', (e as Error).message);
  }
  const versions = changes.length ? await write(db, user, kitchenId, changes, Boolean(input.adopt)) : [];

  const records: SyncResult['records'] = [];
  let last = 0;
  let cut: number | null = null;
  for (const [kind, table] of Object.entries(tables) as [Kind, (typeof tables)['plan']][]) {
    const rows = await db.select().from(table).where(and(eq(table.kitchenId, kitchenId), gt(table.seq, cursor))).orderBy(asc(table.seq)).limit(PAGE);
    if (rows.length === PAGE) cut = Math.min(cut ?? Infinity, rows.at(-1)!.seq - 1);
    for (const row of rows) {
      last = Math.max(last, row.seq);
      records.push({ kind, row });
    }
  }
  const kept = cut === null ? records : records.filter((r) => (r.row.seq as number) <= cut);
  for (const r of kept) delete r.row.kitchenId;
  return {
    // Only rows we have really seen move the cursor.
    cursor: cut ?? Math.max(cursor, last),
    more: cut !== null,
    records: kept,
    versions,
    kitchen: { id: kitchenId, name: me.name, role: me.role }
  };
}

async function write(db: Db, user: Who, kitchenId: string, changes: Change[], adopt: boolean) {
  const next = sql<number>`(select ${s.kitchen.seq} from ${s.kitchen} where ${s.kitchen.id} = ${kitchenId})`;
  const bump = db.update(s.kitchen).set({ seq: sql`${s.kitchen.seq} + 1` }).where(eq(s.kitchen.id, kitchenId));
  type Statement = Parameters<Db['batch']>[0][number];
  const statements: Statement[] = [];
  const versions: SyncResult['versions'] = [];

  const recipes = changes.filter((c) => c.kind === 'recipe');
  if (recipes.length) {
    const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)` }).from(s.recipe).where(and(eq(s.recipe.kitchenId, kitchenId), eq(s.recipe.deleted, false)));
    if (n + recipes.length > config.limits.recordsPerKitchen / 4) throw new KitchenError('limit', 'This kitchen is full. Delete some recipes first.');
  }
  const current = new Map<string, { textSeq: number; text: string }>();
  const withText = recipes.filter((c) => typeof c.fields.text === 'string').map((c) => c.id);
  for (let i = 0; i < withText.length; i += 80) {
    const rows = await db
      .select({ id: s.recipe.id, textSeq: s.recipe.textSeq, text: s.recipe.text })
      .from(s.recipe)
      .where(and(eq(s.recipe.kitchenId, kitchenId), inArray(s.recipe.id, withText.slice(i, i + 80))));
    rows.forEach((r) => current.set(r.id, r));
  }

  const detail = (recipeId: string, text: string) => {
    const { parsed } = recipeColumns(text);
    const where = <T extends typeof s.ingredient | typeof s.step>(t: T) => and(eq(t.kitchenId, kitchenId), eq(t.recipeId, recipeId));
    const out: Statement[] = [db.delete(s.ingredient).where(where(s.ingredient)), db.delete(s.step).where(where(s.step))];
    const lines = text.split(/\r\n?|\n/);
    const ing = parsed.ingredients.slice(0, 120).map((i, position) => ({ kitchenId, recipeId, position, line: i.raw, item: i.item, known: i.known, grams: Math.round(grams(i) ?? 0) || null }));
    const st = parsed.steps.slice(0, 80).map((x, position) => ({ kitchenId, recipeId, position, line: (lines[x.line] ?? x.text).trim(), lane: x.lane, minutes: x.minutes, hands: x.hands }));
    // D1 takes 100 values per statement.
    for (let i = 0; i < ing.length; i += 13) out.push(db.insert(s.ingredient).values(ing.slice(i, i + 13)));
    for (let i = 0; i < st.length; i += 13) out.push(db.insert(s.step).values(st.slice(i, i + 13)));
    return out;
  };
  const addVersion = (c: Change) => {
    const id = crypto.randomUUID();
    const text = c.fields.text as string;
    versions.push({ of: c.id, id });
    statements.push(
      db.insert(s.recipe).values({ ...recipeColumns(text).row, kitchenId, id, photo: (c.fields.photo as string | null) ?? null, createdAt: Date.now(), versionOf: c.id, versionBy: user.name.slice(0, 120), seq: next, textSeq: next }),
      ...detail(id, text)
    );
  };

  /** Edits that must find the text as we read it, or become a version. */
  const guarded: Change[] = [];
  for (const c of changes) {
    if (c.kind === 'recipe') {
      const { text, ...rest } = c.fields as { text?: string } & Record<string, unknown>;
      const row = current.get(c.id);
      if (row && text !== undefined && !adopt) {
        if (text === row.text) {
          if (Object.keys(rest).length) statements.push(db.update(s.recipe).set({ ...rest, seq: next }).where(and(eq(s.recipe.kitchenId, kitchenId), eq(s.recipe.id, c.id))));
        } else if (c.base === null || c.base === undefined || c.base < row.textSeq) addVersion(c);
        else guarded.push(c);
        continue;
      }
      const full = { ...blank.recipe, ...c.fields } as typeof blank.recipe & Record<string, unknown>;
      const insert = db.insert(s.recipe).values({ ...full, ...recipeColumns(full.text).row, kitchenId, id: c.id, seq: next, textSeq: next } as never);
      if (text === undefined) {
        // A change to a recipe that isn't here can't create an empty one.
        statements.push(db.update(s.recipe).set({ ...rest, seq: next }).where(and(eq(s.recipe.kitchenId, kitchenId), eq(s.recipe.id, c.id))));
      } else if (!row) statements.push(insert.onConflictDoNothing(), ...detail(c.id, text));
      continue;
    }
    const table = tables[c.kind] as typeof s.pantryItem;
    const insert = db.insert(table).values({ ...blank[c.kind], ...c.fields, kitchenId, id: c.id, seq: next } as never);
    // Only the fields in the change are touched, so 2 people never undo each other.
    statements.push(adopt ? insert.onConflictDoNothing() : insert.onConflictDoUpdate({ target: [table.kitchenId, table.id], set: { ...c.fields, seq: next } as never }));
  }
  for (const c of guarded) {
    const { text, ...rest } = c.fields as { text: string } & Record<string, unknown>;
    const { row } = recipeColumns(text);
    // The race between reading and writing: only save over the text we saw.
    const [, saved] = await db.batch([
      bump,
      db
        .update(s.recipe)
        .set({ ...row, ...rest, seq: next, textSeq: next })
        .where(and(eq(s.recipe.kitchenId, kitchenId), eq(s.recipe.id, c.id), eq(s.recipe.textSeq, current.get(c.id)!.textSeq)))
        .returning({ id: s.recipe.id })
    ]);
    if ((saved as unknown[]).length) statements.push(...detail(c.id, text));
    else addVersion(c);
  }
  if (statements.length) await db.batch([bump, ...statements] as unknown as Parameters<Db['batch']>[0]);
  return versions;
}

// ---- People ----------------------------------------------------------------

export async function kitchenDetails(db: Db, userId: string, kitchenId: string) {
  const me = await requireMember(db, userId, kitchenId);
  const members = await db
    .select({ id: s.user.id, name: s.user.name, email: s.user.email, role: s.member.role })
    .from(s.member)
    .innerJoin(s.user, eq(s.user.id, s.member.userId))
    .where(eq(s.member.kitchenId, kitchenId))
    .orderBy(asc(s.member.joinedAt));
  const invitations =
    me.role === 'owner'
      ? await db
          .select({ id: s.invitation.id, email: s.invitation.email, expiresAt: s.invitation.expiresAt })
          .from(s.invitation)
          .where(and(eq(s.invitation.kitchenId, kitchenId), isNull(s.invitation.usedAt), gt(s.invitation.expiresAt, new Date())))
      : [];
  return { name: me.name, role: me.role, me: userId, calendarToken: me.calendarToken, members, invitations };
}

export async function createInvitation(db: Db, userId: string, kitchenId: string, email: string | null) {
  const me = await requireOwner(db, userId, kitchenId);
  if (email !== null && !/^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email)) throw new KitchenError('invalid', 'That doesn’t look like an email address.');
  const { members, invitations } = await kitchenDetails(db, userId, kitchenId);
  if (members.length >= config.limits.kitchenMembers) throw new KitchenError('full', `A kitchen has room for ${config.limits.kitchenMembers} people.`);
  if (invitations.length >= 10) throw new KitchenError('limit', '10 invitations are still open. Cancel 1 first.');
  const token = randomToken(24);
  const expiresAt = new Date(Date.now() + config.limits.invitationDays * 86_400_000);
  const id = crypto.randomUUID();
  await db.insert(s.invitation).values({ id, kitchenId, tokenHash: await hash(token), email, createdBy: userId, expiresAt });
  return { id, token, expiresAt, kitchen: me.name };
}

export async function cancelInvitation(db: Db, userId: string, kitchenId: string, id: string) {
  await requireOwner(db, userId, kitchenId);
  await db.delete(s.invitation).where(and(eq(s.invitation.id, id), eq(s.invitation.kitchenId, kitchenId)));
}

const deadLink = () => new KitchenError('link', 'This invitation doesn’t work anymore. It may have been used, canceled, or older than 7 days. Ask for a new one.');

export async function readInvitation(db: Db, token: unknown) {
  if (!isToken(token)) throw deadLink();
  const [i] = await db
    .select({ id: s.invitation.id, kitchenId: s.invitation.kitchenId, kitchen: s.kitchen.name, from: s.user.name })
    .from(s.invitation)
    .innerJoin(s.kitchen, eq(s.kitchen.id, s.invitation.kitchenId))
    .innerJoin(s.user, eq(s.user.id, s.invitation.createdBy))
    .where(and(eq(s.invitation.tokenHash, await hash(token)), isNull(s.invitation.usedAt), gt(s.invitation.expiresAt, new Date())));
  if (!i) throw deadLink();
  return i;
}

export async function acceptInvitation(db: Db, userId: string, token: unknown) {
  const i = await readInvitation(db, token);
  const already = await db.select({ role: s.member.role }).from(s.member).where(and(eq(s.member.kitchenId, i.kitchenId), eq(s.member.userId, userId)));
  if (already.length) return { kitchenId: i.kitchenId };
  // 1 transaction: use up the link, then join only if this call was the one
  // that used it and there's still room.
  const usedBy = `${userId}:${crypto.randomUUID()}`;
  const [, joined] = await db.batch([
    db.update(s.invitation).set({ usedAt: new Date(), usedBy }).where(and(eq(s.invitation.id, i.id), isNull(s.invitation.usedAt), sql`(select count(*) from ${s.member} where ${s.member.kitchenId} = ${i.kitchenId}) < ${config.limits.kitchenMembers}`)),
    db
      .insert(s.member)
      .select(
        db
          .select({ kitchenId: s.invitation.kitchenId, userId: sql<string>`${userId}`.as('user_id'), role: sql<'member'>`'member'`.as('role'), joinedAt: sql<Date>`unixepoch()`.as('joined_at') })
          .from(s.invitation)
          .where(eq(s.invitation.usedBy, usedBy))
      )
      .returning({ userId: s.member.userId })
  ]);
  if (joined.length) return { kitchenId: i.kitchenId };
  await readInvitation(db, token); // Someone else used it first: the dead-link message.
  throw new KitchenError('full', `This kitchen already has ${config.limits.kitchenMembers} people.`);
}

export async function removeMember(db: Db, userId: string, kitchenId: string, memberId: string) {
  const me = await requireMember(db, userId, kitchenId);
  if (memberId !== userId && me.role !== 'owner') throw new KitchenError('not-owner', 'Only the owner can remove someone.');
  const [gone] = await db
    .delete(s.member)
    .where(and(eq(s.member.kitchenId, kitchenId), eq(s.member.userId, memberId), ne(s.member.role, 'owner')))
    .returning({ id: s.member.userId });
  if (!gone) throw new KitchenError('not-found', 'The owner can’t leave their own kitchen.');
  // They may have saved the calendar address, so it changes for everyone.
  await db.batch([
    db.update(s.kitchen).set({ calendarToken: randomToken() }).where(eq(s.kitchen.id, kitchenId)),
    db.delete(s.invitation).where(and(eq(s.invitation.kitchenId, kitchenId), eq(s.invitation.createdBy, memberId)))
  ]);
}

export async function newCalendarAddress(db: Db, userId: string, kitchenId: string) {
  await requireMember(db, userId, kitchenId);
  const calendarToken = randomToken();
  await db.update(s.kitchen).set({ calendarToken }).where(eq(s.kitchen.id, kitchenId));
  return { calendarToken };
}

// ---- Shared pages ------------------------------------------------------------

export async function setShared(db: Db, userId: string, kitchenId: string, recipeId: string, on: boolean) {
  await requireMember(db, userId, kitchenId);
  const shareToken = on ? randomToken() : null;
  const [, rows] = await db.batch([
    db.update(s.kitchen).set({ seq: sql`${s.kitchen.seq} + 1` }).where(eq(s.kitchen.id, kitchenId)),
    db
      .update(s.recipe)
      .set({ shareToken, seq: sql`(select ${s.kitchen.seq} from ${s.kitchen} where ${s.kitchen.id} = ${kitchenId})` })
      .where(and(eq(s.recipe.kitchenId, kitchenId), eq(s.recipe.id, recipeId), eq(s.recipe.deleted, false)))
      .returning({ id: s.recipe.id })
  ]);
  if (!rows.length) throw new KitchenError('not-found', 'That recipe isn’t in this kitchen.');
  return { shareToken };
}

/** What a stranger with the link sees: the recipe, and nothing about its home. */
export async function readShared(db: Db, token: unknown) {
  if (!isToken(token)) return null;
  const [r] = await db.select().from(s.recipe).where(and(eq(s.recipe.shareToken, token), eq(s.recipe.deleted, false)));
  if (!r) return null;
  const where = <T extends typeof s.ingredient | typeof s.step>(t: T) => and(eq(t.kitchenId, r.kitchenId), eq(t.recipeId, r.id));
  const [ingredients, steps] = await Promise.all([
    db.select({ line: s.ingredient.line }).from(s.ingredient).where(where(s.ingredient)).orderBy(asc(s.ingredient.position)),
    db.select({ line: s.step.line }).from(s.step).where(where(s.step)).orderBy(asc(s.step.position))
  ]);
  return {
    title: r.title,
    servings: r.servings,
    makes: r.makes,
    source: r.sourceName ? { name: r.sourceName, url: r.sourceUrl } : null,
    // Someone's own photo is fetched through the link, not by its id.
    photo: r.photo?.startsWith('stored:') ? `shared:${token}` : r.photo?.startsWith('local:') ? null : r.photo,
    ingredients: ingredients.map((i) => i.line),
    steps: steps.map((x) => x.line)
  };
}

// ---- Photos --------------------------------------------------------------------

export async function addPhoto(db: Db, userId: string, kitchenId: string, p: { id: string; storageKey: string; contentType: string; size: number }) {
  await requireMember(db, userId, kitchenId);
  await db.insert(s.photo).values({ ...p, kitchenId });
}

export async function findPhoto(db: Db, userId: string, id: string) {
  const [p] = await db
    .select({ key: s.photo.storageKey, contentType: s.photo.contentType })
    .from(s.photo)
    .innerJoin(s.member, and(eq(s.member.kitchenId, s.photo.kitchenId), eq(s.member.userId, userId)))
    .where(eq(s.photo.id, id));
  return p ?? null;
}

export async function findSharedPhoto(db: Db, token: unknown) {
  if (!isToken(token)) return null;
  const [p] = await db
    .select({ key: s.photo.storageKey, contentType: s.photo.contentType })
    .from(s.recipe)
    .innerJoin(s.photo, and(eq(s.photo.kitchenId, s.recipe.kitchenId), eq(sql`'stored:' || ${s.photo.id}`, s.recipe.photo)))
    .where(and(eq(s.recipe.shareToken, token), eq(s.recipe.deleted, false)));
  return p ?? null;
}

// ---- Calendar --------------------------------------------------------------------

export async function readCalendar(db: Db, token: unknown): Promise<string | null> {
  if (!isToken(token)) return null;
  const [k] = await db.select({ id: s.kitchen.id }).from(s.kitchen).where(eq(s.kitchen.calendarToken, token));
  if (!k) return null;
  const from = new Date(Date.now() - 35 * 86_400_000).toISOString().slice(0, 10);
  const [plans, recipes, stores] = await Promise.all([
    db.select().from(s.plan).where(and(eq(s.plan.kitchenId, k.id), eq(s.plan.deleted, false), gt(s.plan.date, from))).limit(400),
    db.select({ id: s.recipe.id, title: s.recipe.title }).from(s.recipe).where(eq(s.recipe.kitchenId, k.id)),
    db.select({ dinnerTime: s.store.dinnerTime }).from(s.store).where(eq(s.store.kitchenId, k.id))
  ]);
  const titles = new Map(recipes.map((r) => [r.id, r.title]));
  const safe = (t: string) => t.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
  // Lines longer than 75 bytes are folded, as the standard asks.
  const fold = (l: string) => (l.match(/[\s\S]{1,60}/gu) ?? ['']).join('\r\n ');
  const time = { breakfast: '08:00', lunch: '12:30', dinner: stores[0]?.dinnerTime ?? config.defaults.dinnerTime } as Record<string, string>;
  const events = plans
    .filter((p) => p.status !== 'skipped')
    .flatMap((p) => {
      const names = p.recipeIds.map((id) => titles.get(id)).filter(Boolean).join(' + ');
      const title = p.kind === 'takeout' ? `Takeout${p.label ? `: ${p.label}` : ''}` : p.kind === 'leftovers' ? `Leftovers${names ? `: ${names}` : ''}` : names;
      if (!title) return [];
      const [h, m] = (p.readyAt ?? time[p.meal] ?? '18:30').split(':').map(Number);
      const stamp = (min: number) => `${p.date.replaceAll('-', '')}T${String(Math.floor(min / 60) % 24).padStart(2, '0')}${String(min % 60).padStart(2, '0')}00`;
      const start = h! * 60 + m!;
      return ['BEGIN:VEVENT', `UID:${p.id.replace(/[^\w-]/g, '-')}@weeknight`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(Math.min(start + 45, 1439))}`, `SUMMARY:${safe(title)}`, 'END:VEVENT'];
    });
  return [`BEGIN:VCALENDAR`, 'VERSION:2.0', `PRODID:-//${config.name}//Week//EN`, 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${config.name} dinners`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

// ---- Counting ----------------------------------------------------------------------

/** Adds 1 to today's count and says whether it was still under the limit. */
export async function countToday(db: Db, key: string, limit: number, now = new Date()): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const rows = await db
    .insert(s.dailyCount)
    .values({ key, day, count: 1 })
    .onConflictDoUpdate({ target: [s.dailyCount.key, s.dailyCount.day], set: { count: sql`${s.dailyCount.count} + 1` }, setWhere: lt(s.dailyCount.count, limit) })
    .returning({ count: s.dailyCount.count });
  return rows.length > 0;
}
export const countEmail = (db: Db) => countToday(db, 'email', config.limits.emailsPerDay);
