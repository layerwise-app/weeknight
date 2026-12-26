import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { moveMeal, planRecipe } from '~/client/actions';
import { edit } from '~/client/store';
import { useView } from '~/client/view';
import { Switch } from '~/components/bits';
import { DragDays } from '~/components/drag';
import { CopyWeek, FillDays, MealDialog, PickMeal } from '~/components/meals';
import { Page } from '~/components/shell';
import { Tonight } from '~/components/tonight';
import { Tray, Week } from '~/components/week';
import { Button } from '~/components/ui/button';
import { addDays, isDay, monthDay, weekDays, weekStart, type Day } from '~/kitchen/dates';
import { planId, type Meal, type PlanRecord } from '~/kitchen/records';
import { site } from '~/lib/site';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/')({
  validateSearch: (s: Record<string, unknown>): { week?: Day } => (isDay(s.week) ? { week: weekStart(s.week) } : {}),
  head: () => seo({ title: `${site.name}: what’s for dinner, and when to start it`, description: site.description, path: '/' }),
  component: WeekPage
});

type Open = { kind: 'meal'; id: string } | { kind: 'pick'; target: string; adding?: PlanRecord; replace?: boolean } | { kind: 'fill'; days: Day[] } | { kind: 'copy' } | null;

function WeekPage() {
  const view = useView();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: '/' });
  const [open, setOpen] = useState<Open>(null);
  const [use, setUse] = useState<string | null>(null);
  const current = weekStart(view.day);
  const start = search.week ?? current;
  const days = weekDays(start);
  const all = view.settings.allMeals;
  const meals: Meal[] = all ? ['breakfast', 'lunch', 'dinner'] : ['dinner'];
  const targets = meals.flatMap((m) => days.map((d) => planId(d, m)));
  const free = days.filter((d) => d >= view.day && !view.plans.some((p) => p.id === planId(d)));
  const go = (to: Day) => void navigate({ search: to === current ? {} : { week: to }, resetScroll: false });
  const close = () => setOpen(null);
  const mealOpen = open?.kind === 'meal' ? (view.plans.find((p) => p.id === open.id) ?? null) : null;
  const name = start === current ? 'This week' : start === addDays(current, 7) ? 'Next week' : start === addDays(current, -7) ? 'Last week' : `Week of ${monthDay(start)}`;

  return (
    <Page>
      <Tonight view={view} onPick={(target) => setOpen({ kind: 'pick', target })} onOpen={(p) => setOpen({ kind: 'meal', id: p.id })} />
      <DragDays targets={targets} columns={7} onDrop={(load, target) => (load.kind === 'plan' ? moveMeal(load.id, target) : planRecipe(load.id, target))}>
        <section aria-label={name} className='page mt-16'>
          <div className='mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4'>
            <div>
              <h2 className='text-5xl md:text-6xl'>{name}</h2>
              <p className='num mt-1 text-xl'>
                {monthDay(start)} to {monthDay(addDays(start, 6))}
              </p>
            </div>
            <div className='flex flex-wrap gap-2'>
              <Button variant='outline' size='small' onClick={() => go(addDays(start, -7))}>
                Week before
              </Button>
              {start !== current ? (
                <Button variant='outline' size='small' onClick={() => go(current)}>
                  This week
                </Button>
              ) : null}
              <Button variant='outline' size='small' onClick={() => go(addDays(start, 7))}>
                Week after
              </Button>
            </div>
          </div>
          <Week view={view} days={days} meals={meals} onOpen={(p) => setOpen({ kind: 'meal', id: p.id })} onEmpty={(target) => setOpen({ kind: 'pick', target })} onPiece={(p) => setUse((u) => (u === p.name ? null : p.name))} active={use} />
          <div className='mt-7 flex flex-wrap items-center gap-3'>
            {view.plans.length ? (
              <Link to='/list' className='btn btn-main'>
                Make the list
              </Link>
            ) : null}
            {config.features.suggestions && free.length && view.records.length ? (
              <Button variant='outline' onClick={() => setOpen({ kind: 'fill', days: free })}>
                Fill {free.length === 1 ? 'the empty day' : `${free.length} empty days`}
              </Button>
            ) : null}
            {view.plans.length ? (
              <Button variant='outline' onClick={() => setOpen({ kind: 'copy' })}>
                Copy a past week
              </Button>
            ) : null}
            <Switch on={all} onChange={(allMeals) => edit([{ kind: 'store', id: 'main', fields: { allMeals } }])}>
              Breakfast and lunch
            </Switch>
          </div>
        </section>
        {view.records.length ? <Tray view={view} date={free[0] ?? (start > view.day ? start : view.day)} use={use} onClear={() => setUse(null)} /> : null}
      </DragDays>
      <MealDialog view={view} plan={mealOpen} days={targets} onClose={close} onAdd={(p) => setOpen({ kind: 'pick', target: p.id, adding: p })} onReplace={(p) => setOpen({ kind: 'pick', target: p.id, replace: true })} />
      <PickMeal view={view} target={open?.kind === 'pick' ? open.target : null} adding={open?.kind === 'pick' ? open.adding : null} replace={open?.kind === 'pick' && open.replace} onClose={close} />
      <FillDays view={view} days={open?.kind === 'fill' ? open.days : null} onClose={close} />
      <CopyWeek view={view} start={start} open={open?.kind === 'copy'} onClose={close} />
    </Page>
  );
}
