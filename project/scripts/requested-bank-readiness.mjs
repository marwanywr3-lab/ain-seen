/** Verify the requested content on the deployed API while preserving the owner's extra questions. */
export function requestedBankReadiness(published, local) {
  const targets = ['c98', ...Array.from({ length: 15 }, (_, i) => `c${135 + i}`)];
  const byId = new Map(published.map((q) => [q.id, q]));
  const missing = local.filter((q) =>
    (targets.includes(q.categoryId) && q.id >= 360000) &&
    (!byId.has(q.id) || byId.get(q.id).categoryId !== q.categoryId || byId.get(q.id).question !== q.question || byId.get(q.id).answer !== q.answer)
  );
  if (missing.length) throw Error(`Published requested content differs for question IDs ${missing.slice(0, 20).map((q) => q.id).join(', ')}`);
  const counts = Object.fromEntries(targets.map((id) => [id, published.filter((q) => q.categoryId === id).length]));
  for (const id of targets) if (counts[id] < 100) throw Error(`Published category ${id} has ${counts[id]} questions, expected at least 100`);
  for (const q of published.filter((q) => q.categoryId === 'c149')) {
    if (!Array.isArray(q.identityClues) || q.identityClues.length !== 3) throw Error(`Published identity question ${q.id} lacks its three clues`);
  }
  return counts;
}
