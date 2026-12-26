import { useMemo } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { fullDishes, planRecipe, scoreOf, setStatus, startCooking, titleOf, wordsFor } from '~/client/actions';
import { useClock } from '~/client/cook';
import { edit, useReady } from '~/client/store';
import type { View } from '~/client/view';
import { clock, dayName, monthDay, onDay } from '~/kitchen/dates';
import { duration } from '~/kitchen/recipe';
import { planId, type PlanRecord } from '~/kitchen/records';
import { busyText, check } from '~/kitchen/weave';
import { Stepper, TimeInput } from './bits';
import { Photo } from './photo';
import { ScoreKey, ScoreView } from './score';
import { Button } from './ui/button';

/** 5 PM's question, answered. */
export function Tonight({ view, onPick, onOpen }: { view: View; onPick: (target: string) => void; onOpen: (p: PlanRecord) => void }) {
  const plan = view.plans.find((p) => p.id === planId(view.day));
  if (!plan || (plan.kind === 'cook' && !view.dishesOf(plan).length)) return <NoDinner view={view} onPick={onPick} />;
  if (plan.kind !== 'cook') return <NotCooking view={view} plan={plan} onOpen={onOpen} onPick={onPick} />;
  return <Dinner view={view} plan={plan} onOpen={onOpen} />;
}

function Dinner({ view, plan, onOpen }: { view: View; plan: PlanRecord; onOpen: (p: PlanRecord) => void }) {
  const ready = useReady();
  const now = useClock(20_000);
  const navigate = useNavigate();
  const dishes = view.dishesOf(plan);
  const score = scoreOf(dishes);
  const time = plan.readyAt ?? view.settings.dinnerTime;
  const servings = plan.servings ?? view.settings.servings;
  const at = onDay(plan.date, time);
  const v = useMemo(() => (ready ? check(score, fullDishes(dishes), at, new Date(now)) : null), [ready, score, at.getTime(), now]);
  const set = (fields: Partial<PlanRecord>) => edit([{ kind: 'plan', id: plan.id, fields }]);
  const done = plan.status !== 'planned';
  const past = ready && now > at.getTime();
  const titles = dishes.map((d) => view.book.get(d.id)!.title);
  const notes = dishes.map((d) => view.book.get(d.id)!.note).filter(Boolean);
  const eat = v && !v.ok ? v.offer : at;
  const begin = () => {
    startCooking(dishes, time, plan.id);
    void navigate({ to: '/cook' });
  };
  return (
    <section aria-label='Tonight'>
      <div className='grid lg:grid-cols-[1.28fr_1fr]'>
        <div className='grid max-lg:h-[62vw] max-lg:max-h-[30rem] lg:min-h-[38rem]' style={{ gridTemplateColumns: dishes.length > 1 ? `1.7fr ${dishes.slice(1).map(() => '1fr').join(' ')}` : undefined }}>
          {dishes.map((d, i) => (
            <Link key={d.id} to='/recipes/$id' params={{ id: d.id }} search={{ for: servings }} tabIndex={-1} aria-hidden className='relative block overflow-hidden not-first:border-l-4 not-first:border-enamel'>
              <Photo name={view.byId[d.id]!.photo} title={titles[i]} sizes='(min-width: 1024px) 56vw, 100vw' first className='absolute inset-0 size-full' />
            </Link>
          ))}
        </div>
        <div className='page flex flex-col justify-center py-8 lg:py-10'>
          <p className='text-xl font-semibold'>
            <span className='text-tomato'>{done ? (plan.status === 'cooked' ? 'Tonight was' : 'Tonight was going to be') : 'Tonight'}</span>, {dayName(plan.date)}, {monthDay(plan.date)}
          </p>
          <h1 className='mt-3 text-[clamp(2.6rem,5.1vw,5rem)]'>
            {dishes.map((d, i) => (
              <Link key={d.id} to='/recipes/$id' params={{ id: d.id }} search={{ for: servings }} className='block hover:text-cobalt not-first:mt-2 not-first:text-[0.6em]'>
                {i ? 'with ' : ''}
                {i ? titles[i]!.replace(/^./, (c) => c.toLowerCase()) : titles[i]}
              </Link>
            ))}
          </h1>
          {plan.status === 'cooked' ? (
            <p className='mt-5 border-l-[8px] border-parsley pl-4 text-2xl font-semibold text-parsley'>Cooked. Nothing left to do but the dishes.</p>
          ) : plan.status === 'skipped' ? (
            <p className='mt-5 text-2xl font-semibold'>Skipped. It happens.</p>
          ) : (
            <p className='num mt-5 text-[1.7rem] leading-snug font-semibold lg:text-[2rem]'>
              {v && !v.ok ? 'Start now to eat at ' : 'Start at '}
              {v && !v.ok ? null : (
                <>
                  <span className='text-tomato'>{clock(new Date(at.getTime() - score.total * 60_000))}</span> to eat at{' '}
                </>
              )}
              <span className={v && !v.ok ? 'text-tomato' : ''}>{clock(eat)}</span>
            </p>
          )}
          {!done && v && !v.ok ? (
            <div className='mt-2 max-w-xl'>
              <p>{past ? `${clock(at)} has passed.` : `${clock(at)} can’t work: ${v.why}`}</p>
            </div>
          ) : null}
          {!done && notes[0] ? <p className='mt-3 max-w-xl text-lg'>{notes[0]}</p> : null}
          {done ? (
            <div className='mt-6 flex flex-wrap gap-3'>
              <Button variant='outline' onClick={() => setStatus(plan, 'planned')}>
                {plan.status === 'cooked' ? 'We didn’t, really' : 'Cook it after all'}
              </Button>
            </div>
          ) : (
            <>
              <div className='mt-6 flex flex-wrap items-end gap-x-6 gap-y-4'>
                <div>
                  <p className='mb-1.5 font-semibold'>Ready at</p>
                  <TimeInput label='Ready at' value={time} onChange={(readyAt) => set({ readyAt })} />
                </div>
                <div>
                  <p className='mb-1.5 font-semibold'>People</p>
                  <Stepper label='people' value={servings} onChange={(n) => set({ servings: n })} />
                </div>
              </div>
              <div className='mt-6 flex flex-wrap gap-3'>
                <Button size='big' variant='hot' onClick={begin}>
                  Start cooking
                </Button>
                {past ? (
                  <>
                    <Button size='big' variant='outline' onClick={() => setStatus(plan, 'cooked')}>
                      Already cooked
                    </Button>
                  </>
                ) : (
                  <Button size='big' variant='outline' onClick={() => onOpen(plan)}>
                    Change it
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {done ? null : (
        <div className='page pt-9'>
          <div className='mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2'>
            <h2 className='text-3xl'>{duration(score.total)}, everything at once</h2>
            <ScoreKey />
          </div>
          <p className='mb-5 max-w-3xl text-lg'>
            {busyText(score)}
            {score.early.map((e) => (
              <span key={e.dish}>
                {' '}
                {titles[e.dish]} is ready {e.minutes} minutes early: {e.why}
              </span>
            ))}
          </p>
          <ScoreView score={score} ready={eat} titles={titles} words={wordsFor(dishes, view.settings.units)} perMinute={score.total > 90 ? 11 : 15} />
        </div>
      )}
    </section>
  );
}

function NotCooking({ view, plan, onOpen, onPick }: { view: View; plan: PlanRecord; onOpen: (p: PlanRecord) => void; onPick: (target: string) => void }) {
  const left = plan.kind === 'leftovers';
  const photo = left && plan.recipeIds[0] ? view.byId[plan.recipeIds[0]]?.photo : null;
  return (
    <section aria-label='Tonight' className='grid items-center border-b-4 border-cobalt md:grid-cols-[1fr_1.2fr]'>
      {photo ? (
        <Photo name={photo} sizes='(min-width: 768px) 45vw, 100vw' first className='h-64 w-full md:h-[26rem]' />
      ) : (
        <div className='grid place-items-center bg-basin py-10 md:h-[26rem]'>
          <div className='plate w-60 md:w-80' aria-hidden />
        </div>
      )}
      <div className='page py-10'>
        <p className='text-xl font-semibold'>
          <span className='text-tomato'>Tonight</span>, {dayName(plan.date)}, {monthDay(plan.date)}
        </p>
        <h1 className='mt-3 text-[clamp(2.6rem,5.6vw,5.25rem)]'>{left ? 'Leftovers' : plan.label || 'Takeout'}</h1>
        <p className='mt-4 text-2xl'>{left ? `${titleOf(plan)}, second night. 10 minutes on the stove and you’re done.` : 'Takeout. The kitchen is closed.'}</p>
        <div className='mt-7 flex flex-wrap gap-3'>
          <Button variant='outline' size='big' onClick={() => onOpen(plan)}>
            Change it
          </Button>
          <Button variant='outline' size='big' onClick={() => onPick(plan.id)}>
            Cook instead
          </Button>
        </div>
      </div>
    </section>
  );
}

function NoDinner({ view, onPick }: { view: View; onPick: (target: string) => void }) {
  const ideas = useMemo(() => view.suggestFor(view.day).slice(0, 3), [view]);
  const target = planId(view.day);
  return (
    <section aria-label='Tonight' className='page border-b-4 border-cobalt pt-8 pb-10'>
      <p className='text-xl font-semibold'>
        <span className='text-tomato'>Tonight</span>, {dayName(view.day)}, {monthDay(view.day)}
      </p>
      <div className='mt-2 flex flex-wrap items-end justify-between gap-5'>
        <h1 className='max-w-4xl text-[clamp(2.6rem,5.6vw,5.25rem)]'>{ideas.length ? 'Nothing planned. How about these?' : 'Nothing planned yet'}</h1>
        {view.records.length ? (
          <Button variant='outline' onClick={() => onPick(target)}>
            See all recipes
          </Button>
        ) : (
          <Link to='/recipes/new' className='btn btn-main btn-big'>
            Add your first recipe
          </Link>
        )}
      </div>
      {view.records.length ? null : (
        <p className='mt-4 max-w-2xl text-xl'>
          Paste any recipe you like, or a web address. Then put it on a day below, and the start time and the list work themselves out. Coming from another kitchen?{' '}
          <Link to='/kitchen' hash='backup' className='link'>
            Read in its file
          </Link>
        </p>
      )}
      {ideas.length ? (
        <>
          <ul className='mt-7 grid gap-x-4 gap-y-8 md:grid-cols-[1.5fr_1fr_1fr]'>
            {ideas.map((s, i) => (
              <li key={s.recipeId}>
                <button type='button' onClick={() => planRecipe(s.recipeId, target)} className='group block w-full text-left'>
                  <Photo name={view.byId[s.recipeId]!.photo} sizes='(min-width: 768px) 40vw, 100vw' first={i === 0} className='h-56 w-full md:h-80' />
                  <span className='mt-3 block font-heading text-3xl leading-tight group-hover:text-cobalt'>{view.book.get(s.recipeId)!.title}</span>
                  <span className='mt-1 block'>{s.reasons.join(', ').replace(/^./, (c) => c.toUpperCase())}</span>
                  <span className='mt-1 block font-semibold text-cobalt underline underline-offset-4'>Cook this tonight</span>
                </button>
              </li>
            ))}
          </ul>
          <p className='hint mt-6'>Picked by rules, not AI. Each one says why.</p>
        </>
      ) : null}
    </section>
  );
}
