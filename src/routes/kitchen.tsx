import { useEffect, useRef, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { editWithUndo } from '~/client/actions';
import { photosForBackup, restorePhotos, uploadLocalPhotos } from '~/client/photos';
import { clear, connect, current, edit, syncNow, useKitchen, useReady, useSettings } from '~/client/store';
import { Aisles } from '~/components/aisles';
import { Trouble } from '~/components/auth';
import { Choice, Stepper, Switch, TimeInput } from '~/components/bits';
import { BringBack, StartChoices } from '~/components/fresh';
import { Page } from '~/components/shell';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field, Input } from '~/components/ui/input';
import { fullDate } from '~/kitchen/dates';
import { exportTables, importBackup } from '~/kitchen/local';
import { live } from '~/kitchen/records';
import { samplePeople } from '~/kitchen/sample';
import { signOut, useSession } from '~/lib/auth-client';
import { cancelInvitationFn, inviteFn, kitchenDetailsFn, listKitchensFn, newCalendarFn, removeMemberFn, renameKitchenFn } from '~/lib/kitchen.functions';
import { seo } from '~/utils/seo';
import { config } from '~/weeknight.config';

export const Route = createFileRoute('/kitchen')({
  head: () => seo({ title: `Kitchen: ${config.name}`, noindex: true }),
  component: KitchenPage
});

const Part = ({ id, title, intro, children }: { id: string; title: string; intro?: React.ReactNode; children: React.ReactNode }) => (
  <section id={id} aria-label={title} className='rim mt-14 grid gap-x-14 gap-y-5 pt-5 lg:grid-cols-[minmax(16rem,1fr)_2fr]'>
    <div>
      <h2 className='text-3xl md:text-4xl'>{title}</h2>
      {intro ? <p className='mt-2 max-w-md'>{intro}</p> : null}
    </div>
    <div className='min-w-0'>{children}</div>
  </section>
);
const copy = (text: string, said: string) => void navigator.clipboard.writeText(text).then(() => toast(said), () => toast.error('Select it and copy it by hand.'));

function KitchenPage() {
  const { kitchen, tables, own } = useKitchen();
  const { data: session } = useSession();
  const settings = useSettings();
  const set = (fields: Record<string, unknown>) => edit([{ kind: 'store', id: 'main', fields }]);
  const [person, setPerson] = useState('');
  const [staple, setStaple] = useState('');
  // Clearing a shared kitchen clears it for everyone, so it's up to the owner.
  const mayClear = !kitchen || kitchen.role === 'owner';
  const sampled = settings.people.some((p) => samplePeople.includes(p));
  const fresh = (
    <Part id='start' title='Make it yours' intro={sampled ? 'The sample household still lives here. Clear it when you’re ready.' : 'Clear the kitchen, or what’s left of the sample.'}>
      <StartChoices />
      <p className='hint mt-3'>
        What you added or changed never goes without asking, and you can bring it all back.{kitchen ? ' Everyone in this kitchen sees the change.' : ''}
      </p>
      <BringBack />
    </Part>
  );
  const pantry = live(tables.pantry).filter((p) => p.always).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Page className='page pt-9'>
      <h1 className='text-[clamp(2.75rem,7vw,5.5rem)]'>{kitchen?.name || (own ? 'Your kitchen' : 'The sample kitchen')}</h1>
      <p className='mt-3 max-w-2xl text-xl'>{kitchen ? 'Everyone in it sees the same recipes, plan, and list.' : own ? 'It lives in this browser. An account puts it on your other devices too.' : 'A household of 3 in Minneapolis. Change anything and it becomes yours.'}</p>

      {mayClear && sampled ? fresh : null}
      {kitchen && session ? <Members kitchenId={kitchen.id} name={kitchen.name} owner={kitchen.role === 'owner'} verified={session.user.emailVerified} /> : config.features.accounts && !session ? <NoAccount /> : null}

      <Part id='table' title='At the table' intro='Ratings and notes are kept per person. They don’t need an account.'>
        {settings.people.length ? null : <p className='text-lg'>Nobody yet. Add who eats here, and each of them can rate and leave notes.</p>}
        <ul>
          {settings.people.map((p) => (
            <li key={p} className='flex min-h-14 items-center justify-between border-b border-rim text-xl font-semibold'>
              {p}
              <button type='button' className='link min-h-11 text-base' onClick={() => editWithUndo(`${p} is off the table. The ratings stay.`, [{ kind: 'store', id: 'main', fields: { people: settings.people.filter((x) => x !== p) } }])}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form
          className='mt-4 flex max-w-md gap-2'
          onSubmit={(e) => {
            e.preventDefault();
            const name = person.trim();
            if (name && !settings.people.includes(name)) set({ people: [...settings.people, name].slice(0, 20) });
            setPerson('');
          }}
        >
          <Input aria-label='A name' placeholder='Name' maxLength={60} value={person} onChange={(e) => setPerson(e.target.value)} />
          <Button type='submit' variant='outline' disabled={!person.trim()}>
            Add
          </Button>
        </form>
        <div className='mt-8 flex flex-wrap gap-x-10 gap-y-6'>
          <div>
            <p className='mb-1.5 font-semibold'>Cook for</p>
            <Stepper label='people' value={settings.servings} onChange={(servings) => set({ servings })} />
          </div>
          <div>
            <p className='mb-1.5 font-semibold'>Dinner is at</p>
            <TimeInput label='Dinner is at' value={settings.dinnerTime} onChange={(dinnerTime) => set({ dinnerTime })} />
          </div>
          <div>
            <p className='mb-1.5 font-semibold'>Amounts lead with</p>
            <Choice
              label='Amounts lead with'
              value={settings.units}
              onChange={(units) => set({ units })}
              options={[
                { value: 'us', label: 'Cups and pounds' },
                { value: 'metric', label: 'Grams and liters' }
              ]}
            />
          </div>
        </div>
        <div className='mt-5'>
          <Switch on={settings.allMeals} onChange={(allMeals) => set({ allMeals })}>
            Plan breakfast and lunch too
          </Switch>
        </div>
      </Part>

      <Part id='store' title='Your store' intro='Drag the aisles into the order you walk them. The shopping list follows.'>
        <Aisles />
      </Part>

      <Part id='pantry' title='Always in the pantry' intro='These stay off the shopping list. Press something to take it out of the pantry.'>
        {pantry.length ? (
          <ul className='flex flex-wrap gap-2'>
            {pantry.map((p) => (
              <li key={p.id}>
                <button type='button' className='btn btn-small' aria-label={`Take ${p.name} out of the pantry`} onClick={() => editWithUndo(`${p.name.replace(/^./, (c) => c.toUpperCase())} goes on the list from now on.`, [{ kind: 'pantry', id: p.id, fields: { deleted: true } }])}>
                  {p.name} <span aria-hidden>×</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-lg'>Nothing. Everything a recipe needs goes on the list.</p>
        )}
        <form
          className='mt-5 flex max-w-md gap-2'
          onSubmit={(e) => {
            e.preventDefault();
            const name = staple.trim().toLowerCase();
            if (name) edit([{ kind: 'pantry', id: name.slice(0, 80), fields: { name, always: true, deleted: false } }]);
            setStaple('');
          }}
        >
          <Input aria-label='Something you always have' placeholder='Rice vinegar' maxLength={80} value={staple} onChange={(e) => setStaple(e.target.value)} />
          <Button type='submit' variant='outline' disabled={!staple.trim()}>
            Add
          </Button>
        </form>
      </Part>

      {mayClear && !sampled ? fresh : null}
      <Backup />

      {session ? (
        <Part id='account' title='Your account' intro={session.user.emailVerified ? 'Your email is confirmed.' : 'Your email isn’t confirmed yet.'}>
          <p className='text-xl'>
            <b>{session.user.name}</b>, {session.user.email}
          </p>
          <div className='mt-4 flex flex-wrap gap-3'>
            {session.user.emailVerified ? null : (
              <Link to='/confirm' search={{ next: '/kitchen' }} className='btn btn-main'>
                Confirm the email
              </Link>
            )}
            <Button variant='outline' onClick={() => void syncNow().then(() => signOut())}>
              Sign out
            </Button>
          </div>
          <p className='hint mt-3'>Signing out takes this kitchen off this device. It stays in your account.</p>
        </Part>
      ) : null}
    </Page>
  );
}

const NoAccount = () => (
  <section className='mt-9 flex flex-wrap items-center justify-between gap-6 bg-cobalt px-6 py-7 text-on md:px-9'>
    <p className='max-w-2xl font-heading text-3xl leading-tight'>Cook with someone? An account shares your kitchen with up to {config.limits.kitchenMembers} people, on every device.</p>
    <div className='flex flex-wrap gap-3'>
      <Link to='/sign-up' className='btn'>
        Create an account
      </Link>
      <Link to='/sign-in' className='btn btn-main border-on'>
        Sign in
      </Link>
    </div>
  </section>
);

function Members({ kitchenId, name, owner, verified }: { kitchenId: string; name: string; owner: boolean; verified: boolean }) {
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState(name);
  const [state, setState] = useState<{ busy?: boolean; error?: string; link?: string; said?: string }>({});
  useEffect(() => setTitle(name), [name]);
  const key = ['kitchen', kitchenId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const r = await kitchenDetailsFn({ data: { kitchenId } });
      if (!r.ok) throw new Error(r.message);
      return r.value;
    },
    refetchInterval: 30_000,
    retry: 1
  });
  const others = useQuery({ queryKey: ['kitchens', kitchenId], queryFn: () => listKitchensFn() });
  const again = () => client.invalidateQueries({ queryKey: key });
  const run = async (work: () => Promise<{ ok: boolean; message?: string } | void>) => {
    setState((s) => ({ ...s, busy: true, error: undefined }));
    try {
      const r = await work();
      setState((s) => ({ ...s, busy: false, error: r && !r.ok ? r.message : undefined }));
      await again();
    } catch {
      setState((s) => ({ ...s, busy: false, error: 'There’s no signal. Try again in a moment.' }));
    }
  };
  const invite = (to: string) =>
    run(async () => {
      const r = await inviteFn({ data: { kitchenId, ...(to ? { email: to } : {}) } });
      if (!r.ok) return r;
      setState({ link: r.value.link, said: r.value.sent?.message });
      setEmail('');
    });
  const d = q.data;
  const calendar = d ? `${location.origin}/api/calendar/${d.calendarToken}` : '';
  const elsewhere = (others.data ?? []).filter((k) => k.id !== kitchenId);
  const full = d ? d.members.length >= config.limits.kitchenMembers : false;

  return (
    <>
      <Part id='people' title='Who cooks here' intro={`Room for ${config.limits.kitchenMembers}. An invitation works once, for ${config.limits.invitationDays} days.`}>
        {owner ? (
          <form
            className='mb-6 flex max-w-lg items-end gap-2'
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const r = await renameKitchenFn({ data: { kitchenId, name: title } });
                await syncNow();
                if (r.ok) toast('Renamed.');
                return r;
              });
            }}
          >
            <Field label='Name of the kitchen' className='flex-1'>
              <Input maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Button type='submit' variant='outline' disabled={!title.trim() || title.trim() === name || state.busy}>
              Rename
            </Button>
          </form>
        ) : null}
        {q.isPending ? (
          <p aria-busy='true' className='py-4 text-lg text-slate'>
            Looking up who’s here…
          </p>
        ) : q.isError && !d ? (
          <div className='py-3'>
            <Trouble>We couldn’t look up who’s here. The recipes and the list still work.</Trouble>
            <Button variant='outline' className='mt-3' onClick={() => void q.refetch()}>
              Try again
            </Button>
          </div>
        ) : d ? (
          <ul className='rim'>
            {d.members.map((m) => (
              <li key={m.id} className='flex min-h-16 flex-wrap items-center justify-between gap-x-4 border-b border-rim py-2'>
                <p>
                  <b className='text-xl'>{m.name}</b>
                  {m.id === d.me ? ' (you)' : ''}
                  <br />
                  <span className='text-slate'>
                    {m.email}, {m.role}
                  </span>
                </p>
                {m.role !== 'owner' && (owner || m.id === d.me) ? <RemoveMember name={m.name} me={m.id === d.me} onYes={() => run(async () => {
                  const r = await removeMemberFn({ data: { kitchenId, memberId: m.id } });
                  if (r.ok && m.id === d.me) {
                    clear();
                    await connect();
                  }
                  return r;
                })} /> : null}
              </li>
            ))}
            {d.invitations.map((i) => (
              <li key={i.id} className='flex min-h-16 flex-wrap items-center justify-between gap-x-4 border-b border-rim py-2'>
                <p>
                  <b className='text-xl'>{i.email ?? 'A link'}</b>
                  <br />
                  <span className='text-slate'>Invited, until {fullDate(new Date(i.expiresAt).toISOString().slice(0, 10))}</span>
                </p>
                <button type='button' className='link min-h-11' onClick={() => void run(() => cancelInvitationFn({ data: { kitchenId, id: i.id } }))}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {owner && d && !full ? (
          <div className='mt-6 max-w-xl'>
            <form
              className='flex items-end gap-2'
              onSubmit={(e) => {
                e.preventDefault();
                void invite(email.trim());
              }}
            >
              <Field label='Invite by email' className='flex-1'>
                <Input type='email' required value={email} disabled={!verified} placeholder={verified ? 'name@example.com' : 'Confirm your own email first'} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Button type='submit' disabled={!email.trim() || state.busy || !verified}>
                Send
              </Button>
            </form>
            <button type='button' className='link mt-2 min-h-11' disabled={state.busy} onClick={() => void invite('')}>
              Or make a link and send it yourself
            </button>
          </div>
        ) : null}
        {full ? <p className='mt-5 text-lg'>The kitchen is full.</p> : null}
        {state.link ? (
          <div className='mt-4 max-w-xl border-l-[8px] border-cobalt pl-4' role='status'>
            {state.said ? <p className='mb-2 font-semibold'>{state.said}</p> : null}
            <p className='mb-2'>We show this link only now. It lets 1 person in.</p>
            <div className='flex gap-2'>
              <Input readOnly aria-label='Invitation link' value={state.link} onFocus={(e) => e.target.select()} />
              <Button onClick={() => copy(state.link!, 'Link copied.')}>Copy</Button>
            </div>
          </div>
        ) : null}
        <Trouble className='mt-4'>{state.error}</Trouble>
        {elsewhere.length ? (
          <div className='mt-8'>
            <p className='mb-2 font-semibold'>Your other kitchens</p>
            <div className='flex flex-wrap gap-2'>
              {elsewhere.map((k) => (
                <Button key={k.id} variant='outline' size='small' onClick={() => void run(async () => void (await connect(k.id)))}>
                  Go to {k.name}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </Part>
      {config.features.calendar ? (
        <Part id='calendar' title='In your calendar' intro='Subscribe to this private address, and each dinner shows up with the time to start. Anyone who has it can read the plan.'>
          {d ? (
            <div className='max-w-xl'>
              <Input readOnly aria-label='Calendar address' value={calendar} onFocus={(e) => e.target.select()} />
              <div className='mt-3 flex flex-wrap gap-3'>
                <Button onClick={() => copy(calendar, 'Address copied.')}>Copy the address</Button>
                <Button variant='outline' disabled={state.busy} onClick={() => void run(async () => {
                  const r = await newCalendarFn({ data: { kitchenId } });
                  if (r.ok) toast('New address. The old one stopped working.');
                  return r;
                })}>
                  Make a new one
                </Button>
              </div>
            </div>
          ) : (
            <p className='text-slate'>{q.isError ? 'No signal right now.' : 'Just a moment…'}</p>
          )}
        </Part>
      ) : null}
    </>
  );
}

function RemoveMember({ name, me, onYes }: { name: string; me: boolean; onYes: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type='button' className='link min-h-11' onClick={() => setOpen(true)}>
        {me ? 'Leave' : 'Remove'}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={me ? 'Leave this kitchen?' : `Remove ${name}?`} intro={me ? 'Its recipes, plan, and list go from your devices. You can come back with a new invitation.' : `${name} loses access at once, on every device. What they added stays.`}>
        <Button
          variant='hot'
          size='big'
          onClick={() => {
            setOpen(false);
            onYes();
          }}
        >
          {me ? 'Leave' : `Remove ${name}`}
        </Button>
      </Dialog>
    </>
  );
}

function Backup() {
  const input = useRef<HTMLInputElement>(null);
  const ready = useReady();
  const { kitchen, own } = useKitchen();
  const [state, setState] = useState<{ busy?: string; error?: string }>({});
  const [fresh, setFresh] = useState(false);
  const save = async () => {
    setState({ busy: 'out' });
    const s = current();
    const file = { app: 'weeknight', version: 1, exportedAt: new Date().toISOString(), tables: exportTables(s.tables), photos: await photosForBackup(s) };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
    a.download = `weeknight-${s.day}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setState({});
  };
  const read = async (file: File) => {
    setState({ busy: 'in' });
    try {
      if (file.size > 80 * 1024 * 1024) throw new Error('That file is larger than 80 MB.');
      const b = importBackup(await file.text());
      await restorePhotos(b.photos);
      edit(
        b.changes.map((c) => {
          // A photo in the file starts out in this browser again.
          const id = typeof c.fields.photo === 'string' ? c.fields.photo.split(':')[1] : undefined;
          return id && b.photos[id] ? { ...c, fields: { ...c.fields, photo: `local:${id}` } } : c;
        })
      );
      if (kitchen) void uploadLocalPhotos(current(), edit);
      toast(`${b.changes.filter((c) => c.kind === 'recipe').length} recipes read, with the plan and the list.${b.skipped ? ` ${b.skipped} records didn’t fit and were left out.` : ''}`);
      setState({});
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : 'That file can’t be read.' });
    }
  };
  return (
    <Part id='backup' title='Everything in 1 file' intro='Recipes, photos, plan, list, ratings, and notes. Keep it, or read it into another kitchen.'>
      <div className='flex flex-wrap gap-3'>
        <Button disabled={!ready || Boolean(state.busy)} onClick={() => void save()}>
          {state.busy === 'out' ? 'Packing…' : 'Export'}
        </Button>
        <Button variant='outline' disabled={!ready || Boolean(state.busy)} onClick={() => input.current?.click()}>
          {state.busy === 'in' ? 'Reading…' : 'Import a file'}
        </Button>
        <input
          ref={input}
          type='file'
          accept='application/json,.json'
          aria-label='Choose a backup file'
          tabIndex={-1}
          className='sr-only'
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void read(f);
          }}
        />
        {own && !kitchen ? (
          <Button variant='outline' onClick={() => setFresh(true)}>
            Start over
          </Button>
        ) : null}
      </div>
      <Trouble className='mt-3'>{state.error}</Trouble>
      <p className='hint mt-3'>What’s in the file replaces records it already knows. Everything else stays.</p>
      <Dialog open={fresh} onClose={() => setFresh(false)} title='Start over?' intro='This browser forgets your changes and shows the sample kitchen again. Export first if you want to keep anything.'>
        <div className='flex flex-wrap gap-3'>
          <Button
            variant='hot'
            onClick={() => {
              clear();
              setFresh(false);
              toast('The sample kitchen is back.');
            }}
          >
            Back to the sample
          </Button>
        </div>
      </Dialog>
    </Part>
  );
}
