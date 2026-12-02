/**
 * System Usability Scale scoring (Brooke, 1996): odd items contribute (response − 1), even items
 * (5 − response); the sum × 2.5 gives 0–100. Summary statistics use a t-based 95 % interval.
 */
const T975 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042];

export function susScore(responses) {
  if (!Array.isArray(responses) || responses.length !== 10) throw new Error('SUS needs exactly 10 responses');
  let sum = 0;
  responses.forEach((r, i) => {
    if (!Number.isInteger(r) || r < 1 || r > 5) throw new Error(`Item ${i + 1}: response must be a whole number from 1 to 5`);
    sum += i % 2 === 0 ? r - 1 : 5 - r;
  });
  return sum * 2.5;
}

export function summarise(scores) {
  const n = scores.length;
  if (!n) return { n: 0 };
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const t = n > 1 ? (T975[n - 2] ?? 1.96) : 0;
  const half = n > 1 ? (t * sd) / Math.sqrt(n) : 0;
  const sorted = [...scores].sort((a, b) => a - b);
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  return { n, mean, sd, median, ci95: [mean - half, mean + half], min: sorted[0], max: sorted[n - 1] };
}

/** Parse the study CSV (docs/usability-study/data-template.csv): sus1 … sus10 columns. */
export function parseStudyCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const head = lines.shift().split(',').map((h) => h.trim());
  const idx = Array.from({ length: 10 }, (_, i) => head.indexOf(`sus${i + 1}`));
  if (idx.some((i) => i < 0)) throw new Error('CSV must have columns sus1 … sus10');
  const pid = head.indexOf('participant');
  return lines.map((l) => { const c = l.split(','); return { participant: pid >= 0 ? c[pid] : '', responses: idx.map((i) => Number(c[i])) }; });
}
