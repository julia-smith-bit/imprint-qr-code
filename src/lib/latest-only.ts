/**
 * Only the most recent of several async steps gets to apply its result: a
 * photo picked after another, whose measuring finishes first, must not be
 * overwritten when the earlier one finishes. `cancel` drops whatever is in
 * flight (the photo was removed meanwhile).
 */
export function latestOnly() {
  let current = 0;
  return {
    run<T>(work: Promise<T>, apply: (value: T) => void): Promise<void> {
      const token = ++current;
      return work.then((value) => {
        if (token === current) apply(value);
      });
    },
    cancel() {
      current += 1;
    },
  };
}
