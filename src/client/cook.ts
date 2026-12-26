import { useEffect, useState, useSyncExternalStore } from 'react';

// A cooking session. It lives in this browser with real clock times, so a
// reload in the middle finds every timer where it should be.

export type Timer = { id: string; name: string; endsAt: number; minutes: number; rung: boolean; stepKey: string | null };
export type Session = {
  v: 1;
  /** The recipes as they were when cooking began. */
  dishes: { id: string; text: string; servings: number }[];
  readyAt: number;
  beganAt: number;
  /** Steps in order; the first one not done is now. */
  done: Record<string, number>;
  started: Record<string, number>;
  /** Steps opened with "back", to read again. */
  view: string | null;
  timers: Timer[];
  finishedAt: number | null;
  planId: string | null;
};

const KEY = 'weeknight:cooking';
let session: Session | null | undefined;
const listeners = new Set<() => void>();
const load = (): Session | null => {
  if (session === undefined) {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
      session = s?.v === 1 ? s : null;
    } catch {
      session = null;
    }
  }
  return session;
};
export function setSession(next: Session | null) {
  session = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Private windows without storage still cook; they just can't reload.
  }
  listeners.forEach((l) => l());
}
export const updateSession = (f: (s: Session) => Session) => {
  const s = load();
  if (s) setSession(f(s));
};
export const useSession = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    load,
    () => null
  );

/** The time, once a second, while something needs it. */
export function useClock(everyMs = 1000): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    setT(Date.now());
    const id = setInterval(() => setT(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return t;
}


// ---- Sound ----------------------------------------------------------------------

let audio: AudioContext | null = null;
/** Browsers allow sound only after a tap, so every tap in cook mode calls this. */
export function allowSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    audio = null;
  }
}
export const soundReady = () => audio?.state === 'running';

/** 2 notes on an enamel pot, made here rather than played from a file. */
export function ring() {
  if (!audio || audio.state !== 'running') return;
  const t0 = audio.currentTime;
  [0, 0.22, 0.9, 1.12].forEach((at, i) => {
    for (const [ratio, level] of [
      [1, 0.3],
      [2.76, 0.12],
      [5.4, 0.05]
    ] as const) {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.frequency.value = (i % 2 ? 1175 : 880) * ratio;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(level, t0 + at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.9 / ratio + 0.15);
      osc.connect(gain).connect(audio!.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + 1.2);
    }
  });
}

/** Keeps the screen on where the browser allows it. */
export function useAwake(on: boolean): boolean {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let off = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || off) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        setAwake(true);
        lock.addEventListener('release', () => setAwake(false));
      } catch {
        setAwake(false);
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      off = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
  return awake;
}

export const clockLeft = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s % 60).padStart(2, '0')}`;
};
