import type { SyncResult } from '~/server/kitchen';
import type { Cleared } from './clear';
import type { Day } from './dates';
import { applyChange, blank, checkChange, emptyTables, fieldRules, kinds, type Change, type Kind, type Tables } from './records';
import { sampleTables } from './sample';

// What the browser keeps. Every change lands here first, so everything works
// without a signal and without an account. Changes wait in `pending` until the
// server has them.

export type LocalState = {
  v: 1;
  /** False while it's still the untouched sample, which follows the date. */
  own: boolean;
  day: Day;
  tables: Tables;
  /** "kind:id" of records changed in this browser before there was an account. */
  touched: string[];
  kitchen: { id: string; name: string; role: 'owner' | 'member' } | null;
  cursor: number;
  /** The server's change number of each recipe's text, to notice double edits. */
  texts: Record<string, number>;
  pending: Change[];
  /** Sent, not confirmed. After a reload they count as pending again. */
  sending: Change[];
  /** Right after sign-up with the untouched sample: ask once how to start. */
  offer?: boolean;
  /** The last clearing, so it can come back. */
  cleared?: Cleared;
};

export const sampleState = (day: Day): LocalState => ({
  v: 1,
  own: false,
  day,
  tables: sampleTables(day),
  touched: [],
  kitchen: null,
  cursor: 0,
  texts: {},
  pending: [],
  sending: []
});

const same = (a: Change, b: Change) => a.kind === b.kind && a.id === b.id;

function mergeChanges(older: Change[], newer: Change[]): Change[] {
  const out = [...older];
  for (const c of newer) {
    const at = out.findIndex((o) => same(o, c));
    if (at < 0) out.push(c);
    // The base stays the text the first edit started from.
    else out[at] = { ...c, base: out[at]!.base ?? c.base, fields: { ...out[at]!.fields, ...c.fields } };
  }
  return out;
}

const copy = (t: Tables): Tables => ({ recipe: { ...t.recipe }, plan: { ...t.plan }, item: { ...t.item }, log: { ...t.log }, pantry: { ...t.pantry }, store: { ...t.store } });

/** Makes a change in the browser. Throws, and changes nothing, if a value doesn't fit. */
export function change(state: LocalState, raw: Change[]): LocalState {
  const checked = raw.map((c) => {
    const ok = checkChange(c);
    if (ok.kind === 'recipe' && 'text' in ok.fields) ok.base = state.texts[ok.id] ?? null;
    // New records travel whole, so the server never has to guess.
    if (!(state.tables[ok.kind] as Record<string, unknown>)[ok.id]) ok.fields = { ...blank[ok.kind], ...ok.fields };
    return ok;
  });
  const tables = copy(state.tables);
  for (const c of checked) applyChange(tables, c);
  return {
    ...state,
    own: true,
    tables,
    touched: state.kitchen ? state.touched : [...new Set([...state.touched, ...checked.map((c) => `${c.kind}:${c.id}`)])],
    pending: state.kitchen ? mergeChanges(state.pending, checked) : []
  };
}

export const startSending = (s: LocalState, max: number): LocalState => {
  const all = mergeChanges(s.sending, s.pending);
  return { ...s, sending: all.slice(0, max), pending: all.slice(max) };
};
export const failedSending = (s: LocalState): LocalState => ({ ...s, sending: [], pending: mergeChanges(s.sending, s.pending) });

/** Takes in what the server says, and keeps unsent changes on top. */
export function merge(state: LocalState, r: SyncResult): LocalState {
  const tables = copy(state.tables);
  const texts = { ...state.texts };
  for (const { kind, row } of r.records) {
    const id = row.id as string;
    const record: Record<string, unknown> = { id };
    for (const f of Object.keys(fieldRules[kind])) record[f] = row[f] ?? (blank[kind] as Record<string, unknown>)[f];
    if (kind === 'recipe') {
      record.shareToken = row.shareToken ?? null;
      texts[id] = row.textSeq as number;
    }
    (tables[kind] as Record<string, unknown>)[id] = record;
  }
  for (const c of state.pending) applyChange(tables, c);
  return { ...state, tables, texts, cursor: r.cursor, sending: [], kitchen: r.kitchen, own: true };
}

/**
 * What to send when someone signs up or signs in. A new kitchen gets
 * everything in the browser. An existing one gets what was changed here, and
 * never loses its own: other records are only added, and a recipe that differs
 * becomes a second version.
 */
export function carryOver(state: LocalState, fresh: boolean): { add: Change[]; recipes: Change[] } {
  const add: Change[] = [];
  const recipes: Change[] = [];
  const touched = new Set(state.touched);
  for (const kind of kinds)
    for (const record of Object.values(state.tables[kind])) {
      if (!fresh && (!touched.has(`${kind}:${record.id}`) || record.deleted || kind === 'store')) continue;
      const fields: Record<string, unknown> = {};
      for (const f of Object.keys(fieldRules[kind])) fields[f] = (record as Record<string, unknown>)[f] ?? (blank[kind] as Record<string, unknown>)[f];
      (kind === 'recipe' && !fresh ? recipes : add).push({ kind, id: record.id, fields, base: null });
    }
  return { add, recipes };
}

/** An empty browser copy, ready to be filled by a kitchen on the server. */
export const emptyState = (day: Day, kitchen: LocalState['kitchen']): LocalState => ({ ...sampleState(day), own: true, tables: emptyTables(), kitchen });

export function readState(json: string | null): LocalState | null {
  if (!json) return null;
  try {
    const s = JSON.parse(json) as LocalState;
    if (s?.v !== 1 || !s.tables || !kinds.every((k) => s.tables[k])) return null;
    return s.sending.length ? failedSending(s) : s;
  } catch {
    return null;
  }
}

// ---- 1 file with everything ------------------------------------------------------

export type Backup = { app: 'weeknight'; version: 1; exportedAt: string; tables: Partial<Record<Kind, unknown[]>>; photos: Record<string, string> };

export function exportTables(tables: Tables): Backup['tables'] {
  return Object.fromEntries(kinds.map((k) => [k, Object.values(tables[k]).filter((r) => !r.deleted).map((r) => ({ ...r, shareToken: undefined, deleted: undefined }))]));
}

/** Reads a backup into changes. Says how many records didn't fit instead of dropping them quietly. */
export function importBackup(json: string): { changes: Change[]; photos: Record<string, string>; skipped: number } {
  let data: Backup;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That file isn’t a Weeknight backup.');
  }
  if (data?.app !== 'weeknight' || !data.tables) throw new Error('That file isn’t a Weeknight backup.');
  const changes: Change[] = [];
  let skipped = 0;
  for (const kind of kinds)
    for (const raw of Array.isArray(data.tables[kind]) ? data.tables[kind]! : []) {
      try {
        const record = raw as Record<string, unknown>;
        const fields: Record<string, unknown> = { deleted: false };
        for (const f of Object.keys(fieldRules[kind])) if (record[f] !== undefined) fields[f] = record[f];
        changes.push(checkChange({ kind, id: record.id, fields }));
      } catch {
        skipped++;
      }
    }
  const photos: Record<string, string> = {};
  for (const [id, url] of Object.entries(data.photos ?? {}))
    if (/^[\w-]{1,60}$/.test(id) && typeof url === 'string' && /^data:image\/(webp|jpeg|png);base64,[\w+/=]+$/.test(url)) photos[id] = url;
  return { changes, photos, skipped };
}
