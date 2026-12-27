/**
 * Run a `.in(column, ids)` query in batches so the request URL never gets too long.
 * `run` receives one batch of ids and returns that batch's rows.
 */
export async function fetchInChunks<T>(
  ids: string[],
  run: (batch: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  chunkSize = 100
): Promise<T[]> {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += chunkSize) batches.push(ids.slice(i, i + chunkSize));
  const results = await Promise.all(batches.map((b) => run(b)));
  return results.flatMap((r) => {
    if (r.error) throw new Error(r.error.message);
    return r.data ?? [];
  });
}
