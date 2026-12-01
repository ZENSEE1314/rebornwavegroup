const DECEMBER = 11;
const LAST_JANUARY_DAY = 6;

// The Christmas look runs from 1 December to 6 January, on the member's own clock.
export function isChristmasSeason(date: Date = new Date()): boolean {
  const month = date.getMonth();
  return month === DECEMBER || (month === 0 && date.getDate() <= LAST_JANUARY_DAY);
}
