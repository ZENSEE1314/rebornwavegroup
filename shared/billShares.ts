// Money that belongs to a whole bill (discount, commission) or to a salesperson's day (staff commission), shared over the lines it came from.
export interface WeighedLine { group: string; weight: number }

/** Each line's part of its group's amount, in proportion to its weight; a group whose lines weigh nothing is split evenly. */
export function shareOut(lines: WeighedLine[], amounts: Map<string, number>): number[] {
  const weights = new Map<string, { weight: number; count: number }>();
  for (const line of lines) {
    const group = weights.get(line.group) ?? { weight: 0, count: 0 };
    weights.set(line.group, { weight: group.weight + line.weight, count: group.count + 1 });
  }
  return lines.map((line) => {
    const amount = amounts.get(line.group) ?? 0;
    if (!amount) return 0;
    const group = weights.get(line.group)!;
    return group.weight > 0 ? (amount * line.weight) / group.weight : amount / group.count;
  });
}
