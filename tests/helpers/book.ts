import { parseRecipe, type Recipe } from '~/kitchen/recipe';
import { sampleRecipes } from '~/kitchen/sample';
import { blank, planId, type PlanRecord } from '~/kitchen/records';

export const sampleBook = new Map<string, Recipe>(sampleRecipes.map((r) => [r.id, parseRecipe(r.text)]));
export const plan = (date: string, recipeIds: string[], more: Partial<PlanRecord> = {}): PlanRecord => ({
  ...blank.plan,
  id: planId(date),
  date,
  recipeIds,
  ...more
});
export const quick = (title: string, ingredients: string[], steps: string[] = ['[Hands, 5 min] Mix.']) =>
  parseRecipe([title, 'Serves: 4', '', 'Ingredients', ...ingredients, '', 'Steps', ...steps].join('\n'));
