// Questions to the karaoke box can take longer than a member's request should wait. The question is not thrown away: the answer is kept when it arrives,
// so asking again (the app does this by itself) gets it at once, and the same question asked twice is only sent to the box once.

export interface LateAnswersOptions<T> {
  /** How long an answer is kept; 0 = not kept. */
  keepMs: (answer: T) => number;
  /** After this long with no answer the question is forgotten, so it can be asked afresh. */
  giveUpMs: number;
  maxKept?: number;
  now?: () => number;
}

const DEFAULT_MAX_KEPT = 300;

export function createLateAnswers<T>({ keepMs, giveUpMs, maxKept = DEFAULT_MAX_KEPT, now = Date.now }: LateAnswersOptions<T>) {
  const kept = new Map<string, { until: number; answer: T }>();
  const open = new Map<string, Set<(answer: T) => void>>();

  function keep(key: string, answer: T) {
    const forMs = keepMs(answer);
    if (forMs <= 0) return;
    kept.delete(key);
    kept.set(key, { until: now() + forMs, answer });
    if (kept.size > maxKept) kept.delete(kept.keys().next().value as string);
  }

  /** The answer, or null when it has not come within waitMs. `send` puts the question to the box and is given where the answer goes. */
  function ask(key: string, send: (deliver: (answer: T) => void) => void, waitMs: number): Promise<T | null> {
    const saved = kept.get(key);
    if (saved && saved.until > now()) return Promise.resolve(saved.answer);
    const alreadyAsked = open.get(key);
    const waiting = alreadyAsked || new Set<(answer: T) => void>();
    const reply = new Promise<T | null>((resolve) => {
      const hear = (answer: T) => { clearTimeout(timer); resolve(answer); };
      const timer = setTimeout(() => { waiting.delete(hear); resolve(null); }, waitMs);
      waiting.add(hear);
    });
    if (!alreadyAsked) {
      open.set(key, waiting);
      const forget = setTimeout(() => { if (open.get(key) === waiting) open.delete(key); }, giveUpMs);
      forget.unref?.();
      send((answer) => {
        clearTimeout(forget);
        keep(key, answer);
        if (open.get(key) === waiting) open.delete(key);
        for (const hear of Array.from(waiting)) hear(answer);
        waiting.clear();
      });
    }
    return reply;
  }

  return { ask };
}
