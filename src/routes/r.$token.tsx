import { useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { edit, readRecipe, useSettings } from '~/client/store';
import { Stepper } from '~/components/bits';
import { NotFound } from '~/components/NotFound';
import { Photo, PhotoCredit } from '~/components/photo';
import { RecipeBody } from '~/components/recipe';
import { Page } from '~/components/shell';
import { Button } from '~/components/ui/button';
import { readSharedFn } from '~/lib/kitchen.functions';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/r/$token')({
  loader: ({ params }) => readSharedFn({ data: { token: params.token } }),
  head: ({ loaderData }) => {
    const h = seo({ title: loaderData ? `${loaderData.title}: ${config.name}` : `Recipe: ${config.name}`, noindex: true });
    return { ...h, meta: [...h.meta, { name: 'referrer', content: 'no-referrer' }] };
  },
  component: SharedPage
});

function SharedPage() {
  const shared = Route.useLoaderData();
  const navigate = useNavigate();
  const { units } = useSettings();
  const text = shared
    ? [
        shared.title,
        `Serves: ${shared.servings}`,
        ...(shared.makes ? [`Makes: ${shared.makes}`] : []),
        ...(shared.source ? [`Source: ${shared.source.name}${shared.source.url ? `, ${shared.source.url}` : ''}`] : []),
        '',
        'Ingredients',
        ...shared.ingredients,
        '',
        'Steps',
        ...shared.steps
      ].join('\n')
    : '';
  const recipe = readRecipe(text);
  const [servings, setServings] = useState(shared?.servings ?? 4);
  if (!shared) return <NotFound title='This recipe isn’t shared anymore'>The person who shared it turned the link off, or the address has a typo.</NotFound>;
  const own = shared.photo && !shared.photo.includes(':') ? shared.photo : null;
  return (
    <Page>
      <article>
        <div className={shared.photo ? 'grid lg:grid-cols-[1.1fr_1fr]' : ''}>
          {shared.photo ? <Photo name={shared.photo} title={shared.title} sizes='(min-width: 1024px) 52vw, 100vw' first className='h-[72vw] max-h-[34rem] w-full lg:h-[38rem] lg:max-h-none' /> : null}
          <div className='page flex flex-col justify-center py-10'>
            <p className='text-lg font-semibold'>A recipe someone shared with you</p>
            <h1 className='mt-2 text-[clamp(2.9rem,6vw,5.75rem)]'>{shared.title}</h1>
            {shared.source ? (
              <p className='mt-4 text-lg'>
                From{' '}
                {shared.source.url?.startsWith('https://') ? (
                  <a href={shared.source.url} target='_blank' rel='noopener noreferrer nofollow' className='link'>
                    {shared.source.name}
                  </a>
                ) : (
                  shared.source.name
                )}
              </p>
            ) : null}
            <div className='no-print mt-7 flex flex-wrap items-center gap-4'>
              <Button
                size='big'
                onClick={() => {
                  const id = crypto.randomUUID();
                  edit([{ kind: 'recipe', id, fields: { text, photo: own, createdAt: Date.now() } }]);
                  toast(`${shared.title} is in your kitchen.`);
                  void navigate({ to: '/recipes/$id', params: { id } });
                }}
              >
                Keep it in my kitchen
              </Button>
              <Link to='/' className='link'>
                What is {config.name}?
              </Link>
            </div>
            <PhotoCredit name={shared.photo} className='mt-4' />
          </div>
        </div>
        <RecipeBody
          id='shared'
          text={text}
          recipe={recipe}
          servings={servings}
          units={units}
          ready={null}
          controls={
            <div>
              <p className='mb-1.5 font-semibold'>People</p>
              <Stepper label='people' value={servings} onChange={setServings} />
            </div>
          }
        />
      </article>
    </Page>
  );
}
