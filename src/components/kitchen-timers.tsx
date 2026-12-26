import { useEffect, useRef } from 'react';
import { clockLeft, ring, updateSession, useClock, useSession } from '~/client/cook';

/** Rings timers and puts them in the page title, whatever page is open. */
export function TimerKeeper() {
  const s = useSession();
  return s && s.timers.length && !s.finishedAt ? <Keeper /> : null;
}
function Keeper() {
  const s = useSession()!;
  const now = useClock(500);
  const again = useRef(0);
  const title = useRef<string | null>(null);
  const due = s.timers.filter((t) => t.endsAt <= now);
  const next = s.timers.filter((t) => t.endsAt > now).sort((a, b) => a.endsAt - b.endsAt)[0];
  const fresh = due.some((t) => !t.rung);
  useEffect(() => {
    if (fresh) {
      ring();
      again.current = Date.now();
      updateSession((x) => ({ ...x, timers: x.timers.map((t) => (t.endsAt <= Date.now() ? { ...t, rung: true } : t)) }));
    }
  }, [fresh]);
  useEffect(() => {
    // It rings again every 8 seconds, for 2 minutes, until someone comes.
    const newest = Math.max(0, ...due.map((t) => t.endsAt));
    if (due.length && now - newest < 120_000 && now - again.current > 8000) {
      again.current = now;
      ring();
    }
  }, [now, due.length]);
  const text = due.length ? `NOW: ${due.map((t) => t.name).join(', ')}` : next ? `${clockLeft(next.endsAt - now)} ${next.name}` : null;
  useEffect(() => {
    if (!text) return;
    title.current ??= document.title;
    document.title = text;
  }, [text]);
  useEffect(
    () => () => {
      if (title.current) document.title = title.current;
    },
    []
  );
  return null;
}
