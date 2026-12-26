import { useMemo, useSyncExternalStore } from 'react';
import { today, type Day } from '~/kitchen/dates';
import { change, emptyState, merge, readState, sampleState, startSending, failedSending, carryOver, type LocalState } from '~/kitchen/local';
import { live, type Change, type StoreRecord } from '~/kitchen/records';
import { parseRecipe, type Recipe } from '~/kitchen/recipe';
import type { SyncResult } from '~/server/kitchen';
import { weave } from '~/kitchen/weave';
import { createKitchenFn, listKitchensFn, syncFn } from '~/lib/kitchen.functions';
import { config } from '~/weeknight.config';
import { uploadLocalPhotos } from './photos';

const KEY = 'weeknight:kitchen';
const listeners = new Set<() => void>();
let state: LocalState | null = null;
let ready = false;
let saveFailed = false;

export type Net = 'local' | 'saved' | 'waiting' | 'sending';
let net: Net = 'local';
let removed = false;

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

function save() {
  if (!state?.own) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    saveFailed = false;
  } catch {
    // Storage is full or blocked: keep working, and say so.
    saveFailed = true;
  }
}
function set(next: LocalState, persist = true) {
  state = next;
  if (persist) save();
  emit();
}

/** Called once in the browser, after the server's page is in place. */
export function openKitchen() {
  if (ready) return;
  ready = true;
  const stored = readState(safeGet(KEY));
  set(stored ?? sampleState(today()), false);
  document.documentElement.classList.add('ready');
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const other = readState(e.newValue);
    // Another tab saved. Its copy already has this tab's saved changes.
    if (other) set({ ...other }, false);
    else if (e.newValue === null) set(sampleState(today()), false);
  });
}
function safeGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The sample moves with the calendar until someone makes it their own. */
export function checkDay() {
  if (state && !state.own && state.day !== today()) set(sampleState(today()), false);
}

/** Changes the kitchen: in the browser at once, on the server when it can. */
export function edit(changes: Change[]) {
  if (!state) return;
  set(change(state, changes));
  queueSync();
}
/** Notes about this browser's copy. They aren't part of the kitchen and don't sync. */
export const jot = (notes: Pick<LocalState, 'offer' | 'cleared'>) => void (state && set({ ...state, ...notes }));
/** The kitchen now. On the server, and before the browser opens its own, the sample. */
export const current = (): LocalState => state ?? sampleFor(serverDay);

const samples = new Map<Day, LocalState>();
function sampleFor(day: Day) {
  if (!samples.has(day)) {
    if (samples.size > 3) samples.clear();
    samples.set(day, sampleState(day));
  }
  return samples.get(day)!;
}
let serverDay: Day = today();
export const setServerDay = (d: Day) => void (serverDay = d);

export function useKitchen(): LocalState {
  return useSyncExternalStore(
    subscribe,
    () => state ?? sampleFor(serverDay),
    () => sampleFor(serverDay)
  );
}
export const useReady = () => useSyncExternalStore(subscribe, () => ready, () => false);
export const useNet = () => useSyncExternalStore(subscribe, () => (saveFailed ? 'full' : net), () => 'local' as const);
export const useRemoved = () => useSyncExternalStore(subscribe, () => removed, () => false);
export const forgetRemoved = () => ((removed = false), emit());

export function useDay(): Day {
  const ready = useReady();
  return useSyncExternalStore(subscribe, () => (ready ? today() : serverDay), () => serverDay);
}

// ---- Things worked out from the records -------------------------------------------

const parsed = new Map<string, Recipe>();
export function readRecipe(text: string): Recipe {
  let r = parsed.get(text);
  if (!r) {
    if (parsed.size > 2000) parsed.clear();
    r = parseRecipe(text);
    parsed.set(text, r);
  }
  return r;
}
const totals = new WeakMap<Recipe, number>();
export function totalOf(r: Recipe): number {
  if (!totals.has(r)) totals.set(r, weave([{ id: '', recipe: r, servings: r.servings }]).total);
  return totals.get(r)!;
}

export function useBook() {
  const { tables } = useKitchen();
  return useMemo(() => {
    const records = live(tables.recipe).sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
    return { records, byId: tables.recipe, book: new Map(records.map((r) => [r.id, readRecipe(r.text)])) };
  }, [tables.recipe]);
}
export function useSettings(): StoreRecord {
  const { tables } = useKitchen();
  return (
    tables.store.main ?? {
      id: 'main',
      aisles: config.aisles.map((a) => a.id),
      people: [...config.defaults.people],
      units: config.units,
      dinnerTime: config.defaults.dinnerTime,
      servings: config.defaults.servings,
      allMeals: false
    }
  );
}
export function usePlans() {
  const { tables } = useKitchen();
  return useMemo(() => live(tables.plan).sort((a, b) => a.date.localeCompare(b.date)), [tables.plan]);
}
export function ratingOf(logs: LocalState['tables']['log'], recipeId: string): number | null {
  const stars = live(logs).filter((l) => l.recipeId === recipeId && l.kind === 'rating' && l.stars > 0).map((l) => l.stars);
  return stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : null;
}

// ---- Sync --------------------------------------------------------------------------

let signedIn = false;
let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function queueSync() {
  if (!signedIn || !state?.kitchen) return;
  setNet('waiting');
  clearTimeout(timer);
  timer = setTimeout(syncNow, 300);
}
function setNet(n: Net) {
  if (net !== n) {
    net = n;
    emit();
  }
}

async function call(kitchenId: string, cursor: number, changes: Change[], adopt = false): Promise<SyncResult> {
  const r = await syncFn({ data: { kitchenId, cursor, changes: JSON.stringify(changes), adopt } });
  if (r.ok) return JSON.parse(r.value) as SyncResult;
  throw Object.assign(new Error(r.message), { code: r.code });
}

/** Sends what's waiting and takes in what's new. Quiet when there's no signal. */
export function syncNow(): Promise<void> {
  if (!signedIn || !state?.kitchen) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      for (let more = true; more; ) {
        const s = startSending(state!, config.limits.changesPerSync);
        const wasEmpty = !s.sending.length && !state!.sending.length;
        if (!wasEmpty) set(s);
        else state = s;
        if (s.sending.length) setNet('sending');
        const r = await call(s.kitchen!.id, s.cursor, s.sending);
        if (state!.kitchen?.id !== s.kitchen!.id) return;
        // Nothing new and nothing sent: don't redraw the page every 10 seconds.
        if (r.records.length || s.sending.length || r.kitchen.name !== s.kitchen!.name || r.kitchen.role !== s.kitchen!.role) set(merge(state!, r));
        more = r.more || state!.pending.length > 0;
      }
      setNet('saved');
    } catch (e) {
      if (state) set(failedSending(state));
      if ((e as { code?: string }).code === 'not-member') {
        // Removed from the kitchen: its recipes and plan leave this browser.
        removed = true;
        clear();
        await connect().catch(() => {});
      } else setNet('waiting');
    } finally {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    }
  })();
  return running;
}

/** Goes back to the sample kitchen, for signing out or a fresh start. */
export function clear() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
  net = 'local';
  set(sampleState(today()), false);
}

/** Ties this browser to a kitchen, carrying over what's already here. */
let connecting: Promise<void> = Promise.resolve();
export function connect(kitchenId?: string, userName = ''): Promise<void> {
  // 1 at a time: 2 at once would make 2 kitchens.
  const next = connecting.catch(() => {}).then(() => connectNow(kitchenId, userName));
  connecting = next;
  return next;
}
async function connectNow(kitchenId?: string, userName = ''): Promise<void> {
  signedIn = true;
  if (!state) return;
  if (state.kitchen && (!kitchenId || kitchenId === state.kitchen.id)) return void (await syncNow());
  const mine = await listKitchensFn();
  let target = mine.find((m) => m.id === kitchenId) ?? mine[0];
  const from = state;
  const fresh = !target;
  if (!target) {
    const made = await createKitchenFn({ data: { name: userName ? `${userName}’s kitchen` : 'Our kitchen' } });
    if (!made.ok) throw new Error(made.message);
    target = { id: made.value.id, name: '', role: 'owner' };
  }
  setNet('sending');
  // Only a browser without a kitchen has something of its own to bring.
  if (!from.kitchen) {
    const max = config.limits.changesPerSync;
    const { add, recipes } = carryOver(from, fresh);
    for (let i = 0; i < add.length; i += max) await call(target.id, 0, add.slice(i, i + max), true);
    for (let i = 0; i < recipes.length; i += max) await call(target.id, 0, recipes.slice(i, i + max));
  }
  let next: LocalState = { ...emptyState(from.day, { id: target.id, name: target.name, role: target.role }), ...(fresh ? { offer: !from.own && !from.kitchen, cleared: from.cleared } : {}) };
  for (let more = true; more; ) {
    const r = await call(target.id, next.cursor, []);
    next = merge(next, r);
    more = r.more;
  }
  set(next);
  setNet('saved');
  void uploadLocalPhotos(next, (c) => edit(c));
}

/** The browser copy survives a dropped connection; a sign-out clears it. */
export function disconnect() {
  signedIn = false;
  if (state?.kitchen) clear();
}

