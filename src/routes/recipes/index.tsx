import { useMemo, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { scoreOf } from '~/client/actions';
import { useView, type View } from '~/client/view';
import { Photo } from '~/components/photo';
import { MiniScore } from '~/components/score';
import { Page } from '~/components/shell';
import { Button } from '~/components/ui/button';
import { Input, Select } from '~/components/ui/input';
import { ago } from '~/kitchen/dates';
import { lastCooked } from '~/kitchen/plan';
import { duration } from '~/kitchen/recipe';
import { searchRecipes, type Hit } from '~/kitchen/search';
import { photos } from '../../../content/photos';
import { cn } from '~/lib/utils';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

type Search = { q?: string; tag?: string; time?: number; have?: string[] };
export const Route = createFileRoute('/recipes/')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s.q === 'string' && s.q ? { q: s.q.slice(0, 80) } : {}),
    ...(typeof s.tag === 'string' && s.tag ? { tag: s.tag.slice(0, 40) } : {}),
    ...([30, 45, 60].includes(Number(s.time)) ? { time: Number(s.time) } : {}),
    ...(Array.isArray(s.have) && s.have.length ? { have: s.have.map((h) => String(h).slice(0, 40)).slice(0, config.limits.withIngredients) } : {})
  }),
  head: () => seo({ title: `Recipes: ${config.name}`, description: '28 recipes for ordinary evenings, each drawn as a score of pots, pans, and hands, with US and metric amounts.', path: '/recipes' }),
  component: RecipesPage
});

function RecipesPage() {
  const view = useView();
  const q = Route.useSearch();
  const navigate = useNavigate({ from: '/recipes/' });
  const [adding, setAdding] = useState('');
  const have = q.have ?? [];
  const set = (next: Partial<Search>) => void navigate({ search: (s) => ({ ...s, ...next }), replace: true, resetScroll: false });
  const tags = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of view.book.values()) for (const t of r.tags) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [view.book]);
  const hits = useMemo(() => searchRecipes(view.book, { text: q.q ?? '', tag: q.tag ?? null, maxMinutes: q.time ?? null, have }, view.totals), [view, q]);
  const filtered = Boolean(q.q || q.tag || q.time || have.length);
  const add = () => {
    const more = adding.split(',').map((x) => x.trim()).filter(Boolean);
    if (more.length) set({ have: [...new Set([...have, ...more])].slice(0, config.limits.withIngredients) });
    setAdding('');
  };

  return (
    <Page>
      <div className='page pt-9'>
        <div className='flex flex-wrap items-end justify-between gap-x-10 gap-y-4'>
          <h1 className='text-6xl md:text-7xl'>{view.records.length ? `${view.records.length} ${view.records.length === 1 ? 'recipe' : 'recipes'}` : 'Recipes'}</h1>
          {view.records.length ? (
            <Link to='/recipes/new' className='btn btn-main btn-big'>
              Add a recipe
            </Link>
          ) : null}
        </div>
        <div className={cn(!view.records.length && 'hidden')}>
          <div className='rim mt-7 grid grid-cols-2 gap-x-5 gap-y-5 pt-6 lg:grid-cols-[1.4fr_0.7fr_0.7fr_1.7fr]'>
            <label className='max-lg:col-span-2'>
              <span className='mb-1.5 block font-semibold'>Search</span>
              <Input type='search' placeholder='Name, ingredient, or tag' defaultValue={q.q ?? ''} key={q.q ? 'on' : 'off'} autoFocus={false} onChange={(e) => set({ q: e.target.value || undefined })} />
            </label>
            <label>
              <span className='mb-1.5 block font-semibold'>Kind</span>
              <Select value={q.tag ?? ''} onChange={(e) => set({ tag: e.target.value || undefined })}>
                <option value=''>Any</option>
                {tags.map(([t, n]) => (
                  <option key={t} value={t}>
                    {t} ({n})
                  </option>
                ))}
              </Select>
            </label>
            <label>
              <span className='mb-1.5 block font-semibold'>Time</span>
              <Select value={q.time ?? ''} onChange={(e) => set({ time: Number(e.target.value) || undefined })}>
                <option value=''>Any</option>
                <option value='30'>Up to 30 min</option>
                <option value='45'>Up to 45 min</option>
                <option value='60'>Up to 1 h</option>
              </Select>
            </label>
            <form
              className='max-lg:col-span-2'
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <label htmlFor='have' className='mb-1.5 block font-semibold'>
                What can I make with
              </label>
              <div className='flex gap-2'>
                <Input id='have' value={adding} disabled={have.length >= config.limits.withIngredients} placeholder={have.length >= config.limits.withIngredients ? '5 is the most' : 'cabbage, eggs'} onChange={(e) => setAdding(e.target.value)} />
                <Button type='submit' variant='outline' disabled={!adding.trim()}>
                  Add
                </Button>
              </div>
              {have.length ? (
                <ul className='mt-2 flex flex-wrap gap-2'>
                  {have.map((h) => (
                    <li key={h}>
                      <button type='button' className='btn btn-small' aria-label={`Remove ${h}`} onClick={() => set({ have: have.length > 1 ? have.filter((x) => x !== h) : undefined })}>
                        {h} <span aria-hidden>×</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </form>
          </div>
        </div>
      </div>
      {hits.length ? (
        <>
          {filtered ? (
            <p className='page mt-6 text-lg' role='status'>
              {hits.length} {hits.length === 1 ? 'recipe fits' : 'recipes fit'}.
            </p>
          ) : null}
          <ul className='page mt-8 gap-x-6 sm:columns-2 lg:columns-3 xl:columns-4'>
            {hits.map((h, i) => (
              <Item key={h.id} view={view} hit={h} first={i < 4} asked={have.length} />
            ))}
          </ul>
        </>
      ) : (
        <div className='page flex flex-col items-center gap-5 py-20 text-center'>
          <span className='plate block w-52' aria-hidden />
          <h2 className='text-4xl'>{view.records.length ? 'Nothing like that in this kitchen' : 'No recipes yet'}</h2>
          <p className='max-w-md text-lg'>{view.records.length ? 'Try 1 word, like “beans”, or take away a filter.' : 'Paste any recipe you like. It turns into ingredients, steps, and times by itself.'}</p>
          {view.records.length ? (
            <Button size='big' variant='outline' onClick={() => void navigate({ search: {} })}>
              Show all {view.records.length}
            </Button>
          ) : (
            <Link to='/recipes/new' className='btn btn-main btn-big'>
              Add your first recipe
            </Link>
          )}
        </div>
      )}
    </Page>
  );
}

function Item({ view, hit, first, asked }: { view: View; hit: Hit; first: boolean; asked: number }) {
  const rec = view.byId[hit.id]!;
  const r = view.book.get(hit.id)!;
  const last = lastCooked(hit.id, view.plans, view.day);
  const stars = view.rating(hit.id);
  const size = rec.photo && Object.hasOwn(photos, rec.photo) ? photos[rec.photo]!.size : null;
  const score = scoreOf([{ id: hit.id, text: rec.text, servings: r.servings }]);
  return (
    <li className='mb-10 break-inside-avoid'>
      <Link to='/recipes/$id' params={{ id: hit.id }} className='group block'>
        <span className='block w-full overflow-hidden' style={{ aspectRatio: size ? Math.max(0.78, Math.min(1.5, size[0] / size[1])) : 1.4 }}>
          <Photo name={rec.photo} title={r.title} first={first} sizes='(min-width: 1280px) 24vw, (min-width: 1024px) 32vw, (min-width: 640px) 48vw, 100vw' className='size-full' />
        </span>
        <span className='mt-3 block font-heading text-[1.75rem] leading-[1.08] text-balance group-hover:text-cobalt'>{r.title}</span>
        {score.steps.length ? (
          <span className='mt-3 mb-2 block'>
            <MiniScore score={score} />
          </span>
        ) : null}
        <span className='block leading-snug'>
          <b>{duration(view.totals(hit.id))}</b>, {last ? `cooked ${ago(last, view.day)}` : 'not cooked yet'}
          {stars ? `, ${Math.round(stars * 10) / 10} of 5` : ''}
        </span>
        {asked ? (
          <span className={cn('mt-0.5 block font-semibold', hit.missing.length ? 'text-slate' : 'text-parsley')}>
            {hit.missing.length ? `Uses ${hit.have.join(' and ')}, not ${hit.missing.join(' or ')}` : `Uses ${asked === 1 ? 'it' : `all ${asked}`}`}
          </span>
        ) : null}
      </Link>
    </li>
  );
}
