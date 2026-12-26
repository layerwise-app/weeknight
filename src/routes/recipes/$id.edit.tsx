import { useRef, useState } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { edit, readRecipe, useBook, useReady } from '~/client/store';
import { CancelLink, Editor } from '~/components/editor';
import { NotFound } from '~/components/NotFound';
import { Page } from '~/components/shell';
import type { RecipeRecord } from '~/kitchen/records';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/recipes/$id/edit')({
  head: () => seo({ title: `Edit a recipe: ${config.name}`, noindex: true }),
  component: EditRecipe
});

function EditRecipe() {
  const { id } = Route.useParams();
  const { byId } = useBook();
  const ready = useReady();
  const rec = byId[id];
  if (!ready) return <Page className='min-h-svh' />;
  if (!rec || rec.deleted) return <NotFound title='That recipe isn’t in this kitchen' />;
  return <Edit key={id} rec={rec} />;
}

function Edit({ rec }: { rec: RecipeRecord }) {
  const navigate = useNavigate();
  const [text, setText] = useState(rec.text);
  const [photo, setPhoto] = useState(rec.photo);
  const opened = useRef(rec.text);
  const changed = rec.text !== opened.current;
  return (
    <Page>
      <div className='page pt-9'>
        <h1 className='text-5xl md:text-6xl'>Edit the recipe</h1>
        {changed ? (
          <p role='status' className='mt-3 border-l-[8px] border-tomato pl-4 text-lg'>
            Someone saved a change to this recipe while you were here.{' '}
            <button type='button' className='link' onClick={() => ((opened.current = rec.text), setText(rec.text))}>
              Take theirs
            </button>{' '}
            or go on: when you save, both versions are kept.
          </p>
        ) : null}
      </div>
      <Editor
        text={text}
        onText={setText}
        photo={photo}
        onPhoto={setPhoto}
        saveLabel='Save the changes'
        cancel={<CancelLink id={rec.id} />}
        onSave={() => {
          const next = text.trim();
          if (changed && next !== rec.text) {
            // Theirs is already here, so this becomes a second version.
            const id = crypto.randomUUID();
            edit([{ kind: 'recipe', id, fields: { text: next, photo, createdAt: Date.now(), versionOf: rec.id, versionBy: null } }]);
            void navigate({ to: '/recipes/$id', params: { id } });
            return;
          }
          const fields = { ...(next !== rec.text ? { text: next } : {}), ...(photo !== rec.photo ? { photo } : {}) };
          if (Object.keys(fields).length) edit([{ kind: 'recipe', id: rec.id, fields }]);
          toast(`${readRecipe(next).title} is saved.`);
          void navigate({ to: '/recipes/$id', params: { id: rec.id } });
        }}
      />
    </Page>
  );
}
