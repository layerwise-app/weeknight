import { useMemo } from 'react';
import { goneFrom, openPieces, suggest, type Suggestion } from '~/kitchen/plan';
import type { Day } from '~/kitchen/dates';
import type { PlanRecord } from '~/kitchen/records';
import type { DishText } from './actions';
import { ratingOf, totalOf, useBook, useDay, useKitchen, usePlans, useSettings } from './store';

/** The kitchen as pages use it. */
export function useView() {
  const { tables } = useKitchen();
  const { records, byId, book } = useBook();
  const plans = usePlans();
  const settings = useSettings();
  const day = useDay();
  const gone = useMemo(() => goneFrom(Object.values(tables.item)), [tables.item]);
  const pieces = useMemo(() => openPieces(plans, book, settings.servings, gone).filter((p) => !gone.has(p.key)), [plans, book, settings.servings, gone]);
  return useMemo(() => {
    const totals = (id: string) => totalOf(book.get(id)!);
    const rating = (id: string) => ratingOf(tables.log, id);
    return {
      day,
      book,
      records,
      byId,
      plans,
      settings,
      pieces,
      totals,
      rating,
      suggestFor: (date: Day, more: PlanRecord[] = []): Suggestion[] => suggest({ date, plans: [...plans, ...more], book, totals, rating, servings: settings.servings, gone }),
      dishesOf: (p: PlanRecord): DishText[] => p.recipeIds.flatMap((id) => (byId[id] && !byId[id].deleted ? [{ id, text: byId[id].text, servings: p.servings ?? settings.servings }] : []))
    };
  }, [day, book, records, byId, plans, settings, pieces, gone, tables.log]);
}
export type View = ReturnType<typeof useView>;
