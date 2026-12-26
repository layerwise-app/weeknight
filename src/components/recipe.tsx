import { useMemo, type ReactNode } from 'react';
import { scoreOf, wordsFor, type DishText } from '~/client/actions';
import { clock } from '~/kitchen/dates';
import { scaleIngredient } from '~/kitchen/ingredient';
import { celsius, duration, sizeText, type Recipe, type Step } from '~/kitchen/recipe';
import { mentioned, scaleAdvice, scaleRecipe, stepParts } from '~/kitchen/scale';
import { busyText } from '~/kitchen/weave';
import type { Units } from '~/weeknight.config';
import { cn } from '~/lib/utils';
import { ScoreKey, ScoreView } from './score';

/** A step's words, with its amounts set in blue. */
export function StepText({ step, factor, units }: { step: Step; factor: number; units: Units }) {
  return (
    <>
      {stepParts(step.text, factor, units).map((p, i) =>
        p.amount ? (
          <span key={i} className='amount'>
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  );
}

export const laneText = (s: Step) => [s.lane, s.kind === 'oven' && s.temp ? `${s.temp}°F (${celsius(s.temp)}°C)` : '', sizeText(s.size)].filter(Boolean).join(', ');

/** Ingredients with the amount first, both measures, and advice where it's due. */
export function Ingredients({ recipe, factor, units }: { recipe: Recipe; factor: number; units: Units }) {
  return (
    <ul>
      {recipe.ingredients.map((i) => {
        if (i.heading)
          return (
            <li key={i.line} className='pt-5 pb-1.5 font-heading text-xl'>
              {i.item || i.raw}
            </li>
          );
        const s = scaleIngredient(i, factor, units);
        return (
          <li key={i.line} className='border-b border-rim py-2.5 text-xl leading-snug'>
            {s.main ? <span className='amount'>{s.main} </span> : null}
            <span className='font-semibold'>{s.item}</span>
            {s.side ? <span className='text-slate'> ({s.side})</span> : null}
            {s.prep ? <span>, {s.prep}</span> : null}
            {i.optional && !/optional/i.test(s.prep) ? <span className='text-slate'>, optional</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** The score, the ingredients, and the steps with a clock time each. */
export function RecipeBody({ id, text, recipe, servings, units, ready, controls }: { id: string; text: string; recipe: Recipe; servings: number; units: Units; ready: Date | null; controls: ReactNode }) {
  const dishes = useMemo<DishText[]>(() => [{ id, text, servings }], [id, text, servings]);
  const score = scoreOf(dishes);
  const { factor, steps } = useMemo(() => scaleRecipe(recipe, servings), [recipe, servings]);
  const advice = useMemo(() => scaleAdvice(recipe, servings), [recipe, servings]);
  const placed = new Map(score.steps.map((s) => [s.step.n, s]));
  return (
    <>
      {score.steps.length ? (
        <section aria-label='The score' className='page mt-12'>
          <div className='mb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-2'>
            <h2 className='text-4xl'>{duration(score.total)}, everything at once</h2>
            <ScoreKey />
          </div>
          <p className='mb-5 max-w-3xl text-lg'>{busyText(score)}</p>
          <ScoreView score={score} ready={ready} words={wordsFor(dishes, units)} perMinute={score.total > 90 ? 11 : 15} />
        </section>
      ) : null}
      <div className='page mt-14 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(19rem,1fr)_1.7fr]'>
        <section aria-label='Ingredients'>
          <div className='lg:sticky lg:top-6 print:static'>
            <h2 className='rim pt-4 text-4xl'>Ingredients</h2>
            <div className='mt-4 mb-3 flex flex-wrap items-end gap-x-6 gap-y-3'>{controls}</div>
            {recipe.makes ? <p className='mb-1 text-lg'>Makes {recipe.makes}{factor === 1 ? '' : `, times ${Math.round(factor * 100) / 100}`}.</p> : null}
            <Ingredients recipe={recipe} factor={factor} units={units} />
            {advice.length ? (
              <div className='mt-5 border-l-[8px] border-tomato pl-4' role='status'>
                <p className='text-lg font-bold'>
                  For {servings} instead of {recipe.servings}
                </p>
                <ul className='mt-1 space-y-1.5'>
                  {advice.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
        <section aria-label='Steps'>
          <h2 className='rim pt-4 text-4xl'>Steps</h2>
          {steps.length ? (
            <ol className='mt-2'>
              {steps.map((s) => {
                const p = placed.get(s.n);
                const also = factor && mentioned(recipe, recipe.steps[s.n - 1]!);
                return (
                  <li key={s.n} className='grid gap-x-8 gap-y-1 border-b border-rim py-6 sm:grid-cols-[6.5rem_1fr]'>
                    <p className='num max-sm:flex max-sm:items-baseline max-sm:gap-3'>
                      <span className='font-heading text-4xl leading-none text-cobalt'>{ready && p ? clock(new Date(ready.getTime() + p.start * 60_000)) : s.n}</span>
                      <span className='block font-semibold sm:mt-1.5'>{duration(s.minutes)}</span>
                    </p>
                    <div>
                      <p className={cn('mb-1.5 font-semibold', s.kind === 'hands' ? 'text-slate' : 'text-cobalt')}>
                        {laneText(s)}
                        {s.hands || s.kind === 'hands' ? '' : ', by itself'}
                      </p>
                      <p className='text-[1.45rem] leading-[1.38]'>
                        <StepText step={s} factor={factor} units={units} />
                      </p>
                      {also && also.length ? (
                        <p className='mt-2'>
                          {also.map((i, k) => {
                            const x = scaleIngredient(i, factor, units);
                            return (
                              <span key={i.line}>
                                {k ? ', ' : ''}
                                <span className='amount'>{x.main}</span> {x.item}
                              </span>
                            );
                          })}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className='mt-4 text-xl'>No steps are written down yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
