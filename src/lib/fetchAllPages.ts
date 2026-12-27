/**
 * Reads every row of a query, 1,000 at a time. PostgREST returns at most max_rows (1,000 by
 * default) per request, so a plain select silently truncates bigger results.
 *
 * `page` must build a fresh query each call and end with `.range(from, to)`, and its ordering must
 * be stable (add `.order("id")` as a tie-breaker) or rows can repeat or go missing between pages.
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}
