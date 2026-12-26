import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { dayName, monthDay } from '~/kitchen/dates';
import { splitId } from '~/client/actions';
import { cn } from '~/lib/utils';
import { Photo } from './photo';

export type Load = { kind: 'plan' | 'recipe'; id: string; label: string; photo: string | null };
type Held = { load: Load; over: string | null; by: 'pointer' | 'pick' };
type Drag = {
  held: Held | null;
  /** For what can be carried: a handle, or the whole thing with a mouse. */
  carry: (load: Load, whole?: boolean) => Record<string, unknown>;
  /** Puts what's held on a day. False when nothing is held. */
  drop: (target: string) => boolean;
  pick: (load: Load, over?: string | null) => void;
};
const Context = createContext<Drag>({ held: null, carry: () => ({}), drop: () => false, pick: () => {} });
export const useDrag = () => useContext(Context);

const NEAR = 90;

/**
 * Carrying a dinner to another day: with a mouse, a finger on the handle, or
 * the keyboard. Days are the elements with data-day.
 */
export function DragDays({ targets, columns, onDrop, children }: { targets: string[]; columns: number; onDrop: (load: Load, target: string) => void; children: ReactNode }) {
  const [held, setHeld] = useState<Held | null>(null);
  const [said, setSaid] = useState('');
  const ghost = useRef<HTMLDivElement>(null);
  const now = useRef(held);
  now.current = held;
  const latest = useRef({ targets, columns, onDrop });
  latest.current = { targets, columns, onDrop };
  const spot = useRef({ x: 0, y: 0 });
  const justDragged = useRef(false);

  const name = (id: string) => {
    const { date, meal } = splitId(id);
    return `${dayName(date)}, ${monthDay(date)}${meal === 'dinner' ? '' : `, ${meal}`}`;
  };
  const finish = useCallback((target: string | null) => {
    const h = now.current;
    setHeld(null);
    if (!h) return;
    if (!target || (h.load.kind === 'plan' && target === h.load.id)) return setSaid(`${h.load.label} stays where it was.`);
    latest.current.onDrop(h.load, target);
    setSaid(`${h.load.label} is on ${name(target)}.`);
    if (h.by === 'pick') requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-handle="${target}"]`)?.focus());
  }, []);

  const pick = useCallback((load: Load, over: string | null = null) => {
    toast.dismiss();
    const first = over ?? latest.current.targets[0] ?? null;
    setHeld({ load, over: first, by: 'pick' });
    setSaid(`Holding ${load.label}. Use the arrow keys to choose a day, Enter to put it down, Escape to leave it.`);
  }, []);

  // Keys work from anywhere while something is held.
  const picked = held?.by === 'pick';
  useEffect(() => {
    if (!picked) return;
    const key = (e: KeyboardEvent) => {
      const h = now.current;
      if (!h) return;
      const { targets, columns } = latest.current;
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key];
      if (step) {
        e.preventDefault();
        const i = Math.max(0, targets.indexOf(h.over ?? ''));
        const next = targets[Math.min(targets.length - 1, Math.max(0, i + (columns === 1 ? Math.sign(step) : step)))]!;
        setHeld({ ...h, over: next });
        setSaid(name(next));
        document.querySelector(`[data-day="${next}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else if (e.key === 'Enter' || e.key === ' ') {
        // On a button of its own, Enter keeps its meaning.
        if ((e.target as HTMLElement).closest('[data-stop]')) return;
        e.preventDefault();
        e.stopPropagation();
        finish(h.over);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [picked, finish]);

  const start = useCallback(
    (load: Load, e: React.PointerEvent, whole: boolean) => {
      if (e.button !== 0 || (whole && e.pointerType !== 'mouse')) return;
      const { pointerId, clientX: x0, clientY: y0 } = e;
      let on = false;
      let frame = 0;
      justDragged.current = false;
      const place = () => {
        if (ghost.current) ghost.current.style.transform = `translate3d(${spot.current.x + 14}px, ${spot.current.y + 14}px, 0)`;
      };
      const edge = () => {
        const { y } = spot.current;
        const by = y < NEAR ? -(NEAR - y) / 6 : y > innerHeight - NEAR ? (y - innerHeight + NEAR) / 6 : 0;
        if (by) window.scrollBy(0, by);
        const over = document.elementFromPoint(spot.current.x, y)?.closest<HTMLElement>('[data-day]')?.dataset.day ?? null;
        if (now.current && now.current.over !== over) setHeld((h) => h && { ...h, over });
        place();
        frame = requestAnimationFrame(edge);
      };
      const move = (m: PointerEvent) => {
        if (m.pointerId !== pointerId) return;
        spot.current = { x: m.clientX, y: m.clientY };
        if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) > 6) {
          on = true;
          justDragged.current = true;
          setHeld({ load, over: null, by: 'pointer' });
          document.documentElement.classList.add('carrying');
          frame = requestAnimationFrame(edge);
        }
        if (on) m.preventDefault();
      };
      const end = (m: Event) => {
        if (m instanceof PointerEvent && m.pointerId !== pointerId) return;
        if (m instanceof KeyboardEvent && m.key !== 'Escape') return;
        cancelAnimationFrame(frame);
        document.documentElement.classList.remove('carrying');
        for (const [type, f] of all) window.removeEventListener(type, f as EventListener);
        if (on) finish(m.type === 'pointerup' ? (now.current?.over ?? null) : null);
        setTimeout(() => (justDragged.current = false));
      };
      const all: [string, (e: never) => void][] = [
        ['pointermove', move],
        ['pointerup', end],
        ['pointercancel', end],
        ['keydown', end]
      ];
      for (const [type, f] of all) window.addEventListener(type, f as EventListener, { passive: false });
    },
    [finish]
  );

  const value = useMemo<Drag>(
    () => ({
      held,
      pick,
      drop: (target) => {
        if (justDragged.current) return true;
        if (!now.current) return false;
        finish(target);
        return true;
      },
      carry: (load, whole = false) => ({
        onPointerDown: (e: React.PointerEvent) => start(load, e, whole),
        onDragStart: (e: React.DragEvent) => e.preventDefault(),
        ...(whole
          ? {}
          : {
              style: { touchAction: 'none' },
              onClick: (e: React.MouseEvent) => {
                e.stopPropagation();
                if (justDragged.current) return;
                pick(load, load.kind === 'plan' ? load.id : null);
              }
            })
      })
    }),
    [held, pick, start, finish]
  );

  return (
    <Context.Provider value={value}>
      {children}
      <p className='sr-only' aria-live='assertive'>
        {said}
      </p>
      {held?.by === 'pointer' ? (
        <div ref={ghost} className='pointer-events-none fixed top-0 left-0 z-50 w-44 border-[3px] border-cobalt bg-enamel' style={{ transform: `translate3d(${spot.current.x + 14}px, ${spot.current.y + 14}px, 0)` }}>
          {held.load.photo ? <Photo name={held.load.photo} sizes='176px' className='h-24 w-full' /> : null}
          <p className='p-2.5 font-heading text-lg leading-tight'>{held.load.label}</p>
        </div>
      ) : null}
      {picked ? (
        <div className='no-print fixed inset-x-0 bottom-0 z-50 flex items-center justify-between gap-4 bg-ink px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-on md:px-8'>
          <p className='text-lg font-semibold'>
            {held!.load.label}: choose a day<span className='hidden font-normal md:inline'>, or use the arrow keys and Enter</span>
          </p>
          <button type='button' data-stop onClick={() => finish(null)} className='min-h-11 shrink-0 border-2 border-on px-4 font-semibold'>
            Leave it
          </button>
        </div>
      ) : null}
    </Context.Provider>
  );
}

/** 2 rims to hold on to. */
export function Grip({ load, className }: { load: Load; className?: string }) {
  const { carry, held } = useDrag();
  return (
    <button
      type='button'
      data-handle={load.id}
      {...carry(load)}
      aria-label={`Move ${load.label}`}
      aria-pressed={held?.load.id === load.id}
      title='Drag to another day, or press to choose one'
      className={cn('group/grip grid size-11 cursor-grab place-items-center bg-enamel hover:bg-basin', className)}
    >
      <span className='block h-3 w-6 border-y-[4px] border-cobalt' />
    </button>
  );
}
