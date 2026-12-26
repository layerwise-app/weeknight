import { Link } from '@tanstack/react-router';
import { scoreOf, shortTitle, titleOf } from '~/client/actions';
import type { View } from '~/client/view';
import { clock, dayName, dayShort, daysBetween, monthDay, monthDayShort, onDay, type Day } from '~/kitchen/dates';
import { pieceText, weight, type OpenPiece } from '~/kitchen/plan';
import { duration } from '~/kitchen/recipe';
import { planId, type Meal, type PlanRecord } from '~/kitchen/records';
import { cn } from '~/lib/utils';
import { Piece, Tick } from './bits';
import { Grip, useDrag, type Load } from './drag';
import { Photo } from './photo';

type Track = { piece: OpenPiece; a: number; b: number; before: boolean; after: boolean };

/** A piece that another dinner takes from tells the most. */
const told = (p: OpenPiece) => Number(p.takenBy.length > 0);

/** The pieces worth showing on a week, at most 4, the most perishable first. */
export function tracksFor(pieces: OpenPiece[], days: Day[], today: Day): Track[] {
  const first = days[0]!;
  const last = days[6]!;
  return pieces
    .map((piece) => {
      const end = piece.closedOn ?? piece.goesBy;
      return { piece, a: daysBetween(first, piece.openedOn), b: daysBetween(first, end), end };
    })
    .filter((t) => t.a <= 6 && t.b >= 0 && t.b > t.a && t.piece.item.aisle !== 'cans' && t.piece.item.aisle !== 'dry' && !(t.piece.closedOn === null && t.end < today && t.b < 1) && t.piece.openedOn <= last)
    .sort((x, y) => told(y.piece) - told(x.piece) || weight(y.piece) - weight(x.piece) || x.a - y.a)
    .slice(0, 4)
    .sort((x, y) => x.a - y.a)
    .map((t) => ({ piece: t.piece, a: Math.max(0, t.a), b: Math.min(6, t.b), before: t.a < 0, after: t.b > 6 }));
}

export function Week({ view, days, meals, onOpen, onEmpty, onPiece, active }: { view: View; days: Day[]; meals: Meal[]; onOpen: (p: PlanRecord) => void; onEmpty: (target: string) => void; onPiece: (p: OpenPiece) => void; active: string | null }) {
  const tracks = tracksFor(view.pieces, days, view.day);
  const side = tracks.slice(0, 3);
  const by = new Map(view.plans.map((p) => [p.id, p]));
  return (
    <div>
      {/* On a desk: 7 columns, with what's open running underneath. */}
      <div className='hidden md:block'>
        <div className='grid grid-cols-7 gap-x-3'>
          {days.map((d) => (
            <DayHead key={d} day={d} today={view.day} />
          ))}
        </div>
        {meals.map((meal) => (
          <div key={meal} className='grid grid-cols-7 gap-x-3'>
            {days.map((d) => (
              <Cell key={d} view={view} date={d} meal={meal} plan={by.get(planId(d, meal))} onOpen={onOpen} onEmpty={onEmpty} />
            ))}
          </div>
        ))}
        {tracks.length ? (
          <div className='mt-6 border-t-4 border-cobalt pt-3'>
            <p className='mb-1 font-semibold'>Open in the fridge. Press a line to see what else uses it.</p>
            {tracks.map((t) => (
              <TrackRow key={t.piece.key} t={t} onPiece={onPiece} active={active === t.piece.name} />
            ))}
          </div>
        ) : null}
      </div>
      {/* On a phone: 7 rows, with what's open running down the side. */}
      <div className='grid md:hidden' style={{ gridTemplateColumns: `minmax(0,1fr) ${side.map(() => '1.9rem').join(' ')}` }}>
        {days.map((d, i) => (
          <div key={d} style={{ gridRow: i + 1, gridColumn: 1 }} className={cn('min-w-0 border-t-4 pb-5', d === view.day ? 'border-tomato' : 'border-cobalt')}>
            {meals.map((meal) => (
              <Cell key={meal} narrow view={view} date={d} meal={meal} plan={by.get(planId(d, meal))} onOpen={onOpen} onEmpty={onEmpty} />
            ))}
            {side
              .filter((t) => t.a === i && !t.before)
              .map((t) => (
                <button key={t.piece.key} type='button' onClick={() => onPiece(t.piece)} className='flex min-h-11 items-center gap-2 text-left font-semibold text-cobalt'>
                  <Piece left={t.piece.first} className='size-6' />
                  <span className='underline underline-offset-4'>{trackText(t.piece)}</span>
                </button>
              ))}
          </div>
        ))}
        {side.flatMap((t, k) =>
          t.before
            ? []
            : t.piece.takenBy
                .filter((x) => x.date !== t.piece.closedOn && days.includes(x.date))
                .map((x) => (
                  <span key={`${t.piece.key}${x.date}`} aria-hidden className='z-10 justify-self-center pt-3' style={{ gridRow: days.indexOf(x.date) + 1, gridColumn: k + 2 }}>
                    <Piece left={x.left} />
                  </span>
                ))
        )}
        {side.map((t, k) => (
          <div key={t.piece.key} aria-hidden style={{ gridRow: `${t.a + 1} / ${t.b + 2}`, gridColumn: k + 2 }} className='flex flex-col items-center py-3'>
            {t.before ? null : <Piece left={t.piece.first} />}
            <span className={cn('w-0 flex-1 border-l-[3px]', t.piece.closedOn ? 'border-parsley' : 'border-dashed border-cobalt')} />
            {t.piece.closedOn && !t.after ? <Piece left={0} closed /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const trackText = (p: OpenPiece) => (p.closedOn ? `${upper(p.name)}, used up on ${dayShort(p.closedOn)}` : `${upper(pieceText(p, p.left))}, good until ${monthDayShort(p.goesBy)}`);
const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const upper = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

function TrackRow({ t, onPiece, active }: { t: Track; onPiece: (p: OpenPiece) => void; active: boolean }) {
  const { piece, a, b } = t;
  const closed = Boolean(piece.closedOn);
  const from = t.before ? 0 : (a + 0.5) / 7;
  const to = t.after ? 1 : (b + 0.5) / 7;
  const inside = to - from >= 2.4 / 7;
  const left = !inside && b >= 5;
  return (
    <button type='button' aria-pressed={active} onClick={() => onPiece(piece)} className={cn('group relative block h-11 w-full', closed ? 'text-parsley' : 'text-cobalt')}>
      <span className={cn('absolute top-1/2 -mt-px border-t-[3px]', closed ? 'border-parsley' : 'border-dashed border-cobalt')} style={{ left: `${from * 100}%`, width: `${(to - from) * 100}%` }} />
      {t.before ? null : (
        <span className='absolute top-1/2 -mt-3.5 -ml-3.5' style={{ left: `${from * 100}%` }}>
          <Piece left={piece.first} className={closed ? 'text-parsley' : ''} />
        </span>
      )}
      {piece.takenBy
        .filter((x) => x.date !== piece.closedOn)
        .map((x) => ({ ...x, i: daysBetween(piece.openedOn, x.date) + (t.before ? 0 : a) }))
        .filter((x) => !t.before && x.i <= 6)
        .map((x) => (
          <span key={x.date} className='absolute top-1/2 -mt-3.5 -ml-3.5' style={{ left: `${((x.i + 0.5) / 7) * 100}%` }}>
            <Piece left={x.left} />
          </span>
        ))}
      {closed && !t.after ? (
        <span className='absolute top-1/2 -mt-3.5 -ml-3.5' style={{ left: `${to * 100}%` }}>
          <Piece left={0} closed />
        </span>
      ) : null}
      <span
        className={cn('absolute top-1/2 -translate-y-1/2 bg-enamel px-2 font-semibold whitespace-nowrap group-hover:underline group-hover:underline-offset-4 group-aria-pressed:bg-cobalt group-aria-pressed:text-on')}
        style={inside ? { left: `calc(${from * 100}% + 1.6rem)` } : left ? { right: `calc(${(1 - from) * 100}% + 1.2rem)` } : { left: `calc(${to * 100}% + 1.4rem)` }}
      >
        {trackText(piece)}
      </span>
    </button>
  );
}

function DayHead({ day, today }: { day: Day; today: Day }) {
  const now = day === today;
  return (
    <div className={cn('flex items-baseline justify-between border-t-[6px] pt-2 pb-2.5', now ? 'border-tomato' : 'border-cobalt')}>
      <h3 className={cn('font-sans text-xl font-bold tracking-normal', now && 'text-tomato')}>{now ? 'Today' : dayShort(day)}</h3>
      <span className='num text-lg text-slate'>{+day.slice(8)}</span>
    </div>
  );
}

function Cell({ view, date, meal, plan, onOpen, onEmpty, narrow = false }: { view: View; date: Day; meal: Meal; plan?: PlanRecord; onOpen: (p: PlanRecord) => void; onEmpty: (t: string) => void; narrow?: boolean }) {
  const { held, carry, drop } = useDrag();
  const id = planId(date, meal);
  const over = held?.over === id;
  const main = meal === 'dinner';
  const past = date < view.day;
  const press = () => {
    if (drop(id)) return;
    if (plan) onOpen(plan);
    else onEmpty(id);
  };
  const title = plan ? titleOf(plan) : '';
  const load: Load | null = plan ? { kind: 'plan', id, label: shortTitle(plan), photo: plan.recipeIds[0] ? (view.byId[plan.recipeIds[0]]?.photo ?? null) : null } : null;
  const lifted = held?.load.id === id;
  const name = `${dayName(date)}, ${monthDay(date)}, ${meal}: ${plan ? `${title}, ${plan.kind === 'cook' ? plan.status : plan.kind}` : 'empty'}`;
  return (
    <div
      data-day={id}
      {...(load ? carry(load, true) : {})}
      className={cn('group/cell relative min-w-0', main ? 'pb-2' : 'border-b border-rim py-1.5', over && 'bg-basin outline-[4px] outline-cobalt', lifted && 'opacity-55', narrow && 'pt-2')}
    >
      <button type='button' onClick={press} aria-label={held?.by === 'pick' ? `Put it on ${name}` : name} className='absolute inset-0 z-10 size-full' />
      {narrow && main ? (
        <p className='mb-2 flex items-baseline gap-2 text-xl'>
          <b className={date === view.day ? 'text-tomato' : ''}>{date === view.day ? 'Today' : dayName(date)}</b>
          <span className='num text-slate'>{monthDayShort(date)}</span>
        </p>
      ) : null}
      {!main ? (
        <p className={cn('min-h-9 text-base leading-tight', !plan && 'text-slate')}>
          <span className='block font-semibold capitalize'>{meal}</span>
          {plan ? title : 'Nothing yet'}
        </p>
      ) : !plan ? (
        <Empty past={past} narrow={narrow} />
      ) : (
        <Meal view={view} plan={plan} narrow={narrow} title={title} />
      )}
      {load && !narrow ? <Grip load={load} className='absolute top-1 right-1 z-20 opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 aria-pressed:opacity-100' /> : null}
      {load && narrow && main ? <Grip load={load} className='absolute top-1 right-0 z-20' /> : null}
    </div>
  );
}

const Empty = ({ past, narrow }: { past: boolean; narrow: boolean }) => (
  <div className={cn('flex gap-4', narrow ? 'items-center' : 'flex-col')}>
    <div className={cn('grid place-items-center bg-basin group-hover/cell:bg-rim', narrow ? 'h-24 w-24 shrink-0' : 'aspect-[4/5] w-full')}>
      <span className={cn('plate block', narrow ? 'w-20' : 'w-[78%]')} />
    </div>
    <p className={cn('text-lg leading-tight', past ? 'text-slate' : 'font-semibold text-cobalt underline underline-offset-4')}>{past ? 'Nothing written down' : 'Pick a dinner'}</p>
  </div>
);

function Meal({ view, plan, narrow, title }: { view: View; plan: PlanRecord; narrow: boolean; title: string }) {
  const ids = plan.recipeIds.filter((id) => view.book.has(id));
  const dishes = view.dishesOf(plan);
  const skipped = plan.status === 'skipped';
  const cooked = plan.status === 'cooked';
  const box = narrow ? 'h-24 w-24 shrink-0' : 'w-full';
  const time = plan.readyAt ?? view.settings.dinnerTime;
  const total = plan.kind === 'cook' && !cooked && !skipped && dishes.length ? scoreOf(dishes).total : 0;
  const start = total ? clock(new Date(onDay(plan.date, time).getTime() - total * 60_000)) : '';
  return (
    <div className={cn('flex gap-x-3.5 gap-y-2.5', !narrow && 'flex-col')}>
      {skipped ? null : plan.kind === 'takeout' ? (
        <div className={cn('grid place-items-center bg-basin', box, !narrow && 'aspect-[4/5]')}>
          <span className={cn('plate grid place-items-center p-2 text-center font-heading leading-none text-cobalt', narrow ? 'w-[5rem] text-sm' : 'w-[82%] text-[clamp(0.85rem,1.35vw,1.4rem)]')}>Takeout</span>
        </div>
      ) : (
        <div className={cn('flex overflow-hidden', box, !narrow && (plan.kind === 'leftovers' ? 'aspect-[2/1]' : cooked ? 'aspect-square' : 'aspect-[4/5]'), !narrow && ids.length > 1 && 'flex-col')}>
          {ids.length ? ids.map((id) => <Photo key={id} name={view.byId[id]!.photo} sizes={narrow ? '128px' : '14vw'} className='min-h-0 min-w-0 flex-1 not-first:border-l-2 not-first:border-enamel md:not-first:border-t-2 md:not-first:border-l-0' />) : <Photo name={null} sizes='' className='size-full' />}
        </div>
      )}
      <div className={cn('min-w-0', narrow && 'flex-1 pr-1')}>
        <p className={cn('font-heading leading-[1.08] text-balance group-hover/cell:text-cobalt', narrow ? 'text-[1.35rem]' : 'text-[clamp(1.15rem,1.65vw,1.7rem)]', skipped && 'text-slate line-through decoration-2')}>{ids.length > 1 ? view.book.get(ids[0]!)!.title : title}</p>
        {ids.length > 1 && !skipped ? <p className='mt-1.5 leading-snug font-semibold'>with {ids.slice(1).map((id) => lower(view.book.get(id)!.title)).join(' and ')}</p> : null}
        <p className='mt-1.5 text-base leading-snug'>
          {skipped ? (
            'Skipped'
          ) : cooked ? (
            <span className='inline-flex items-center gap-1.5 border-t-4 border-parsley pt-1 font-semibold text-parsley'>
              <Tick className='size-4' /> {plan.kind === 'cook' ? 'Cooked' : plan.kind === 'leftovers' ? 'Leftovers' : 'Done'}
            </span>
          ) : plan.kind === 'leftovers' ? (
            'Leftovers'
          ) : plan.kind === 'takeout' ? null : plan.date < view.day ? (
            <span className='font-semibold text-tomato'>Did you cook it?</span>
          ) : (
            <span className='num'>
              {duration(total)}, start {start}
            </span>
          )}
          {plan.movedFrom ? <span className='block text-slate'>Moved from {daysBetween(plan.movedFrom, plan.date) > -7 && daysBetween(plan.movedFrom, plan.date) < 7 ? dayShort(plan.movedFrom) : monthDayShort(plan.movedFrom)}</span> : null}
        </p>
      </div>
    </div>
  );
}

/** Recipes to put on the week. The ones that finish something open come first. */
export function Tray({ view, date, use, onClear }: { view: View; date: Day; use: string | null; onClear: () => void }) {
  const ideas = view.suggestFor(date);
  const uses = use ? [...view.book].filter(([, r]) => r.ingredients.some((i) => i.known === use)).map(([id]) => id) : null;
  const reasons = new Map(ideas.map((s) => [s.recipeId, s.reasons.join(', ')]));
  const ids = uses ?? ideas.slice(0, 12).map((s) => s.recipeId);
  return (
    <section aria-label='Recipes to plan' className='mt-14'>
      <div className='page mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2'>
        <div>
          <h2 className='text-4xl'>{use ? `What uses the ${use}` : 'Next on the stove'}</h2>
          <p className='mt-1'>{use ? `${ids.length} ${ids.length === 1 ? 'recipe' : 'recipes'}. Drag any of them onto a day.` : 'Drag any of them onto a day. Rules, not AI, put them in this order, and each one says why.'}</p>
        </div>
        {use ? (
          <button type='button' className='btn btn-small' onClick={onClear}>
            Show all ideas
          </button>
        ) : (
          <Link to='/recipes' className='link'>
            All {view.records.length} recipes
          </Link>
        )}
      </div>
      {ids.length ? (
        <ul className='flex snap-x scroll-px-[clamp(1rem,3.4vw,3.5rem)] items-start gap-4 overflow-x-auto px-[clamp(1rem,3.4vw,3.5rem)] pb-5' tabIndex={-1}>
          {ids.map((id, i) => (
            <TrayItem key={id} view={view} id={id} why={reasons.get(id) ?? 'on the plan already'} wide={i === 0 && !use} />
          ))}
        </ul>
      ) : (
        <p className='page py-6 text-xl'>
          Every dinner you have is on the plan already.{' '}
          <Link to='/recipes/new' className='link'>
            Add a recipe
          </Link>
        </p>
      )}
    </section>
  );
}

function TrayItem({ view, id, why, wide }: { view: View; id: string; why: string; wide: boolean }) {
  const { carry, held } = useDrag();
  const r = view.book.get(id)!;
  const load: Load = { kind: 'recipe', id, label: r.title, photo: view.byId[id]!.photo };
  return (
    <li {...carry(load, true)} className={cn('relative shrink-0 snap-start cursor-grab select-none', wide ? 'w-72 md:w-[23rem]' : 'w-52 md:w-60', held?.load.id === id && 'opacity-55')}>
      <Photo name={load.photo} sizes={wide ? '370px' : '240px'} className='h-52 w-full md:h-60' />
      <Grip load={load} className='absolute top-0 right-0' />
      <Link to='/recipes/$id' params={{ id }} draggable={false} className='mt-2.5 block font-heading text-[1.45rem] leading-[1.1] hover:text-cobalt'>
        {r.title}
      </Link>
      <p className='mt-1 leading-snug'>{upper(why)}</p>
    </li>
  );
}
