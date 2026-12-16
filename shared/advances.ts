// Early pay (staff advances): which of the open advances a pay deduction really covers.
export interface OpenAdvance { id: number; amount: number }

/** Oldest first; an advance counts as paid back only when the deduction covers all of it, and the first one that does not fit stops the list. */
export function coveredAdvances(open: OpenAdvance[], available: number): number[] {
  const covered: number[] = [];
  let left = Math.round(Math.max(0, available) * 100);
  for (const advance of [...open].sort((a, b) => a.id - b.id)) {
    const cents = Math.round(advance.amount * 100);
    if (cents > left) break;
    left -= cents;
    covered.push(advance.id);
  }
  return covered;
}

/** What is still owed: the sum of the open advances. */
export const advancesOwed = (open: OpenAdvance[]) => Math.round(open.reduce((sum, advance) => sum + Math.round(advance.amount * 100), 0)) / 100;
