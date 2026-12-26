import { useState } from 'react';
import { useLocation } from '@tanstack/react-router';
import { toast } from 'sonner';
import { current, edit, jot, useKitchen, useReady } from '~/client/store';
import { bringBack, clearChanges, ownCount, ownIn, remember, type ClearMode, type Own } from '~/kitchen/clear';
import { dayName, fullDate, monthDay, today } from '~/kitchen/dates';
import { live } from '~/kitchen/records';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const some = (names: string[]) => names.slice(0, 3).join(', ') + (names.length > 3 ? `, and ${names.length - 3} more` : '');

function restore() {
  const { cleared, tables } = current();
  if (!cleared) return;
  edit(bringBack(tables, cleared));
  jot({ cleared: undefined });
  toast('It’s all back.');
}

function clearKitchen(mode: ClearMode, keepOwn: boolean) {
  const s = current();
  const changes = clearChanges(s.tables, mode, keepOwn, s.day);
  if (!changes.length) return void toast('There was nothing left to clear.');
  const cleared = remember(s.tables, changes, today());
  edit(changes);
  jot({ cleared, offer: false });
  toast(mode === 'empty' ? 'The kitchen is yours to fill.' : 'The recipes stay. The rest is yours to fill.', { duration: 15_000, action: { label: 'Undo', onClick: restore } });
}

function Yours({ own }: { own: Own }) {
  const lines = [
    own.recipes.length ? `${count(own.recipes.length, 'recipe')}: ${some(own.recipes)}` : '',
    own.dinners.length ? `${count(own.dinners.length, 'planned meal')}: ${some(own.dinners.map((d) => `${dayName(d)}, ${monthDay(d)}`))}` : '',
    own.notes ? count(own.notes, 'note') : '',
    own.ratings ? count(own.ratings, 'rating') : '',
    own.people.length ? `${count(own.people.length, 'person', 'people')} at the table: ${some(own.people)}` : '',
    own.items.length ? `${count(own.items.length, 'thing')} on the list: ${some(own.items)}` : ''
  ].filter(Boolean);
  return (
    <ul className='rim'>
      {lines.map((l) => (
        <li key={l} className='border-b border-rim py-2.5 text-lg'>
          {l}
        </li>
      ))}
    </ul>
  );
}

/** The 2 ways to start. Asks first when something in the way isn't the sample's. */
export function StartChoices({ onDone }: { onDone?: () => void }) {
  const ready = useReady();
  const [ask, setAsk] = useState<{ mode: ClearMode; own: Own; keeps: boolean } | null>(null);
  const run = (mode: ClearMode, keepOwn: boolean) => {
    clearKitchen(mode, keepOwn);
    setAsk(null);
    onDone?.();
  };
  const choose = (mode: ClearMode) => {
    const s = current();
    const own = ownIn(s.tables, mode, s.day);
    if (ownCount(own)) setAsk({ mode, own, keeps: clearChanges(s.tables, mode, true, s.day).length > 0 });
    else run(mode, true);
  };
  if (ask)
    return (
      <div role='group' aria-label='Before anything is cleared'>
        <p className='mb-4 text-xl font-semibold' role='alert'>
          You added or changed some of this:
        </p>
        <Yours own={ask.own} />
        <div className='mt-6 flex flex-wrap gap-3'>
          {ask.keeps ? (
            <Button size='big' onClick={() => run(ask.mode, true)}>
              Keep mine, clear the sample
            </Button>
          ) : null}
          <Button size='big' variant='hot' onClick={() => run(ask.mode, false)}>
            Clear mine too
          </Button>
          <Button size='big' variant='outline' onClick={() => setAsk(null)}>
            Go back
          </Button>
        </div>
        {ask.keeps && ask.mode === 'empty' ? <p className='hint mt-4'>Sample recipes that your meals or notes use stay too.</p> : null}
      </div>
    );
  return (
    <ul className='rim'>
      {(
        [
          ['empty', 'Start with an empty kitchen', 'No recipes, no plan, no people, no notes. Your store and what’s always in the pantry stay set up.'],
          ['recipes', 'Keep the recipes, clear the plan, people, and notes', 'You get the recipes to cook from. The household, its week, and its ratings go.']
        ] as const
      ).map(([mode, title, what]) => (
        <li key={mode} className='border-b border-rim'>
          <button type='button' disabled={!ready} onClick={() => choose(mode)} className='group block w-full py-5 text-left hover:bg-basin'>
            <span className='block font-heading text-2xl leading-tight text-cobalt underline decoration-2 underline-offset-[6px] md:text-[1.75rem]'>{title}</span>
            <span className='mt-2 block text-lg'>{what}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What was cleared last, for as long as this browser remembers it. */
export function BringBack() {
  const { cleared } = useKitchen();
  if (!cleared) return null;
  return (
    <p className='mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-lg'>
      <span>Cleared on {fullDate(cleared.on)}.</span>
      <Button variant='outline' size='small' onClick={restore}>
        Bring it all back
      </Button>
    </p>
  );
}

/** Once, right after signing up with the sample still untouched. */
export function StartOffer() {
  const { offer, kitchen, tables } = useKitchen();
  const path = useLocation({ select: (l) => l.pathname });
  if (!offer || !kitchen || !/^\/(recipes|list|kitchen|$)/.test(path)) return null;
  const close = () => jot({ offer: false });
  return (
    <Dialog open onClose={close} title='How do you want to start?' intro={`Your new kitchen holds the sample: ${live(tables.recipe).length} recipes and a household’s 5 weeks. The Kitchen page has this choice too.`}>
      <StartChoices onDone={close} />
      <Button variant='outline' className='mt-6' onClick={close}>
        Keep the sample for now
      </Button>
    </Dialog>
  );
}
