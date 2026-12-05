export function rankExamResults(results) {
  const marks = results.map(({ mark }) => mark).sort((a, b) => b - a);
  const ranks = new Map();
  for (const [index, mark] of marks.entries()) {
    if (!ranks.has(mark)) ranks.set(mark, index + 1);
  }
  return results.map((result) => ({ ...result, rank: ranks.get(result.mark) }));
}
