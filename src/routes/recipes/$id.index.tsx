import { useEffect, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { editWithUndo, fullDishes, planRecipe, scoreOf, startCooking } from '~/client/actions';
import { edit, syncNow, useKitchen, useReady } from '~/client/store';
import { useView, type View } from '~/client/view';
import { Choice, Stars, Stepper, TimeInput } from '~/components/bits';
import { NotFound } from '~/components/NotFound';
import { Photo, PhotoCredit } from '~/components/photo';
import { RecipeBody } from '~/components/recipe';
import { Page } from '~/components/shell';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field, Input, Select, Textarea } from '~/components/ui/input';
import { addDays, ago, clock, dayName, fullDate, monthDay, onDay } from '~/kitchen/dates';
import { lastCooked } from '~/kitchen/plan';
import { live, planId, type RecipeRecord } from '~/kitchen/records';
import { ratingId, sampleRecipes } from '~/kitchen/sample';
import { check } from '~/kitchen/weave';
import { shareFn } from '~/lib/kitchen.functions';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/recipes/$id/')({
  validateSearch: (s: Record<string, unknown>): { for?: number } => (Number.isInteger(Number(s.for)) && Number(s.for) >= 1 && Number(s.for) <= 24 ? { for: Number(s.for) } : {}),
  head: ({ params }) => {
    const sample = sampleRecipes.find((r) => r.id === params.id);
    const title = sample?.text.split('\n')[0];
    return title
      ? seo({ title: `${title}: ${config.name}`, description: `${title}, drawn as a score: every pot, pan, and pair of hands, with US and metric amounts.`, path: `/recipes/${params.id}`, image: `/photos/${params.id}-960.webp` })
      : seo({ title: `Recipe: ${config.name}`, noindex: true });
  },
  component: RecipePage
});

function RecipePage() {
  const { id } = Route.useParams();
  const view = useView();
  const ready = useReady();
  const rec = view.byId[id];
  if (!rec || rec.deleted)
    return ready || !sampleRecipes.some((r) => r.id === id) ? (
      <NotFound title='That recipe isn’t in this kitchen'>It may have been taken out, or it lives in another kitchen.</NotFound>
    ) : (
      <Page />
    );
  return <Recipe key={id} view={view} rec={rec} />;
}

function Recipe({ view, rec }: { view: View; rec: RecipeRecord }) {
  const { id } = rec;
  const r = view.book.get(id)!;
  const search = Route.useSearch();
  const navigate = useNavigate();
  const browser = useReady();
  const [servings, setServings] = useState(search.for ?? r.servings);
  const [time, setTime] = useState(view.settings.dinnerTime);
  const [planning, setPlanning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const units = view.settings.units;
  const last = lastCooked(id, view.plans, view.day);
  const dishes = [{ id, text: rec.text, servings }];
  const score = scoreOf(dishes);
  const at = onDay(view.day, time);
  // Only the browser knows the time, so the server's page assumes there's enough.
  const v = browser && score.steps.length ? check(score, fullDishes(dishes), at, new Date()) : null;
  const eat = v && !v.ok ? v.offer : at;

  return (
    <Page>
      <article>
        <Versions view={view} rec={rec} />
        <div className='grid lg:grid-cols-[1fr_1.1fr]'>
          <div className='page flex flex-col justify-center py-9 lg:py-14'>
            <p className='text-lg font-semibold'>{r.tags.map((t) => t.replace(/^./, (c) => c.toUpperCase())).join(', ')}</p>
            <h1 className='mt-2 text-[clamp(2.9rem,6vw,5.75rem)]'>{r.title}</h1>
            {r.note ? <p className='mt-5 max-w-xl text-2xl leading-snug'>{r.note}</p> : null}
            <p className='mt-5 text-lg'>
              {last ? `Last cooked ${ago(last, view.day)}, on ${dayName(last)}, ${monthDay(last)}.` : 'Not cooked yet.'}
              {r.source ? (
                <>
                  {' '}
                  From{' '}
                  {r.source.url ? (
                    <a href={r.source.url} target='_blank' rel='noopener noreferrer nofollow' className='link'>
                      {r.source.name}
                    </a>
                  ) : (
                    r.source.name
                  )}
                  .
                </>
              ) : null}
            </p>
            <div className='no-print mt-7 flex flex-wrap gap-3'>
              {score.steps.length ? (
                <Button
                  size='big'
                  variant='hot'
                  onClick={() => {
                    startCooking(dishes, time, null);
                    void navigate({ to: '/cook' });
                  }}
                >
                  Start cooking
                </Button>
              ) : null}
              <Button size='big' variant='outline' onClick={() => setPlanning(true)}>
                Put on the week
              </Button>
            </div>
            <div className='no-print mt-5 flex flex-wrap gap-x-6'>
              <Link to='/recipes/$id/edit' params={{ id }} className='link inline-flex min-h-11 items-center'>
                Edit
              </Link>
              {config.features.sharing ? (
                <button type='button' className='link min-h-11' onClick={() => setSharing(true)}>
                  {rec.shareToken ? 'Shared by link' : 'Share'}
                </button>
              ) : null}
              <button type='button' className='link min-h-11' onClick={() => window.print()}>
                Print
              </button>
              <button
                type='button'
                className='link min-h-11'
                onClick={() => {
                  editWithUndo(`${r.title} is out of the kitchen.`, [{ kind: 'recipe', id, fields: { deleted: true } }]);
                  void navigate({ to: '/recipes' });
                }}
              >
                Delete
              </button>
            </div>
            <PhotoCredit name={rec.photo} className='mt-4' />
          </div>
          <Photo name={rec.photo} title={r.title} sizes='(min-width: 1024px) 52vw, 100vw' first className='h-[72vw] max-h-[34rem] w-full max-lg:order-first lg:h-full lg:max-h-[46rem] lg:min-h-[36rem]' />
        </div>
        <RecipeBody
          id={id}
          text={rec.text}
          recipe={r}
          servings={servings}
          units={units}
          ready={eat}
          controls={
            <>
              <div>
                <p className='mb-1.5 font-semibold'>People</p>
                <Stepper label='people' value={servings} onChange={setServings} />
              </div>
              <div>
                <p className='mb-1.5 font-semibold'>Ready at</p>
                <TimeInput label='Ready at' value={time} onChange={setTime} />
              </div>
              {v && !v.ok ? (
                <p className='basis-full'>
                  {at.getTime() < Date.now() ? `${clock(at)} has passed.` : v.why} The times are for <b className='text-tomato'>{clock(v.offer)}</b>, if you start now.
                </p>
              ) : null}
            </>
          }
        />
        <Said view={view} rec={rec} />
      </article>
      {planning ? <PlanIt view={view} id={id} title={r.title} onClose={() => setPlanning(false)} /> : null}
      {sharing ? <Share rec={rec} title={r.title} onClose={() => setSharing(false)} /> : null}
    </Page>
  );
}

function PlanIt({ view, id, title, onClose }: { view: View; id: string; title: string; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title='Which day?' intro={`${title} goes on the day you choose. If a dinner is there already, they’re cooked together.`}>
      <ul className='rim'>
        {Array.from({ length: 14 }, (_, i) => addDays(view.day, i)).map((d) => {
          const p = view.plans.find((x) => x.id === planId(d));
          return (
            <li key={d}>
              <button
                type='button'
                className='flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 border-b border-rim py-2 text-left text-lg hover:bg-basin'
                onClick={() => {
                  planRecipe(id, planId(d));
                  onClose();
                }}
              >
                <span>
                  <b>{d === view.day ? 'Tonight' : dayName(d)}</b>, {monthDay(d)}
                </span>
                <span className={p ? 'text-slate' : 'font-semibold text-cobalt'}>{p ? (p.kind === 'takeout' ? `Takeout${p.label ? `: ${p.label}` : ''}` : p.recipeIds.map((r) => view.book.get(r)?.title).join(' and ')) : 'Empty'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

function Share({ rec, title, onClose }: { rec: RecipeRecord; title: string; onClose: () => void }) {
  const { kitchen } = useKitchen();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const link = rec.shareToken ? `${location.origin}/r/${rec.shareToken}` : '';
  const turn = async (on: boolean) => {
    setBusy(true);
    setError('');
    try {
      await syncNow();
      const r = await shareFn({ data: { kitchenId: kitchen!.id, recipeId: rec.id, on } });
      if (!r.ok) setError(r.message);
      await syncNow();
    } catch {
      setError('There’s no signal. Try again in a moment.');
    }
    setBusy(false);
  };
  return (
    <Dialog open onClose={onClose} title={`Share ${title}`} intro='A public page with the recipe and nothing else: not your kitchen, your plan, your notes, or your ratings.'>
      {!kitchen ? (
        <div className='space-y-4'>
          <p>The page needs somewhere to live, so sharing takes an account. Everything in this browser comes along.</p>
          <div className='flex flex-wrap gap-3'>
            <Link to='/sign-up' className='btn btn-main'>
              Create an account
            </Link>
            <Link to='/sign-in' className='btn'>
              Sign in
            </Link>
          </div>
        </div>
      ) : link ? (
        <div className='space-y-4'>
          <Input readOnly aria-label='The link' value={link} onFocus={(e) => e.target.select()} />
          <div className='flex flex-wrap gap-3'>
            <Button onClick={() => void navigator.clipboard.writeText(link).then(() => toast('Link copied.'), () => toast.error('Select the link and copy it by hand.'))}>Copy the link</Button>
            <Button variant='outline' disabled={busy} onClick={() => void turn(false)}>
              {busy ? 'Turning it off…' : 'Turn the link off'}
            </Button>
          </div>
          <p className='hint'>Anyone with the link can read it. Search engines are asked not to list it.</p>
        </div>
      ) : (
        <Button size='big' disabled={busy} onClick={() => void turn(true)}>
          {busy ? 'Making the link…' : 'Make a link'}
        </Button>
      )}
      {error ? (
        <p role='alert' className='mt-4 font-semibold text-tomato'>
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

/** 2 people edited at once: both texts are here until someone chooses. */
function Versions({ view, rec }: { view: View; rec: RecipeRecord }) {
  const navigate = useNavigate();
  const other = view.records.find((r) => r.versionOf === rec.id) ?? (rec.versionOf ? view.records.find((r) => r.id === rec.versionOf) : undefined);
  if (!other) return null;
  const mineIsNew = rec.versionOf === other.id;
  const version = mineIsNew ? rec : other;
  const original = mineIsNew ? other : rec;
  return (
    <div role='status' className='page flex flex-wrap items-center gap-x-6 gap-y-3 bg-cobalt py-4 text-on'>
      <p className='min-w-64 flex-1 text-lg'>
        <b>2 versions of this recipe.</b> {version.versionBy ?? 'Someone'} changed it while someone else did. Nothing was lost. You’re reading {mineIsNew ? `${version.versionBy ?? 'the second'}’s version` : 'the first one saved'}.
      </p>
      <div className='flex flex-wrap gap-2'>
        <Link to='/recipes/$id' params={{ id: other.id }} className='btn btn-small'>
          Read the other
        </Link>
        <button
          type='button'
          className='btn btn-small'
          onClick={() => {
            editWithUndo('Kept 1 version.', [
              ...(mineIsNew ? [{ kind: 'recipe' as const, id: original.id, fields: { text: rec.text, photo: rec.photo } }] : []),
              { kind: 'recipe', id: version.id, fields: { deleted: true } }
            ]);
            if (mineIsNew) void navigate({ to: '/recipes/$id', params: { id: original.id }, replace: true });
          }}
        >
          Keep only this
        </button>
        <button type='button' className='btn btn-small' onClick={() => editWithUndo('Both stay, as 2 recipes.', [{ kind: 'recipe', id: version.id, fields: { versionOf: null, versionBy: null } }])}>
          Keep both
        </button>
      </div>
    </div>
  );
}

/** What the household says: a rating each, and notes with dates. */
function Said({ view, rec }: { view: View; rec: RecipeRecord }) {
  const { tables } = useKitchen();
  const people = view.settings.people.length ? view.settings.people : ['Me'];
  const logs = live(tables.log).filter((l) => l.recipeId === rec.id);
  const notes = logs.filter((l) => l.kind === 'note' && l.text).sort((a, b) => b.date.localeCompare(a.date));
  const [who, setWho] = useState(people[0]!);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!people.includes(who)) setWho(people[0]!);
  }, [people, who]);
  return (
    <div className='page mt-16 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(19rem,1fr)_1.7fr]'>
      <section aria-label='Ratings'>
        <h2 className='rim pt-4 text-4xl'>Would you eat it again?</h2>
        <ul className='mt-3'>
          {people.map((p) => (
            <li key={p} className='flex items-center justify-between gap-4 border-b border-rim py-1.5'>
              <span className='text-xl font-semibold'>{p}</span>
              <Stars who={p} value={tables.log[ratingId(rec.id, p)]?.stars ?? 0} onChange={(stars) => edit([{ kind: 'log', id: ratingId(rec.id, p), fields: { recipeId: rec.id, kind: 'rating', who: p, stars, date: view.day, deleted: false } }])} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-label='Notes'>
        <h2 className='rim pt-4 text-4xl'>Notes</h2>
        <ul className='mt-2'>
          {notes.map((n) => (
            <li key={n.id} className='group border-b border-rim py-4'>
              <p className='font-heading text-2xl leading-snug'>{n.text}</p>
              <p className='mt-1 flex items-center justify-between gap-4'>
                <span>
                  {n.who ? `${n.who}, ` : ''}
                  {fullDate(n.date)}
                </span>
                <button type='button' className='link no-print min-h-11' onClick={() => editWithUndo('Note deleted.', [{ kind: 'log', id: n.id, fields: { deleted: true } }])}>
                  Delete
                </button>
              </p>
            </li>
          ))}
          {notes.length ? null : <li className='py-4 text-lg'>No notes yet. The best kind is what you’d change next time.</li>}
        </ul>
        <form
          className='no-print mt-5 space-y-3'
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            edit([{ kind: 'log', id: crypto.randomUUID(), fields: { recipeId: rec.id, kind: 'note', who, text: text.trim(), date: view.day } }]);
            setText('');
          }}
        >
          <Field label='Add a note'>
            <Textarea rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder='Double the garlic' />
          </Field>
          <div className='flex flex-wrap items-center gap-3'>
            {people.length <= 4 ? <Choice label='Who says so' value={who} onChange={setWho} options={people.map((p) => ({ value: p, label: p }))} /> : <Select aria-label='Who says so' className='w-auto' value={who} onChange={(e) => setWho(e.target.value)}>{people.map((p) => <option key={p}>{p}</option>)}</Select>}
            <Button type='submit' disabled={!text.trim()}>
              Save the note
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
