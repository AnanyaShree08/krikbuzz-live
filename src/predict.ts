export const BUCKETS = ["0-5", "6-10", "11+"];
export const bucketFor = (runs: number) => (runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+");

// 10 for the right bucket, 3 for the one next to it, otherwise 0.
export function points(guess: string, runs: number) {
  const gap = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketFor(runs)));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}
