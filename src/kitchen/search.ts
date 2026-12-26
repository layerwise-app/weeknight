import { config } from '~/weeknight.config';
import { lookUp } from './catalog';
import type { Recipe } from './recipe';

export type Query = { text: string; tag: string | null; maxMinutes: number | null; have: string[] };
export type Hit = { id: string; have: string[]; missing: string[] };

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function searchRecipes(book: Map<string, Recipe>, q: Query, totals: (id: string) => number): Hit[] {
  const words = norm(q.text).split(/\s+/).filter(Boolean);
  const have = q.have.slice(0, config.limits.withIngredients).map((h) => ({ word: norm(h.trim()), known: lookUp(h)?.name ?? null })).filter((h) => h.word);
  const hits: (Hit & { rank: number })[] = [];
  for (const [id, r] of book) {
    if (q.tag && !r.tags.includes(q.tag)) continue;
    if (q.maxMinutes && totals(id) > q.maxMinutes) continue;
    const title = norm(r.title);
    const all = `${title} ${r.tags.join(' ')} ${norm(r.ingredients.map((i) => `${i.item} ${i.known ?? ''}`).join(' '))}`;
    if (!words.every((w) => all.includes(w))) continue;
    const got = have.filter((h) => r.ingredients.some((i) => (h.known && i.known === h.known) || norm(i.item).includes(h.word)));
    if (have.length && !got.length) continue;
    hits.push({
      id,
      have: got.map((g) => g.word),
      missing: have.filter((h) => !got.includes(h)).map((h) => h.word),
      rank: got.length * 100 + (words.length && words.every((w) => title.includes(w)) ? 50 : 0) - r.ingredients.length / 10
    });
  }
  return words.length || have.length ? hits.sort((a, b) => b.rank - a.rank) : hits;
}
