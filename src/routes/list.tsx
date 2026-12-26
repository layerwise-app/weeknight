import { useEffect, useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { editWithUndo, titleOf } from '~/client/actions';
import { edit, syncNow, useKitchen } from '~/client/store';
import { useView } from '~/client/view';
import { Aisles } from '~/components/aisles';
import { Tick } from '~/components/bits';
import { Photo } from '~/components/photo';
import { Page } from '~/components/shell';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { addDays, dayName, daysBetween, dayShort, monthDay, monthDayShort, type Day } from '~/kitchen/dates';
import { aisleOf, parseIngredient } from '~/kitchen/ingredient';
import { goneId, partText, pieceText } from '~/kitchen/plan';
import { live, type Change } from '~/kitchen/records';
import { buildList, byAisle, dinners, fridgeLine, needLine, type Need } from '~/kitchen/shopping';
import { cn } from '~/lib/utils';
import { seo } from '~/utils/seo';
import { config, type AisleId } from '~/weeknight.config';

export const Route = createFileRoute('/list')({
  head: () => seo({ title: `Shopping list: ${config.name}`, description: 'Amounts from every dinner, added up in what you can buy, in the order of your own store.', path: '/list' }),
  component: ListPage
});

type Row = { id: string; name: string; aisle: AisleId; done: boolean; need: Need | null };
const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const upper = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

function ListPage() {
  const view = useView();
  const { tables } = useKitchen();
  const [store, setStore] = useState(false);
  const [text, setText] = useState('');
  const { settings } = view;

  // While the list is open and visible, someone else's ticks arrive by themselves.
  useEffect(() => {
    void syncNow();
    const id = setInterval(() => document.visibilityState === 'visible' && void syncNow(), config.limits.listSyncSeconds * 1000);
    return () => clearInterval(id);
  }, []);

  const coming = useMemo(() => view.plans.filter((p) => p.kind === 'cook' && p.status === 'planned' && p.date >= view.day && p.date <= addDays(view.day, 14) && p.recipeIds.some((r) => view.book.has(r))), [view]);
  const chosen = useMemo(() => coming.filter((p) => p.shop), [coming]);
  const needs = useMemo(() => buildList({ plans: chosen, all: view.plans, book: view.book, servings: settings.servings, pantry: live(tables.pantry), items: live(tables.item) }), [chosen, view.plans, view.book, settings.servings, tables.pantry, tables.item]);
  const mine = live(tables.item).filter((i) => i.manual);
  const rows: Row[] = [
    ...needs.filter((n) => !n.pantry && !n.covered).map((n) => ({ id: n.id, name: n.name, aisle: n.aisle, done: n.done, need: n })),
    ...mine.map((i) => ({ id: i.id, name: i.name, aisle: i.aisle, done: i.done, need: null }))
  ];
  const groups = byAisle(rows, settings.aisles);
  const open = needs.filter((n) => !n.pantry && n.covered);
  const from = (d: Day) => (Math.abs(daysBetween(d, view.day)) < 7 ? dayName(d) : monthDay(d));
  // The fridge isn't always what the plan thinks, so 1 tap buys it after all.
  const buyAnyway = (n: Need) =>
    editWithUndo(
      `${upper(n.name)} is on the list.`,
      n.fridge.map((f): Change => ({ kind: 'item', id: goneId(f.piece.key), fields: { name: f.piece.name, aisle: n.aisle, manual: false, done: false, dates: [f.first], deleted: false } }))
    );
  const leaveOut = (n: Need) => editWithUndo(`${upper(n.name)}: the open one goes first again.`, n.putBack.map((key): Change => ({ kind: 'item', id: goneId(key), fields: { deleted: true } })));
  const home = needs.filter((n) => n.pantry);
  const left = rows.filter((r) => !r.done).length;

  const tick = (r: Row) => {
    const done = !r.done;
    if (r.need) edit([{ kind: 'item', id: r.id, fields: { name: r.need.name, aisle: r.aisle, manual: false, done, dates: [...new Set(r.need.for.map((f) => f.date))].slice(0, 60), deleted: false } }]);
    else edit([{ kind: 'item', id: r.id, fields: { done } }]);
    if (done && left === 1) toast('That’s everything. Go home and cook.');
  };
  const addItem = () => {
    const name = text.trim();
    if (!name) return;
    edit([{ kind: 'item', id: crypto.randomUUID(), fields: { name, aisle: aisleOf(parseIngredient(name)), manual: true } }]);
    setText('');
  };
  const asText = () =>
    [
      ...groups
        .map((g) => ({ ...g, lines: g.lines.filter((l) => !l.done) }))
        .filter((g) => g.lines.length)
        .map((g) => `${aisleName(g.aisle)}\n${g.lines.map((l) => `- ${l.need ? needLine(l.need) : l.name}`).join('\n')}`),
      ...(open.length ? [`Left out, still open in the fridge\n${open.map((n) => `- ${fridgeLine(n, from)}`).join('\n')}`] : [])
    ].join('\n\n');
  const finished = mine.filter((i) => i.done);

  return (
    <Page>
      <div className='page pt-7 lg:grid lg:grid-cols-[1fr_minmax(17rem,22rem)] lg:gap-x-16'>
        <div>
          <h1 className='text-[clamp(2.75rem,7vw,5rem)]'>{rows.length ? (left ? `${left} ${left === 1 ? 'thing' : 'things'} to buy` : 'All bought') : 'Nothing to buy'}</h1>
          {chosen.length ? (
            <p className='no-print mt-1 text-lg'>
              For{' '}
              <a href='#shop-for' className='link'>
                {[...new Set(chosen.map((p) => dayShort(p.date)))].join(', ')}
              </a>
              {open.length ? (
                <>
                  .{' '}
                  <a href='#fridge' className='link'>
                    {open.length} left out, still open in the fridge
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
          <p className='print-only mt-3 hidden'>{chosen.map((p) => `${dayName(p.date)}: ${titleOf(p)}`).join('. ')}</p>
          {groups.length ? (
            <div className='paper-list'>
              {groups.map((g) => {
                const todo = g.lines.filter((l) => !l.done).length;
                return (
                  <section key={g.aisle} aria-label={aisleName(g.aisle)} className='mt-8'>
                    <h2 className={cn('sticky print:static top-0 z-10 flex items-baseline justify-between border-t-4 bg-enamel py-2.5 text-[1.9rem]', todo ? 'border-cobalt' : 'border-parsley text-parsley')}>
                      {aisleName(g.aisle)} <span className='num shrink-0 pl-3 font-sans text-lg font-semibold'>{todo ? `${todo} left` : 'Done'}</span>
                    </h2>
                    <ul>
                      {g.lines.map((r) => (
                        <ItemRow key={r.id} r={r} from={from} onTick={() => tick(r)} onLeaveOut={r.need?.putBack.length ? () => leaveOut(r.need!) : undefined} onRemove={r.need ? undefined : () => editWithUndo(`${upper(r.name)} is off the list.`, [{ kind: 'item', id: r.id, fields: { deleted: true } }])} />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : open.length ? (
            <p className='mt-4 max-w-xl text-xl'>These dinners need nothing from the store.</p>
          ) : (
            <div className='mt-6 grid gap-6 sm:grid-cols-2 sm:items-center'>
              <Photo name='vegetables' sizes='(min-width: 640px) 40vw, 100vw' first className='h-64 w-full' />
              <div>
                <p className='text-xl'>{coming.length ? 'No day is chosen. Tap a dinner under “Shop for”.' : view.records.length ? 'The list writes itself from the week. Plan a dinner and it fills up.' : 'The list writes itself from your recipes. Add 1, plan it for a day, and what it needs shows up here.'}</p>
                <Link to={view.records.length ? '/' : '/recipes/new'} className='btn btn-main btn-big mt-5'>
                  {view.records.length ? 'Go to the week' : 'Add your first recipe'}
                </Link>
              </div>
            </div>
          )}
          {open.length ? (
            <section id='fridge' aria-label='Left out, still open in the fridge' className='mt-10 scroll-mt-4 bg-basin px-4 pt-4 pb-2 md:px-6'>
              <h2 className='text-2xl'>Left out, still open in the fridge</h2>
              <p className='hint no-print mt-1'>The plan thinks so. If it’s gone, 1 tap puts it on the list.</p>
              <ul className='mt-2'>
                {open.map((n) => (
                  <li key={n.id} className='flex items-center justify-between gap-4 border-t border-rim py-3'>
                    <p className='min-w-0 leading-snug'>
                      <span className='block text-xl font-semibold'>{upper(fridgeLine(n, from))}</span>
                      {n.fridge.map((f) => `${upper(pieceText(f.piece, f.left))}${f.after < config.limits.openPieceFrom ? `, used up on ${dayName(f.last)}` : f.after < f.left - 0.02 ? `, ${partText(f.after)} after ${dayName(f.last)}` : ''}. Good until ${monthDayShort(f.piece.goesBy)}`).join('. ')}.
                    </p>
                    <Button variant='outline' className='no-print shrink-0' aria-label={`Buy ${n.name} anyway`} onClick={() => buyAnyway(n)}>
                      Buy it
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <form
            className='no-print mt-9'
            onSubmit={(e) => {
              e.preventDefault();
              addItem();
            }}
          >
            <label htmlFor='add' className='mb-1.5 block font-semibold'>
              Something else
            </label>
            <div className='flex gap-2'>
              <Input id='add' className='text-xl' placeholder='Paper towels' maxLength={200} enterKeyHint='done' value={text} onChange={(e) => setText(e.target.value)} />
              <Button type='submit' disabled={!text.trim()}>
                Add
              </Button>
            </div>
          </form>
          {finished.length ? (
            <button type='button' className='link no-print mt-4 min-h-11' onClick={() => editWithUndo('Cleared.', finished.map((i) => ({ kind: 'item' as const, id: i.id, fields: { deleted: true } })))}>
              Clear the {finished.length} you added and bought
            </button>
          ) : null}
        </div>

        <aside className='no-print mt-14 lg:mt-24'>
          <h2 id='shop-for' className='rim pt-3 text-2xl'>
            Shop for
          </h2>
          {coming.length ? (
            <ul className='mt-2'>
              {coming.map((p) => (
                <li key={p.id}>
                  <button type='button' role='checkbox' aria-checked={p.shop} onClick={() => edit([{ kind: 'plan', id: p.id, fields: { shop: !p.shop } }])} className='flex min-h-14 w-full items-center gap-3 border-b border-rim py-2 text-left'>
                    <Box on={p.shop} small />
                    <span className={cn('leading-snug', !p.shop && 'text-slate')}>
                      <b>
                        {dayShort(p.date)}, {monthDayShort(p.date)}
                      </b>
                      <br />
                      {titleOf(p)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className='mt-2'>No dinners are planned for the next 2 weeks.</p>
          )}
          {home.length ? (
            <>
              <h2 className='rim mt-9 pt-3 text-2xl'>Left out, you always have it</h2>
              <p className='hint mt-1'>Running low? Press it to buy it this time.</p>
              <ul className='mt-3 flex flex-wrap gap-2'>
                {home.map((n) => {
                  const there = mine.some((i) => i.name === n.name);
                  return (
                    <li key={n.id}>
                      <button type='button' disabled={there} className='btn btn-small' onClick={() => editWithUndo(`${upper(n.name)} is on the list.`, [{ kind: 'item', id: crypto.randomUUID(), fields: { name: n.name, aisle: n.aisle, manual: true } }])}>
                        {n.name}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
          <div className='mt-9 flex flex-wrap gap-2 border-t-4 border-cobalt pt-5'>
            <Button variant='outline' onClick={() => setStore(true)}>
              Order of the aisles
            </Button>
            {config.features.print ? (
              <Button variant='outline' onClick={() => window.print()}>
                Print
              </Button>
            ) : null}
            <Button variant='outline' disabled={!left} onClick={() => void navigator.clipboard.writeText(asText()).then(() => toast('The list is copied.'), () => toast.error('This browser doesn’t let us copy. Print it instead.'))}>
              Copy as text
            </Button>
          </div>
        </aside>
      </div>
      <Dialog open={store} onClose={() => setStore(false)} title='Your store, in order' intro='Drag the aisles into the order you walk them. The list follows at once.'>
        <Aisles />
      </Dialog>
    </Page>
  );
}

const aisleName = (id: AisleId) => config.aisles.find((a) => a.id === id)!.name;

const Box = ({ on, small }: { on: boolean; small?: boolean }) => (
  <span aria-hidden className={cn('grid shrink-0 place-items-center border-[3px]', small ? 'size-7' : 'size-10', on ? (small ? 'border-cobalt bg-cobalt text-on' : 'border-parsley bg-parsley text-on') : 'border-cobalt bg-enamel')}>
    {on ? <Tick className={small ? 'size-5' : 'size-7'} /> : null}
  </span>
);

function ItemRow({ r, from, onTick, onRemove, onLeaveOut }: { r: Row; from: (d: Day) => string; onTick: () => void; onRemove?: () => void; onLeaveOut?: () => void }) {
  const n = r.need;
  const count = n ? dinners(n) : 0;
  return (
    <li className='flex items-stretch border-b border-rim'>
      <button type='button' role='checkbox' aria-checked={r.done} onClick={onTick} className='flex min-h-[4.5rem] flex-1 items-center gap-4 py-2.5 text-left active:bg-basin'>
        <Box on={r.done} />
        <span className='min-w-0'>
          <span className={cn('block text-[1.6rem] leading-[1.15]', r.done && 'text-slate line-through decoration-parsley decoration-[3px]')}>
            {n?.buy ? <span className={cn('font-bold', !r.done && 'text-cobalt')}>{n.buy} </span> : null}
            <span className='font-semibold'>{n?.buy ? r.name : upper(r.name)}</span>
          </span>
          {n ? (
            <span className='mt-0.5 block leading-snug text-slate'>
              {count > 1 ? `For ${count} dinners: ${[...new Set(n.for.map((f) => dayShort(f.date)))].join(', ')}` : `${dayShort(n.for[0]!.date)}, ${[...new Set(n.for.map((f) => lower(f.title)))].join(' and ')}`}
              {n.fridge.map((f) => (
                <span key={f.piece.key} className='block'>
                  {upper(pieceText(f.piece, f.left))} from {from(f.piece.openedOn)} goes first. This is what’s missing.
                </span>
              ))}
            </span>
          ) : (
            <span className='mt-0.5 block text-slate'>Added by hand</span>
          )}
        </span>
      </button>
      {onLeaveOut ? (
        <button type='button' aria-label={`Leave out ${r.name}, it’s in the fridge`} onClick={onLeaveOut} className='link no-print min-w-24 px-2'>
          Leave out
        </button>
      ) : null}
      {onRemove ? (
        <button type='button' aria-label={`Remove ${r.name}`} onClick={onRemove} className='link no-print min-w-20 px-2'>
          Remove
        </button>
      ) : null}
    </li>
  );
}
