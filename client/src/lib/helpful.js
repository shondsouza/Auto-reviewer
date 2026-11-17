/**
 * Display value and hint for the helpful rate (👍 / (👍 + 👎) on the bot's comments, counted when
 * a PR closes). No votes shows a dash, never a made-up 0%.
 * @param {{ votes: number, rate: number|null }|undefined} helpful
 */
export function helpfulStat(helpful) {
  if (!helpful || helpful.rate === null || helpful.votes === 0) {
    return { value: '—', hint: 'No votes yet' };
  }
  const n = helpful.votes;
  return {
    value: `${Math.round(helpful.rate * 100)}%`,
    hint: `based on ${n} ${n === 1 ? 'vote' : 'votes'}`,
  };
}
