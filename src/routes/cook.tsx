import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { putMeal, scoreOf, wordsFor } from '~/client/actions';
import { allowSound, clockLeft, setSession, soundReady, updateSession, useAwake, useClock, useSession, type Session, type Timer } from '~/client/cook';
import { edit, readRecipe, useKitchen, useReady, useSettings } from '~/client/store';
import { Choice } from '~/components/bits';
import { Photo } from '~/components/photo';
import { laneText, StepText } from '~/components/recipe';
import { ScoreView, type StepState } from '~/components/score';
import { Page } from '~/components/shell';
import { Button } from '~/components/ui/button';
import { Textarea } from '~/components/ui/input';
import { clock, today } from '~/kitchen/dates';
import { duration } from '~/kitchen/recipe';
import { planId, type Change, type Meal } from '~/kitchen/records';
import type { Placed, Score } from '~/kitchen/weave';
import { cn } from '~/lib/utils';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/cook')({
  head: () => seo({ title: `Cooking: ${config.name}`, noindex: true }),
  component: CookPage
});

function CookPage() {
  const ready = useReady();
  const s = useSession();
  if (!ready) return <main className='min-h-svh' />;
  if (!s) return <NothingOn />;
  const score = scoreOf(s.dishes);
  if (!score.steps.length) return <NothingOn />;
  if (s.finishedAt) return <Finished s={s} />;
  return <Cooking s={s} score={score} />;
}

function NothingOn() {
  return (
    <Page className='page flex min-h-[70svh] flex-col items-center justify-center gap-6 py-16 text-center'>
      <span className='plate block w-56' aria-hidden />
      <h1 className='text-5xl md:text-7xl'>Nothing on the stove</h1>
      <p className='max-w-lg text-xl'>Start cooking from tonight’s dinner or from any recipe, and this page tells you what to do now.</p>
      <Link to='/' className='btn btn-main btn-big'>
        See tonight’s dinner
      </Link>
    </Page>
  );
}

const MIN = 60_000;

function Cooking({ s, score }: { s: Session; score: Score }) {
  const now = useClock(1000);
  const navigate = useNavigate();
  const { units } = useSettings();
  const awake = useAwake(true);
  const titles = s.dishes.map((d) => readRecipe(d.text).title);
  const order = useMemo(() => [...score.steps].sort((a, b) => a.start - b.start || Number(b.step.hands) - Number(a.step.hands)), [score]);
  const by = useMemo(() => new Map(order.map((p) => [p.key, p])), [order]);
  const isDone = (k: string) => k in s.done;
  const isOn = (k: string) => k in s.started && !isDone(k);
  const free = order.filter((p) => !isDone(p.key) && !isOn(p.key) && p.deps.every(isDone));
  const current = free[0] ?? null;
  const viewed = s.view ? (by.get(s.view) ?? null) : null;
  const early = current ? Math.floor((current.start * MIN + s.readyAt - now) / MIN) : 0;
  const begun = Object.keys(s.done).length + Object.keys(s.started).length > 0;
  // Rice made 18 minutes early is cold rice: when there's time, say so instead.
  const idle = Boolean(!viewed && current && begun && early >= 3);
  const shown = viewed ?? (idle ? null : current);
  const reading = Boolean(shown && (isDone(shown.key) || isOn(shown.key)));
  const running = order.filter((p) => isOn(p.key));
  const planned = (p: Placed) => s.readyAt + p.start * MIN;
  const many = s.dishes.length > 1;
  const potOf = (p: Placed) => {
    const lane = score.lanes.find((l) => l.key === p.laneKey)?.name ?? p.step.lane;
    return many && score.lanes.filter((l) => l.name === lane).length > 1 ? `${lane}, ${titles[p.dish]}` : lane;
  };

  const touched = Math.max(s.beganAt, ...Object.values(s.done), ...Object.values(s.started));
  const behind = Math.round(
    Math.max(
      0,
      ...(current ? [touched - planned(current), now - (s.readyAt + current.end * MIN)] : []),
      ...running.map((p) => (s.timers.find((t) => t.stepKey === p.key)?.endsAt ?? now) - (s.readyAt + p.end * MIN))
    ) / MIN
  );

  const finishIfDone = (next: Session): Session => (order.every((p) => p.key in next.done) ? { ...next, finishedAt: Date.now(), timers: [] } : next);
  const complete = useCallback(
    (p: Placed) => updateSession((x) => finishIfDone({ ...x, view: null, done: { ...x.done, [p.key]: Date.now() }, timers: x.timers.filter((t) => t.stepKey !== p.key) })),
    [order]
  );
  const forward = () => {
    allowSound();
    if (!shown) return idle && current ? updateSession((x) => ({ ...x, view: current.key })) : undefined;
    if (reading) {
      const at = order.indexOf(shown);
      const next = order.slice(at + 1).find((p) => isDone(p.key) || isOn(p.key));
      return updateSession((x) => ({ ...x, view: next ? next.key : null }));
    }
    if (!shown.deps.every(isDone)) return;
    // A pot that gets on by itself starts its clock, and you go on.
    if (!shown.step.hands)
      return updateSession((x) => ({
        ...x,
        view: null,
        started: { ...x.started, [shown.key]: Date.now() },
        timers: [...x.timers.filter((t) => t.stepKey !== shown.key), { id: crypto.randomUUID(), name: potOf(shown), minutes: shown.step.minutes, endsAt: Date.now() + shown.step.minutes * MIN, rung: false, stepKey: shown.key }]
      }));
    complete(shown);
  };
  const back = () => {
    allowSound();
    const seen = order.filter((p) => isDone(p.key) || isOn(p.key));
    const at = reading && shown ? seen.indexOf(shown) - 1 : seen.length - 1;
    if (at >= 0) updateSession((x) => ({ ...x, view: seen[at]!.key }));
  };
  const act = useRef({ forward, back });
  act.current = { forward, back };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return;
      const onButton = (e.target as HTMLElement).closest('button,a');
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || (e.key === ' ' && !onButton)) {
        e.preventDefault();
        act.current.forward();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        act.current.back();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const stop = () => {
    const was = s;
    setSession(null);
    void navigate({ to: '/' });
    toast('Cooking stopped.', { action: { label: 'Go back to it', onClick: () => (setSession(was), void navigate({ to: '/cook' })) } });
  };
  const state = (p: Placed): StepState => (isDone(p.key) ? 'done' : shown?.key === p.key && !reading ? 'now' : isOn(p.key) ? 'on' : 'next');
  const soon = order.filter((p) => !isDone(p.key) && !isOn(p.key) && p.key !== shown?.key && !(idle && p === current)).slice(0, 2);
  const dish = shown ? s.dishes[shown.dish]! : null;
  const recipe = dish ? readRecipe(dish.text) : null;
  const long = shown?.step.text.length ?? 0;
  const words = wordsFor(s.dishes, units);
  const own = shown ? s.timers.find((t) => t.stepKey === shown.key) : undefined;
  const nextEnd = running.map((p) => s.timers.find((t) => t.stepKey === p.key)).filter((t): t is Timer => Boolean(t)).sort((a, b) => a.endsAt - b.endsAt)[0];

  return (
    <main
      id='main'
      className='flex h-dvh flex-col overflow-hidden select-none max-md:h-auto max-md:min-h-dvh max-md:overflow-visible'
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button,a,input,[data-stop]')) return void allowSound();
        forward();
      }}
    >
      <header className='page flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b-4 border-cobalt py-2'>
        <h1 className='min-w-0 flex-1 truncate text-xl max-md:basis-full md:text-2xl'>{titles.join(' and ')}</h1>
        <p className='num text-lg md:text-xl' data-testid='clock'>
          <b>{clock(new Date(now))}</b>, eat at <b className='text-tomato'>{clock(new Date(s.readyAt))}</b>
        </p>
        <button type='button' className='btn btn-small' onClick={stop}>
          Stop
        </button>
      </header>

      <div className='grid min-h-0 flex-1 md:grid-cols-[1fr_21rem] xl:grid-cols-[1fr_26rem]'>
        <section aria-label='Now' aria-live='polite' className='page flex min-h-[50vh] cursor-pointer flex-col justify-center overflow-y-auto py-6'>
          {behind >= 3 ? (
            <p data-stop className='mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-lg'>
              <span>
                {behind} minutes behind. Dinner will be at <b className='text-tomato'>{clock(new Date(s.readyAt + behind * MIN))}</b>.
              </span>
              <button type='button' className='btn btn-small' onClick={() => updateSession((x) => ({ ...x, readyAt: x.readyAt + behind * MIN }))}>
                Move dinner to {clock(new Date(s.readyAt + behind * MIN))}
              </button>
            </p>
          ) : null}
          {shown && recipe && dish ? (
            <div key={shown.key} className='settle'>
              <p className='text-xl font-bold md:text-2xl'>
                {reading ? (
                  <span className='text-parsley'>{isDone(shown.key) ? 'Done' : 'On now'}: </span>
                ) : early >= 2 && shown === current && !viewed ? (
                  <span className='text-cobalt'>In {duration(early)}, or now: </span>
                ) : (
                  <span className='text-tomato'>Now: </span>
                )}
                {laneText(shown.step)}
                {many ? <span className='font-normal text-slate'>, {titles[shown.dish]}</span> : null}
              </p>
              <p className={cn('mt-3 max-w-[24em] leading-[1.2] font-medium text-pretty', long < 100 ? 'text-[clamp(2.1rem,5vw,4.9rem)]' : long < 190 ? 'text-[clamp(1.85rem,3.9vw,3.7rem)]' : 'text-[clamp(1.6rem,3vw,2.9rem)]')}>
                <StepText step={shown.step} factor={dish.servings / recipe.servings} units={units} />
              </p>
              <div className='mt-6 flex flex-wrap items-center gap-3' data-stop>
                {reading ? (
                  <>
                    <Button size='big' onClick={() => updateSession((x) => ({ ...x, view: null }))}>
                      Back to now
                    </Button>
                    <Button
                      size='big'
                      variant='outline'
                      onClick={() =>
                        updateSession((x) => {
                          const { [shown.key]: _d, ...done } = x.done;
                          const { [shown.key]: _s, ...started } = x.started;
                          return { ...x, view: null, done, started, timers: x.timers.filter((t) => t.stepKey !== shown.key) };
                        })
                      }
                    >
                      Do it again
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size='big' variant='hot' onClick={forward}>
                      {shown.step.hands ? 'Done, next' : `Start ${duration(shown.step.minutes)}, go on`}
                    </Button>
                    {shown.step.hands && shown.step.kind !== 'hands' && !own ? (
                      <Button
                        size='big'
                        variant='outline'
                        onClick={() => updateSession((x) => ({ ...x, timers: [...x.timers, { id: crypto.randomUUID(), name: potOf(shown), minutes: shown.step.minutes, endsAt: Date.now() + shown.step.minutes * MIN, rung: false, stepKey: shown.key }] }))}
                      >
                        Time {duration(shown.step.minutes)}
                      </Button>
                    ) : null}
                  </>
                )}
                {Object.keys(s.done).length + Object.keys(s.started).length ? (
                  <button type='button' className='link min-h-12 px-3 text-lg' onClick={back}>
                    Read back
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className='settle'>
              <p className='text-2xl font-bold text-cobalt'>{idle ? `Nothing needs you until ${clock(new Date(planned(current!)))}` : 'Nothing needs you'}</p>
              <p className='mt-2 text-[clamp(2.4rem,6vw,5.5rem)] leading-[1.08] font-medium'>
                {nextEnd ? (
                  nextEnd.endsAt > now ? (
                    <>
                      {nextEnd.name}: <span className='num'>{clockLeft(nextEnd.endsAt - now)}</span>
                    </>
                  ) : (
                    <span className='text-tomato'>{nextEnd.name} is ready</span>
                  )
                ) : idle ? (
                  <span className='num'>{duration(early)} to yourself</span>
                ) : (
                  'Wait for the pots'
                )}
              </p>
              <p className='mt-4 max-w-2xl text-xl'>{idle ? `Then: ${words(current!)}` : 'Set the table. It rings when it’s time.'}</p>
              {idle ? (
                <div className='mt-6'>
                  <Button size='big' variant='outline' onClick={forward}>
                    Do it now anyway
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </section>

        <aside aria-label='Meanwhile' data-stop className='flex flex-col gap-5 overflow-y-auto border-cobalt bg-basin px-4 py-5 max-md:border-t-4 md:border-l-4 md:px-6'>
          {s.timers.length || running.length ? (
            <div>
              <h2 className='mb-2 text-2xl'>Meanwhile</h2>
              <ul className='space-y-2.5'>
                {[...s.timers].sort((a, b) => a.endsAt - b.endsAt).map((t) => (
                  <TimerCard key={t.id} t={t} now={now} step={t.stepKey ? by.get(t.stepKey) : undefined} words={words} onReady={(p) => (isOn(p.key) ? complete(p) : updateSession((x) => ({ ...x, timers: x.timers.filter((y) => y.id !== t.id) })))} />
                ))}
              </ul>
              {s.timers.length && !soundReady() ? <p className='mt-2 font-semibold'>Tap anywhere on this column once, so timers can ring.</p> : null}
            </div>
          ) : null}
          {soon.length ? (
            <div>
              <h2 className='mb-1 text-2xl'>Next</h2>
              <ul>
                {soon.map((p) => {
                  const can = free.includes(p);
                  return (
                    <li key={p.key} className='border-t border-rim py-3 text-lg leading-snug'>
                      <p className='font-bold'>
                        <span className='num text-cobalt'>{clock(new Date(planned(p)))}</span> {p.step.lane}
                        {many ? <span className='font-normal text-slate'>, {titles[p.dish]}</span> : null}
                      </p>
                      <p className='line-clamp-2'>{words(p)}</p>
                      {can ? (
                        <button type='button' className='link min-h-11' onClick={() => updateSession((x) => ({ ...x, view: p.key }))}>
                          You can do this first
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <p className='mt-auto pt-3 text-base'>
            {awake ? 'The screen stays on. ' : ''}
            <span className='max-md:hidden'>Space or → goes on, ← reads back. </span>
            <a href='https://layerwise.app' target='_blank' rel='noopener noreferrer' className='link'>
              Powered by Layerwise
            </a>
          </p>
        </aside>
      </div>

      <div data-stop className='border-t-4 border-cobalt'>
        <ScoreView glide score={score} ready={new Date(s.readyAt)} titles={titles} words={words} perMinute={26} now={(now - s.readyAt) / MIN} state={state} onPick={(p) => updateSession((x) => ({ ...x, view: isDone(p.key) || isOn(p.key) || p.deps.every(isDone) ? p.key : x.view }))} />
      </div>
    </main>
  );
}

function TimerCard({ t, now, step, words, onReady }: { t: Timer; now: number; step?: Placed; words: (p: Placed) => string; onReady: (p: Placed) => void }) {
  const due = t.endsAt <= now;
  const over = Math.floor((now - t.endsAt) / MIN);
  return (
    <li className={cn('border-[3px] p-3', due ? 'border-tomato bg-tomato text-on' : 'border-cobalt bg-enamel')} role={due ? 'alert' : undefined}>
      <div className='flex items-baseline justify-between gap-3'>
        <p className='text-xl font-bold'>{t.name}</p>
        <p className='num text-4xl leading-none font-bold'>{due ? (over ? `+${over} min` : 'Ready') : clockLeft(t.endsAt - now)}</p>
      </div>
      {step ? <p className='mt-1 line-clamp-2 leading-snug'>{words(step)}</p> : null}
      <div className='mt-2.5 flex gap-2'>
        <button type='button' className={cn('btn btn-small flex-1', due && 'border-on')} onClick={() => step && onReady(step)}>
          {due ? 'Got it' : step?.step.hands ? 'Stop' : 'Ready early'}
        </button>
        <button type='button' className={cn('btn btn-small', due && 'border-on')} onClick={() => updateSession((x) => ({ ...x, timers: x.timers.map((y) => (y.id === t.id ? { ...y, rung: false, endsAt: Math.max(Date.now(), y.endsAt) + 2 * MIN } : y)) }))}>
          2 more min
        </button>
      </div>
    </li>
  );
}

/** 1 question, while everyone still remembers. */
function Finished({ s }: { s: Session }) {
  const navigate = useNavigate();
  const { tables } = useKitchen();
  const { people } = useSettings();
  const [text, setText] = useState('');
  const [who, setWho] = useState(people[0] ?? '');
  const [which, setWhich] = useState(s.dishes[0]!.id);
  const titles = s.dishes.map((d) => readRecipe(d.text).title);
  const close = (note: boolean) => {
    const day = today(new Date(s.finishedAt!));
    const changes: Change[] = [];
    if (s.planId && tables.plan[s.planId] && !tables.plan[s.planId]!.deleted) changes.push({ kind: 'plan', id: s.planId, fields: { status: 'cooked' } });
    else {
      // Cooked without a plan: write it down, so "last cooked" is right.
      const hour = new Date(s.finishedAt!).getHours();
      const meal: Meal = hour < 10 ? 'breakfast' : hour < 15 ? 'lunch' : 'dinner';
      const there = tables.plan[planId(day, meal)];
      const ids = s.dishes.map((d) => d.id).filter((id) => tables.recipe[id] && !tables.recipe[id]!.deleted);
      if (!there || there.deleted || there.kind !== 'cook' || there.status === 'skipped') changes.push(putMeal(day, meal, { recipeIds: ids, status: 'cooked', shop: false }));
      else {
        const all = [...new Set([...there.recipeIds, ...ids])];
        const only = there.recipeIds.every((id) => ids.includes(id));
        if (all.length <= config.limits.recipesPerMeal) changes.push({ kind: 'plan', id: there.id, fields: { recipeIds: all, ...(only ? { status: 'cooked' } : {}) } });
      }
    }
    if (note && text.trim()) changes.push({ kind: 'log', id: crypto.randomUUID(), fields: { recipeId: which, kind: 'note', who, text: text.trim(), date: day } });
    edit(changes);
    setSession(null);
    if (note) {
      toast('Saved with the recipe.');
      void navigate({ to: '/recipes/$id', params: { id: which } });
    } else void navigate({ to: '/' });
  };
  return (
    <main id='main' className='grid min-h-dvh md:grid-cols-2'>
      <div className='grid h-[38vh] md:h-dvh' style={{ gridTemplateRows: `repeat(${s.dishes.length}, minmax(0, 1fr))` }}>
        {s.dishes.map((d, i) => (
          <Photo key={d.id} name={tables.recipe[d.id]?.photo ?? null} title={titles[i]} sizes='(min-width: 768px) 50vw, 100vw' first className='size-full not-first:border-t-4 not-first:border-enamel' />
        ))}
      </div>
      <form
        className='page flex flex-col justify-center gap-6 py-10'
        onSubmit={(e) => {
          e.preventDefault();
          close(true);
        }}
      >
        <p className='border-l-[8px] border-parsley pl-4 text-2xl font-bold text-parsley'>Dinner is ready. {clock(new Date(s.finishedAt!))}.</p>
        <h1 className='text-5xl lg:text-6xl'>
          <label htmlFor='next-time'>What would you change next time?</label>
        </h1>
        <Textarea id='next-time' rows={3} maxLength={2000} className='text-2xl' placeholder='Double the garlic' value={text} onChange={(e) => setText(e.target.value)} />
        {s.dishes.length > 1 ? <Choice label='Which dish' value={which} onChange={setWhich} options={s.dishes.map((d, i) => ({ value: d.id, label: titles[i] }))} /> : null}
        {people.length > 1 && people.length < 6 ? <Choice label='Who says so' value={who} onChange={setWho} options={people.map((p) => ({ value: p, label: p }))} /> : null}
        <div className='flex flex-wrap gap-3'>
          <Button size='big' type='submit' disabled={!text.trim()}>
            Save it
          </Button>
          <Button size='big' variant='outline' onClick={() => close(false)}>
            Nothing, it was good
          </Button>
        </div>
      </form>
    </main>
  );
}
