import { useEffect, useState } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { edit, readRecipe } from '~/client/store';
import { CancelLink, Editor } from '~/components/editor';
import { Page } from '~/components/shell';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/recipes/new')({
  head: () => seo({ title: `Add a recipe: ${config.name}`, noindex: true }),
  component: NewRecipe
});

// A recipe typed on a phone shouldn't vanish with the tab.
const DRAFT = 'weeknight:draft';

function NewRecipe() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT);
      if (saved) setText((t) => t || saved);
    } catch {
      // No storage, no draft.
    }
  }, []);
  const write = (t: string) => {
    setText(t);
    try {
      if (t.trim()) localStorage.setItem(DRAFT, t);
      else localStorage.removeItem(DRAFT);
    } catch {
      // Same.
    }
  };
  const save = () => {
    const id = crypto.randomUUID();
    edit([{ kind: 'recipe', id, fields: { text: text.trim(), photo, createdAt: Date.now() } }]);
    write('');
    toast(`${readRecipe(text.trim()).title} is in the kitchen.`);
    void navigate({ to: '/recipes/$id', params: { id } });
  };
  return (
    <Page>
      <div className='page pt-9'>
        <h1 className='text-5xl md:text-7xl'>Add a recipe</h1>
      </div>
      <Editor web text={text} onText={write} photo={photo} onPhoto={setPhoto} onSave={save} saveLabel='Save the recipe' cancel={<CancelLink />} />
    </Page>
  );
}
