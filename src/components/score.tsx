import { useMemo } from 'react';
import { clock } from '~/kitchen/dates';
import { duration, sizeText } from '~/kitchen/recipe';
import { axis, type Placed, type Score } from '~/kitchen/weave';
import { cn } from '~/lib/utils';

export type StepState = 'done' | 'now' | 'on' | 'next';
type Props = {
  score: Score;
  /** When the meal is; without it, the axis counts minutes to dinner. */
  ready: Date | null;
  titles?: string[];
  /** A step's words with its amounts filled in. */
  words: (p: Placed) => string;
  state?: (p: Placed) => StepState;
  onPick?: (p: Placed) => void;
  /** Minutes from the meal, for the red line. */
  now?: number | null;
  perMinute?: number;
  /** In cook mode the score slides under a fixed red line. */
  glide?: boolean;
  className?: string;
};

const short = (text: string) => text.replace(/[{}]/g, '').replace(/^In (a|the) [^,]+, /, '').replace(/^./, (c) => c.toUpperCase());

/**
 * A recipe drawn as a score: 1 line per pot, pan, oven, or pair of hands, and
 * time running across. Solid bars need you. Outlined ones get on alone.
 */
export function ScoreView({ score, ready, titles, words, state, onPick, now = null, perMinute = 9, glide = false, className }: Props) {
  const ax = useMemo(() => axis(score, 1), [score]);
  if (!score.steps.length) return <p className='hint'>There are no steps to draw yet.</p>;
  const pct = (m: number) => `${(ax.x(m) / ax.width) * 100}%`;
  const at = (m: number) => (ready ? clock(new Date(ready.getTime() + m * 60_000)) : m === 0 ? 'Eat' : `−${duration(-m)}`);
  const ticks: number[] = [];
  const base = ready ? ready.getMinutes() % 10 : 0;
  for (let m = -base - 10; m > -score.total + 6; m -= 10) if (!ax.cuts.some((c) => m > c.from && m < c.to) && m < -5) ticks.push(m);
  // Keep labels apart when time is folded tight.
  const spaced = ticks.filter((m, i) => i === 0 || i % (ax.width > 160 ? 3 : ax.width > 75 ? 2 : 1) === 0);
  const many = (titles?.length ?? 0) > 1;

  return (
    <div className={cn('score', glide && 'score-glide', className)} tabIndex={glide ? -1 : 0} role='group' aria-label='Timeline of the steps, 1 line per pot'>
      <div className={cn('score-in', glide && 'glide')} style={glide ? ({ width: ax.width * perMinute, '--at': `${ax.x(Math.min(0, Math.max(-score.total, now ?? -score.total))) * perMinute}px` } as React.CSSProperties) : { width: `max(100%, ${Math.round(ax.width * perMinute)}px)` }}>
        <div className='score-axis num' aria-hidden>
          <span data-start style={{ left: 0 }}>
            {ready ? `Start ${at(-score.total)}` : duration(score.total)}
          </span>
          {spaced.map((m) => (ax.x(m) * perMinute > 96 && (ax.width - ax.x(m)) * perMinute > 80 ? <span key={m} style={{ left: pct(m) }}>{at(m)}</span> : null))}
          <span data-end style={{ left: '100%' }}>
            {ready ? `Eat ${at(0)}` : 'Eat'}
          </span>
        </div>
        {ticks.map((m) => (
          <div key={m} className='score-line' style={{ left: pct(m) }} />
        ))}
        {score.lanes.map((lane) => {
          const own = score.steps.filter((s) => s.laneKey === lane.key);
          return (
            <div key={lane.key} className='score-row'>
              <h4 className={glide ? 'glide' : undefined}>
                {lane.name} <small>{[lane.kind === 'oven' ? ovenText(own) : '', lane.size ? sizeText(lane.size) : '', many && lane.dish !== null ? titles![lane.dish] : ''].filter(Boolean).join(', ')}</small>
              </h4>
              {lane.kind === 'hands'
                ? score.steps
                    .filter((s) => s.step.hands && s.laneKey !== 'hands')
                    .map((s) => <i key={s.key} className='bar-touch' data-state={state?.(s)} style={{ left: pct(s.start), width: `calc(${((ax.x(s.end) - ax.x(s.start)) / ax.width) * 100}% - 2px)` }} />)
                : null}
              {stack(own).map(({ p, level, levels }) => {
                const width = ((ax.x(p.end) - ax.x(p.start)) / ax.width) * 100;
                const label = `${at(p.start)}, ${lane.name}, ${duration(p.end - p.start)}${p.step.hands ? ', needs you' : ', by itself'}: ${short(words(p))}`;
                const Tag = onPick ? 'button' : 'div';
                return (
                  <Tag
                    key={p.key}
                    {...(onPick ? { type: 'button' as const, onClick: () => onPick(p) } : {})}
                    className='bar'
                    data-hands={p.step.hands || undefined}
                    data-state={state?.(p)}
                    aria-label={onPick ? label : undefined}
                    title={label}
                    style={{ left: pct(p.start), width: `calc(${width}% - 2px)`, ...(levels > 1 ? { height: `calc((var(--row) - 0.6rem) / ${levels})`, bottom: `calc(0.45rem + (var(--row) - 0.6rem) / ${levels} * ${level})` } : {}) }}
                  >
                    {ax.x(p.end) - ax.x(p.start) >= 60 / perMinute || (!glide && width >= 14) ? <span>{short(words(p))}</span> : null}
                  </Tag>
                );
              })}
            </div>
          );
        })}
        {ax.cuts.map((c) => (
          <div key={c.from} className='score-cut' style={{ left: `calc((${pct(c.from)} + ${pct(c.to)}) / 2)` }} aria-hidden />
        ))}
        {!glide && now !== null && now >= -score.total && now <= 0 ? <div className='score-now' style={{ left: pct(now) }} aria-hidden /> : null}
      </div>
      {glide ? <div className='score-now' aria-hidden /> : null}
    </div>
  );
}

const ovenText = (own: Placed[]) => [...new Set(own.map((s) => s.step.temp).filter(Boolean))].map((t) => `${t}°F (${Math.round(((t! - 32) * 5) / 9 / 5) * 5}°C)`).join(', then ');

/** 2 dishes in the oven at once share its line, one above the other. */
function stack(own: Placed[]) {
  const ends: number[] = [];
  const placed = own.map((p) => {
    let level = ends.findIndex((e) => e <= p.start + 0.01);
    if (level < 0) level = ends.length;
    ends[level] = p.end;
    return { p, level };
  });
  return placed.map((x) => {
    const beside = placed.filter((o) => o.p.start < x.p.end && x.p.start < o.p.end);
    return { ...x, levels: Math.max(...beside.map((b) => b.level)) + 1 };
  });
}

/** The same score, small enough for a list of recipes. */
export function MiniScore({ score }: { score: Score }) {
  const ax = useMemo(() => axis(score, 1), [score]);
  return (
    <span className='mini' style={{ '--h': `${score.lanes.length * 8}px` } as React.CSSProperties} aria-hidden>
      {score.steps.map((p) => (
        <i key={p.key} data-hands={p.step.hands || undefined} style={{ top: score.lanes.findIndex((l) => l.key === p.laneKey) * 8, left: `${(ax.x(p.start) / ax.width) * 100}%`, width: `${((ax.x(p.end) - ax.x(p.start)) / ax.width) * 100}%` }} />
      ))}
    </span>
  );
}

/** What the 2 kinds of bar mean, said once. */
export const ScoreKey = () => (
  <p className='hint flex flex-wrap items-center gap-x-5 gap-y-1'>
    <span className='inline-flex items-center gap-2'>
      <i className='inline-block h-4 w-8 bg-cobalt' /> needs your hands
    </span>
    <span className='inline-flex items-center gap-2'>
      <i className='inline-block h-4 w-8 border-[2.5px] border-cobalt' /> gets on by itself
    </span>
  </p>
);
