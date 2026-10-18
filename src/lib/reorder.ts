/**
 * Reordering lists in the studio (Link Hub items, social profiles, contact
 * extra links). Pure, so the position picker and drag and drop share one
 * rule: the moved row is inserted at its new position and the rows between
 * shift by one.
 */

/** A copy of `list` with the row at `from` moved to `to`; unchanged if either is out of range. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (
    from === to ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= list.length ||
    to >= list.length
  ) {
    return [...list];
  }
  const next = [...list];
  const [row] = next.splice(from, 1);
  next.splice(to, 0, row as T);
  return next;
}

/**
 * Where a dragged row lands when dropped before the row at `before` (or at
 * the end when `before` equals the list length): the index it ends up at
 * once it has been taken out of its old place.
 */
export function dropTarget(from: number, before: number): number {
  return before > from ? before - 1 : before;
}

/** Cuts a label for a picker option, ending with "…" when it was longer. */
export function shortLabel(value: string, max = 28): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export type PositionOption = { value: number; label: string };

/**
 * One option per position, saying what sits there now:
 * "2 · Header: Menu", and "(this one)" for the row being moved.
 */
export function positionOptions<T>(
  rows: readonly T[],
  current: number,
  describe: (row: T) => string,
): PositionOption[] {
  return rows.map((row, index) => ({
    value: index,
    label: `${index + 1} · ${describe(row)}${index === current ? " (this one)" : ""}`,
  }));
}
