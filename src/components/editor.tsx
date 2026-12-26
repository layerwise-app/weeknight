import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { scoreOf, wordsFor } from '~/client/actions';
import { addPhoto } from '~/client/photos';
import { readRecipe, useKitchen } from '~/client/store';
import { aisleOf, scaleIngredient, type Ingredient } from '~/kitchen/ingredient';
import { duration, laneKind, parseStep, replaceLine, stepLine, type Line, type Recipe, type Step } from '~/kitchen/recipe';
import { busyText } from '~/kitchen/weave';
import { importUrlFn } from '~/lib/kitchen.functions';
import { cn } from '~/lib/utils';
import { config } from '~/weeknight.config';
import { Stepper } from './bits';
import { Photo } from './photo';
import { ScoreView } from './score';
import { Button } from './ui/button';
import { Field, Input, Textarea } from './ui/input';

const HELP = `Lemon beans on toast
Serves: 2

Ingredients
1 (15 oz) can white beans, drained
2 cloves garlic, sliced
2 tbsp olive oil
1/2 lemon
2 thick slices of bread

Steps
[Small pan 8 in, 6 min, hands] Cook {2 cloves garlic} in {2 tbsp olive oil} until gold. Add the beans and warm them through.
[Oven 450 F, 5 min, alone, meanwhile] Toast the bread.
[Hands, 1 min] Squeeze in {1/2 lemon}. Pile the beans on the toast.`;

/** Sets a line like "Serves: 4" under the title, or takes it away. */
function setTop(text: string, key: string, value: string): string {
  const lines = text.split('\n');
  const stop = lines.findIndex((l) => /^\s*(ingredients?|steps?|method|directions?|instructions?)\s*:?\s*$/i.test(l));
  const at = lines.findIndex((l, i) => (stop < 0 || i < stop) && new RegExp(`^\\s*(${key})\\s*:`, 'i').test(l));
  const name = key.split('|')[0]!.replace(/^./, (c) => c.toUpperCase());
  if (at >= 0) {
    if (value) lines[at] = `${name}: ${value}`;
    else lines.splice(at, 1);
  } else if (value) lines.splice(Math.max(1, lines.findIndex((l) => l.trim()) + 1), 0, `${name}: ${value}`);
  return lines.join('\n');
}

/** Paste on the left, watch it become a recipe on the right. Both sides edit the same text. */
export function Editor({ text, onText, photo, onPhoto, onSave, saveLabel, busyWith, cancel, web = false }: { text: string; onText: (t: string) => void; photo: string | null; onPhoto: (p: string | null) => void; onSave: () => void; saveLabel: string; busyWith?: string; cancel: React.ReactNode; web?: boolean }) {
  const r = readRecipe(text);
  const empty = !text.trim();
  const area = useRef<HTMLTextAreaElement>(null);
  const show = (line: number) => {
    const el = area.current;
    if (!el) return;
    const lines = text.split('\n');
    const from = lines.slice(0, line).join('\n').length + (line ? 1 : 0);
    el.focus();
    el.setSelectionRange(from, from + (lines[line]?.length ?? 0));
    el.scrollTop = (line / Math.max(1, lines.length)) * el.scrollHeight - el.clientHeight / 3;
  };
  const tooLong = text.length > config.limits.recipeText;

  return (
    <div className='page mt-7 grid gap-x-12 gap-y-10 lg:grid-cols-[1fr_1.15fr]'>
      <section aria-label='The text' className='min-w-0'>
        <div className='lg:sticky lg:top-4'>
          {web && config.features.importFromWeb ? <FromWeb onText={onText} /> : null}
          <Field label={web ? 'Or paste the recipe here' : 'The recipe, as text'} error={tooLong ? 'That’s longer than 20,000 characters. Take out what isn’t the recipe.' : undefined}>
            <Textarea ref={area} spellCheck={false} value={text} onChange={(e) => onText(e.target.value)} placeholder={HELP} className='h-[58vh] min-h-96 resize-y text-[1.05rem] leading-[1.6] lg:h-[calc(100vh-17rem)]' />
          </Field>
          <details className='mt-3'>
            <summary className='min-h-11 cursor-pointer content-center font-semibold text-cobalt'>How to say which pot, and for how long</summary>
            <div className='space-y-2 border-l-4 border-rim pl-4'>
              <p>
                Start a step with brackets: <b>[Soup pot 5 qt, 20 min, alone]</b>. “Alone” means it gets on by itself, “hands” means it needs you.
              </p>
              <p>
                Add <b>meanwhile</b> when it can happen beside the step before it, or <b>after 2</b> when it only waits for step 2. “By size” lets the time grow with the food.
              </p>
              <p>
                Put amounts in braces, like <b>{'{2 tbsp olive oil}'}</b>, and they change with the number of people. Without any of this, we read the pot and the time from your words.
              </p>
            </div>
          </details>
        </div>
      </section>

      <section aria-label='The recipe it becomes' className='min-w-0'>
        {empty ? (
          <div className='flex flex-col items-center gap-5 bg-basin px-6 py-16 text-center'>
            <span className='plate block w-44' aria-hidden />
            <h2 className='text-3xl'>Your recipe appears here</h2>
            <p className='max-w-sm text-lg'>Paste it any way you have it. The title goes first, then what’s in it, then what to do.</p>
          </div>
        ) : (
          <>
            <h2 className='text-5xl'>{r.title}</h2>
            <div className='mt-5 flex flex-wrap items-end gap-x-6 gap-y-4'>
              <div>
                <p className='mb-1.5 font-semibold'>Serves</p>
                <Stepper label='people' value={r.servings} max={50} onChange={(n) => onText(setTop(text, 'serves|servings', String(n)))} />
              </div>
              <Field label='Tags' className='min-w-52 flex-1'>
                <Commit value={r.tags.join(', ')} placeholder='soup, quick' onCommit={(v) => onText(setTop(text, 'tags', v))} />
              </Field>
            </div>
            <Field label='A short, honest note' className='mt-4'>
              <Commit value={r.note ?? ''} placeholder='Double the garlic' onCommit={(v) => onText(setTop(text, 'note', v))} />
            </Field>
            {config.features.photos ? <PhotoField photo={photo} title={r.title} onPhoto={onPhoto} /> : null}
            <Unread recipe={r} show={show} />
            <h3 className='rim mt-9 pt-4 text-3xl'>
              {r.ingredients.filter((i) => !i.heading).length} ingredients
            </h3>
            {r.ingredients.length ? (
              <ul>
                {r.ingredients.map((i) => (
                  <IngredientRow key={i.line} i={i} onLine={(v) => onText(replaceLine(text, i.line, v))} />
                ))}
              </ul>
            ) : (
              <p className='py-4'>None yet. Put a line that says “Ingredients” above them if we miss them.</p>
            )}
            <h3 className='rim mt-9 pt-4 text-3xl'>{r.steps.length} {r.steps.length === 1 ? 'step' : 'steps'}</h3>
            {r.steps.length ? (
              <ol>
                {r.steps.map((s) => (
                  <StepRow key={s.line} s={s} lanes={[...new Set(['Hands', 'Oven', 'Rest', ...r.steps.map((x) => x.lane)])]} onLine={(v) => onText(replaceLine(text, s.line, v))} />
                ))}
              </ol>
            ) : (
              <p className='py-4'>None yet. Put a line that says “Steps” above them if we miss them.</p>
            )}
            {r.steps.length ? <Live text={text} servings={r.servings} /> : null}
          </>
        )}
        <div className='sticky bottom-[3.9rem] z-20 mt-9 flex flex-wrap items-center gap-3 border-t-4 border-cobalt bg-enamel py-4 md:bottom-0'>
          <Button size='big' disabled={empty || tooLong || Boolean(busyWith)} onClick={onSave}>
            {busyWith ?? saveLabel}
          </Button>
          {cancel}
        </div>
      </section>
    </div>
  );
}

function FromWeb({ onText }: { onText: (t: string) => void }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState<{ busy?: boolean; error?: string; from?: string }>({});
  return (
    <form
      className='mb-6'
      onSubmit={async (e) => {
        e.preventDefault();
        setState({ busy: true });
        try {
          const address = /^[a-z]+:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
          const r = await importUrlFn({ data: { url: address } });
          if (!r.ok) return setState({ error: r.message });
          onText(r.value.text);
          setState({ from: r.value.name });
        } catch {
          setState({ error: 'We couldn’t reach our own server. Check your signal and try again.' });
        }
      }}
    >
      <label htmlFor='web' className='mb-1.5 block font-semibold'>
        From a web address
      </label>
      <div className='flex gap-2'>
        <Input id='web' inputMode='url' autoCapitalize='none' autoCorrect='off' placeholder='https://' value={url} aria-invalid={Boolean(state.error)} aria-describedby='web-says' onChange={(e) => setUrl(e.target.value)} />
        <Button type='submit' className='shrink-0 whitespace-nowrap' disabled={!url.trim() || state.busy}>
          {state.busy ? 'Reading…' : 'Read it'}
        </Button>
      </div>
      <p id='web-says' role={state.error ? 'alert' : 'status'} className={cn('mt-1.5', state.error ? 'font-semibold text-tomato' : 'hint')}>
        {state.error ?? (state.from ? `Read from ${state.from}. Look it over, then save it. Their photos stay with them, so add your own.` : 'We read only the recipe data a site publishes for search engines, and keep its name and link.')}
      </p>
    </form>
  );
}

function PhotoField({ photo, title, onPhoto }: { photo: string | null; title: string; onPhoto: (p: string | null) => void }) {
  const { kitchen } = useKitchen();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  return (
    <div className='mt-5 flex flex-wrap items-center gap-5'>
      <Photo name={photo} title={title} sizes='200px' className='h-32 w-48' />
      <div>
        <input
          ref={input}
          type='file'
          accept='image/jpeg,image/png,image/webp'
          className='sr-only'
          tabIndex={-1}
          aria-label='Choose a photo'
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setState({ busy: true });
            try {
              onPhoto(await addPhoto(file, kitchen?.id ?? null));
              setState({});
            } catch (x) {
              setState({ error: x instanceof Error && x.message.length < 200 ? x.message : 'That didn’t work. Try again.' });
            }
          }}
        />
        <div className='flex flex-wrap gap-2'>
          <Button variant='outline' disabled={state.busy} onClick={() => input.current?.click()}>
            {state.busy ? 'Adding…' : photo ? 'Change the photo' : 'Add a photo'}
          </Button>
          {photo ? (
            <button type='button' className='link min-h-11 px-2' onClick={() => onPhoto(null)}>
              Remove
            </button>
          ) : null}
        </div>
        {state.error ? (
          <p role='alert' className='mt-2 max-w-sm font-semibold text-tomato'>
            {state.error}
          </p>
        ) : (
          <p className='hint mt-2 max-w-sm'>JPEG, PNG, or WebP up to 10 MB. It’s made smaller here, and its location data is removed.</p>
        )}
      </div>
    </div>
  );
}

/** What wasn't understood. Every line is kept, whatever happens. */
function Unread({ recipe, show }: { recipe: Recipe; show: (line: number) => void }) {
  if (!recipe.problems.length)
    return (
      <p role='status' className='mt-6 border-l-[8px] border-parsley pl-4 text-lg font-semibold text-parsley'>
        Every line is understood.
      </p>
    );
  return (
    <div role='status' className='mt-6 border-l-[8px] border-tomato pl-4'>
      <p className='text-lg font-bold'>
        {recipe.problems.length} {recipe.problems.length === 1 ? 'line needs' : 'lines need'} a look. Nothing was dropped.
      </p>
      <ul>
        {recipe.problems.slice(0, 12).map((p, i) => (
          <li key={i} className='py-1'>
            <button type='button' className='link min-h-8 text-left' onClick={() => show(p.line)}>
              “{p.text.length > 70 ? `${p.text.slice(0, 70)}…` : p.text}”
            </button>{' '}
            {p.why}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** An input that tells its page only when you're done typing. */
function Commit({ value, onCommit, ...props }: { value: string; onCommit: (v: string) => void } & Omit<React.ComponentProps<'input'>, 'value' | 'onChange'>) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <Input {...props} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v.trim())} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
}

function IngredientRow({ i, onLine }: { i: Line<Ingredient>; onLine: (v: string | null) => void }) {
  const s = useMemo(() => scaleIngredient(i, 1), [i]);
  const aisle = i.known || i.aisle ? config.aisles.find((a) => a.id === aisleOf(i))?.name : null;
  return (
    <li className='grid gap-x-5 gap-y-1 border-b border-rim py-2.5 sm:grid-cols-[1.1fr_1fr] sm:items-center'>
      <Commit value={i.raw} aria-label='Ingredient line' onCommit={(v) => onLine(v || null)} />
      <p className={cn('leading-snug', i.question && 'text-tomato')}>
        {i.heading ? (
          'A heading'
        ) : (
          <>
            {s.main ? <span className='amount'>{s.main} </span> : null}
            <b>{s.item}</b>
            {s.side ? ` (${s.side})` : ''}
            {s.prep ? `, ${s.prep}` : ''}
            <span className={cn('block text-base', !i.question && 'text-slate')}>{i.question ?? (i.toTaste && !i.amount ? 'No amount needed' : aisle ?? 'Not in our list, so it goes under “Everything else”')}</span>
          </>
        )}
      </p>
    </li>
  );
}

const sizeRaw = (s: Step) => (s.temp ? `${s.temp} F` : s.size?.kind === 'quarts' ? `${s.size.n} qt` : s.size?.kind === 'inches' ? `${s.size.n} in` : s.size ? `${s.size.w}x${s.size.l} in` : '');

function StepRow({ s, lanes, onLine }: { s: Step; lanes: string[]; onLine: (v: string | null) => void }) {
  const list = useId();
  const [words, setWords] = useState(s.text);
  useEffect(() => setWords(s.text), [s.text]);
  const set = (next: Partial<Step>) => onLine(stepLine({ ...s, ...next }));
  return (
    <li className='border-b border-rim py-4'>
      <div className='grid grid-cols-2 gap-3 sm:grid-cols-[1.3fr_1fr_0.8fr_1.3fr]'>
        <Field label='Pot'>
          <Commit
            value={s.lane}
            list={list}
            onCommit={(lane) => {
              const kind = laneKind(lane || 'Hands');
              set({ lane: lane || 'Hands', kind, size: kind === 'heat' ? s.size : null, temp: kind === 'oven' ? (s.temp ?? 400) : null, hands: kind === 'hands' || (kind === 'heat' && s.hands) });
            }}
          />
          <datalist id={list}>
            {lanes.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>
        <Field label={s.kind === 'oven' ? 'Heat' : 'Size'}>
          <Commit
            value={sizeRaw(s)}
            disabled={s.kind === 'hands' || s.kind === 'rest'}
            placeholder={s.kind === 'oven' ? '425 F' : s.kind === 'heat' ? '5 qt' : 'None'}
            onCommit={(v) => {
              const p = parseStep(`[${s.lane} ${v}, 1 min] x`, 1, 0);
              set({ size: p.size, temp: s.kind === 'oven' ? (p.temp ?? s.temp) : null });
            }}
          />
        </Field>
        <Field label='Minutes'>
          <Commit value={String(s.minutes)} inputMode='numeric' className='num' onCommit={(v) => set({ minutes: Math.min(2880, Math.max(1, Math.round(Number(v)) || s.minutes)) })} />
        </Field>
        <Field label='Needs you'>
          <select className='field' disabled={s.kind === 'hands'} value={s.hands ? 'hands' : 'alone'} onChange={(e) => set({ hands: e.target.value === 'hands' })}>
            <option value='hands'>Yes, all the time</option>
            <option value='alone'>No, by itself</option>
          </select>
        </Field>
      </div>
      <Textarea aria-label={`Step ${s.n}`} rows={2} value={words} className='mt-3 field-sizing-content text-lg' onChange={(e) => setWords(e.target.value.replace(/\n/g, ' '))} onBlur={() => words !== s.text && (words.trim() ? set({ text: words.trim() }) : onLine(null))} />
      <label className='mt-1 inline-flex min-h-11 items-center gap-2.5 font-semibold'>
        <input type='checkbox' className='size-6 accent-cobalt' checked={s.meanwhile} disabled={s.n === 1} onChange={(e) => set({ meanwhile: e.target.checked, after: null })} />
        Can happen beside the step before it
      </label>
      {s.guessed.length ? <p className='hint'>We read the pot and the time from your words. Change them if we’re wrong.</p> : null}
    </li>
  );
}

function Live({ text, servings }: { text: string; servings: number }) {
  const dishes = [{ id: 'draft', text, servings }];
  const score = scoreOf(dishes);
  return (
    <div className='mt-9'>
      <h3 className='rim pt-4 text-3xl'>{duration(score.total)}, drawn</h3>
      <p className='mt-1 mb-3'>{busyText(score)}</p>
      <ScoreView score={score} ready={null} words={wordsFor(dishes, 'us')} />
    </div>
  );
}

export const CancelLink = ({ id }: { id?: string }) =>
  id ? (
    <Link to='/recipes/$id' params={{ id }} className='btn btn-big'>
      Leave it as it was
    </Link>
  ) : (
    <Link to='/recipes' className='btn btn-big'>
      Cancel
    </Link>
  );
