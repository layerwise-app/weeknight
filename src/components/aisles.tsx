import { useRef, useState } from 'react';
import { edit, useSettings } from '~/client/store';
import { cn } from '~/lib/utils';
import { config, type AisleId } from '~/weeknight.config';

const nameOf = (id: AisleId) => config.aisles.find((a) => a.id === id)!.name;

/** The aisles in walking order. Drag the handle, or focus it and use the arrow keys. */
export function Aisles() {
  const { aisles } = useSettings();
  const order = [...aisles, ...config.aisles.map((a) => a.id).filter((a) => !aisles.includes(a))];
  const [live, setLive] = useState<AisleId[] | null>(null);
  const [held, setHeld] = useState<AisleId | null>(null);
  const [said, setSaid] = useState('');
  const box = useRef<HTMLOListElement>(null);
  const shown = live ?? order;
  const save = (next: AisleId[]) => edit([{ kind: 'store', id: 'main', fields: { aisles: next } }]);
  const place = (list: AisleId[], id: AisleId, to: number) => {
    const rest = list.filter((a) => a !== id);
    rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
    return rest;
  };
  const start = (e: React.PointerEvent, id: AisleId) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setHeld(id);
    let list = shown;
    setLive(list);
    const el = e.currentTarget as HTMLElement;
    const move = (m: PointerEvent) => {
      const rows = [...box.current!.children].map((r) => r.getBoundingClientRect());
      const at = rows.findIndex((r) => m.clientY < r.bottom);
      const next = place(list, id, at < 0 ? rows.length - 1 : at);
      if (next.join() !== list.join()) setLive((list = next));
      if (m.clientY > innerHeight - 90) window.scrollBy(0, 8);
      if (m.clientY < 70) window.scrollBy(0, -8);
    };
    const end = (m: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      if (m.type === 'pointerup' && list.join() !== order.join()) save(list);
      setLive(null);
      setHeld(null);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };
  return (
    <>
      <ol ref={box} className='rim'>
        {shown.map((id, i) => (
          <li key={id} className={cn('flex min-h-14 items-center gap-4 border-b border-rim bg-enamel', held === id && 'bg-cobalt text-on')}>
            <span className='num w-8 text-right text-lg font-bold'>{i + 1}</span>
            <span className='flex-1 text-xl font-semibold'>{nameOf(id)}</span>
            <button
              type='button'
              aria-label={`Move ${nameOf(id)}, now number ${i + 1}. Use the up and down arrow keys.`}
              style={{ touchAction: 'none' }}
              className='grid h-14 w-16 cursor-grab place-items-center'
              onPointerDown={(e) => start(e, id)}
              onKeyDown={(e) => {
                const d = { ArrowUp: -1, ArrowDown: 1 }[e.key];
                if (!d) return;
                e.preventDefault();
                const to = Math.max(0, Math.min(order.length - 1, i + d));
                save(place(order, id, to));
                setSaid(`${nameOf(id)} is number ${to + 1}.`);
                const el = e.currentTarget;
                requestAnimationFrame(() => el.focus());
              }}
            >
              <span className={cn('block h-3 w-7 border-y-[4px]', held === id ? 'border-on' : 'border-cobalt')} />
            </button>
          </li>
        ))}
      </ol>
      <p className='sr-only' aria-live='polite'>
        {said}
      </p>
    </>
  );
}
