/** Verify that the public bank has returned to the pre-update category structure. */
export function verifyCategoryRollback(published, local) {
  const newCategory = (id) => /^c(?:13[5-9]|14\d)$/.test(id);
  if (published.some((q) => newCategory(q.categoryId) || (q.id >= 360000 && q.id <= 363284))) {
    throw Error('The published bank still contains questions from the reverted category update');
  }
  for (const [id, name] of [['c98', 'طب (عام)'], ['c99', 'طب (متخصصين)']]) {
    const rows = published.filter((q) => q.categoryId === id);
    if (!rows.length || rows.some((q) => q.category !== name)) throw Error(`Medical category ${id} was not restored`);
  }
  const actual = new Map(published.map((q) => [q.id, q]));
  for (const expected of local.filter((q) => q.categoryId === 'c48' && q.points > 200)) {
    const row = actual.get(expected.id);
    if (row && (row.question !== expected.question || row.answer !== expected.answer)) throw Error(`Story question ${expected.id}: ${row.question} | ${row.answer}`);
  }
}
