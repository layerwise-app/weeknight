import { photos } from '../../content/photos';
import { useOwnPhoto } from '~/client/photos';
import { cn } from '~/lib/utils';

/** A recipe's photo, sized for its place. Without one, an empty plate. */
export function Photo({ name, title = '', sizes, className, first = false, at }: { name: string | null; title?: string; sizes: string; className?: string; first?: boolean; at?: [number, number] }) {
  const own = useOwnPhoto(name);
  const mine = Boolean(name && /^(local|stored|shared):/.test(name));
  // A kitchen can still name a sample photo that's no longer here.
  if (!name || (mine ? !own : !Object.hasOwn(photos, name)))
    return (
      <span className={cn('grid place-items-center overflow-hidden bg-basin', className)}>
        <span className='plate block w-[62%] max-w-64' aria-hidden />
      </span>
    );
  const sample = Object.hasOwn(photos, name) ? photos[name]! : null;
  const focus = at ?? sample?.at ?? [50, 50];
  const [width, height] = sample?.size ?? [1600, 1067];
  return (
    <img
      src={mine ? own! : `/photos/${name}-960.webp`}
      srcSet={mine ? undefined : [480, 960, 1600].map((w) => `/photos/${name}-${w}.webp ${Math.min(w, width)}w`).join(', ')}
      sizes={mine ? undefined : sizes}
      width={width}
      height={height}
      alt={sample?.alt ?? title}
      loading={first ? 'eager' : 'lazy'}
      fetchPriority={first ? 'high' : undefined}
      decoding='async'
      draggable={false}
      className={cn('block bg-basin object-cover', className)}
      style={{ objectPosition: `${focus[0]}% ${focus[1]}%` }}
    />
  );
}

/** Who took a sample photo, with its source and license. */
export function PhotoCredit({ name, className }: { name: string | null; className?: string }) {
  const p = name && Object.hasOwn(photos, name) ? photos[name]! : null;
  if (!p) return null;
  return (
    <p className={cn('hint', className)}>
      Photo by{' '}
      <a href={p.source} target='_blank' rel='noopener noreferrer' className='underline underline-offset-4'>
        {p.author}
      </a>
      , {p.license}, resized
    </p>
  );
}
