import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { editWithUndo, moveMeal, planRecipe, putMeal, scoreOf, setStatus, shortTitle, splitId, titleOf, wordsFor } from '~/client/actions';
import { edit } from '~/client/store';
import type { View } from '~/client/view';
import { addDays, clock, dayName, dayShort, daysBetween, monthDay, monthDayShort, onDay, weekDays, type Day } from '~/kitchen/dates';
import { duration } from '~/kitchen/recipe';
import { planId, type Change, type Meal, type PlanRecord } from '~/kitchen/records';
import { busyText } from '~/kitchen/weave';
import { searchRecipes } from '~/kitchen/search';
import { config } from '~/weeknight.config';
import { cn } from '~/lib/utils';
import { Choice, Stepper, Switch, TimeInput } from './bits';
import { Photo } from './photo';
import { ScoreView } from './score';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Field, Input, Select } from './ui/input';

const upper = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/** 1 recipe as a line to choose from. */
export function RecipeLine({ view, id, why, onPick, action = 'Put it here' }: { view: View; id: string; why?: string; onPick: () => void; action?: string }) {
  const r = view.book.get(id)!;
  return (
    <button type='button' onClick={onPick} className='group grid w-full grid-cols-[5.5rem_1fr] items-center gap-4 border-b border-rim py-3 text-left hover:bg-basin sm:grid-cols-[7rem_1fr_auto]'>
      <Photo name={view.byId[id]!.photo} title={r.title} sizes='112px' className='h-20 w-full sm:h-24' />
      <span>
        <span className='block font-heading text-2xl leading-tight group-hover:text-cobalt'>{r.title}</span>
        <span className='hint mt-1 block'>{why ? upper(why) : duration(view.totals(id))}</span>
      </span>
      <span className='hidden pr-2 font-semibold text-cobalt underline underline-offset-4 sm:block'>{action}</span>
    </button>
  );
}

/** Choosing what goes on a day: 3 suggestions with reasons, then everything else. */
export function PickMeal({ view, target, adding, replace, onClose }: { view: View; target: string | null; adding?: PlanRecord | null; replace?: boolean; onClose: () => void }) {
  if (!target) return null;
  return <Picker key={target} view={view} target={target} adding={adding ?? null} replace={replace ?? false} onClose={onClose} />;
}

function Picker({ view, target, adding, replace, onClose }: { view: View; target: string; adding: PlanRecord | null; replace: boolean; onClose: () => void }) {
  const { date, meal } = splitId(target);
  const [text, setText] = useState('');
  const [takeout, setTakeout] = useState('');
  const ideas = useMemo(() => (meal === 'dinner' && !adding && config.features.suggestions ? view.suggestFor(date).slice(0, 3) : []), [view, date, meal, adding]);
  const found = useMemo(() => {
    const hits = searchRecipes(view.book, { text, tag: null, maxMinutes: null, have: [] }, view.totals).map((h) => h.id);
    const sides = (id: string) => (view.book.get(id)!.tags.includes('side') ? 0 : 1);
    return adding && !text ? hits.filter((id) => !adding.recipeIds.includes(id)).sort((a, b) => sides(a) - sides(b)) : hits;
  }, [view, text, adding]);
  const left = useMemo(
    () => (adding ? [] : [...new Set(view.plans.filter((p) => p.kind === 'cook' && p.status !== 'skipped' && daysBetween(p.date, date) > 0 && daysBetween(p.date, date) <= 4).flatMap((p) => p.recipeIds))]),
    [view, date, adding]
  );
  const put = (id: string) => {
    // "Something else" takes the old dinner's place; otherwise a dish joins it.
    if (replace) editWithUndo(`${view.book.get(id)!.title} is on ${dayName(date)}.`, [putMeal(date, meal, { recipeIds: [id] })]);
    else planRecipe(id, target);
    onClose();
  };
  return (
    <Dialog open wide onClose={onClose} title={adding ? `What goes with ${shortTitle(adding)}?` : `${upper(meal)} on ${dayName(date)}`} intro={adding ? 'The scores are woven together, so 1 cook and 1 oven can do it all.' : monthDay(date)}>
      <div className='grid gap-x-10 gap-y-8 lg:grid-cols-[1.25fr_1fr]'>
        <div>
          {ideas.length ? (
            <section className='mb-8'>
              <h3 className='rim pt-3 text-2xl'>3 that fit</h3>
              <p className='hint mb-1'>Picked by rules, not AI. Each one says why.</p>
              {ideas.map((s) => (
                <RecipeLine key={s.recipeId} view={view} id={s.recipeId} why={s.reasons.join(', ')} onPick={() => put(s.recipeId)} />
              ))}
            </section>
          ) : null}
          <section>
            <h3 className='rim pt-3 text-2xl'>All your recipes</h3>
            {view.records.length ? <Input type='search' aria-label='Search your recipes' placeholder='Name, ingredient, or tag' value={text} onChange={(e) => setText(e.target.value)} className='my-3' /> : null}
            {!view.records.length ? (
              <div className='py-5'>
                <p className='mb-4 text-lg'>There are none yet. Add 1, and it shows up here for any day.</p>
                <Link to='/recipes/new' className='btn btn-main'>
                  Add your first recipe
                </Link>
              </div>
            ) : found.length ? found.slice(0, text ? 40 : 60).map((id) => <RecipeLine key={id} view={view} id={id} onPick={() => put(id)} />) : <p className='py-6'>Nothing matches “{text}”. Try 1 ingredient, like “beans”.</p>}
          </section>
        </div>
        {adding ? null : (
          <div className='space-y-8 max-lg:order-first'>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                editWithUndo(`${dayName(date)} is takeout.`, [putMeal(date, meal, { kind: 'takeout', label: takeout.trim() })]);
                onClose();
              }}
            >
              <h3 className='rim pt-3 text-2xl'>Takeout</h3>
              <div className='mt-3 flex gap-2'>
                <Input aria-label='What and where from' placeholder='Pizza, pho, tacos' maxLength={120} value={takeout} onChange={(e) => setTakeout(e.target.value)} />
                <Button type='submit' variant='outline' className='shrink-0 whitespace-nowrap'>
                  Set it
                </Button>
              </div>
            </form>
            {left.length ? (
              <section>
                <h3 className='rim pt-3 text-2xl'>Leftovers</h3>
                <div className='mt-3 flex flex-wrap gap-2'>
                  {left.map((id) => (
                    <button
                      key={id}
                      type='button'
                      className='btn btn-small'
                      onClick={() => {
                        editWithUndo(`${dayName(date)} is for leftovers.`, [putMeal(date, meal, { kind: 'leftovers', recipeIds: [id], shop: false })]);
                        onClose();
                      }}
                    >
                      {view.book.get(id)?.title}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** Everything about 1 planned meal. */
export function MealDialog({ view, plan, days, onClose, onAdd, onReplace }: { view: View; plan: PlanRecord | null; days: string[]; onClose: () => void; onAdd: (p: PlanRecord) => void; onReplace: (p: PlanRecord) => void }) {
  if (!plan) return null;
  const set = (fields: Partial<PlanRecord>) => edit([{ kind: 'plan', id: plan.id, fields }]);
  const dishes = view.dishesOf(plan);
  const servings = plan.servings ?? view.settings.servings;
  const time = plan.readyAt ?? view.settings.dinnerTime;
  const score = plan.kind === 'cook' && dishes.length ? scoreOf(dishes) : null;
  const start = score ? clock(new Date(onDay(plan.date, time).getTime() - score.total * 60_000)) : null;
  const near = [...new Set([...Array.from({ length: 14 }, (_, i) => planId(addDays(view.day, i), plan.meal)), ...days.filter((d) => splitId(d).meal === plan.meal)])].sort().filter((id) => id !== plan.id);
  return (
    <Dialog open wide={Boolean(score)} onClose={onClose} title={titleOf(plan)} intro={`${upper(plan.meal)} on ${dayName(plan.date)}, ${monthDay(plan.date)}${plan.movedFrom ? `. Moved from ${dayName(plan.movedFrom)}.` : ''}`}>
      <div className='space-y-6'>
        <Choice
          label='How it went'
          value={plan.status}
          onChange={(status) => (status === plan.status ? null : setStatus(plan, status))}
          options={[
            { value: 'planned', label: 'Planned' },
            { value: 'cooked', label: plan.kind === 'cook' ? 'Cooked' : 'Eaten' },
            { value: 'skipped', label: 'Skipped' }
          ]}
        />
        {plan.kind === 'takeout' ? (
          <Field label='What and where from'>
            <Input value={plan.label} maxLength={120} onChange={(e) => set({ label: e.target.value })} />
          </Field>
        ) : null}
        {dishes.length ? (
          <ul>
            {dishes.map((d) => (
              <li key={d.id} className='flex items-center gap-4 border-t border-rim py-3 last:border-b'>
                <Photo name={view.byId[d.id]!.photo} sizes='96px' className='h-16 w-24 shrink-0' />
                <Link to='/recipes/$id' params={{ id: d.id }} search={{ for: servings }} className='flex-1 font-heading text-xl leading-tight hover:text-cobalt'>
                  {view.book.get(d.id)?.title}
                </Link>
                {dishes.length > 1 ? (
                  <button type='button' className='link min-h-11' onClick={() => set({ recipeIds: plan.recipeIds.filter((r) => r !== d.id) })}>
                    Take off
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {plan.kind === 'cook' ? (
          <>
            {score ? (
              <div>
                <p className='text-xl'>
                  Start at <b>{start}</b> to eat at <b>{clock(onDay(plan.date, time))}</b>. That’s {duration(score.total)} in all.
                </p>
                <p className='mt-1 mb-4'>{busyText(score)}</p>
                <ScoreView score={score} ready={onDay(plan.date, time)} titles={dishes.map((d) => view.book.get(d.id)!.title)} words={wordsFor(dishes, view.settings.units)} />
              </div>
            ) : null}
            <div className='flex flex-wrap items-end gap-x-8 gap-y-4'>
              <div>
                <p className='mb-1.5 font-semibold'>People</p>
                <Stepper label='people' value={servings} onChange={(n) => set({ servings: n })} />
              </div>
              <div>
                <p className='mb-1.5 font-semibold'>Ready at</p>
                <TimeInput label='Ready at' value={time} onChange={(readyAt) => set({ readyAt })} />
              </div>
              {dishes.length < config.limits.recipesPerMeal ? (
                <Button variant='outline' onClick={() => onAdd(plan)}>
                  Add a dish
                </Button>
              ) : null}
            </div>
            <Switch on={plan.shop} onChange={(shop) => set({ shop })}>
              On the shopping list
            </Switch>
          </>
        ) : null}
        <div className='flex flex-wrap items-end gap-3 border-t-4 border-cobalt pt-5'>
          <Field label='Move to' className='min-w-48 flex-1'>
            <Select
              value=''
              onChange={(e) => {
                moveMeal(plan.id, e.target.value);
                onClose();
              }}
            >
              <option value='' disabled>
                Choose a day
              </option>
              {near.map((id) => {
                const { date } = splitId(id);
                const there = view.plans.find((p) => p.id === id);
                return (
                  <option key={id} value={id}>
                    {dayName(date)}, {monthDayShort(date)}
                    {there ? ` (trade with ${shortTitle(there)})` : ''}
                  </option>
                );
              })}
            </Select>
          </Field>
          <Button variant='outline' onClick={() => onReplace(plan)}>
            Something else
          </Button>
          <Button
            variant='outline'
            onClick={() => {
              editWithUndo(`${dayName(plan.date)} is open again.`, [{ kind: 'plan', id: plan.id, fields: { deleted: true } }]);
              onClose();
            }}
          >
            Take off the plan
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Fills the empty days by the same rules, and shows its reasons first. */
export function FillDays({ view, days, onClose }: { view: View; days: Day[] | null; onClose: () => void }) {
  if (!days) return null;
  return <Fill view={view} days={days} onClose={onClose} />;
}
function Fill({ view, days, onClose }: { view: View; days: Day[]; onClose: () => void }) {
  const [skip, setSkip] = useState<Record<Day, number>>({});
  const [off, setOff] = useState<Day[]>([]);
  const picks = useMemo(() => {
    const sofar: PlanRecord[] = [];
    return days.map((date) => {
      const all = view.suggestFor(date, sofar);
      const s = all[(skip[date] ?? 0) % Math.max(1, all.length)];
      if (s) sofar.push({ id: planId(date), ...(putMeal(date, 'dinner', { recipeIds: [s.recipeId] }).fields as Omit<PlanRecord, 'id'>) });
      return { date, s };
    });
  }, [view, days, skip]);
  const chosen = picks.filter((p) => p.s && !off.includes(p.date));
  return (
    <Dialog open wide onClose={onClose} title={days.length === 1 ? 'For the empty day' : `For the ${days.length} empty days`} intro='Picked by rules, not AI: what’s open in the fridge, how long since you cooked it, how long it takes, and how you rated it.'>
      <ul className='rim'>
        {picks.map(({ date, s }) =>
          s ? (
            <li key={date} className={cn('grid items-center gap-x-5 gap-y-2 border-b border-rim py-4 sm:grid-cols-[6.5rem_9rem_1fr_auto]', off.includes(date) && 'text-slate')}>
              <Switch on={!off.includes(date)} onChange={(on) => setOff((o) => (on ? o.filter((d) => d !== date) : [...o, date]))}>
                {dayShort(date)}
              </Switch>
              <Photo name={view.byId[s.recipeId]!.photo} sizes='(min-width: 640px) 144px, 100vw' className={cn('h-28 w-full sm:h-24', off.includes(date) && 'max-sm:hidden sm:invisible')} />
              <div>
                <p className={cn('font-heading text-2xl leading-tight', off.includes(date) && 'line-through')}>{view.book.get(s.recipeId)!.title}</p>
                <p className='mt-1'>{upper(s.reasons.join(', '))}</p>
              </div>
              <Button variant='outline' size='small' aria-label={`Another idea for ${dayName(date)}`} disabled={off.includes(date)} onClick={() => setSkip((k) => ({ ...k, [date]: (k[date] ?? 0) + 1 }))}>
                Another
              </Button>
            </li>
          ) : (
            <li key={date} className='border-b border-rim py-4'>
              {dayName(date)}: every dinner you have is already on this week. <Link to='/recipes/new' className='link'>Add a recipe</Link>
            </li>
          )
        )}
      </ul>
      <Button
        size='big'
        className='mt-6 w-full sm:w-auto'
        disabled={!chosen.length}
        onClick={() => {
          editWithUndo(`${chosen.length} ${chosen.length === 1 ? 'dinner is' : 'dinners are'} on the week.`, chosen.map(({ date, s }) => putMeal(date, 'dinner', { recipeIds: [s!.recipeId] })));
          onClose();
        }}
      >
        Put {chosen.length === 1 ? 'it' : `these ${chosen.length}`} on the week
      </Button>
    </Dialog>
  );
}

export function CopyWeek({ view, start, open, onClose }: { view: View; start: Day; open: boolean; onClose: () => void }) {
  if (!open) return null;
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(start, -7 * (i + 1)))
    .map((from) => ({ from, plans: weekDays(from).map((d) => view.plans.find((p) => p.id === planId(d)) ?? null) }))
    .filter((w) => w.plans.some((p) => p?.recipeIds.length && p.kind === 'cook'));
  const copy = (from: Day) => {
    const changes: Change[] = [];
    let kept = 0;
    for (const p of view.plans) {
      const offset = daysBetween(from, p.date);
      if (offset < 0 || offset > 6) continue;
      const date = addDays(start, offset);
      if (view.plans.some((x) => x.id === planId(date, p.meal))) {
        kept++;
        continue;
      }
      changes.push(putMeal(date, p.meal as Meal, { kind: p.kind, recipeIds: p.recipeIds.filter((r) => view.book.has(r)), label: p.label, servings: p.servings, readyAt: p.readyAt, shop: p.shop }));
    }
    if (changes.length) editWithUndo(`${changes.length} ${changes.length === 1 ? 'dinner' : 'dinners'} copied.${kept ? ` ${kept} that you already had ${kept === 1 ? 'stays' : 'stay'}.` : ''}`, changes);
    onClose();
  };
  const free = weekDays(start).filter((d) => !view.plans.some((p) => p.id === planId(d))).length;
  return (
    <Dialog open wide onClose={onClose} title='Copy a past week' intro={free ? `It fills the ${free === 1 ? '1 empty day' : `${free} empty days`} of ${monthDay(start)} to ${monthDay(addDays(start, 6))}. What’s planned stays.` : 'This week is full. Take something off first, or go to another week.'}>
      {weeks.length ? (
        <ul className='rim'>
          {weeks.map((w) => (
            <li key={w.from} className='grid items-center gap-4 border-b border-rim py-4 md:grid-cols-[11rem_1fr_auto]'>
              <p className='font-semibold'>
                {monthDayShort(w.from)} to {monthDayShort(addDays(w.from, 6))}
              </p>
              <p>{w.plans.filter(Boolean).map((p) => titleOf(p!)).join(', ')}</p>
              <Button variant='outline' disabled={!free} onClick={() => copy(w.from)}>
                Copy
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p>There’s no earlier week with dinners yet.</p>
      )}
    </Dialog>
  );
}
