import { useState, type ReactNode } from 'react';
import { clockText, isTime } from '~/kitchen/dates';
import { cn } from '~/lib/utils';

/** Fewer or more, with big targets. */
export function Stepper({ value, onChange, min = 1, max = 24, label, className }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string; className?: string }) {
  return (
    <div role='group' aria-label={label} className={cn('inline-flex items-stretch border-2 border-cobalt', className)}>
      <button type='button' disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label}`} className='grid w-12 place-items-center text-2xl font-bold text-cobalt hover:bg-basin disabled:text-slate'>
        −
      </button>
      <output aria-live='polite' className='num grid min-w-12 place-items-center border-x-2 border-cobalt px-2 text-2xl font-bold'>
        {value}
      </output>
      <button type='button' disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label}`} className='grid h-11 w-12 place-items-center text-2xl font-bold text-cobalt hover:bg-basin disabled:text-slate'>
        +
      </button>
    </div>
  );
}

export function TimeInput({ value, onChange, label, className }: { value: string; onChange: (v: string) => void; label: string; className?: string }) {
  return <input type='time' step={300} aria-label={label} value={value} onChange={(e) => isTime(e.target.value) && onChange(e.target.value)} className={cn('field num w-auto text-xl font-bold', className)} />;
}

export function Stars({ value, who, onChange }: { value: number; who: string; onChange: (n: number) => void }) {
  const [over, setOver] = useState(0);
  const shown = over || value;
  return (
    <div role='radiogroup' aria-label={`${who}’s rating`} className='flex' onMouseLeave={() => setOver(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type='button'
          role='radio'
          aria-checked={value === n}
          aria-label={`${n} of 5`}
          tabIndex={value === n || (!value && n === 1) ? 0 : -1}
          onMouseEnter={() => setOver(n)}
          onClick={() => onChange(value === n ? 0 : n)}
          onKeyDown={(e) => {
            const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
            if (!d) return;
            e.preventDefault();
            const next = Math.min(5, Math.max(1, (value || 0) + d));
            onChange(next);
            (e.currentTarget.parentElement!.children[next - 1] as HTMLElement).focus();
          }}
          className='grid size-11 place-items-center'
        >
          {/* A small enamel plate per point: full, or empty. */}
          <span className={cn('block size-6 rounded-full border-[3px] border-cobalt', n <= shown ? 'bg-cobalt' : 'bg-enamel')} />
        </button>
      ))}
    </div>
  );
}

/** A choice of a few, as 1 row of flat labels. */
export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role='group' aria-label={label} className='flex flex-wrap border-2 border-cobalt'>
      {options.map((o) => (
        <button key={o.value} type='button' aria-pressed={value === o.value} onClick={() => onChange(o.value)} className='min-h-11 flex-1 px-4 font-semibold whitespace-nowrap text-cobalt not-first:border-l-2 not-first:border-cobalt hover:bg-basin aria-pressed:bg-cobalt aria-pressed:text-on'>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <button type='button' role='switch' aria-checked={on} onClick={() => onChange(!on)} className='flex min-h-11 items-center gap-3 text-left font-semibold'>
      <span className={cn('relative h-7 w-12 shrink-0 rounded-full border-[3px] border-cobalt', on ? 'bg-cobalt' : 'bg-enamel')}>
        <span className={cn('absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full transition-[left]', on ? 'left-6 bg-on' : 'left-1 bg-cobalt')} />
      </span>
      {children}
    </button>
  );
}

export const Tick = ({ className }: { className?: string }) => (
  <svg viewBox='0 0 24 24' className={cn('size-6', className)} aria-hidden>
    <path d='M4 13l5 5L20 6' fill='none' stroke='currentColor' strokeWidth='4' />
  </svg>
);

/** Half a plate, a quarter of one: how much of something is still open. */
export function Piece({ left, closed, className }: { left: number; closed?: boolean; className?: string }) {
  const a = Math.min(0.999, Math.max(0.08, left)) * Math.PI * 2;
  const x = 12 + 9 * Math.sin(a);
  const y = 12 - 9 * Math.cos(a);
  return (
    <svg viewBox='0 0 24 24' className={cn('size-7 shrink-0', closed ? 'text-parsley' : 'text-cobalt', className)} aria-hidden>
      <circle cx='12' cy='12' r='10' fill='var(--enamel)' stroke='currentColor' strokeWidth='2.5' />
      {closed ? <path d='M7 12.5l3.5 3.5L17.5 9' fill='none' stroke='currentColor' strokeWidth='3' /> : <path d={`M12 12V3A9 9 0 ${a > Math.PI ? 1 : 0} 1 ${x} ${y}Z`} fill='currentColor' />}
    </svg>
  );
}

export const time12 = clockText;

/** "1½ cups flour" with the fraction set clearly and the amount in blue. */
export function Amount({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('amount', className)}>{children}</span>;
}
