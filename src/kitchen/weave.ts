import { config } from '~/weeknight.config';
import type { LaneKind, Recipe, Step } from './recipe';
import { scaleRecipe } from './scale';

export type Dish = { id: string; recipe: Recipe; servings: number };

export type Placed = {
  key: string;
  dish: number;
  dishId: string;
  step: Step;
  /** Unique per pot, so 2 recipes with a "Pot" get 2 lines. */
  laneKey: string;
  /** Minutes before the meal, as negative numbers. The meal is at 0. */
  start: number;
  end: number;
  deps: string[];
};

export type Lane = { key: string; name: string; kind: LaneKind; dish: number | null; size: Step['size'] };

export type Score = {
  steps: Placed[];
  lanes: Lane[];
  /** Minutes from the first step to the meal. */
  total: number;
  handsMinutes: number;
  /** Dishes that are ready early because something had to give. */
  early: { dish: number; minutes: number; why: string }[];
};

type Task = Omit<Placed, 'start' | 'end'> & { minutes: number };

/**
 * What each step waits for. Steps run in order. "meanwhile" starts any time
 * before the next plain step, "after 2" waits only for step 2, and a pot always
 * finishes 1 step before the next.
 */
export function dependencies(steps: Step[]): number[][] {
  let group: number[] = [];
  const lastInPot = new Map<string, number>();
  return steps.map((s, i) => {
    const deps = new Set<number>();
    if (s.after) s.after.forEach((n) => deps.add(n - 1));
    else if (!s.meanwhile) group.forEach((g) => deps.add(g));
    if (s.kind === 'heat' && lastInPot.has(s.lane)) deps.add(lastInPot.get(s.lane)!);
    if (s.kind === 'heat') lastInPot.set(s.lane, i);
    if (s.after || s.meanwhile) group.push(i);
    else group = [i];
    deps.delete(i);
    return [...deps].filter((d) => d >= 0 && d < i);
  });
}

const isPreheat = (s: Step) =>
  s.kind === 'oven' && !s.hands && /^(pre)?heat (the|your) (oven|broiler)/i.test(s.text);

function tasksFor(dishes: Dish[]): Task[] {
  const tasks: Task[] = [];
  const preheats = new Map<number, string>();
  const replaced = new Map<string, string>();
  dishes.forEach((d, dish) => {
    const { steps } = scaleRecipe(d.recipe, d.servings);
    const deps = dependencies(steps);
    steps.forEach((step, i) => {
      const key = `${dish}:${step.n}`;
      // 1 oven needs heating once per temperature.
      if (isPreheat(step) && step.temp) {
        const first = preheats.get(step.temp);
        if (first) return void replaced.set(key, first);
        preheats.set(step.temp, key);
      }
      tasks.push({
        key,
        dish,
        dishId: d.id,
        step,
        laneKey: step.kind === 'hands' ? 'hands' : step.kind === 'oven' ? 'oven' : `${dish}:${step.lane}`,
        deps: deps[i]!.map((k) => `${dish}:${steps[k]!.n}`),
        minutes: step.minutes
      });
    });
  });
  for (const t of tasks) t.deps = [...new Set(t.deps.map((d) => replaced.get(d) ?? d))];
  return tasks;
}

type Slot = { start: number; end: number };
const overlaps = (a: Slot, b: Slot) => a.start < b.end && b.start < a.end;

/** Places every step as late as it can go, working back from the meal. */
function place(tasks: Task[], rank: (t: Task, bound: number) => number): Placed[] {
  const next = new Map<string, Task[]>();
  for (const t of tasks) for (const d of t.deps) next.set(d, [...(next.get(d) ?? []), t]);
  const done = new Map<string, Placed>();
  const hands: Slot[] = [];
  const oven: (Slot & { temp: number })[] = [];
  const left = new Set(tasks);

  while (left.size) {
    let pick: Task | null = null;
    let pickRank = -Infinity;
    let pickBound = 0;
    for (const t of left) {
      const after = next.get(t.key) ?? [];
      if (after.some((a) => !done.has(a.key))) continue;
      const bound = Math.min(0, ...after.map((a) => done.get(a.key)!.start));
      const r = rank(t, bound);
      if (r > pickRank) {
        pick = t;
        pickRank = r;
        pickBound = bound;
      }
    }
    if (!pick) throw new Error('These steps wait for each other in a circle.');
    left.delete(pick);
    let end = pickBound;
    for (;;) {
      const slot = { start: end - pick.minutes, end };
      let moved = end;
      if (pick.step.hands)
        for (const h of hands) if (overlaps(slot, h)) moved = Math.min(moved, h.start);
      if (pick.step.kind === 'oven' && pick.step.temp)
        for (const o of oven) {
          if (o.temp === pick.step.temp) continue;
          const gap = config.limits.ovenChangeMinutes;
          if (overlaps(slot, { start: o.start - gap, end: o.end + gap }))
            moved = Math.min(moved, o.start - gap);
        }
      if (moved === end) break;
      end = moved;
    }
    const { minutes, ...rest } = pick;
    const placed: Placed = { ...rest, start: end - minutes, end };
    done.set(pick.key, placed);
    if (pick.step.hands) hands.push(placed);
    if (pick.step.kind === 'oven' && pick.step.temp)
      oven.push({ start: placed.start, end: placed.end, temp: pick.step.temp });
  }
  return tasks.map((t) => done.get(t.key)!);
}

/** A hot pan waiting for the cook costs more than a longer evening. */
function cost(steps: Placed[], dishes: number): number {
  const by = new Map(steps.map((s) => [s.key, s]));
  let waits = 0;
  for (const s of steps)
    for (const d of s.deps) {
      const before = by.get(d)!;
      if (before.laneKey === s.laneKey && s.step.kind === 'heat') waits += Math.max(0, s.start - before.end);
      else if (before.step.kind === 'oven' && !isPreheat(before.step)) waits += Math.max(0, s.start - before.end - 10) * 0.5;
      else if (isPreheat(before.step)) waits += Math.max(0, s.start - before.end) * 0.2;
    }
  let early = 0;
  for (let d = 0; d < dishes; d++)
    early += Math.max(0, -Math.max(...steps.filter((s) => s.dish === d).map((s) => s.end)) - 5);
  return -Math.min(...steps.map((s) => s.start)) + waits * 1.5 + early * 0.8;
}

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Weaves 1 to 3 recipes into 1 score with 1 pair of hands and 1 oven
 * temperature at a time. The same input always gives the same score.
 */
export function weave(dishes: Dish[]): Score {
  const tasks = tasksFor(dishes);
  if (!tasks.length) return { steps: [], lanes: [], total: 0, handsMinutes: 0, early: [] };

  const upstream = new Map<string, number>();
  const by = new Map(tasks.map((t) => [t.key, t]));
  const long = (t: Task): number => {
    const known = upstream.get(t.key);
    if (known !== undefined) return known;
    const n = t.minutes + Math.max(0, ...t.deps.map((d) => long(by.get(d)!)));
    upstream.set(t.key, n);
    return n;
  };
  tasks.forEach(long);

  const rules: ((t: Task, bound: number) => number)[] = [
    (t, b) => b * 10 + long(t),
    (t, b) => long(t) + b,
    (t, b) => b * 10 + (t.step.kind === 'heat' ? 5 : 0) - t.dish,
    (t, b) => b * 10 + (t.step.hands ? 0 : 50),
    (t) => -t.dish * 1000 + t.step.n,
    (t) => t.dish * 1000 + t.step.n
  ];
  const tries = dishes.length > 1 ? 90 : 24;
  for (let k = 0; k < tries; k++) {
    const r = random(k + 1);
    const noise = new Map(tasks.map((t) => [t.key, r() * (k % 3 === 0 ? 60 : 20)]));
    rules.push((t, b) => b + long(t) * (k % 2 ? 0.5 : 0.1) + noise.get(t.key)!);
  }
  let best: Placed[] | null = null;
  let bestCost = Infinity;
  for (const rule of rules) {
    const steps = place(tasks, rule);
    const c = cost(steps, dishes.length);
    if (c < bestCost - 0.001) {
      best = steps;
      bestCost = c;
    }
  }
  const steps = best!.sort((a, b) => a.start - b.start || Number(b.step.hands) - Number(a.step.hands) || a.end - b.end);

  const lanes: Lane[] = [];
  for (const s of steps)
    if (!lanes.some((l) => l.key === s.laneKey))
      lanes.push({
        key: s.laneKey,
        name: s.laneKey === 'oven' ? 'Oven' : s.step.lane,
        kind: s.step.kind,
        dish: s.laneKey === 'hands' || s.laneKey === 'oven' ? null : s.dish,
        size: steps.find((o) => o.laneKey === s.laneKey && o.step.size)?.step.size ?? null
      });
  const order = { hands: 0, heat: 1, oven: 2, rest: 3 };
  lanes.sort((a, b) => order[a.kind] - order[b.kind]);

  const temps = [...new Set(steps.filter((s) => s.step.temp).map((s) => s.step.temp!))];
  const early: Score['early'] = [];
  dishes.forEach((d, dish) => {
    // How long the dish sits: after its last step, or between the oven and the
    // hands that finish it.
    const own = steps.filter((s) => s.dish === dish);
    const at = new Map(own.map((s) => [s.key, s]));
    let sits = -Math.max(...own.map((s) => s.end));
    for (const s of own)
      for (const k of s.deps) {
        const b = at.get(k);
        if (b?.step.kind === 'oven' && !isPreheat(b.step)) sits = Math.max(sits, s.start - b.end);
      }
    if (sits > 10)
      early.push({
        dish,
        minutes: sits,
        why:
          temps.length > 1 && d.recipe.steps.some((s) => s.kind === 'oven')
            ? `The oven can’t be ${temps.join('°F and ')}°F at once.`
            : 'There’s only 1 pair of hands.'
      });
  });
  return {
    steps,
    lanes,
    total: -Math.min(...steps.map((s) => s.start)),
    handsMinutes: steps.reduce((n, s) => n + (s.step.hands ? s.end - s.start : 0), 0),
    early
  };
}

export type Verdict =
  | { ok: true; start: Date; ready: Date }
  | { ok: false; why: string; offer: Date; needs: number };

/** Can it be ready then? If not, why, and when could it be? */
export function check(score: Score, dishes: Dish[], ready: Date, now: Date): Verdict {
  const start = new Date(ready.getTime() - score.total * 60_000);
  if (start.getTime() >= now.getTime() - 60_000) return { ok: true, start, ready };
  const quarter = 5 * 60_000;
  const offer = new Date(Math.ceil((now.getTime() + score.total * 60_000) / quarter) * quarter);
  const have = Math.max(0, Math.round((ready.getTime() - now.getTime()) / 60_000));
  const alone = dishes.map((d) => ({ title: d.recipe.title, total: weave([d]).total }));
  const longest = alone.reduce((a, b) => (b.total > a.total ? b : a));
  const temps = [...new Set(score.steps.filter((s) => s.step.temp).map((s) => s.step.temp!))];
  const why =
    longest.total > have
      ? `${longest.title} takes ${span(longest.total)} from the first step, and there ${have === 1 ? 'is' : 'are'} ${span(have)} left.`
      : temps.length > 1
        ? `The oven can’t be ${temps.join('°F and ')}°F at once, so 1 dish has to go first. Together they take ${span(score.total)}.`
        : `There are ${score.handsMinutes} minutes of work for 1 pair of hands, so together they take ${span(score.total)}.`;
  return { ok: false, why, offer, needs: score.total };
}

function span(m: number) {
  if (m < 90) return `${m} minutes`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} hours`;
}

/** Where the evening is busy, in 1 sentence. */
export function busyText(score: Score): string {
  if (!score.steps.length) return '';
  const inLast = (n: number) =>
    score.steps.reduce(
      (sum, s) => sum + (s.step.hands ? Math.max(0, Math.min(0, s.end) - Math.max(-n, s.start)) : 0),
      0
    );
  const last = inLast(10);
  const free = score.total - score.handsMinutes;
  const tail = last >= 8 ? 'The last 10 are busy.' : last <= 3 ? 'The last 10 are calm.' : `You’re needed for ${last} of the last 10.`;
  return `Your hands are busy for ${score.handsMinutes} of ${score.total} minutes${free > 20 ? `, and ${free} are yours` : ''}. ${tail}`;
}

export type Axis = { x: (minute: number) => number; width: number; cuts: { from: number; to: number }[] };

/**
 * Time to pixels. Long stretches where nothing starts, stops, or needs hands
 * are folded, so a 4-hour roast still fits beside its busy last half hour.
 */
export function axis(score: Score, perMinute: number, fold = 40): Axis {
  const marks = [...new Set([-score.total, 0, ...score.steps.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
  const points: { t: number; x: number }[] = [{ t: marks[0]!, x: 0 }];
  const cuts: Axis['cuts'] = [];
  for (let i = 1; i < marks.length; i++) {
    const from = marks[i - 1]!;
    const to = marks[i]!;
    const len = to - from;
    const busy = score.steps.some((s) => s.step.hands && s.start < to && s.end > from);
    const folded = !busy && len > fold;
    if (folded) cuts.push({ from, to });
    points.push({ t: to, x: points.at(-1)!.x + (folded ? fold : len) * perMinute });
  }
  return {
    width: points.at(-1)!.x,
    cuts,
    x(minute) {
      if (minute <= points[0]!.t) return 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!;
        const b = points[i]!;
        if (minute <= b.t) return a.x + ((minute - a.t) / (b.t - a.t)) * (b.x - a.x);
      }
      return points.at(-1)!.x;
    }
  };
}
